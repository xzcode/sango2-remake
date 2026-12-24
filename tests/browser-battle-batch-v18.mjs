import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import {formationCells} from '../src/domain/battle.ts';
const out=process.env.RIG_REPORT_DIR;
if(!out)throw Error('Private report directory required');
await fs.mkdir(out,{recursive:true});
const probe=createServer();await new Promise(ok=>probe.listen(0,'127.0.0.1',ok));const port=probe.address().port;await new Promise(ok=>probe.close(ok));
const url='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:'inherit'});
let browser;
const report={scope:'synthetic formations, actual Babylon SwiftShader rendering; no physical GPU',cases:[],errors:[],warnings:[]};
try{
 let ready=false;for(let i=0;i<80;i++){try{if((await fetch(url)).ok){ready=true;break}}catch{}await delay(250)}assert.ok(ready);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
 const entities=[];
 for(const side of [0,1]){
  entities.push({id:'g'+side,kind:'general',name:side?'敌将':'主将',x:side?19:-19,z:0,side,visible:true,action:'idle',troopClass:0});
  formationCells(1,side,200).forEach((p,i)=>entities.push({id:'s'+side+'-'+i,kind:'soldier',name:(side?'敌兵':'长枪兵')+i,side,forceMask:side?1:2,troopClass:1,visible:true,action:'idle',facing:side?-1:1,x:(p.x-35)*.56,z:(6.5-p.y)*1.35}));
 }
 for(const batch of [false,true]){
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.setDefaultTimeout(40000);page.on('pageerror',e=>report.errors.push(e.message));page.on('console',m=>{if(m.type()==='warning'&&/Spear rig|Sprite batch/.test(m.text()))report.warnings.push(m.text())});
  await page.goto(url+'/tests/battle-visual.html?spearRig=1&spearBatch=1&spriteBatch='+(batch?1:0),{waitUntil:'networkidle'});
  await page.waitForFunction(()=>!!window.__battleModules);
  await page.evaluate(entities=>{
   document.body.style.margin='0';document.querySelector('#battle-canvas').parentElement.style.cssText='width:1440px;height:850px;position:relative';
   const r=new window.__battleModules.BabylonSceneRenderer(document.querySelector('#battle-canvas'),id=>window.__selected=id);
   const snap={worldId:'v18',revision:0,scene:'battle',sceneId:'v18',terrain:'field',routes:[],effects:[],entities};
   window.h={r,snap,draws:0};const old=r.engine._reportDrawCall;r.engine._reportDrawCall=function(n=1){window.h.draws+=n;return old.call(this,n)};
   r.setSnapshot(snap);
  },entities);
  async function wait(n=200){await page.waitForFunction(({batch,n})=>{const c=document.querySelector('#battle-canvas'),a=JSON.parse(c.dataset.spearRigStats||'{}'),b=JSON.parse(c.dataset.spriteBatchStats||'{}');return c.dataset.ready==='true'&&a.actors===n&&a.status==='ready'&&(!batch||(b.actors===n&&b.status==='ready'))},{batch,n})}
  const state=()=>page.evaluate(()=>{
   const r=window.h.r,rig=[...r.spearRig.slots.values()].filter(s=>s.template.isEnabled()).map(s=>s.template),sprites=r.spriteBatch?[...r.spriteBatch.slots.values()].filter(s=>s.mesh.isEnabled()).map(s=>s.mesh):[];
   const all=[...r.motion.values()],ids=sprites.flatMap(m=>m.metadata.spearRigEntityIds);
   return {entities:all.length,rig:JSON.parse(document.querySelector('#battle-canvas').dataset.spearRigStats||'{}'),sprites:JSON.parse(document.querySelector('#battle-canvas').dataset.spriteBatchStats||'{}'),rigInstances:rig.reduce((n,m)=>n+m.thinInstanceCount,0),spriteInstances:sprites.reduce((n,m)=>n+m.thinInstanceCount,0),uniqueSpriteIds:new Set(ids).size,spriteVisibleProxies:all.filter(m=>m.entity.kind==='soldier'&&m.entity.side===1&&m.meshes[0].isVisible).length,rigIds:rig.flatMap(m=>m.metadata.spearRigEntityIds).length};
  });
  const measure=()=>page.evaluate(async()=>{
   const h=window.h,t=[],draws=[],rigUpload=[],spriteUpload=[],cpu=[];let last=performance.now(),d=h.draws;
   const ob=h.r.scene.onAfterRenderObservable.add(()=>{const now=performance.now();t.push(now-last);last=now;draws.push(h.draws-d);d=h.draws;rigUpload.push(h.r.spearRig.diagnostics.matrixUploads);spriteUpload.push(h.r.spriteBatch?.diagnostics.matrixUploads??null);cpu.push(h.r.spearRig.diagnostics.matrixComputes+(h.r.spriteBatch?.diagnostics.matrixComputes??0))});
   const start=performance.now();await new Promise(ok=>setTimeout(ok,3000));const elapsed=performance.now()-start;h.r.scene.onAfterRenderObservable.remove(ob);
   const median=a=>a.slice().sort((a,b)=>a-b)[Math.floor(a.length/2)]??null;
   return {elapsed,frames:t.length,fps:t.length*1000/elapsed,medianMs:median(t),p95Ms:t.slice().sort((a,b)=>a-b)[Math.min(t.length-1,Math.floor(t.length*.95))]??null,drawCalls:median(draws.slice(1)),rigUploads:rigUpload,spriteUploads:spriteUpload,matrixComputes:cpu}
  });
  await wait();await delay(400);
  const idle=await state();assert.equal(idle.entities,402);assert.equal(idle.rigInstances,200);
  if(batch){assert.equal(idle.spriteInstances,200);assert.equal(idle.uniqueSpriteIds,200);assert.equal(idle.spriteVisibleProxies,0)}else assert.equal(idle.spriteVisibleProxies,200);
  const idlePerf=await measure();assert.ok(idlePerf.frames>0);
  await page.screenshot({path:path.join(out,(batch?'v18':'comparison')+'-idle.jpg'),type:'jpeg',quality:88});
  await page.evaluate(()=>{const h=window.h;h.snap={...h.snap,revision:1,entities:h.snap.entities.map(e=>e.kind==='soldier'?{...e,x:e.x+(e.side?-.56:.56),action:'move',locomotion:'walk'}:e)};h.r.setSnapshot(h.snap)});
  await wait();const walk=await measure();assert.ok(walk.frames>0);
  const item={batch,idle,idlePerf,walk,walkState:await state()};report.cases.push(item);console.log('CASE',JSON.stringify(item));
  if(batch){
   assert.equal(idle.rig.matrixUploads,0,'steady idle rig transforms reused');
   assert.ok(idlePerf.rigUploads.includes(0));
   assert.ok(idlePerf.matrixComputes.some(n=>n===0));
   await page.evaluate(()=>{const h=window.h;h.snap={...h.snap,revision:2,entities:h.snap.entities.map((e,i)=>e.kind==='soldier'?{...e,action:['idle','move','attack','pain','dead'][i%5],visible:i%13!==0}:e)};h.r.setSnapshot(h.snap)});
   await delay(1600);const mixed=await state();const expected=await page.evaluate(()=>window.h.snap.entities.filter(e=>e.kind==='soldier'&&e.visible).length);
   assert.equal(mixed.rigInstances+mixed.spriteInstances,expected);assert.equal(mixed.uniqueSpriteIds,mixed.spriteInstances);item.mixed=mixed;
   await page.screenshot({path:path.join(out,'v18-mixed.jpg'),type:'jpeg',quality:90});
   await page.evaluate(()=>{const h=window.h;h.r.zoom(2.8);const a=h.r.motion.get('s1-10');h.r.camera.setTarget(new h.r.camera.target.constructor(a.x,0,a.z))});
   await delay(1000);item.zoom=await state();assert.equal(item.zoom.rig.lod,1);
   await page.screenshot({path:path.join(out,'v18-enemy-close.jpg'),type:'jpeg',quality:90});
   const picked=await page.evaluate(()=>{
    const r=window.h.r,s=r.scene,cam=r.camera,eng=r.engine,V=cam.target.constructor;
    for(const slot of r.spriteBatch.slots.values()){
     const m=slot.mesh;if(!m.isEnabled()||!m.isPickable)continue;
     const ids=m.metadata.spearRigEntityIds,matrices=m.thinInstanceGetWorldMatrices();
     for(let k=0;k<ids.length;k++){
      const world=V.TransformCoordinates(new V(0,0,0),matrices[k]);const screen=V.Project(world,r.identityMatrix,s.getTransformMatrix(),cam.viewport.toGlobal(eng.getRenderWidth(),eng.getRenderHeight()));
      if(screen.x<0||screen.y<0||screen.x>=eng.getRenderWidth()||screen.y>=eng.getRenderHeight())continue;
      const q=s.pick(screen.x,screen.y,x=>x===m);const id=r.pickedEntity(q);
      if(q?.hit&&id===ids[k])return {id,index:q.thinInstanceIndex,ok:true};
     }
    }return {ok:false}
   });assert.ok(picked.ok);item.picking=picked;
   await page.evaluate(()=>window.h.r.setMode('classic-2d'));await page.waitForFunction(()=>{const c=document.querySelector('#battle-canvas');return c.dataset.mode==='classic-2d'&&JSON.parse(c.dataset.spriteBatchStats||'{}').actors>0&&JSON.parse(c.dataset.spearRigStats||'{}').actors>0});
   item.classic=await state();assert.equal(item.classic.rigInstances+item.classic.spriteInstances,expected);
   await page.evaluate(()=>{const h=window.h;h.snap={...h.snap,revision:3,entities:h.snap.entities.map(e=>e.kind==='soldier'?{...e,visible:false}:e)};h.r.setSnapshot(h.snap)});
   await page.waitForFunction(()=>{const c=document.querySelector('#battle-canvas');return JSON.parse(c.dataset.spearRigStats||'{}').actors===0&&JSON.parse(c.dataset.spriteBatchStats||'{}').actors===0});
   assert.equal((await state()).spriteInstances,0);assert.equal((await state()).rigInstances,0);item.hidden=true;
  }
  await page.evaluate(()=>window.h.r.dispose());await page.close();
 }
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.warnings,[]);report.pass=true;await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2)+'\n');console.log('V18 PASS');
}finally{await browser?.close();server.kill()}
