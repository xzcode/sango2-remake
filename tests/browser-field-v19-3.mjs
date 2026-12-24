import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
const root=process.env.FIELD_PACK_DIR,out=process.env.V19_REPORT_DIR;
if(!root||!out)throw Error('FIELD_PACK_DIR and V19_REPORT_DIR required');
await fs.mkdir(out,{recursive:true});
const manifest=JSON.parse(await fs.readFile(path.join(root,'sango2-art-pack.json'),'utf8'));
const names=['sango2-art-pack.json',...new Set(manifest.assets.map(e=>e.file))];
const files=await Promise.all(names.map(async file=>({path:file,bytes:(await fs.readFile(path.join(root,file))).toString('base64')})));
const probe=createServer();await new Promise(ok=>probe.listen(0,'127.0.0.1',ok));const port=probe.address().port;await new Promise(ok=>probe.close(ok));
const url='http://127.0.0.1:'+port,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:'inherit'});
let browser;const report={scope:'Synthetic battle using actual candidate pack/rig and software WebGL; not device performance.',cases:[],errors:[],warnings:[]};
try{
 let ready=false;for(let i=0;i<80;i++){try{if((await fetch(url)).ok){ready=true;break}}catch{}await delay(250)}assert.ok(ready);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
 const page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(45000);page.on('pageerror',e=>report.errors.push(e.message));page.on('console',m=>{if(m.type()==='warning'&&/Contact shadow|Spear rig|Sprite batch/.test(m.text()))report.warnings.push(m.text())});
 const wait=async(n,enabled=true)=>{
   await page.waitForFunction(({n,enabled})=>{const c=document.querySelector('#game-canvas'),r=window.h.r,rig=JSON.parse(c.dataset.spearRigStats||'{}'),shadow=JSON.parse(c.dataset.contactShadowStats||'{}');return c.dataset.ready==='true'&&r.motion.size===2*n+2&&rig.actors===n&&(!enabled||shadow.actors===2*n+2&&shadow.status==='ready')},{n,enabled});await delay(400);
 };
 const state=()=>page.evaluate(()=>{const {r}=window.h,c=document.querySelector('#game-canvas'),s=r.scene,m=s.getMeshByName('battle-contact-shadows'),details=s.getMeshByName('field-detail-overlay');return {stats:JSON.parse(c.dataset.contactShadowStats||'null'),instances:m?.thinInstanceCount??0,shadowMeshes:s.meshes.filter(x=>x.name==='battle-contact-shadows').length,pickable:m?.isPickable??null,detailPickable:details?.isPickable??null,detailMeshes:s.meshes.filter(x=>x.name==='field-detail-overlay').length,rig:JSON.parse(c.dataset.spearRigStats||'{}'),sprite:JSON.parse(c.dataset.spriteBatchStats||'{}')}});
 const open=async(enabled)=>{
   await page.goto(url+'/tests/battle-view-v19.html?spriteBatch=1&spearRig=1&spearBatch=1&fieldDetails='+(enabled?'1':'0'),{waitUntil:'networkidle'});await page.waitForFunction(()=>!!window.h);
   await page.evaluate(async files=>{await window.h.loadAssetPack(files.map(f=>({path:f.path,blob:new Blob([Uint8Array.from(atob(f.bytes),c=>c.charCodeAt(0))])})));window.h.r.reloadAssets()},files);await wait(30,enabled);
 };
 const close=async()=>{await page.evaluate(()=>{const r=window.h.r,a=r.motion.get('s0-10');r.zoom(2.8);r.camera.setTarget(new r.camera.target.constructor(a.x,1.25,a.z))});await delay(500)};
 // A/B same 30+30 formation, shadow/overlay switch only; inspect actual rendering.
 for(const enabled of [false,true]){
  await open(enabled);
  const data=await state();assert.equal(data.shadowMeshes,enabled?1:0);assert.equal(data.detailMeshes,enabled?1:0);
  if(enabled){assert.equal(data.instances,62);assert.equal(data.pickable,false);assert.equal(data.detailPickable,false);assert.equal(data.stats.matrixUploads,0);}
  await page.screenshot({path:path.join(out,enabled?'with-details-30.jpg':'before-30.jpg'),type:'jpeg',quality:92});
  await close();await page.screenshot({path:path.join(out,enabled?'with-details-close.jpg':'before-close.jpg'),type:'jpeg',quality:92});await page.click('#reset-view');report.cases.push({enabled,count:30,...data});
 }
 await page.selectOption('#count','200');await wait(200);
 const full=await state();assert.equal(full.instances,402);assert.equal(full.stats.drawBatches,1);assert.equal(full.stats.matrixUploads,0);assert.equal(full.shadowMeshes,1);assert.equal(full.detailMeshes,1);
 await page.screenshot({path:path.join(out,'with-details-200.jpg'),type:'jpeg',quality:92});report.cases.push({enabled:true,count:200,...full});
 // Movement must follow interpolated motion, not raw destination, and retain one mesh.
 const movement=await page.evaluate(async()=>{
  const {r,snapshot}=window.h,original=r.motion.get('s0-0'),start=original.x,target=start+1.12;
  const snap={...snapshot,revision:snapshot.revision+1,entities:snapshot.entities.map(e=>e.id==='s0-0'?{...e,x:target,action:'move'}:e.id==='s0-1'?{...e,visible:false,action:'dead'}:e.id==='s1-0'?{...e,action:'dead'}:e)};
  let sawUpload=false;const ob=r.scene.onAfterRenderObservable.add(()=>{sawUpload||=r.contactShadows.diagnostics.matrixUploads>0});
  r.setSnapshot(snap);
  await new Promise(ok=>setTimeout(ok,1300));
  r.scene.onAfterRenderObservable.remove(ob);
  const m=r.scene.getMeshByName('battle-contact-shadows'),buf=m.thinInstanceGetWorldMatrices(),motions=[...r.motion.values()].filter(v=>v.entity.visible!==false);
  const ix=motions.findIndex(v=>v.entity.id==='s0-0'),deadIx=motions.findIndex(v=>v.entity.id==='s1-0'),actual=r.motion.get('s0-0').x;
  return {sawUpload,target,actual,matrixX:buf[ix].m[12],fallenScale:buf[deadIx].m[0],count:m.thinInstanceCount};
 });assert.equal(movement.count,401);assert.ok(movement.sawUpload);assert.ok(Math.abs(movement.actual-movement.matrixX)<.001);assert.ok(Math.abs(movement.actual-movement.target)<.03);assert.ok(movement.fallenScale>1);report.movement=movement;
 await page.screenshot({path:path.join(out,'mixed-200.jpg'),type:'jpeg',quality:90});
 // No lingering shadows after changing views/hidden entities.
 await page.selectOption('#view','oblique');await page.waitForFunction(()=>document.querySelector('#game-canvas').dataset.battleView==='oblique'&&document.querySelector('#game-canvas').dataset.ready==='true');assert.equal((await state()).shadowMeshes,0);assert.equal((await state()).detailMeshes,0);
 await page.selectOption('#view','side');await page.waitForFunction(()=>document.querySelector('#game-canvas').dataset.battleView==='side'&&JSON.parse(document.querySelector('#game-canvas').dataset.contactShadowStats||'{}').actors===401);
 await page.evaluate(()=>{const {r}=window.h;const snapshot=r.snapshot;r.setSnapshot({...snapshot,revision:snapshot.revision+1,entities:snapshot.entities.map(e=>({...e,visible:false}))})});
 await page.waitForFunction(()=>JSON.parse(document.querySelector('#game-canvas').dataset.contactShadowStats||'{}').actors===0);assert.equal((await state()).instances,0);
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.warnings,[]);report.pass=true;await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log('V19.3 PASS',JSON.stringify(report));
}finally{await browser?.close();server.kill()}
