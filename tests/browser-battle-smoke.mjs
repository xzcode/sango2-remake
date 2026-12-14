import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
const probe=createServer();await new Promise((ok,fail)=>{probe.once('error',fail);probe.listen(0,'127.0.0.1',ok)});
const port=String(probe.address().port);await new Promise(ok=>probe.close(ok));
const url='http://127.0.0.1:'+port+'/tests/battle-visual.html';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',port,'--strictPort'],{stdio:'inherit'});
let browser;
try{
 let ready=false;for(let i=0;i<100;i++){if(server.exitCode!==null)throw Error('dev server exited');try{if((await fetch(url)).ok){ready=true;break}}catch{}await delay(250)}assert.ok(ready);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
 const page=await browser.newPage({viewport:{width:1200,height:700}});page.setDefaultTimeout(90000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url,{waitUntil:'networkidle'});
 await page.evaluate(async()=>{
  const {BabylonSceneRenderer}=await import('/src/render/babylon.ts');
  const canvas=document.querySelector('#battle-canvas');
  const renderer=new BabylonSceneRenderer(canvas,()=>{});
  const entities=[];
  for(const side of [0,1]){
   entities.push({id:'g'+side,kind:'general',name:'General '+side,x:side===0?-18:18,z:0,side,action:'idle',visible:true,troopClass:0});
   for(let i=0;i<200;i++)entities.push({id:'s'+side+'-'+i,kind:'soldier',name:'Soldier '+i,x:(side===0?-1:1)*(10+(i%15)*.56),z:(Math.floor(i/15)-6.5)*1.35,side,action:'idle',visible:true,troopClass:i<100?1:2});
  }
  const snapshot={worldId:'visual-check',revision:0,scene:'battle',sceneId:'visual-check/battle/1',terrain:'field',routes:[],entities};
  window.__battleVisual={renderer,snapshot,previous:null};
  renderer.setSnapshot(snapshot);
 });
 for(const mode of ['classic-2d','hybrid-2.5d','full-3d']){
  await page.evaluate(mode=>window.__battleVisual.renderer.setMode(mode),mode);
  await page.waitForFunction(mode=>{const c=document.querySelector('#battle-canvas');return c?.dataset.ready==='true'&&c.dataset.mode===mode&&c.dataset.scene==='battle'},mode);
  const state=await page.evaluate(()=>{
   const h=window.__battleVisual,r=h.renderer;
   const before=r.motion.get('s0-1');
   h.previous=r.scene;
   const next={...h.snapshot,revision:h.snapshot.revision+1,entities:h.snapshot.entities.map(e=>e.id==='s0-1'?{...e,x:e.x+1.12,action:'move'}:e.id==='s0-2'?{...e,action:'dead',visible:false}:e)};
   r.setSnapshot(next);h.snapshot=next;
   return {count:r.motion.size,sameScene:h.previous===r.scene,hidden:r.motion.get('s0-2').meshes.every(m=>!m.isEnabled()),target:before.tx};
  });
  assert.equal(state.count,402);assert.equal(state.sameScene,true);assert.equal(state.hidden,true);
  await page.waitForFunction(target=>{const m=window.__battleVisual.renderer.motion.get('s0-1');return Math.abs(m.x-target)<.01},state.target);
  await page.evaluate(()=>{const h=window.__battleVisual;h.snapshot={...h.snapshot,revision:h.snapshot.revision+1,entities:h.snapshot.entities.map(e=>({...e,action:'idle',visible:true}))};h.renderer.setSnapshot(h.snapshot)});
 }
 const added=await page.evaluate(()=>{
  const h=window.__battleVisual,r=h.renderer,previous=r.scene;
  const e={id:'summoned-1',kind:'soldier',name:'Summoned',x:-12,z:0,side:0,action:'idle',visible:true,troopClass:1};
  h.snapshot={...h.snapshot,entities:[...h.snapshot.entities,e],effects:[{id:'cast-1',kind:'heal',side:0,x:-15,z:0},{id:'trap-1',kind:'trap',side:0,x:-4,z:0},{id:'sweep-1',kind:'sweep',side:1,x:2,z:2},{id:'area-1',kind:'area',side:1,x:12,z:0},{id:'strike-1',kind:'strike',side:0,x:16,z:0},{id:'volley-1',kind:'volley',side:0,x:-3,z:0},{id:'burst-1',kind:'burst',side:1,x:8,z:0},{id:'combo-1',kind:'combo',side:0,x:10,z:2},{id:'orbit-1',kind:'orbit',side:0,x:5,z:2},{id:'charge-1',kind:'charge',side:1,x:2,z:0},{id:'hazard-1',kind:'hazard',side:1,x:12,z:2},{id:'duel-1',kind:'duel',side:0,x:15,z:0}]};
  r.setSnapshot(h.snapshot);
  const count=r.motion.size,fx=r.effectMeshes.size,sameScene=r.scene===previous;
  h.snapshot={...h.snapshot,effects:[]};r.setSnapshot(h.snapshot);
  return {count,fx,sameScene,remaining:r.effectMeshes.size};
 });
 assert.deepEqual(added,{count:403,fx:12,sameScene:true,remaining:0});
 await page.evaluate(()=>window.__battleVisual.renderer.dispose());assert.deepEqual(errors,[]);
 console.log('Battle renderer smoke PASS: 402 synthetic presentation entities, three modes, mesh interpolation, corpse visibility and stable scene');
}finally{await browser?.close();server.kill()}
