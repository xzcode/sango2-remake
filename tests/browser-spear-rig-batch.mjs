import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import {formationCells} from '../src/domain/battle.ts';
const out=process.env.RIG_REPORT_DIR;
if(!out)throw Error('Set RIG_REPORT_DIR to private report directory');
await fs.mkdir(out,{recursive:true});
const probe=createServer();await new Promise(ok=>probe.listen(0,'127.0.0.1',ok));const port=probe.address().port;await new Promise(ok=>probe.close(ok));
const root='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:'inherit'});
let browser;const report={kind:'paired v16 fallback and v17 thin-instance live rig, same software WebGL and exact formation fixture',viewport:[1440,900],cases:[],pageErrors:[],warnings:[]};
try{
 let ready=false;for(let i=0;i<80;i++){try{if((await fetch(root)).ok){ready=true;break}}catch{}await delay(200)}assert.ok(ready);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
 for(const batched of process.env.RIG_BATCH_ONLY==='1'?[true]:[false,true]){
  const page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(45000);
  page.on('pageerror',e=>report.pageErrors.push(e.message));page.on('console',m=>{if(m.type()==='warning'&&m.text().includes('Spear rig')){report.warnings.push(m.text());console.log('WARNING',m.text())}});
  await page.goto(root+'/tests/battle-visual.html?spearRig=1&spearBatch='+(batched?1:0),{waitUntil:'networkidle'});
  await page.waitForFunction(()=>!!window.__battleModules);
  await page.evaluate(()=>{
   document.body.style.margin='0';document.body.style.background='#192421';document.querySelector('#battle-canvas').parentElement.style.cssText='width:1440px;height:850px;position:relative';
   const r=new window.__battleModules.BabylonSceneRenderer(document.querySelector('#battle-canvas'),id=>window.__selected=id);
   window.__rigTest={r,snapshot:null,drawCount:0};r.setMode('hybrid-2.5d');
   const e=r.engine,old=e._reportDrawCall;if(typeof old==='function')e._reportDrawCall=function(n=1){window.__rigTest.drawCount+=n;return old.call(this,n)};
  });
  const state=()=>page.evaluate(()=>{
   const r=window.__rigTest.r,s=JSON.parse(document.querySelector('#battle-canvas').dataset.spearRigStats||'{}'),all=[...r.motion.values()];
   const slots=[...r.spearRig.slots.values()].filter(x=>x.template.isEnabled());
   const meshes=all.filter(m=>m.entity.kind==='soldier'&&m.entity.side===0);
   const ids=slots.flatMap(x=>x.template.metadata?.spearRigEntityIds??[]);
   const used=s.batched?slots.map(x=>x.template):meshes.map(m=>m.meshes[0]);
   return {stats:s,entities:all.length,actors:meshes.length,proxyVisible:meshes.filter(m=>m.meshes[0].isVisible).length,instances:slots.reduce((a,x)=>a+x.template.thinInstanceCount,0),idsUnique:new Set(ids).size,vertices:used[0]?.getTotalVertices(),indices:used[0]?.getTotalIndices(),submeshIndices:used[0]?.subMeshes.reduce((a,x)=>a+x.indexCount,0),geometryCount:new Set(used.map(m=>m.geometry?.id)).size,atlasBound:!s.batched||used.every(m=>m.material?.diffuseTexture===r.spearRig.atlas&&m.material?.emissiveTexture===r.spearRig.atlas)};
  });
  const measure=()=>page.evaluate(async()=>{
   const h=window.__rigTest,r=h.r,times=[],calls=[];let start=performance.now(),last=start,draw=h.drawCount;
   const observer=r.scene.onAfterRenderObservable.add(()=>{const now=performance.now();times.push(now-last);last=now;calls.push(h.drawCount-draw);draw=h.drawCount});
   await new Promise(ok=>setTimeout(ok,2500));r.scene.onAfterRenderObservable.remove(observer);
   const elapsed=performance.now()-start,sorted=times.slice().sort((a,b)=>a-b);
   return {elapsed,frames:times.length,fps:times.length*1000/elapsed,medianMs:sorted[Math.floor(sorted.length/2)]??null,p95Ms:sorted[Math.min(sorted.length-1,Math.floor(sorted.length*.95))]??null,drawCalls: calls.slice(1).length?calls.slice(1).sort((a,b)=>a-b)[Math.floor((calls.length-1)/2)]:calls[0]??null};
  });
  const setAction=async (action,locomotion='walk')=>{
   await page.evaluate(({action,locomotion})=>{
    const h=window.__rigTest,r=h.r,scene=r.scene;
    h.snapshot={...h.snapshot,revision:h.snapshot.revision+1,entities:h.snapshot.entities.map(e=>e.kind==='soldier'&&e.side===0?{...e,action,locomotion,x:e.x+(action==='move'?.56:0)}:e)};
    r.setSnapshot(h.snapshot);if(scene!==r.scene)throw Error('scene replaced');
   },{action,locomotion});
   await page.waitForFunction(({action,locomotion})=>{const r=window.__rigTest.r,a=r.spearRig?.states.get('s0-0');return a?.action===(action==='move'?locomotion:action==='pain'?'hit':action==='dead'?'down':action)}, {action,locomotion});
  };
  for(const n of [30,200]){
   const entities=[];
   for(const side of [0,1]){
    entities.push({id:'g'+side,kind:'general',name:side?'敌将':'赵云',x:side?19:-19,z:0,side,visible:true,action:'idle',troopClass:0});
    formationCells(n===30?4:1,side,n).forEach((u,i)=>entities.push({id:'s'+side+'-'+i,kind:'soldier',name:side?'敌兵':'长枪兵',side,forceMask:side?1:2,troopClass:1,action:'idle',visible:true,facing:side?-1:1,x:(u.x-35)*.56,z:(6.5-u.y)*1.35}));
   }
   await page.evaluate(({entities,n})=>{const h=window.__rigTest;h.snapshot={worldId:'rig-benchmark',revision:0,scene:'battle',sceneId:'rig/'+n,terrain:'field',routes:[],effects:[],entities};h.r.setSnapshot(h.snapshot)}, {entities,n});
   await page.waitForFunction(({n,batched})=>{const c=document.querySelector('#battle-canvas'),s=JSON.parse(c.dataset.spearRigStats||'{}');return c.dataset.ready==='true'&&s.actors===n&&s.batched===batched&&(!batched||s.drawBatches>0)}, {n,batched});
   const initial=await state();assert.equal(initial.entities,n*2+2);assert.equal(initial.actors,n);assert.ok(initial.geometryCount<=4&&initial.vertices>4);assert.equal(initial.submeshIndices,initial.indices);
   if(batched){assert.equal(initial.instances,n);assert.equal(initial.idsUnique,n);assert.equal(initial.proxyVisible,0);assert.equal(initial.stats.lod,2)}else assert.equal(initial.proxyVisible,n);
   const motion=await page.evaluate(async batched=>{
    const r=window.__rigTest.r,get=()=>batched?[...r.spearRig.slots.values()].find(s=>s.template.isEnabled()).template:r.motion.get('s0-0').meshes[0],m=get(),a=m.getVerticesData('position').slice();
    return await new Promise((resolve,reject)=>{const observer=r.scene.onAfterRenderObservable.add(()=>{const b=m.getVerticesData('position');if(b&&b.length===a.length&&a.some((x,i)=>Math.abs(x-b[i])>1e-6)){clearTimeout(timer);r.scene.onAfterRenderObservable.remove(observer);resolve(true)}});const timer=setTimeout(()=>{r.scene.onAfterRenderObservable.remove(observer);reject(Error('No animated mesh change'))},20000)});
   },batched);assert.ok(motion);
   const idle=await measure();assert.ok(idle.frames>0);await page.screenshot({path:path.join(out,(batched?'batch':'fallback')+'-'+n+'-idle.jpg'),type:'jpeg',quality:90});
   await setAction('move','walk');const walk=await measure();assert.ok(walk.frames>0);const walkState=await state();
   if(batched){assert.equal(walkState.instances,n);assert.ok(walkState.stats.drawBatches<=8)}
   const item={n,batched,initial,idle,walk,walkState,other:[]};report.cases.push(item);console.log('CASE',JSON.stringify(item));
   if(batched){
    for(const [action,loco] of [['move','run'],['attack','walk'],['pain','walk'],['dead','walk']]){
      await setAction(action,loco);
      const measured=await measure(),s=await state();assert.ok(measured.frames>0);assert.equal(s.instances,n);assert.equal(s.idsUnique,n);assert.ok(s.atlasBound,'all active batches must share the actual live atlas');
      item.other.push({action,loco,measured,state:s});console.log('ACTION',n,action,loco,JSON.stringify({measured,instances:s.instances,batches:s.stats.drawBatches}));
      if(action==='dead'||action==='pain'||loco==='run')await page.screenshot({path:path.join(out,'batch-'+n+'-'+action+'-'+loco+'.jpg'),type:'jpeg',quality:90});
    }
    if(n===30){
     await setAction('idle');
     await page.evaluate(()=>{const r=window.__rigTest.r;r.zoom(3.0);const a=r.motion.get('s0-10');r.camera.setTarget(new r.camera.target.constructor(a.x,0,a.z))});
     await page.waitForFunction(()=>JSON.parse(document.querySelector('#battle-canvas').dataset.spearRigStats||'{}').lod===1);
     item.close=await state();assert.ok(item.close.vertices>initial.vertices);await page.screenshot({path:path.join(out,'batch-30-close.jpg'),type:'jpeg',quality:92});
     const pick=await page.evaluate(()=>{
      const r=window.__rigTest.r,scene=r.scene,cam=r.camera,eng=r.engine,V=cam.target.constructor;
      const candidates=[...r.spearRig.slots.values()].filter(s=>s.template.isEnabled());
      for(const s of candidates){
       const m=s.template,ids=m.metadata.spearRigEntityIds,idx=m.getIndices(),p=m.getVerticesData('position');
       const matrices=m.thinInstanceGetWorldMatrices();
       for(let k=0;k<Math.min(ids.length,3);k++)for(let i=0;i<idx.length;i+=21){
        const a=idx[i]*3,b=idx[i+1]*3,c=idx[i+2]*3;
        const local=new V((p[a]+p[b]+p[c])/3,(p[a+1]+p[b+1]+p[c+1])/3,0);
        const world=V.TransformCoordinates(local,matrices[k]);
        const screen=V.Project(world,r.identityMatrix,scene.getTransformMatrix(),cam.viewport.toGlobal(eng.getRenderWidth(),eng.getRenderHeight()));
        if(screen.x<0||screen.y<0||screen.x>=eng.getRenderWidth()||screen.y>=eng.getRenderHeight())continue;
        const q=scene.pick(screen.x,screen.y,x=>x===m);
        const id=r.pickedEntity(q);if(q?.hit&&id===ids[k])return {id,instance:q.thinInstanceIndex,verified:true};
       }
      }return {verified:false};
     });assert.ok(pick.verified);item.pick=pick;console.log('PICK',JSON.stringify(pick));
     await page.evaluate(()=>window.__rigTest.r.resetView());
     await page.evaluate(()=>window.__rigTest.r.setMode('classic-2d'));await page.waitForFunction(()=>{const c=document.querySelector('#battle-canvas'),s=JSON.parse(c.dataset.spearRigStats||'{}');return c.dataset.ready==='true'&&c.dataset.mode==='classic-2d'&&s.actors===30&&s.batched});
     item.classic=await state();assert.equal(item.classic.instances,30);await page.screenshot({path:path.join(out,'batch-30-classic.jpg'),type:'jpeg',quality:90});
     await page.evaluate(()=>window.__rigTest.r.setMode('hybrid-2.5d'));await page.waitForFunction(()=>{const c=document.querySelector('#battle-canvas'),s=JSON.parse(c.dataset.spearRigStats||'{}');return c.dataset.mode==='hybrid-2.5d'&&s.actors===30&&s.batched});
    }
    await page.evaluate(()=>{const h=window.__rigTest;h.snapshot={...h.snapshot,revision:h.snapshot.revision+1,entities:h.snapshot.entities.map(e=>e.kind==='soldier'&&e.side===0?{...e,visible:false}:e)};h.r.setSnapshot(h.snapshot)});
    await page.waitForFunction(()=>{const s=JSON.parse(document.querySelector('#battle-canvas').dataset.spearRigStats||'{}');return s.actors===0&&s.drawBatches===0});
    assert.equal((await state()).instances,0);item.hidden=true;
   }
  }
  await page.evaluate(()=>window.__rigTest.r.dispose());await page.close();
 }
 assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.warnings,[]);report.pass=true;
 await fs.writeFile(path.join(out,'batch-report.json'),JSON.stringify(report,null,2)+'\n');console.log('BATCH CHECK PASS');
}finally{await browser?.close();server.kill()}
