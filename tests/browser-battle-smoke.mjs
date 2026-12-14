import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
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
 await page.waitForFunction(()=>!!window.__battleModules);
 await page.evaluate(async()=>{
  const {BabylonSceneRenderer}=window.__battleModules;
  const canvas=document.querySelector('#battle-canvas');
  const renderer=new BabylonSceneRenderer(canvas,()=>{});
  const entities=[];
  for(const side of [0,1]){
   entities.push({id:'g'+side,kind:'general',name:'General '+side,x:side===0?-18:18,z:0,side,action:'idle',visible:true,troopClass:0});
   for(let i=0;i<200;i++)entities.push({id:'s'+side+'-'+i,kind:'soldier',name:'Soldier '+i,x:(side===0?-1:1)*(10+(i%15)*.56),z:(Math.floor(i/15)-6.5)*1.35,side,action:'idle',visible:true,troopClass:i<100?1:2,forceMask:side===0?2:2048,facing:side===0?1:-1});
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
  const e={id:'summoned-1',kind:'soldier',name:'Summoned',x:-12,z:0,side:0,action:'idle',visible:true,troopClass:1,forceMask:2};
  h.snapshot={...h.snapshot,entities:[...h.snapshot.entities,e],effects:[{id:'cast-1',kind:'heal',side:0,x:-15,z:0},{id:'trap-1',kind:'trap',side:0,x:-4,z:0},{id:'sweep-1',kind:'sweep',side:1,x:2,z:2},{id:'area-1',kind:'area',side:1,x:12,z:0},{id:'strike-1',kind:'strike',side:0,x:16,z:0},{id:'volley-1',kind:'volley',side:0,x:-3,z:0},{id:'burst-1',kind:'burst',side:1,x:8,z:0},{id:'combo-1',kind:'combo',side:0,x:10,z:2},{id:'orbit-1',kind:'orbit',side:0,x:5,z:2},{id:'charge-1',kind:'charge',side:1,x:2,z:0},{id:'hazard-1',kind:'hazard',side:1,x:12,z:2},{id:'duel-1',kind:'duel',side:0,x:15,z:0}]};
  r.setSnapshot(h.snapshot);
  const count=r.motion.size,fx=r.effectMeshes.size,sameScene=r.scene===previous;
  h.snapshot={...h.snapshot,effects:[]};r.setSnapshot(h.snapshot);
  return {count,fx,sameScene,remaining:r.effectMeshes.size};
 });
 assert.deepEqual(added,{count:403,fx:12,sameScene:true,remaining:0});
 const gallery=await page.evaluate(async()=>{
  const {TROOP_ART,SKILL_ART,poseFor,officerArt,paintCharacter,paintSkill,paintPortrait}=window.__battleModules;
  const canvas=document.createElement('canvas');canvas.width=canvas.height=256;const ctx=canvas.getContext('2d');
  const troops=new Set(),effects=new Set(),poses=new Set(),portraits=new Set();
  const entities=TROOP_ART.map((p,i)=>({id:'troop-'+i,kind:'soldier',name:p.label,x:(i-6)*2.8,z:0,side:0,forceMask:p.mask,action:'idle',troopClass:1,visible:true,facing:1}));
  for(const e of entities){paintCharacter(ctx,e);troops.add(canvas.toDataURL())}
  for(const p of SKILL_ART){paintSkill(ctx,p);effects.add(canvas.toDataURL())}
  for(const action of ['idle','move','attack','pain','dead']){paintCharacter(ctx,{...entities[1],action},poseFor(action,action==='attack'?1:0,1));poses.add(canvas.toDataURL())}
  for(const i of [1,2,3,4,5,6,7,8]){paintPortrait(ctx,officerArt('officer-'+i,90,55),'#568b75',256,256);portraits.add(canvas.toDataURL())}
  const h=window.__battleVisual,r=h.renderer;
  h.snapshot={...h.snapshot,sceneId:'visual-gallery',revision:0,entities,effects:[]};r.setSnapshot(h.snapshot);
  return {troops:troops.size,effects:effects.size,poses:poses.size,portraits:portraits.size};
 });
 assert.equal(gallery.troops,13);assert.equal(gallery.effects,44);assert.equal(gallery.poses,5);assert.ok(gallery.portraits>=4);
 for(const mode of ['classic-2d','hybrid-2.5d','full-3d']){
  await page.evaluate(mode=>window.__battleVisual.renderer.setMode(mode),mode);
  await page.waitForFunction(mode=>{const c=document.querySelector('#battle-canvas');return c?.dataset.ready==='true'&&c.dataset.mode===mode},mode);
  const rendered=await page.evaluate(()=>{
   const r=window.__battleVisual.renderer;
   const all=[...r.motion.values()];
   return {count:all.length,keys:new Set(all.map(m=>m.frameKey.split(':').slice(0,4).join(':'))).size,distinctGeometry:r.mode==='full-3d'?new Set(all.map(m=>m.meshes[0].geometry?.id)).size:13,colors:r.mode!=='full-3d'||all.every(m=>!!m.meshes[0].getVerticesData('color'))};
  });
  assert.deepEqual(rendered,{count:13,keys:13,distinctGeometry:13,colors:true});
  // Check actual rendered pixels, not just mesh counts: reject washed-out or black ground.
  const shot=await page.locator('#battle-canvas').screenshot({type:'png'});
  const ground=await page.evaluate(async data=>{
   const image=new Image();image.src='data:image/png;base64,'+data;await image.decode();
   const c=document.createElement('canvas');c.width=image.width;c.height=image.height;
   const ctx=c.getContext('2d');ctx.drawImage(image,0,0);
   const x=Math.floor(c.width*.2),y=Math.floor(c.height*.2),w=Math.floor(c.width*.6),h=Math.floor(c.height*.6);
   const pixels=ctx.getImageData(x,y,w,h).data;let black=0,white=0;const colors=new Set();
   for(let i=0;i<pixels.length;i+=4){const r=pixels[i],g=pixels[i+1],b=pixels[i+2];black+=Number(Math.max(r,g,b)<8);white+=Number(Math.min(r,g,b)>235);if(i%64===0)colors.add((r<<16)|(g<<8)|b)}
   return {black:black/(pixels.length/4),white:white/(pixels.length/4),colors:colors.size};
  },shot.toString('base64'));
  assert.ok(ground.black<.1&&ground.white<.1&&ground.colors>30,mode+' terrain exposure '+JSON.stringify(ground));

  if(process.env.M8_SCREENSHOT_DIR){await fs.mkdir(process.env.M8_SCREENSHOT_DIR,{recursive:true});await page.screenshot({path:process.env.M8_SCREENSHOT_DIR+'/troops-'+mode+'.jpg',type:'jpeg',quality:75})}
 }
 await page.evaluate(()=>{
  const h=window.__battleVisual;h.snapshot={...h.snapshot,effects:Array.from({length:44},(_,i)=>({id:'family-'+(i+1),kind:'area',family:i+1,x:(i%11-5)*3.3,z:(Math.floor(i/11)-1.5)*5,side:0}))};h.renderer.setSnapshot(h.snapshot)
 });
 await page.waitForFunction(()=>window.__battleVisual.renderer.effectMeshes.size===44);
 assert.equal(await page.evaluate(()=>new Set([...window.__battleVisual.renderer.effectMeshes.values()].map(m=>m.metadata.visualFamily)).size),44);
 await page.evaluate(()=>{const h=window.__battleVisual;h.snapshot={...h.snapshot,effects:[]};h.renderer.setSnapshot(h.snapshot)});
 assert.equal(await page.evaluate(()=>window.__battleVisual.renderer.effectMeshes.size),0);
 await page.evaluate(()=>window.__battleVisual.renderer.dispose());assert.deepEqual(errors,[]);
 console.log('Battle renderer smoke PASS: 402 synthetic presentation entities, three modes, mesh interpolation, corpse visibility, stable scene, 13 distinct troop designs, 44 skill textures and five poses');
}finally{await browser?.close();server.kill()}
