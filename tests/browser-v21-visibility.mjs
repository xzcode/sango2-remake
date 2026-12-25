import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
const out=process.env.V21_REPORT_DIR;if(!out)throw Error('V21_REPORT_DIR required');await fs.mkdir(out,{recursive:true});
const probe=createServer();await new Promise(ok=>probe.listen(0,'127.0.0.1',ok));const port=probe.address().port;await new Promise(ok=>probe.close(ok));
const url='http://127.0.0.1:'+port,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:'inherit'});
let browser;const report={scope:'Same synthetic 200/200 full-formation scene, controlled camera and quality; actual software WebGL. Instance-count comparison, no physical-device FPS inference.',cases:[],errors:[],warnings:[]};
try{
 let ready=false;for(let i=0;i<80;i++){try{if((await fetch(url)).ok){ready=true;break}}catch{}await delay(250)}assert.ok(ready);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
 const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true,deviceScaleFactor:1});page.setDefaultTimeout(60000);
 page.on('pageerror',e=>report.errors.push(e.message));page.on('console',m=>{if(m.type()==='warning'&&/rig.*fallback|rig unavailable/i.test(m.text()))report.warnings.push(m.text())});
 const wait=async n=>page.waitForFunction(n=>{const c=document.querySelector('#game-canvas'),p=k=>JSON.parse(c.dataset[k]||'{}');return window.sample?.ready&&c.dataset.ready==='true'&&window.sample.snapshot.entities.length===2*n+2&&p('officerRigStats').actors===2&&p('spearRigStats').actors===Math.min(100,n)&&p('troopRigStats').actors===(n===30?30:300)},n);
 const state=()=>page.evaluate(()=>{const {world,snapshot,renderer:r}=window.sample,c=document.querySelector('#game-canvas'),p=k=>JSON.parse(c.dataset[k]||'null'),meshes=r.scene.meshes.filter(m=>m.isEnabled()&&/^(spear|troop)-rig-slot:/.test(m.name)),ids=meshes.flatMap(m=>m.metadata?.spearRigEntityIds??[]);
  let maxRadius=0;for(const m of meshes){const v=m.getVerticesData('position')??[];for(let i=0;i<v.length;i+=3)maxRadius=Math.max(maxRadius,Math.hypot(v[i],v[i+1]-.65,v[i+2]));}
  return {tick:world.battle?.tick,entities:snapshot.entities.length,quality:p('battleQuality'),spear:p('spearRigStats'),troop:p('troopRigStats'),officer:p('officerRigStats'),fx:p('combatFxStats'),perf:p('battlePerf'),camera:{target:r.camera.target.asArray(),zoom:r.zoomFactor,top:r.camera.orthoTop},actualInstances:meshes.reduce((n,m)=>n+m.thinInstanceCount,0),uniqueIds:new Set(ids).size,maxRadius,selected:r.selectedId};
 });
 const open=async(flag)=>{await page.goto(url+'/tests/playable-battle-v20.html?battleQuality=balanced&battlePerf=1&battleCull='+flag,{waitUntil:'networkidle'});await wait(30);await page.selectOption('#count','200');await wait(200);};
 const settleFrames=()=>page.evaluate(()=>new Promise(resolve=>{const scene=window.sample.renderer.scene;let n=0;const ob=scene.onAfterRenderObservable.add(()=>{if(++n===3){scene.onAfterRenderObservable.remove(ob);resolve(null);}});}));
 const zoom=async()=>{await page.evaluate(()=>{const {renderer:r,snapshot}=window.sample,e=snapshot.entities.find(e=>e.kind==='general'&&e.side===0);r.resetView();r.zoom(3.5);r.camera.setTarget(new r.camera.target.constructor(e.x,.95,e.z));});await settleFrames();};
 // Separate navigations with explicit comparison flag.
 await open(0);await zoom();const baseline=await state();assert.equal(baseline.actualInstances,400);assert.equal(baseline.uniqueIds,400);report.cases.push({case:'zoom-culling-disabled',...baseline});await page.screenshot({path:path.join(out,'zoom-before.jpg'),type:'jpeg',quality:92});
 await open(1);const full=await state();assert.equal(full.actualInstances,400);assert.equal(full.uniqueIds,400);assert.ok(full.maxRadius<3.2);report.cases.push({case:'full-field',...full});
 const worldBefore=await page.evaluate(()=>JSON.stringify(window.sample.world));await zoom();const clipped=await state();
 assert.deepEqual(clipped.camera,baseline.camera);assert.equal(clipped.actualInstances,clipped.spear.submittedActors+clipped.troop.submittedActors);assert.equal(clipped.uniqueIds,clipped.actualInstances);assert.equal(clipped.spear.culled+clipped.troop.culled,400-clipped.actualInstances);assert.ok(clipped.actualInstances>0&&clipped.actualInstances<200);assert.equal(clipped.officer.actors,2);assert.ok(clipped.maxRadius<3.2);
 report.cases.push({case:'zoom-culling-enabled',...clipped});await page.screenshot({path:path.join(out,'zoom-after.jpg'),type:'jpeg',quality:92});
 // Turn the camera to the opposite formation; every instance identity remains
 // unique and still belongs to the untouched domain snapshot.
 await page.evaluate(()=>{const {renderer:r,snapshot}=window.sample,e=snapshot.entities.find(e=>e.kind==='general'&&e.side===1);r.camera.setTarget(new r.camera.target.constructor(e.x,.95,e.z));});await settleFrames();
 const opposite=await state();assert.ok(opposite.actualInstances>0&&opposite.actualInstances<200);assert.equal(opposite.uniqueIds,opposite.actualInstances);report.cases.push({case:'opposite-formation',...opposite});
 await page.evaluate(()=>window.sample.renderer.resetView());await settleFrames();const restored=await state();assert.equal(restored.actualInstances,400);assert.equal(restored.uniqueIds,400);assert.equal(restored.spear.culled+restored.troop.culled,0);assert.equal(await page.evaluate(()=>JSON.stringify(window.sample.world)),worldBefore);report.cases.push({case:'restored-full-field',...restored});
 // Verify the actual learned fixture skill through the real UI, then start
 // full-formation combat with the shared priority pool.
 await page.locator('.battle-quickbar [data-command=skills]').tap();
 await page.locator('[data-quick-select="magic-choice"]').selectOption('42');
 await page.locator('[data-quick-action="magic-cast"]').tap();
 await page.locator('[data-quick-close]').tap();
 await page.locator('.battle-quickbar [data-command=details]').tap();
 await page.selectOption('#battle-speed','4');await page.locator('.battle-quickbar [data-command=details]').tap();
 await page.locator('.battle-quickbar [data-command=charge]').tap();await page.locator('.battle-quickbar [data-command=run]').tap();
 await page.waitForFunction(()=>{const c=document.querySelector('#game-canvas'),f=JSON.parse(c.dataset.combatFxStats||'{}');return f.skillMotifs?.lightning>0&&f.criticalSpawned>0&&f.presented?.skill>0;});
 const impact=await state();assert.ok(impact.fx.pool<=40);assert.ok(impact.fx.presented.skill>0);report.cases.push({case:'domain-skill-presented',...impact});
 await page.waitForFunction(()=>window.sample.world.battle.tick>=80||!!window.sample.world.battle.result);
 if(await page.locator('.battle-quickbar [data-command=run]').isEnabled()&&(await page.locator('.battle-quickbar [data-command=run]').innerText()).includes('暂停'))await page.locator('.battle-quickbar [data-command=run]').tap();
 const mixed=await state();assert.ok(mixed.fx.pool<=40);assert.equal(mixed.uniqueIds,mixed.actualInstances);report.cases.push({case:'mixed-combat',...mixed});await page.screenshot({path:path.join(out,'mixed-combat.jpg'),type:'jpeg',quality:92});
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.warnings,[]);report.pass=true;await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));
 console.log('V21.4 PASS',JSON.stringify(report.cases.map(c=>({case:c.case,tick:c.tick,instances:c.actualInstances,culled:c.spear.culled+c.troop.culled,maxRadius:c.maxRadius,fx:c.fx?.criticalSpawned,criticalDropped:c.fx?.criticalDropped,presented:c.fx?.presented}))));
}finally{await browser?.close();server.kill();}
