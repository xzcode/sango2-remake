import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import {formationCells} from '../src/domain/battle.ts';
const out=process.env.RIG_REPORT_DIR;
if(!out)throw Error('Set RIG_REPORT_DIR to a private report directory');
await fs.mkdir(out,{recursive:true});
const probe=createServer();await new Promise((ok,fail)=>{probe.once('error',fail);probe.listen(0,'127.0.0.1',ok)});
const port=String(probe.address().port);await new Promise(ok=>probe.close(ok));
const url='http://127.0.0.1:'+port+'/tests/battle-visual.html?spearRig=1&spearBatch=0';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',port,'--strictPort'],{stdio:'inherit'});
let browser;const report={kind:'actual Babylon renderer, synthetic exact formations, opt-in private v15 skeletal art',environment:'Chromium 1260, SwiftShader software WebGL',cases:[],errors:[],warnings:[]};
try{
 let ready=false;for(let i=0;i<100;i++){if(server.exitCode!==null)throw Error('Vite exited');try{if((await fetch(url)).ok){ready=true;break}}catch{}await delay(200)}assert.ok(ready);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
 const page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(30000);page.on('pageerror',e=>report.errors.push(e.message));page.on('console',m=>{if(m.type()==='warning'&&m.text().includes('Spear rig')){report.warnings.push(m.text());console.log('WARNING',m.text())}});
 await page.goto(url,{waitUntil:'networkidle'});await page.waitForFunction(()=>!!window.__battleModules);
 await page.evaluate(()=>{document.body.style.margin='0';document.body.style.background='#192421';document.querySelector('#battle-canvas').parentElement.style.cssText='width:1440px;height:850px;position:relative';const r=new window.__battleModules.BabylonSceneRenderer(document.querySelector('#battle-canvas'),()=>{});window.__rigTest={r,snapshot:null};r.setMode('hybrid-2.5d');});
 for(const n of [30,200]){
  const entities=[];
  for(const side of [0,1]){
   entities.push({id:'g'+side,kind:'general',name:side?'敌将':'赵云',x:side?19:-19,z:0,side,visible:true,action:'idle',troopClass:0});
   formationCells(n===30?4:1,side,n).forEach((u,i)=>entities.push({id:'s'+side+'-'+i,kind:'soldier',name:side?'敌兵':'长枪兵',side,forceMask:side?1:2,troopClass:1,action:'idle',visible:true,facing:side?-1:1,x:(u.x-35)*.56,z:(6.5-u.y)*1.35}));
  }
  await page.evaluate(({entities,n})=>{const h=window.__rigTest;h.snapshot={worldId:'spear-rig-test',revision:0,scene:'battle',sceneId:'rig/'+n,terrain:'field',routes:[],effects:[],entities};h.r.setSnapshot(h.snapshot)}, {entities,n});
  await page.waitForFunction(n=>{const c=document.querySelector('#battle-canvas'),stats=JSON.parse(c.dataset.spearRigStats||'{}');return c.dataset.ready==='true'&&stats.actors===n},n);
  const initial=await page.evaluate(()=>{const r=window.__rigTest.r,arr=[...r.motion.values()],rig=arr.filter(m=>m.meshes[0].material?.name==='spear-v15-skeletal');return {entities:arr.length,rigActors:rig.length,geometries:new Set(rig.map(m=>m.meshes[0].geometry.id)).size,vertices:rig[0].meshes[0].getTotalVertices(),indices:rig[0].meshes[0].getTotalIndices(),submeshIndices:rig[0].meshes[0].subMeshes.reduce((n,s)=>n+s.indexCount,0),atlas:rig[0].meshes[0].material.diffuseTexture.name}});
  assert.equal(initial.entities,n*2+2);assert.equal(initial.rigActors,n);assert.ok(initial.geometries<=4&&initial.vertices>4);assert.equal(initial.submeshIndices,initial.indices);
  const sample=await page.evaluate(async()=>{const r=window.__rigTest.r;const m=r.motion.get('s0-0').meshes[0];const a=m.getVerticesData('position').slice();return await new Promise((resolve,reject)=>{let observed=0;const observer=r.scene.onAfterRenderObservable.add(()=>{observed++;const b=m.getVerticesData('position');if(b.length!==a.length||a.some((x,i)=>Math.abs(x-b[i])>1e-6)){clearTimeout(timer);r.scene.onAfterRenderObservable.remove(observer);resolve({changed:true,sameSize:a.length===b.length,observed})}});const timer=setTimeout(()=>{r.scene.onAfterRenderObservable.remove(observer);reject(Error('No animated geometry change after '+observed+' rendered frames'))},15000)})});
  assert.ok(sample.changed&&sample.sameSize);
  await page.screenshot({path:path.join(out,'battle-'+n+'-idle.jpg'),type:'jpeg',quality:88});
  if(n===30){
    await page.evaluate(()=>{const r=window.__rigTest.r;r.zoom(2.8);const a=r.motion.get('s0-10');r.camera.setTarget(new r.camera.target.constructor(a.x,0,a.z))});
    await delay(250);await page.screenshot({path:path.join(out,'battle-30-close.jpg'),type:'jpeg',quality:92});await page.evaluate(()=>window.__rigTest.r.resetView());
  }
  const caseResult={n,...initial,sample,actions:[]};report.cases.push(caseResult);console.log('CASE',JSON.stringify(initial));
  for(const [action,locomotion,ms] of [['move','walk',950],['move','run',950],['attack','walk',350],['pain','walk',300],['dead','walk',750]]){
    await page.evaluate(({action,locomotion})=>{const h=window.__rigTest;const old=h.r.scene;h.snapshot={...h.snapshot,revision:h.snapshot.revision+1,entities:h.snapshot.entities.map(e=>e.kind==='soldier'&&e.side===0?{...e,action,locomotion,x:e.x+(action==='move'?.56:0)}:e)};h.r.setSnapshot(h.snapshot);if(h.r.scene!==old)throw Error('scene rebuilt')},{action,locomotion});
    const measured=await page.evaluate(async ms=>{const r=window.__rigTest.r,start=performance.now(),times=[];let last=start;const ob=r.scene.onAfterRenderObservable.add(()=>{const now=performance.now();times.push(now-last);last=now});await new Promise(ok=>setTimeout(ok,Math.max(2000,ms)));r.scene.onAfterRenderObservable.remove(ob);const sorted=times.slice().sort((a,b)=>a-b);const stat=JSON.parse(document.querySelector('#battle-canvas').dataset.spearRigStats||'{}');const arr=[...r.motion.values()].filter(m=>m.entity.kind==='soldier'&&m.entity.side===0);return {elapsed:performance.now()-start,frames:times.length,medianMs:sorted[Math.floor(sorted.length*.5)]??null,p95Ms:sorted[Math.min(sorted.length-1,Math.floor(sorted.length*.95))]??null,stats:stat,rigCount:arr.filter(m=>m.meshes[0].material?.name==='spear-v15-skeletal').length,geometries:new Set(arr.map(m=>m.meshes[0].geometry.id)).size}},ms);
    assert.equal(measured.rigCount,n);assert.equal(measured.stats.status,'ready');assert.ok(measured.frames>=1,'No actual rendered frame in observation window');
    caseResult.actions.push({action,locomotion,...measured});console.log('ACTION',n,action,locomotion,JSON.stringify(measured));
    if(action==='dead'||(n===200&&action==='move'&&locomotion==='run'))await page.screenshot({path:path.join(out,'battle-'+n+'-'+action+'-'+locomotion+'.jpg'),type:'jpeg',quality:88});
  }
  await page.evaluate(()=>{const h=window.__rigTest;h.snapshot={...h.snapshot,revision:h.snapshot.revision+1,entities:h.snapshot.entities.map(e=>e.kind==='soldier'&&e.side===0?{...e,visible:false}:e)};h.r.setSnapshot(h.snapshot)});
  await page.waitForFunction(()=>JSON.parse(document.querySelector('#battle-canvas').dataset.spearRigStats||'{}').actors===0);
  assert.equal(await page.evaluate(()=>[...window.__rigTest.r.motion.values()].filter(m=>m.entity.kind==='soldier'&&m.entity.side===0&&m.meshes[0].isEnabled()).length),0);
 }
 await page.evaluate(()=>window.__rigTest.r.dispose());
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.warnings,[]);
 report.pass=true;await fs.writeFile(path.join(out,'renderer-report.json'),JSON.stringify(report,null,2)+'\n');
 console.log('Rig preview PASS');
}finally{await browser?.close();server.kill()}
