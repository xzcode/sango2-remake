import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
const field=process.env.FIELD_PACK_DIR,portrait=process.env.OFFICER_ART_DIR,out=process.env.OFFICER_REPORT_DIR;
if(!field||!portrait||!out)throw Error('private FIELD_PACK_DIR, OFFICER_ART_DIR, OFFICER_REPORT_DIR required');
await fs.mkdir(out,{recursive:true});
const fm=JSON.parse(await fs.readFile(path.join(field,'sango2-art-pack.json'),'utf8'));
const pm=JSON.parse(await fs.readFile(path.join(portrait,'sango2-art-pack.json'),'utf8'));
const portraitEntry=pm.assets.find(a=>a.key==='portrait.310');
assert.ok(portraitEntry);
const manifest={...fm,name:'v20.3 field and officer diagnostic',assets:[...fm.assets,portraitEntry]};
const files=[{path:'sango2-art-pack.json',bytes:Buffer.from(JSON.stringify(manifest)).toString('base64')},...await Promise.all(fm.assets.map(async a=>({path:a.file,bytes:(await fs.readFile(path.join(field,a.file))).toString('base64')}))),{path:portraitEntry.file,bytes:(await fs.readFile(path.join(portrait,portraitEntry.file))).toString('base64')}];
const probe=createServer();await new Promise(ok=>probe.listen(0,'127.0.0.1',ok));const port=probe.address().port;await new Promise(ok=>probe.close(ok));
const url='http://127.0.0.1:'+port,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:'inherit'});
let browser;const report={scope:'Actual battleSnapshot and domain-generated synthetic encounter; forced pose overrides used only for lifecycle checks; no device performance or formal visual approval',cases:[],errors:[],warnings:[]};
try{
 let ready=false;for(let i=0;i<80;i++){try{if((await fetch(url)).ok){ready=true;break}}catch{}await delay(250)}assert.ok(ready);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
 const page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(60000);
 page.on('pageerror',e=>report.errors.push(e.message));page.on('console',m=>{if(m.type()==='warning'&&/Officer rig fallback|Spear rig unavailable/.test(m.text()))report.warnings.push(m.text())});
 const state=()=>page.evaluate(()=>{
  const {r,snapshot,domain}=window.h,c=document.querySelector('#game-canvas'),g=snapshot.entities.find(e=>e.officer?.key==='310'),m=r.motion.get(g.id),rig=r.scene.getMeshByName('officer-rig:'+g.id),enemy=snapshot.entities.find(e=>e.officer?.key==='199');
  return {domain,hero:g,stats:JSON.parse(c.dataset.officerRigStats||'null'),rigStatus:c.dataset.officerRig??null,entities:snapshot.entities.length,officerMeshes:r.scene.meshes.filter(m=>m.name.startsWith('officer-rig:')).length,atlasTextures:r.scene.textures.filter(t=>t.name==='officer-310-shared-atlas').length,heroFallback:m?.meshes.map(x=>({visible:x.isVisible,enabled:x.isEnabled(),pickable:x.isPickable})),heroMesh:rig?{enabled:rig.isEnabled(),pickable:rig.isPickable,vertices:rig.getTotalVertices(),x:rig.position.x,z:rig.position.z,geometry:rig.geometry?.id}:null,heroMotion:m?{x:m.x,z:m.z,tx:m.tx,tz:m.tz}:null,enemyFallback:r.motion.get(enemy.id).meshes[0].isVisible,spear:JSON.parse(c.dataset.spearRigStats||'{}').actors??0,sprite:JSON.parse(c.dataset.spriteBatchStats||'{}').actors??0,shadows:JSON.parse(c.dataset.contactShadowStats||'{}').actors??0,field:JSON.parse(c.dataset.fieldLayers||'null')};
 });
 const wait=async(count,actors=1)=>{await page.waitForFunction(({count,actors})=>{const c=document.querySelector('#game-canvas'),r=window.h.r,stats=JSON.parse(c.dataset.officerRigStats||'{}');return c.dataset.ready==='true'&&r.motion.size===count*2+2&&stats.actors===actors&&c.dataset.spearRig==='ready'&&JSON.parse(c.dataset.spearRigStats||'{}').actors===Math.min(100,count);},{count,actors});await delay(300);};
 const open=async(flag)=>{await page.goto(url+'/tests/officer-battle-v20.html?spearRig=1&spearBatch=1&spriteBatch=1&officerRig='+flag,{waitUntil:'networkidle'});await page.waitForFunction(()=>!!window.h);await page.evaluate(async files=>{await window.h.loadAssetPack(files.map(f=>({path:f.path,blob:new Blob([Uint8Array.from(atob(f.bytes),v=>v.charCodeAt(0))])})));window.h.r.reloadAssets();window.h.populate(30)},files);};
 const close=async()=>{await page.evaluate(()=>{const {r,snapshot}=window.h,e=snapshot.entities.find(x=>x.officer?.key==='310'),m=r.motion.get(e.id);r.resetView();r.zoom(3.5);r.camera.setTarget(new r.camera.target.constructor(m.x,.95,m.z));});await delay(350);};
 await open(1);await wait(30);
 let s=await state();assert.equal(s.entities,62);assert.ok(s.domain.valid);assert.equal(s.officerMeshes,1);assert.equal(s.atlasTextures,1);assert.equal(s.heroMesh.vertices,284);assert.equal(s.heroFallback[0].visible,false);assert.equal(s.enemyFallback,true);assert.equal(s.spear,30);assert.equal(s.sprite,30);assert.equal(s.shadows,62);assert.equal(s.field.ground,'authored-tile');report.cases.push({case:'real-domain-initial-30',...s});
 await page.screenshot({path:path.join(out,'field-30.jpg'),type:'jpeg',quality:92});await close();await page.screenshot({path:path.join(out,'hero-close.jpg'),type:'jpeg',quality:93});
 const picked=await page.evaluate(()=>{const {r,snapshot}=window.h,g=snapshot.entities.find(e=>e.officer?.key==='310'),m=r.motion.get(g.id),V=r.camera.target.constructor,p=V.Project(new V(m.x,.83,m.z),r.identityMatrix,r.scene.getTransformMatrix(),r.camera.viewport.toGlobal(r.engine.getRenderWidth(),r.engine.getRenderHeight()));const q=r.scene.pick(p.x,p.y,m=>m.name==='officer-rig:'+g.id);const box=document.querySelector('#game-canvas').getBoundingClientRect();return {id:r.pickedEntity(q),hit:q.hit,x:box.x+p.x*box.width/r.engine.getRenderWidth(),y:box.y+p.y*box.height/r.engine.getRenderHeight(),expected:g.id}});
 assert.ok(picked.hit&&picked.id===picked.expected);await page.mouse.click(picked.x,picked.y);await page.waitForFunction(id=>window.selected===id,picked.expected);report.picking=picked;
 await page.evaluate(()=>{const h=window.h;h.order('all-soldiers','charge');h.order(0,'charge');h.step(6);});
 await page.waitForFunction(()=>{const {r,snapshot}=window.h,g=snapshot.entities.find(e=>e.officer?.key==='310'),m=r.motion.get(g.id);return Math.abs(m.x-g.x)<.02&&JSON.parse(document.querySelector('#game-canvas').dataset.officerRigStats||'{}').clips?.[0]?.clip==='run';});await delay(300);
 s=await state();assert.equal(s.hero.action,'move');assert.ok(s.heroMesh.x>-19.04);assert.ok(Math.abs(s.heroMesh.x-s.heroMotion.x)<.001);report.cases.push({case:'actual-domain-move',...s});
 const seek=await page.evaluate(()=>window.h.seek('attack',300));assert.ok(seek.found&&seek.valid);await page.waitForFunction(()=>JSON.parse(document.querySelector('#game-canvas').dataset.officerRigStats||'{}').clips?.[0]?.clip==='attack');await close();s=await state();assert.equal(s.hero.action,'attack');report.cases.push({case:'actual-domain-attack',seek,...s});await page.screenshot({path:path.join(out,'domain-attack.jpg'),type:'jpeg',quality:93});
 // Full count uses the same domain fixture and candidate actor.
 await page.selectOption('#count','200');await wait(200);
 s=await state();assert.equal(s.entities,402);assert.equal(s.officerMeshes,1);assert.equal(s.atlasTextures,1);assert.equal(s.heroFallback[0].visible,false);assert.equal(s.spear,100);assert.equal(s.sprite,300);assert.equal(s.shadows,402);assert.ok(s.domain.valid);report.cases.push({case:'real-domain-initial-200',...s});await page.screenshot({path:path.join(out,'field-200.jpg'),type:'jpeg',quality:92});
 // Explicit diagnostic overrides check render lifecycle, not a game command.
 await page.evaluate(()=>window.h.diagnosticPose({action:'attack',facing:-1}));await page.waitForFunction(()=>{const s=JSON.parse(document.querySelector('#game-canvas').dataset.officerRigStats||'{}');return s.clips?.[0]?.facing===-1&&s.clips[0].clip==='attack';});
 s=await state();assert.equal(s.stats.clips[0].facing,-1);assert.equal(s.officerMeshes,1);
 await page.evaluate(()=>window.h.diagnosticPose({action:'dead'}));await page.waitForFunction(()=>JSON.parse(document.querySelector('#game-canvas').dataset.officerRigStats||'{}').clips?.[0]?.clip==='down');await delay(1200);
 s=await state();assert.equal(s.heroMesh.pickable,false);assert.equal(s.stats.clips[0].phase,1);await close();await page.screenshot({path:path.join(out,'diagnostic-down.jpg'),type:'jpeg',quality:92});report.cases.push({case:'diagnostic-down',...s});
 await page.evaluate(()=>window.h.diagnosticPose({visible:false}));await page.waitForFunction(()=>JSON.parse(document.querySelector('#game-canvas').dataset.officerRigStats||'{}').actors===0);s=await state();assert.equal(s.officerMeshes,0);assert.equal(s.heroFallback[0].enabled,false);assert.equal(s.shadows,401);
 await page.evaluate(()=>window.h.diagnosticPose({action:'idle',visible:true,facing:1}));await wait(200);s=await state();assert.equal(s.officerMeshes,1);assert.equal(s.heroFallback[0].visible,false);
 await page.selectOption('#view','oblique');await page.waitForFunction(()=>document.querySelector('#game-canvas').dataset.battleView==='oblique'&&document.querySelector('#game-canvas').dataset.ready==='true');s=await state();assert.equal(s.rigStatus,null);assert.equal(s.officerMeshes,0);assert.equal(s.atlasTextures,0);assert.equal(s.heroFallback[0].visible,true);
 await page.selectOption('#view','side');await wait(200);s=await state();assert.equal(s.officerMeshes,1);assert.equal(s.atlasTextures,1);report.cases.push({case:'view-rebuild',...s});
 await page.setViewportSize({width:844,height:390});await delay(500);await page.screenshot({path:path.join(out,'field-200-mobile.jpg'),type:'jpeg',quality:92});
 // Failure of optional pack must leave old sprite available, not hide general.
 await page.route('**/__officer_rig_v20/310/rig.json',r=>r.fulfill({status:404,body:'candidate missing'}));await page.setViewportSize({width:1440,height:900});await open(1);await page.waitForFunction(()=>document.querySelector('#game-canvas').dataset.officerRig==='unavailable');s=await state();assert.equal(s.officerMeshes,0);assert.ok(s.heroFallback[0].visible&&s.heroFallback[0].pickable);report.cases.push({case:'missing-pack-fallback',...s});await page.unroute('**/__officer_rig_v20/310/rig.json');
 await open(0);await page.waitForFunction(()=>document.querySelector('#game-canvas').dataset.ready==='true');s=await state();assert.equal(s.rigStatus,null);assert.equal(s.officerMeshes,0);assert.equal(s.atlasTextures,0);assert.equal(s.heroFallback[0].visible,true);report.cases.push({case:'default-off',...s});
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.warnings,[]);report.pass=true;
 await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log('OFFICER BATTLE PASS',JSON.stringify(report.cases.map(x=>({case:x.case,entities:x.entities,hero:x.hero.action,tick:x.domain.tick,rig:x.rigStatus,vertices:x.heroMesh?.vertices,spear:x.spear,sprite:x.sprite,shadows:x.shadows}))));
}finally{await browser?.close();server.kill();}
