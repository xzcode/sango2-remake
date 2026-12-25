import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
const out=process.env.OFFICER_REPORT_DIR,dirs=[process.env.FIELD_PACK_DIR,process.env.OFFICER_ART_DIR,process.env.ENEMY_ART_DIR];
if(!out||dirs.some(d=>!d))throw Error('private art directories required');await fs.mkdir(out,{recursive:true});
const assets=[],files=[];
for(const dir of dirs){const m=JSON.parse(await fs.readFile(path.join(dir,'sango2-art-pack.json'),'utf8'));for(const a of m.assets){if(dir!==dirs[0]&&!a.key.startsWith('portrait.'))continue;const name=a.key.replaceAll('.','-')+path.extname(a.file);assets.push({...a,file:name});files.push({path:name,bytes:(await fs.readFile(path.join(dir,a.file))).toString('base64')});}}
files.push({path:'sango2-art-pack.json',bytes:Buffer.from(JSON.stringify({format:'sango2-art-pack',version:1,name:'Troop candidate',assets})).toString('base64')});
const probe=createServer();await new Promise(ok=>probe.listen(0,'127.0.0.1',ok));const port=probe.address().port;await new Promise(ok=>probe.close(ok));
const url='http://127.0.0.1:'+port,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:'inherit'});
const feedback=process.env.V20_FEEDBACK==='1';
let browser;const report={scope:'Software WebGL real domain synthetic battle; optional candidate assets, no formal visual or hardware approval',cases:[],errors:[],warnings:[]};
try{
 let ready=false;for(let i=0;i<80;i++){try{if((await fetch(url)).ok){ready=true;break}}catch{}await delay(250)}assert.ok(ready);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
 const page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(60000);
 page.on('pageerror',e=>report.errors.push(e.message));page.on('console',m=>{if(m.type()==='warning'&&/Troop rig.*fallback|Officer rig fallback|Spear rig unavailable/.test(m.text()))report.warnings.push(m.text())});
 const state=()=>page.evaluate(()=>{
  const {r,snapshot,domain}=window.h,c=document.querySelector('#game-canvas'),parse=k=>JSON.parse(c.dataset[k]||'null'),troop=parse('troopRigStats'),slots=r.scene.meshes.filter(m=>m.name.startsWith('troop-rig-slot:')&&m.isEnabled());
  return {domain,entities:snapshot.entities.length,visible:snapshot.entities.filter(e=>e.visible!==false).length,troop,fx:parse('combatFxStats'),combatTick:snapshot.combatTick,cues:snapshot.combatCues??[],availability:parse('troopRigAvailability'),officer:parse('officerRigStats')?.actors??0,officerGrades:parse('officerRigStats')?.grades??[],spear:parse('spearRigStats')?.actors??0,spearGrade:parse('spearRigStats')?.grade??null,sprite:parse('spriteBatchStats')?.actors??0,shadows:parse('contactShadowStats')?.actors??0,slots:slots.map(m=>({name:m.name,count:m.thinInstanceCount,vertices:m.getTotalVertices(),ids:m.metadata?.spearRigEntityIds?.length??0})),atlases:r.scene.textures.filter(t=>/^troop-.*-atlas$/.test(t.name)).length};
 });
 const open=async(flag=1)=>{await page.goto(url+'/tests/officer-battle-v20.html?spearRig=1&spearBatch=1&spriteBatch=1&officerRig=1&enemyRig=1&troopRig='+flag+'&battleFx='+(feedback?'1':'0'),{waitUntil:'networkidle'});await page.waitForFunction(()=>!!window.h);
  await page.evaluate(async files=>{const h=window.h;await h.loadAssetPack(files.map(f=>({path:f.path,blob:new Blob([Uint8Array.from(atob(f.bytes),v=>v.charCodeAt(0))])})));h.r.reloadAssets();h.populate(30)},files);};
 const wait=async(n,newCount)=>{await page.waitForFunction(({n,newCount})=>{const c=document.querySelector('#game-canvas'),p=k=>JSON.parse(c.dataset[k]||'{}');return c.dataset.ready==='true'&&window.h.r.motion.size===n*2+2&&p('troopRigStats').actors===newCount&&p('officerRigStats').actors===2&&p('spearRigStats').actors===Math.min(100,n)},{n,newCount});await delay(300);};
 const close=async(which)=>{await page.evaluate(which=>{const {r,snapshot}=window.h,e=snapshot.entities.find(e=>e.kind==='soldier'&&e.visible!==false&&((which==='sabre-1'&&e.side===1&&e.troopClass===1)||(which==='sabre-2'&&e.side===1&&e.troopClass===2)||(which==='spear-2'&&e.side===0&&e.troopClass===2)));const m=r.motion.get(e.id);r.resetView();r.zoom(3.5);r.camera.setTarget(new r.camera.target.constructor(m.x,.85,m.z));},which);await delay(250);};
 await open();await wait(30,30);let s=await state();assert.equal(s.entities,62);assert.equal(s.sprite,0);assert.equal(s.officer,2);assert.equal(s.spear,30);assert.equal(s.shadows,62);assert.ok(s.domain.valid);report.cases.push({case:'30-v-30',...s});
 await page.screenshot({path:path.join(out,'battle-30.jpg'),type:'jpeg',quality:93});
 await page.selectOption('#count','200');await wait(200,300);s=await state();assert.equal(s.entities,402);assert.equal(s.sprite,0);assert.equal(s.officer,2);assert.equal(s.spear,100);assert.equal(s.shadows,402);assert.equal(s.atlases,3);assert.equal(s.troop.variants['sabre-1'],100);assert.equal(s.troop.variants['sabre-2'],100);assert.equal(s.troop.variants['spear-2'],100);assert.equal(s.slots.reduce((n,x)=>n+x.count,0),300);assert.ok(s.slots.every(x=>x.count===x.ids));assert.ok(s.troop.drawBatches<=24);assert.ok(s.domain.valid);report.cases.push({case:'200-v-200',...s});if(feedback){assert.equal(s.fx.spawned,0);assert.ok(s.troop.cachedSlots<=256);assert.equal(s.troop.grades.length,3);assert.equal(s.officerGrades.length,2);assert.ok(s.spearGrade.pixels>0);}
 await page.screenshot({path:path.join(out,'battle-200.jpg'),type:'jpeg',quality:93});
 for(const which of ['sabre-1','sabre-2','spear-2']){await close(which);await page.screenshot({path:path.join(out,which+'-field.jpg'),type:'jpeg',quality:93});}
 await page.click('#reset-view');await delay(300);
 // Domain-generated movement/attack snapshots, not manual commands to actor.
 const firstMove=await page.evaluate(()=>new Promise(resolve=>{
  const h=window.h;h.r.scene.onAfterRenderObservable.addOnce(()=>resolve(JSON.parse(document.querySelector('#game-canvas').dataset.troopRigStats||'{}')));
  h.order('all-soldiers','charge');h.order(0,'charge');h.step(6);
 }));
 if(feedback){assert.equal(firstMove.actors,300);assert.equal(firstMove.transitionFallbacks,0);assert.ok(firstMove.blendedActors>0);report.transitionFrame=firstMove;}
 await page.waitForFunction(()=>window.h.r.scene.meshes.some(m=>m.name.startsWith('troop-rig-slot:')&&(m.name.includes(':run:')||m.name.includes(':walk:'))&&m.isEnabled()));s=await state();assert.ok(s.domain.valid);assert.ok(s.slots.some(m=>m.name.includes(':run:')||m.name.includes(':walk:')));report.cases.push({case:'domain-move',...s});
 if(feedback){
  // The frame immediately after a command may be a bounded transition or a
  // final gait frame on slow software WebGL; measure both, do not infer FPS.
  await page.waitForFunction(()=>{const d=JSON.parse(document.querySelector('#game-canvas').dataset.troopRigStats||'{}');return d.actors===300&&d.transitionBatches===0});
  const settled=await state();assert.ok(settled.troop.cachedSlots<=256);assert.ok(settled.troop.drawBatches<=48);report.cases.push({case:'settled-move',...settled});
 }
 await page.selectOption('#count','30');await wait(30,30);await page.evaluate(()=>{window.h.order('all-soldiers','charge');window.h.order(0,'charge')});
 const attack=await page.evaluate(()=>{let found=false;for(let i=0;i<180&&!window.h.domain.result;i++){const snap=window.h.step(1);if(snap.entities.some(e=>e.kind==='soldier'&&e.forceMask===1&&e.visible!==false&&e.action==='attack')){found=true;break;}}return found;});assert.ok(attack);
 await page.waitForFunction(()=>window.h.r.scene.meshes.some(m=>m.name.startsWith('troop-rig-slot:')&&m.name.includes(':attack:')&&m.isEnabled()));s=await state();assert.ok(s.domain.valid);report.cases.push({case:'domain-attack',...s});await page.screenshot({path:path.join(out,'battle-attack.jpg'),type:'jpeg',quality:93});
 if(feedback){
  const captureDraw=async(kind)=>{
   const result=await page.evaluate(async kind=>{
    const h=window.h,r=h.r,scene=r.scene,canvas=document.querySelector('#game-canvas');let cue=null;
    if(kind==='skill')h.cast();
    for(let i=0;i<80&&!h.domain.result;i++){
     const snap=h.step(1);cue=snap.combatCues?.find(c=>c.kind===(kind==='skill'?'skill-hit':'hit'));if(cue)break;
    }
    if(!cue)throw Error('domain cue missing '+kind);
    r.resetView();r.zoom(3.1);r.camera.setTarget(new r.camera.target.constructor(cue.target.x,.8,cue.target.z));
    const result=await new Promise((resolve,reject)=>{
     let handle;const timer=setTimeout(()=>{scene.onAfterRenderObservable.remove(handle);reject(Error('no actual effect draw '+kind));},15000);
     handle=scene.onAfterRenderObservable.add(()=>{
      const fx=r.combatFx,drawn=fx?.particles.filter(p=>p.kind===kind&&p.mesh.isEnabled()&&p.clock.draws>0)??[];
      if(!drawn.length)return;
      clearTimeout(timer);scene.onAfterRenderObservable.remove(handle);
      const stats=fx.diagnostics;
      resolve({cue,stats,draws:drawn.map(p=>p.clock.draws),image:canvas.toDataURL('image/png')});
     });
    });
    return result;
   },kind);
   const {image,...record}=result;
   assert.ok(record.draws.length>0);assert.ok(record.stats.presented[kind]>0);assert.ok(record.stats.pool<=40);
   assert.ok(image.startsWith('data:image/png;base64,'));
   await fs.writeFile(path.join(out,kind+'-actual-draw.png'),Buffer.from(image.split(',')[1],'base64'));
   return record;
  };
  const actualHit=await captureDraw('hit'),hit=actualHit.cue;
  report.actualHitDraw=actualHit;
  assert.ok(hit);
  await page.waitForFunction(()=>JSON.parse(document.querySelector('#game-canvas').dataset.combatFxStats||'{}').kinds?.hit>0);
  const impact=await state();assert.ok(impact.fx.kinds.hit>0);assert.ok(impact.fx.presented.hit>0);assert.ok(impact.fx.pool<=40);assert.ok(impact.fx.textures<=4);
  // The cue must be delivered by real domain state, not a fabricated pose.
  assert.ok(impact.cues.some(c=>c.id===hit.id&&c.kind==='hit'));
  report.cases.push({case:'confirmed-impact',impact:hit,...impact});
  await page.screenshot({path:path.join(out,'confirmed-impact.jpg'),type:'jpeg',quality:93});
  await page.evaluate(()=>{const h=window.h;h.r.setSnapshot(h.snapshot);h.r.setSnapshot(h.snapshot);});
  await page.waitForFunction(()=>JSON.parse(document.querySelector('#game-canvas').dataset.combatFxStats||'{}').active===0);
  const drained=await state();assert.equal(drained.fx.spawned,impact.fx.spawned);assert.equal(drained.fx.active,0);
  report.cases.push({case:'feedback-drained',...drained});
  await page.selectOption('#view','oblique');await page.waitForFunction(()=>document.querySelector('#game-canvas').dataset.battleView==='oblique'&&document.querySelector('#game-canvas').dataset.ready==='true');assert.equal((await state()).fx,null);
  await page.selectOption('#view','side');await page.waitForFunction(()=>{const d=JSON.parse(document.querySelector('#game-canvas').dataset.combatFxStats||'{}');return d.spawned===0&&d.active===0;});
  report.cases.push({case:'feedback-no-view-replay',...await state()});
  await page.evaluate(()=>window.h.populate(30,true));await wait(30,30);
  const before=await page.evaluate(()=>({learned:window.h.learned,hp:window.h.snapshot.hud.sides[1].hp,mp:window.h.snapshot.hud.sides[0].mp}));assert.deepEqual(before.learned,[42]);
  const actualSkill=await captureDraw('skill');assert.ok(actualSkill.cue.damage>0);
  const after=await page.evaluate(()=>({hp:window.h.snapshot.hud.sides[1].hp,mp:window.h.snapshot.hud.sides[0].mp,casts:window.h.casts,valid:window.h.domain.valid}));
  assert.ok(after.valid);assert.equal(after.hp,before.hp-actualSkill.cue.damage);assert.equal(after.mp,before.mp-5);assert.equal(after.casts[0].sequence,42);
  report.skill={before,after,draw:actualSkill};report.cases.push({case:'actual-skill-hit',...await state()});
 }
 // Restore full roster, then use labeled forced diagnostics to test removal.
 await page.selectOption('#count','200');await wait(200,300);
 await page.evaluate(()=>{const {r,snapshot}=window.h,e=snapshot.entities.find(e=>e.kind==='soldier'&&e.side===1&&e.troopClass===1);r.setSnapshot({...snapshot,revision:snapshot.revision+1,entities:snapshot.entities.map(x=>x.id===e.id?{...x,visible:false,action:'dead'}:x)});});
 await page.waitForFunction(()=>JSON.parse(document.querySelector('#game-canvas').dataset.troopRigStats||'{}').actors===299);s=await state();assert.equal(s.shadows,401);assert.equal(s.slots.reduce((n,x)=>n+x.count,0),299);
 await page.evaluate(()=>window.h.populate(200));await wait(200,300);
 await page.setViewportSize({width:844,height:390});await delay(400);await page.screenshot({path:path.join(out,'battle-mobile.jpg'),type:'jpeg',quality:93});
 await page.selectOption('#view','oblique');await page.waitForFunction(()=>document.querySelector('#game-canvas').dataset.battleView==='oblique'&&document.querySelector('#game-canvas').dataset.ready==='true');s=await state();assert.equal(s.atlases,0);assert.equal(s.slots.length,0);assert.equal(s.troop,null);
 await page.selectOption('#view','side');await wait(200,300);
 // Missing one variant: leave other candidates active and restore the old sprites.
 await page.route('**/__troop_rig_v20/sabre-1/rig.json',r=>r.fulfill({status:404,body:'missing'}));await page.setViewportSize({width:1440,height:900});await open();await wait(30,0);s=await state();assert.equal(s.availability['sabre-1'],'unavailable');assert.equal(s.sprite,30);assert.equal(s.atlases,2);report.cases.push({case:'one-pack-missing',...s});await page.unroute('**/__troop_rig_v20/sabre-1/rig.json');
 await open(0);await page.waitForFunction(()=>{const c=document.querySelector('#game-canvas');return c.dataset.ready==='true'&&JSON.parse(c.dataset.spriteBatchStats||'{}').actors===30});s=await state();assert.equal(s.troop,null);assert.equal(s.atlases,0);assert.equal(s.sprite,30);report.cases.push({case:'default-off',...s});
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.warnings,[]);report.pass=true;await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log('TROOP BATTLE PASS',JSON.stringify(report.cases.map(c=>({case:c.case,entities:c.entities,visible:c.visible,troop:c.troop,fx:c.fx,officer:c.officer,spear:c.spear,sprite:c.sprite,shadows:c.shadows,atlases:c.atlases,tick:c.domain.tick}))));
}finally{await browser?.close();server.kill();}
