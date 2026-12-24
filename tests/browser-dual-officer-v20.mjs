import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
const out=process.env.OFFICER_REPORT_DIR,dirs=[process.env.FIELD_PACK_DIR,process.env.OFFICER_ART_DIR,process.env.ENEMY_ART_DIR];
if(!out||dirs.some(d=>!d))throw Error('Private field and both portrait art directories required');
await fs.mkdir(out,{recursive:true});
const assets=[],files=[];
for(const dir of dirs){
 const m=JSON.parse(await fs.readFile(path.join(dir,'sango2-art-pack.json'),'utf8'));
 for(const a of m.assets){if(dir!==dirs[0]&&!a.key.startsWith('portrait.'))continue;
  const name=a.key.replaceAll('.','-')+path.extname(a.file);assets.push({...a,file:name});files.push({path:name,bytes:(await fs.readFile(path.join(dir,a.file))).toString('base64')});}
}
files.push({path:'sango2-art-pack.json',bytes:Buffer.from(JSON.stringify({format:'sango2-art-pack',version:1,name:'Dual officer candidate',assets})).toString('base64')});
const probe=createServer();await new Promise(ok=>probe.listen(0,'127.0.0.1',ok));const port=probe.address().port;await new Promise(ok=>probe.close(ok));
const url='http://127.0.0.1:'+port,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:'inherit'});
let browser;const report={scope:'Actual domain-generated synthetic encounter; optional candidate rigs and forced diagnostic pose checks. No historical campaign or hardware performance claim.',cases:[],errors:[],warnings:[]};
try{
 let ready=false;for(let i=0;i<80;i++){try{if((await fetch(url)).ok){ready=true;break}}catch{}await delay(250)}assert.ok(ready);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
 const page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(60000);page.on('pageerror',e=>report.errors.push(e.message));page.on('console',m=>{if(m.type()==='warning'&&/Officer rig fallback|Spear rig unavailable/.test(m.text()))report.warnings.push(m.text())});
 const state=()=>page.evaluate(()=>{
  const {r,snapshot,domain}=window.h,c=document.querySelector('#game-canvas'),officers=snapshot.entities.filter(e=>e.kind==='general').map(e=>{
   const m=r.motion.get(e.id),rig=r.scene.getMeshByName('officer-rig:'+e.id);return {id:e.id,identity:e.officer.key,action:e.action,x:e.x,z:e.z,mesh:rig?{x:rig.position.x,z:rig.position.z,pickable:rig.isPickable,vertices:rig.getTotalVertices(),material:rig.material.name}:null,fallback:m?.meshes[0]?.isVisible};
  });
  return {entities:snapshot.entities.length,domain,officers,stats:JSON.parse(c.dataset.officerRigStats||'null'),availability:JSON.parse(c.dataset.officerRigAvailability||'null'),rigs:r.scene.meshes.filter(x=>x.name.startsWith('officer-rig:')).length,atlases:r.scene.textures.filter(t=>/^officer-\d+-shared-atlas$/.test(t.name)).map(t=>t.name).sort(),spear:JSON.parse(c.dataset.spearRigStats||'{}').actors??0,sprite:JSON.parse(c.dataset.spriteBatchStats||'{}').actors??0,shadows:JSON.parse(c.dataset.contactShadowStats||'{}').actors??0};
 });
 const wait=async(n,actors=2)=>{await page.waitForFunction(({n,actors})=>{const c=document.querySelector('#game-canvas');return c.dataset.ready==='true'&&window.h.r.motion.size===n*2+2&&JSON.parse(c.dataset.officerRigStats||'{}').actors===actors&&JSON.parse(c.dataset.spearRigStats||'{}').actors===Math.min(100,n)},{n,actors});await delay(300);};
 const open=async(enemy=true)=>{await page.goto(url+'/tests/officer-battle-v20.html?spearRig=1&spearBatch=1&spriteBatch=1&officerRig=1&enemyRig='+(enemy?'1':'0'),{waitUntil:'networkidle'});await page.waitForFunction(()=>!!window.h);
 await page.evaluate(async files=>{const h=window.h;await h.loadAssetPack(files.map(f=>({path:f.path,blob:new Blob([Uint8Array.from(atob(f.bytes),v=>v.charCodeAt(0))])})));h.r.reloadAssets();h.populate(30);},files);};
 const close=async(identity)=>{await page.evaluate(identity=>{const {r,snapshot}=window.h,e=snapshot.entities.find(x=>x.officer?.key===identity),m=r.motion.get(e.id);r.resetView();r.zoom(3.5);r.camera.setTarget(new r.camera.target.constructor(m.x,.95,m.z));},identity);await delay(300);};
 await open();await wait(30);
 let s=await state();assert.equal(s.entities,62);assert.ok(s.domain.valid);assert.equal(s.rigs,2);assert.equal(s.atlases.length,2);assert.ok(s.officers.every(o=>o.mesh&&!o.fallback));assert.equal(s.stats.clips.find(c=>c.identity==='199').weaponStyle,'glaive');assert.equal(s.stats.clips.find(c=>c.identity==='310').weaponStyle,'spear');report.cases.push({case:'dual-30',...s});
 await page.screenshot({path:path.join(out,'dual-30.jpg'),type:'jpeg',quality:93});
 await close('199');await page.screenshot({path:path.join(out,'zhang-close.jpg'),type:'jpeg',quality:93});
 const picked=await page.evaluate(()=>{const {r,snapshot}=window.h,e=snapshot.entities.find(x=>x.officer?.key==='199'),m=r.motion.get(e.id),V=r.camera.target.constructor,p=V.Project(new V(m.x,.80,m.z),r.identityMatrix,r.scene.getTransformMatrix(),r.camera.viewport.toGlobal(r.engine.getRenderWidth(),r.engine.getRenderHeight()));const q=r.scene.pick(p.x,p.y,m=>m.name==='officer-rig:'+e.id),b=document.querySelector('#game-canvas').getBoundingClientRect();return {id:r.pickedEntity(q),expected:e.id,hit:q.hit,x:b.x+p.x*b.width/r.engine.getRenderWidth(),y:b.y+p.y*b.height/r.engine.getRenderHeight()};});
 assert.ok(picked.hit&&picked.id===picked.expected);await page.mouse.click(picked.x,picked.y);await page.waitForFunction(id=>window.selected===id,picked.expected);report.picking=picked;
 await page.evaluate(()=>{const h=window.h;h.order('all-soldiers','charge');h.order(0,'charge');h.step(6);});
 const seek=await page.evaluate(()=>window.h.seek('attack',300,'199'));assert.ok(seek.found&&seek.valid);
 await page.waitForFunction(()=>JSON.parse(document.querySelector('#game-canvas').dataset.officerRigStats||'{}').clips?.some(c=>c.identity==='199'&&c.clip==='attack'));await close('199');s=await state();assert.equal(s.officers.find(x=>x.identity==='199').action,'attack');report.cases.push({case:'domain-zhang-attack',seek,...s});await page.screenshot({path:path.join(out,'domain-zhang-attack.jpg'),type:'jpeg',quality:93});
 await page.selectOption('#count','200');await wait(200);s=await state();assert.equal(s.entities,402);assert.equal(s.rigs,2);assert.equal(s.spear,100);assert.equal(s.sprite,300);assert.equal(s.shadows,402);assert.ok(s.domain.valid);report.cases.push({case:'dual-200',...s});await page.screenshot({path:path.join(out,'dual-200.jpg'),type:'jpeg',quality:93});
 await page.evaluate(()=>window.h.diagnosticPose({action:'dead',facing:-1},'199'));await page.waitForFunction(()=>JSON.parse(document.querySelector('#game-canvas').dataset.officerRigStats||'{}').clips?.some(c=>c.identity==='199'&&c.clip==='down'&&c.phase===1));s=await state();assert.equal(s.officers.find(o=>o.identity==='199').mesh.pickable,false);report.cases.push({case:'zhang-down',...s});
 await page.evaluate(()=>window.h.diagnosticPose({visible:false},'199'));await page.waitForFunction(()=>JSON.parse(document.querySelector('#game-canvas').dataset.officerRigStats||'{}').actors===1);s=await state();assert.equal(s.rigs,1);assert.ok(s.officers.find(o=>o.identity==='310').mesh);assert.equal(s.shadows,401);
 await page.evaluate(()=>window.h.diagnosticPose({action:'idle',visible:true,facing:-1},'199'));await wait(200);
 await page.selectOption('#view','oblique');await page.waitForFunction(()=>document.querySelector('#game-canvas').dataset.battleView==='oblique'&&document.querySelector('#game-canvas').dataset.ready==='true');s=await state();assert.equal(s.rigs,0);assert.equal(s.atlases.length,0);assert.ok(s.officers.every(o=>o.fallback));
 await page.selectOption('#view','side');await wait(200);await page.setViewportSize({width:844,height:390});await delay(350);await page.screenshot({path:path.join(out,'dual-mobile.jpg'),type:'jpeg',quality:93});
 // Independent missing candidate does not disable the other officer.
 await page.route('**/__officer_rig_v20/199/rig.json',r=>r.fulfill({status:404,body:'missing candidate'}));await page.setViewportSize({width:1440,height:900});await open();await wait(30,1);s=await state();assert.equal(s.availability['199'],'unavailable');assert.equal(s.availability['310'],'candidate');assert.ok(s.officers.find(o=>o.identity==='199').fallback);assert.equal(s.rigs,1);report.cases.push({case:'zhang-missing-fallback',...s});await page.unroute('**/__officer_rig_v20/199/rig.json');
 await open(false);await wait(30,1);s=await state();assert.equal(s.rigs,1);assert.equal(s.availability['199'],undefined);report.cases.push({case:'old-preview-compatible',...s});
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.warnings,[]);report.pass=true;await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log('DUAL OFFICER PASS',JSON.stringify(report.cases.map(c=>({case:c.case,entities:c.entities,rigs:c.rigs,atlases:c.atlases,actions:c.officers.map(o=>[o.identity,o.action]),tick:c.domain.tick,spear:c.spear,sprite:c.sprite,shadows:c.shadows}))));
}finally{await browser?.close();server.kill();}
