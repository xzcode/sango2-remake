import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import {fixtureGLB} from './fixtures/modelFixture.mjs';
const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'sango2-model-pack-'));
const manifest={format:'sango2-model-pack',version:1,name:'Original skeletal fixture',assets:[
 {key:'model.troop.2',file:'rig.glb',height:.8,clips:{idle:'idle',move:'walk',attack:'attack',pain:'pain',dead:'dead'}},
 {key:'model.general.fixture',file:'rig.glb',height:1.5,clips:{idle:'idle',move:'walk',attack:'attack',pain:'pain',dead:'dead'}},
 {key:'model.map.city',file:'city.glb',height:1.3}
]};
await fs.writeFile(path.join(tmp,'rig.glb'),fixtureGLB());
await fs.writeFile(path.join(tmp,'city.glb'),fixtureGLB(false));
await fs.writeFile(path.join(tmp,'sango2-model-pack.json'),JSON.stringify(manifest));
const probe=createServer();await new Promise((ok,fail)=>{probe.once('error',fail);probe.listen(0,'127.0.0.1',ok)});
const port=String(probe.address().port);await new Promise(ok=>probe.close(ok));
const base='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',port,'--strictPort'],{stdio:'inherit'});
let browser;
try{
 let ready=false;for(let i=0;i<100;i++){if(server.exitCode!==null)throw Error('dev server exited');try{if((await fetch(base)).ok){ready=true;break}}catch{}await delay(250)}assert.ok(ready);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
 const page=await browser.newPage({viewport:{width:1280,height:900}});page.setDefaultTimeout(60000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')console.log('BROWSER:',m.text().slice(0,400))});
 // Static module harness exercises actual renderer objects and animation groups.
 await page.goto(base+'/tests/model-visual.html',{waitUntil:'networkidle'});
 await page.waitForFunction(()=>!!window.__modelModules);
 const files=[{path:'sango2-model-pack.json',bytes:Array.from(Buffer.from(JSON.stringify(manifest)))},{path:'rig.glb',bytes:Array.from(fixtureGLB())},{path:'city.glb',bytes:Array.from(fixtureGLB(false))}];
 const imported=await page.evaluate(async files=>{
  const {BabylonSceneRenderer,loadModelPack}=window.__modelModules;
  const canvas=document.querySelector('#model-canvas'),r=new BabylonSceneRenderer(canvas,()=>{});
  const entries=files.map(f=>({path:f.path,blob:new Blob([Uint8Array.from(f.bytes)])}));
  window.__modelCheck={r,entries};
  const info=await loadModelPack(entries,resource=>r.validateModel(resource));
  const make=(id,i)=>({id,kind:'soldier',name:id,side:i%2,x:i%10-5,z:Math.floor(i/10)-3,forceMask:2,troopClass:1,action:'idle',visible:true,facing:i%2?-1:1});
  const general={id:'g',kind:'general',name:'G',side:0,x:-8,z:0,officer:window.__modelModules.officerArt('fixture',90,50),action:'idle',visible:true,facing:1};
  const snapshot={worldId:'model-test',scene:'battle',sceneId:'model-battle',terrain:'field',revision:0,routes:[],entities:[general,make('a',0),make('b',1)]};
  window.__modelCheck.snapshot=snapshot;window.__modelCheck.make=make;window.__modelCheck.general=general;
  r.setMode('full-3d');r.setSnapshot(snapshot);return info;
 },files);
 assert.deepEqual(imported,{name:manifest.name,count:3});
 await page.waitForFunction(()=>window.__modelCheck.r.externalActors.size===3);
 const first=await page.evaluate(()=>{
  const {r}=window.__modelCheck,a=r.externalActors.get('a'),b=r.externalActors.get('b'),g=r.externalActors.get('g');
  return {count:r.externalActors.size,independent:a.entries.skeletons[0]!==b.entries.skeletons[0],bones:a.entries.skeletons[0].bones.length,clips:a.clips.size,idle:a.clips.get('idle').isPlaying,otherIdle:b.clips.get('idle').isPlaying,general:g.key,hidden:r.motion.get('a').meshes.every(m=>!m.isEnabled()),picks:a.root.getChildMeshes().some(m=>m.metadata?.entityId==='a')};
 });
 assert.deepEqual(first,{count:3,independent:true,bones:2,clips:5,idle:true,otherIdle:true,general:'model.general.fixture',hidden:true,picks:true});
 // Bone target is genuinely animated, not a static model with a named clip.
 const before=await page.evaluate(()=>{const a=window.__modelCheck.r.externalActors.get('a');return a.clips.get('idle').targetedAnimations[0].target.rotationQuaternion.asArray()});
 await delay(220);
 const after=await page.evaluate(()=>{const a=window.__modelCheck.r.externalActors.get('a');return a.clips.get('idle').targetedAnimations[0].target.rotationQuaternion.asArray()});
 assert.notDeepEqual(after,before);
 await page.evaluate(()=>{const h=window.__modelCheck;h.snapshot={...h.snapshot,revision:1,entities:h.snapshot.entities.map(e=>e.id==='a'?{...e,action:'move',x:e.x+3}:e)};h.r.setSnapshot(h.snapshot)});
 await page.waitForFunction(()=>{const r=window.__modelCheck.r,a=r.externalActors.get('a');return a.clips.get('move').isPlaying&&Math.abs(a.root.position.x-r.motion.get('a').tx)<.05});
 assert.ok(await page.evaluate(()=>window.__modelCheck.r.externalActors.get('b').clips.get('idle').isPlaying));
 for(const action of ['attack','pain','dead']){
  await page.evaluate(action=>{const h=window.__modelCheck;h.snapshot={...h.snapshot,revision:h.snapshot.revision+1,entities:h.snapshot.entities.map(e=>e.id==='a'?{...e,action}:e)};h.r.setSnapshot(h.snapshot)},action);
  await page.waitForFunction(action=>{const a=window.__modelCheck.r.externalActors.get('a');return a.action===action&&a.clips.get(action).isStarted},action);
 }
 await page.evaluate(()=>{const h=window.__modelCheck;h.snapshot={...h.snapshot,revision:5,entities:h.snapshot.entities.filter(e=>e.kind!=='soldier')};h.r.setSnapshot(h.snapshot)});
 assert.equal(await page.evaluate(()=>window.__modelCheck.r.externalActors.has('a')),false);
 await page.evaluate(()=>{const h=window.__modelCheck;h.snapshot={...h.snapshot,revision:6,entities:[h.general,...Array.from({length:68},(_,i)=>h.make('budget-'+i,i))]};h.r.setSnapshot(h.snapshot)});
 await page.waitForFunction(()=>window.__modelCheck.r.externalPending.size===0&&window.__modelCheck.r.externalActors.size===65);
 const budget=await page.evaluate(()=>{const r=window.__modelCheck.r;return {external:r.externalSoldiers,fallback:[...r.motion.values()].filter(m=>m.entity.kind==='soldier'&&m.meshes.some(x=>x.isEnabled())).length,errors:r.externalFailures.size}});
 assert.deepEqual(budget,{external:64,fallback:4,errors:0});
 await page.evaluate(()=>window.__modelCheck.r.setMode('hybrid-2.5d'));
 await page.waitForFunction(()=>document.querySelector('#model-canvas').dataset.ready==='true');
 assert.equal(await page.evaluate(()=>window.__modelCheck.r.externalActors.size),0);
 await page.evaluate(()=>{const h=window.__modelCheck;h.r.setMode('full-3d');h.snapshot={worldId:'model-test',scene:'strategy',revision:7,routes:[],entities:[{id:'city',kind:'city',name:'City',side:0,x:0,z:0}]};h.r.setSnapshot(h.snapshot)});
 await page.waitForFunction(()=>window.__modelCheck.r.externalActors.get('city')?.key==='model.map.city');
 await page.evaluate(()=>{const {clearModelPack}=window.__modelModules;clearModelPack();window.__modelCheck.r.reloadAssets()});
 await page.waitForFunction(()=>document.querySelector('#model-canvas').dataset.ready==='true'&&document.querySelector('#model-canvas').dataset.models==='0');
 await page.evaluate(()=>window.__modelCheck.r.dispose());
 console.log('GLB renderer PASS: independent bones/clips, actual animated joint, action and movement, 64 soldier budget, static city, mode change and reset');
 // Exercise settings and IndexedDB using the actual game UI.
 await page.goto(base+'/?entry=workspace',{waitUntil:'networkidle'});
 await page.waitForFunction(()=>document.querySelector('#game-canvas')?.dataset.ready==='true');
 await page.locator('#quick-settings').click();
 await page.waitForFunction(()=>!document.querySelector('#model-pack-folder')?.disabled);
 await page.locator('#model-pack-folder').setInputFiles(tmp);
 await page.waitForFunction(()=>document.querySelector('#model-pack-status')?.textContent.includes('3 个素材键')||document.querySelector('#model-pack-status')?.textContent.startsWith('导入失败'));
 assert.match(await page.locator('#model-pack-status').innerText(),/3 个素材键/);
 await page.locator('#model-pack-install').click();await page.waitForFunction(()=>document.querySelector('#model-pack-badge')?.textContent==='已安装');
 const bad={...manifest,assets:[{...manifest.assets[0],clips:{idle:'missing'}}]};
 await fs.writeFile(path.join(tmp,'sango2-model-pack.json'),JSON.stringify(bad));
 await page.locator('#model-pack-folder').setInputFiles(tmp);await page.waitForFunction(()=>document.querySelector('#model-pack-status')?.textContent.startsWith('导入失败'));
 assert.equal(await page.locator('#model-pack-badge').innerText(),'已安装');
 await page.locator('#settings-close').click();await page.locator('#render-mode').selectOption('full-3d');
 await page.waitForFunction(()=>Number(document.querySelector('#game-canvas')?.dataset.models)>0);
 await page.reload({waitUntil:'networkidle'});
 await page.waitForFunction(()=>document.querySelector('#model-pack-badge')?.textContent==='已安装'&&Number(document.querySelector('#game-canvas')?.dataset.models)>0);
 await page.locator('#quick-settings').click();await page.locator('#model-pack-reset').click();
 await page.waitForFunction(()=>document.querySelector('#model-pack-badge')?.textContent==='内置'&&document.querySelector('#game-canvas')?.dataset.models==='0');
 await page.locator('#settings-close').click();
 await page.reload({waitUntil:'networkidle'});
 await page.waitForFunction(()=>!document.querySelector('#model-pack-folder')?.disabled);
 assert.equal(await page.locator('#model-pack-badge').textContent(),'内置');
 assert.deepEqual(errors,[]);
 console.log('Model pack UI PASS: actual local GLB import, validation rollback, install/reload/removal and fallback');
}finally{await browser?.close();server.kill();await fs.rm(tmp,{recursive:true,force:true})}
