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
let browser;const report={scope:'402-entity synthetic fixture, real touch events in Chromium software WebGL; city is a visual-only fixture override',cases:[],errors:[],warnings:[]};
try{
 let ready=false;for(let i=0;i<80;i++){try{if((await fetch(url)).ok){ready=true;break}}catch{}await delay(250)}assert.ok(ready);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
 const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true,deviceScaleFactor:1});page.setDefaultTimeout(60000);
 page.on('pageerror',e=>report.errors.push(e.message));page.on('console',m=>{if(m.type()==='warning'&&/rig.*fallback|merge failed|rig unavailable/i.test(m.text()))report.warnings.push(m.text())});
 const wait=async n=>page.waitForFunction(n=>{const c=document.querySelector('#game-canvas'),p=k=>JSON.parse(c.dataset[k]||'{}');return window.sample?.ready&&c.dataset.ready==='true'&&window.sample.snapshot.entities.length===2*n+2&&p('officerRigStats').actors===2&&p('spearRigStats').actors===Math.min(100,n)&&p('troopRigStats').actors===(n===30?30:300)},n);
 const state=()=>page.evaluate(()=>{const {world,snapshot,renderer:r}=window.sample,c=document.querySelector('#game-canvas'),p=k=>JSON.parse(c.dataset[k]||'null');return {tick:world.battle?.tick,entities:snapshot.entities.length,selected:r.selectedId,quality:p('battleQuality'),spear:p('spearRigStats'),troop:p('troopRigStats'),officer:p('officerRigStats'),shadows:p('contactShadowStats'),siege:p('siegeScene'),layers:p('fieldLayers'),mapTextureSize:c.dataset.mapTextureSize};});
 await page.goto(url+'/tests/playable-battle-v20.html?battleQuality=full',{waitUntil:'networkidle'});await wait(30);
 await page.selectOption('#count','200');await wait(200);
 const initial=await state();assert.equal(initial.entities,402);assert.equal(initial.shadows.actors,402);assert.equal(initial.quality.scale,1);
 assert.equal(initial.troop.sortedInstances,0);assert.equal(initial.spear.sortedInstances,0);report.cases.push({case:'full-402',...initial});
 const worldBefore=await page.evaluate(()=>JSON.stringify(window.sample.world));
 for(const mode of ['full','balanced']){
  await page.evaluate(mode=>{const r=window.sample.renderer;r.resetView();r.setBattleQuality(mode);r.selectEntity(null)},mode);
  await page.waitForFunction(mode=>JSON.parse(document.querySelector('#game-canvas').dataset.battleQuality).mode===mode,mode);
  // Choose a real general silhouette near-miss: no exact geometry hit but a
  // valid small CSS-space target, so the fallback is actually exercised.
  const point=await page.evaluate(()=>{
   const {renderer:r,snapshot}=window.sample,c=document.querySelector('#game-canvas'),rect=c.getBoundingClientRect(),rw=r.engine.getRenderWidth(),rh=r.engine.getRenderHeight(),V=r.camera.target.constructor;
   r.camera.getViewMatrix(true);
   for(const e of snapshot.entities.filter(x=>x.kind==='general')){
    const m=r.motion.get(e.id),p=V.Project(new V(m.x,.65,m.z),r.identityMatrix,r.scene.getTransformMatrix(),r.camera.viewport.toGlobal(rw,rh)),cx=p.x*c.clientWidth/rw,cy=p.y*c.clientHeight/rh;
    for(const dy of [0,3,-3,6,-6,9,-9])for(const dx of [-12,12,-9,9,-6,6]){
     const x=Math.round(rect.left+cx+dx),y=Math.round(rect.top+cy+dy),local={x:x-rect.left,y:y-rect.top};
     if(document.elementFromPoint(x,y)!==c)continue;
     const exact=r.pickedEntity(r.scene.pick(local.x,local.y));
     if(!exact&&r.touchTarget(local)===e.id)return {x,y,id:e.id};
    }
   }
   return null;
  });
  assert.ok(point,'small target test point not found');
  await page.touchscreen.tap(point.x,point.y);await page.waitForFunction(id=>window.sample.renderer.selectedId===id,point.id);
  const s=await state();assert.equal(s.selected,point.id);report.cases.push({case:'touch-'+mode,selected:point.id,point,quality:s.quality});
 }
 assert.equal(await page.evaluate(()=>JSON.stringify(window.sample.world)),worldBefore);
 // Actual two-finger off-center gesture: preserve the world anchor and avoid
 // accidental selection on release. No direct write to camera in the gesture.
 await page.evaluate(()=>{const r=window.sample.renderer;r.resetView();r.selectEntity(null);});
 const anchor=await page.evaluate(()=>{const c=document.querySelector('#game-canvas'),b=c.getBoundingClientRect();return {x:Math.round(b.left+b.width*.62),y:Math.round(b.top+b.height*.60)}});
 const ground=async()=>page.evaluate(({x,y})=>{
  const r=window.sample.renderer,c=document.querySelector('#game-canvas'),b=c.getBoundingClientRect();r.camera.getViewMatrix(true);const ray=r.scene.createPickingRay(x-b.left,y-b.top,r.identityMatrix,r.camera),t=-ray.origin.y/ray.direction.y;
  return {x:ray.origin.x+t*ray.direction.x,z:ray.origin.z+t*ray.direction.z,zoom:r.zoomFactor,selected:r.selectedId};
 },anchor);
 const before=await ground(),cdp=await page.context().newCDPSession(page);
 const points=d=>[{x:anchor.x-d,y:anchor.y,id:1},{x:anchor.x+d,y:anchor.y,id:2}];
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points(30)});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:points(45)});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await page.waitForFunction(()=>window.sample.renderer.zoomFactor>1.3);
 const after=await ground(),error=Math.hypot(after.x-before.x,after.z-before.z);
 assert.ok(error<.35,'pinch ground anchor moved '+error);assert.equal(after.selected,null);
 report.cases.push({case:'pinch-anchor',before,after,error});
 await page.evaluate(()=>window.sample.renderer.resetView());
 await page.screenshot({path:path.join(out,'field-mobile-402.jpg'),type:'jpeg',quality:93});
 // Command-driven early movement in the actual 200/200 battle. Capture an
 // uploaded solid-instance frame, rather than comparing an idle no-upload frame.
 await page.evaluate(()=>{
  const r=window.sample.renderer;window.motionFrame=null;
  const ob=r.scene.onAfterRenderObservable.add(()=>{
   const a=r.spearRig?.diagnostics,b=r.troopRig?.diagnostics;
   if(a&&b&&a.actors===100&&b.actors===300&&a.updatedInstances+b.updatedInstances>=200&&window.sample.world.battle.tick>0){
    window.motionFrame={spear:a,troop:b,tick:window.sample.world.battle.tick};r.scene.onAfterRenderObservable.remove(ob);
   }
  });
 });
 await page.locator('.battle-quickbar [data-command=charge]').tap();
 await page.locator('.battle-quickbar [data-command=run]').tap();
 await page.waitForFunction(()=>!!window.motionFrame);
 await page.locator('.battle-quickbar [data-command=run]').tap();
 const motion=await page.evaluate(()=>window.motionFrame);
 assert.equal(motion.spear.sortedInstances+motion.troop.sortedInstances,0);report.cases.push({case:'opaque-motion',...motion});
 // City appearance is checked on the existing snapshot, not an invented
 // historical encounter or a modified simulation terrain.
 await page.evaluate(()=>{const r=window.sample.renderer;r.setSnapshot({...window.sample.snapshot,sceneId:'v21-visual-siege',terrain:'city'});});
 await page.waitForFunction(()=>{const c=document.querySelector('#game-canvas'),s=JSON.parse(c.dataset.siegeScene||'{}');return c.dataset.ready==='true'&&s.meshBatches===5&&JSON.parse(c.dataset.troopRigStats||'{}').actors>0});
 const city=await state();
 assert.equal(city.siege.style,'procedural-candidate');assert.ok(city.siege.sourceParts>100);assert.equal(city.siege.meshBatches,5);assert.equal(city.layers.ground,'procedural-tile');assert.equal(city.mapTextureSize,'512x512');
 const layout=await page.evaluate(()=>{const r=window.sample.renderer,meshes=r.scene.meshes.filter(m=>/^siege-.*-batch$/.test(m.name));return {batches:meshes.length,pickable:meshes.some(m=>m.isPickable),maxUnitZ:Math.max(...window.sample.snapshot.entities.filter(e=>e.visible!==false).map(e=>e.z))};});
 assert.equal(layout.pickable,false);assert.ok(city.siege.frontZ>layout.maxUnitZ);
 report.cases.push({case:'siege-mobile',...city,layout});await page.screenshot({path:path.join(out,'siege-mobile-402.jpg'),type:'jpeg',quality:93});
 await page.setViewportSize({width:1440,height:900});await delay(300);await page.screenshot({path:path.join(out,'siege-desktop-402.jpg'),type:'jpeg',quality:93});
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.warnings,[]);report.pass=true;await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log('V21.2 PASS',JSON.stringify(report.cases.map(c=>({case:c.case,entities:c.entities,quality:c.quality,selected:c.selected,error:c.error,updated:(c.spear?.updatedInstances??0)+(c.troop?.updatedInstances??0),sorted:(c.spear?.sortedInstances??0)+(c.troop?.sortedInstances??0),siege:c.siege,layout:c.layout}))));
}finally{await browser?.close();server.kill();}
