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
let browser;const report={scope:'Actual 200 versus 200 synthetic fixture, production command panel and settlement, Chromium software WebGL touch viewport; highest supported speed, not real-device FPS or wall-clock full-duration stress',cases:[],errors:[],warnings:[]};
try{
 let ready=false;for(let i=0;i<80;i++){try{if((await fetch(url)).ok){ready=true;break}}catch{}await delay(250)}assert.ok(ready);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
 const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true,deviceScaleFactor:1});page.setDefaultTimeout(60000);
 page.on('pageerror',e=>report.errors.push(e.message));page.on('console',m=>{if(m.type()==='warning'&&/rig.*fallback|rig unavailable|contact shadow unavailable/i.test(m.text()))report.warnings.push(m.text())});
 const wait=async n=>page.waitForFunction(n=>{const c=document.querySelector('#game-canvas'),p=k=>JSON.parse(c.dataset[k]||'{}');return window.sample?.ready&&c.dataset.ready==='true'&&window.sample.snapshot.entities.length===2*n+2&&p('officerRigStats').actors===2&&p('spearRigStats').actors===Math.min(100,n)&&p('troopRigStats').actors===(n===30?30:300)},n);
 const state=()=>page.evaluate(()=>{const {world,snapshot,renderer:r,receipt}=window.sample,c=document.querySelector('#game-canvas'),p=k=>JSON.parse(c.dataset[k]||'null'),b=world.battle,meshes=r.scene.meshes.filter(m=>m.isEnabled()&&/^(spear|troop)-rig-slot:/.test(m.name)),ids=meshes.flatMap(m=>m.metadata?.spearRigEntityIds??[]);
  const visible=snapshot.entities.filter(e=>e.visible!==false);
  return {tick:b?.tick??null,limit:b?.limit??null,result:b?.result??null,entities:snapshot.entities.length,visible:visible.length,visibleSoldiers:visible.filter(e=>e.kind==='soldier').length,domainAlive:b?.units.filter(u=>u.alive).length??null,actualProxies:r.motion.size,actors:p('battleActors'),shadow:p('contactShadowStats'),spear:p('spearRigStats'),troop:p('troopRigStats'),officer:p('officerRigStats'),fx:p('combatFxStats'),perf:p('battlePerf'),actualInstances:meshes.reduce((n,m)=>n+m.thinInstanceCount,0),uniqueIds:new Set(ids).size,receipt,receipts:world.settlement.receipts.length};
 });
 const frames=()=>page.evaluate(()=>new Promise(resolve=>{const scene=window.sample.renderer.scene;let n=0;const ob=scene.onAfterRenderObservable.add(()=>{if(++n===3){scene.onAfterRenderObservable.remove(ob);resolve(null);}});}));
 await page.goto(url+'/tests/playable-battle-v20.html?battleQuality=balanced&battlePerf=1',{waitUntil:'networkidle'});await wait(30);
 await page.selectOption('#count','200');await wait(200);let s=await state();assert.equal(s.actualProxies,402);assert.equal(s.shadow.actors,402);assert.equal(s.actualInstances,400);report.cases.push({case:'initial',...s});
 await page.evaluate(()=>{const {renderer:r,snapshot}=window.sample,e=snapshot.entities.find(e=>e.kind==='general'&&e.side===0);r.zoom(3.5);r.camera.setTarget(new r.camera.target.constructor(e.x,.95,e.z));});await frames();
 s=await state();assert.equal(s.shadow.actors,s.actualInstances+2);assert.equal(s.shadow.culled,400-s.actualInstances);assert.ok(s.shadow.culled>0);assert.equal(s.actualProxies,402);report.cases.push({case:'zoom-shadow',...s});
 await page.evaluate(()=>window.sample.renderer.resetView());await frames();s=await state();assert.equal(s.shadow.actors,402);assert.equal(s.shadow.culled,0);
 const bar=page.locator('.battle-quickbar'),cmd=n=>bar.locator('[data-command="'+n+'"]');
 await cmd('skills').tap();await page.locator('[data-quick-select="magic-choice"]').selectOption('42');await page.locator('[data-quick-action="magic-cast"]').tap();await page.locator('[data-quick-close]').tap();
 await bar.locator('.battle-command-target').selectOption('all-soldiers');await cmd('charge').tap();
 await bar.locator('.battle-command-target').selectOption('0');await cmd('advance').tap();
 await cmd('details').tap();const speeds=await page.locator('#battle-speed option').evaluateAll(os=>os.map(o=>Number(o.value)));const speed=Math.max(...speeds);await page.selectOption('#battle-speed','1');await cmd('details').tap();
 // Give the real skill a normal-speed presentation window. At the highest
 // simulation speed the renderer intentionally omits older event ticks.
 await cmd('run').tap();
 await page.waitForFunction(()=>JSON.parse(document.querySelector('#game-canvas').dataset.combatFxStats||'{}').presented?.skill>0);
 await cmd('run').tap();const skill=await state();report.cases.push({case:'normal-speed-skill',...skill});
 await cmd('details').tap();await page.selectOption('#battle-speed',String(speed));await cmd('details').tap();
 const began=Date.now();await cmd('run').tap();const samples=[];
 while(Date.now()-began<135000){
  await delay(1000);s=await state();samples.push(s);
  if(s.result)break;
 }
 assert.ok(s.result,'natural battle did not reach its normal result');console.log('NATURAL RESULT',JSON.stringify({tick:s.tick,result:s.result,visible:s.visible,proxies:s.actualProxies,fx:s.fx}));
 await frames();const end=await state();
 assert.equal(end.entities,402);assert.equal(end.actualProxies,end.visible);assert.ok(end.actors.retired>0);assert.equal(end.actualInstances,end.visibleSoldiers);assert.equal(end.uniqueIds,end.actualInstances);assert.equal(end.shadow.actors,end.visible);assert.equal(end.actors.retired,402-end.visible);assert.ok(end.fx.pool<=40);assert.ok(end.fx.coalesced+end.fx.activeCoalesced>0);assert.ok(end.fx.presented.skill>0);
 assert.equal(end.tick,end.result.tick);
 report.cases.push({case:'complete',speed,elapsedMs:Date.now()-began,...end,samples:samples.map(v=>({tick:v.tick,visible:v.visible,proxies:v.actualProxies,actors:v.actors,fx:v.fx,perf:v.perf,spear:v.spear,troop:v.troop}))});
 await page.screenshot({path:path.join(out,'battle-end.jpg'),type:'jpeg',quality:92});
 await cmd('settle').tap();await page.waitForFunction(()=>window.sample.world.battle===null&&!!window.sample.receipt);
 s=await state();assert.equal(s.receipts,1);assert.equal(s.receipt.battleId,end.receipt?.battleId??await page.evaluate(()=>window.sample.snapshot.sceneId));assert.equal(s.receipt.reason,end.result.reason);report.cases.push({case:'settlement',receipt:s.receipt,receipts:s.receipts});
 await page.screenshot({path:path.join(out,'settlement.jpg'),type:'jpeg',quality:92});
 await page.locator('#replay').tap();await wait(200);s=await state();assert.equal(s.tick,0);assert.equal(s.actualProxies,402);assert.equal(s.actors.retired,0);assert.equal(s.receipts,0);report.cases.push({case:'restart',...s});
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.warnings,[]);report.pass=true;await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));
 console.log('V21.5 PASS',JSON.stringify(report.cases.map(c=>({case:c.case,tick:c.tick,visible:c.visible,proxies:c.actualProxies,retired:c.actors?.retired,shadow:c.shadow,instances:c.actualInstances,fx:c.fx,elapsedMs:c.elapsedMs,result:c.result,receipt:c.receipt?.resolution}))));
}finally{await browser?.close();server.kill();}
