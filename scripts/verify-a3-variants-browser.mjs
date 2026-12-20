import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import {inspectGLB,parseModelManifest} from '../src/render/modelPack.ts';

const root=process.argv[2];if(!root)throw Error('provide expanded A3 output directory');
const pack=path.join(root,'model-pack'),manifest=parseModelManifest(JSON.parse(await fs.readFile(path.join(pack,'sango2-model-pack.json'),'utf8')));
const report=JSON.parse(await fs.readFile(path.join(root,'report.json'),'utf8'));
const files=[{path:'sango2-model-pack.json',base64:Buffer.from(JSON.stringify(manifest)).toString('base64')}];
for(const a of manifest.assets){
 const bytes=await fs.readFile(path.join(pack,a.file)),info=inspectGLB(bytes),row=report.models.find(m=>m.key===a.key);
 assert.equal(info.vertices,row.vertices);assert.equal(info.triangles,row.triangles);assert.equal(info.joints,22);assert.equal(info.skins,1);assert.deepEqual(info.animations,Object.values(a.clips));
 files.push({path:a.file,base64:bytes.toString('base64')});
}
const probe=createServer();await new Promise((ok,fail)=>{probe.once('error',fail);probe.listen(0,'127.0.0.1',ok)});
const port=String(probe.address().port);await new Promise(ok=>probe.close(ok));
const url='http://127.0.0.1:'+port+'/tests/model-visual.html';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',port,'--strictPort'],{stdio:'inherit'});
let browser;
try{
 let ready=false;for(let i=0;i<80;i++){if(server.exitCode!==null)throw Error('dev server exited');try{if((await fetch(url)).ok){ready=true;break}}catch{}await delay(200)}assert.ok(ready);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1200,height:760}});page.setDefaultTimeout(45000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')console.log('BROWSER:',m.text().slice(0,300))});
 await page.goto(url,{waitUntil:'networkidle'});await page.waitForFunction(()=>!!window.__modelModules);
 const imported=await page.evaluate(async files=>{
  const {BabylonSceneRenderer,loadModelPack,officerArt}=window.__modelModules;
  const r=new BabylonSceneRenderer(document.querySelector('#model-canvas'),()=>{});
  const entries=files.map(f=>({path:f.path,blob:new Blob([Uint8Array.from(atob(f.base64),x=>x.charCodeAt(0))])}));
  const info=await loadModelPack(entries,resource=>r.validateModel(resource));
  const generals=[['310','Zhao Yun',-3.4],['385','Guan Yu',-1.1],['220','Cao Cao',1.1],['347','Zhuge Liang',3.4]].map(([id,name,x])=>({id,kind:'general',name,side:0,x,z:0,officer:officerArt(id,90,50),action:'idle',visible:true,facing:1}));
  const soldier={id:'troop',kind:'soldier',name:'Spear infantry',side:0,x:0,z:2,forceMask:2,troopClass:1,action:'idle',visible:true,facing:1};
  const snapshot={worldId:'a3-variants',scene:'battle',sceneId:'a3-variants',terrain:'field',revision:0,routes:[],entities:[...generals,soldier]};
  window.__a3v={r,snapshot};r.setMode('full-3d');r.setSnapshot(snapshot);return info;
 },files);
 assert.equal(imported.count,5);
 await page.waitForFunction(()=>window.__a3v.r.externalPending.size===0&&window.__a3v.r.externalActors.size===5);
 const loaded=await page.evaluate(()=>{
  const r=window.__a3v.r,actors=[...r.externalActors];
  const stats=actors.map(([id,a])=>({id,key:a.key,bones:a.entries.skeletons[0].bones.length,
   clips:[...a.clips].map(([k,g])=>[k,g.name.split('::').at(-1)]),
   allSkinned:a.root.getChildMeshes().filter(m=>m.getTotalVertices()>0).every(m=>!!m.skeleton),
   fallbackHidden:r.motion.get(id).meshes.every(m=>!m.isEnabled()),
   boneNames:a.entries.skeletons[0].bones.map(b=>b.name.split('::').at(-1))}));
  return {stats,independent:new Set(actors.map(([,a])=>a.entries.skeletons[0])).size===actors.length,
   independentTargets:new Set(actors.map(([,a])=>a.clips.get('idle').targetedAnimations[0].target)).size===actors.length};
 });
 assert.ok(loaded.independent&&loaded.independentTargets);
 assert.ok(loaded.stats.every(a=>a.bones===22&&a.clips.length===5&&a.allSkinned&&a.fallbackHidden));
 const clipOf=id=>manifest.assets.find(a=>a.key==='model.general.'+id)?.clips.attack;
 for(const a of loaded.stats)assert.deepEqual(a.boneNames,loaded.stats[0].boneNames);
 console.log('A3 expanded actual actors:',JSON.stringify(loaded.stats.map(({boneNames,...a})=>a)));
 const action=async(id,action)=>{
  await page.evaluate(({id,action})=>{const h=window.__a3v;h.snapshot={...h.snapshot,revision:h.snapshot.revision+1,entities:h.snapshot.entities.map(e=>e.id===id?{...e,action}:e)};h.r.setSnapshot(h.snapshot)}, {id,action});
  await page.waitForFunction(({id,action})=>window.__a3v.r.externalActors.get(id)?.action===action,{id,action});
 };
 const results=[];
 for(const id of ['310','385','220','347']){
  // Find the largest rigidly weapon-weighted span within an actual material mesh.
  const measure=await page.evaluate(id=>{
   const a=window.__a3v.r.externalActors.get(id),idx=a.entries.skeletons[0].bones.find(b=>b.name.endsWith('weapon_R')).getIndex();
   let best=null;
   const meshes=a.root.getChildMeshes().filter(m=>m.getTotalVertices()>0);
   for(let k=0;k<meshes.length;k++){
    const mesh=meshes[k],pos=mesh.getVerticesData('position'),joint=mesh.getVerticesData('matricesIndices'),weight=mesh.getVerticesData('matricesWeights'),ids=[];
    for(let i=0;i<mesh.getTotalVertices();i++)if(joint[i*4]===idx&&weight[i*4]>.999)ids.push(i);
    if(ids.length<4)continue;
    // Extreme coordinate points give a stable, meaningful long span.
    const extreme=[];
    for(let d=0;d<3;d++){
     let mi=ids[0],ma=ids[0];for(const i of ids){if(pos[i*3+d]<pos[mi*3+d])mi=i;if(pos[i*3+d]>pos[ma*3+d])ma=i}
     extreme.push(mi,ma);
    }
    for(const i of extreme)for(const j of extreme){
     const length=Math.hypot(...[0,1,2].map(d=>pos[i*3+d]-pos[j*3+d]));
     if(!best||length>best.restLength)best={mesh:k,pair:[i,j],restLength:length,weightedVertices:ids.length,material:mesh.material?.name};
    }
   }
   if(!best)throw Error('no rigid weapon vertices for '+id);return best;
  },id);
  assert.ok(measure.restLength>.15);
  await action(id,'attack');
  const posed=await page.evaluate(async ({id,measure})=>{
   const a=window.__a3v.r.externalActors.get(id),g=a.clips.get('attack');
   g.pause();g.goToFrame(g.from+(g.to-g.from)*.45);
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   const mesh=a.root.getChildMeshes().filter(m=>m.getTotalVertices()>0)[measure.mesh],rest=mesh.getVerticesData('position'),p=mesh.getPositionData(true,false);
   const [i,j]=measure.pair;
   return {clip:g.name.split('::').at(-1),length:Math.hypot(...[0,1,2].map(d=>p[i*3+d]-p[j*3+d])),
    moved:Math.hypot(...[0,1,2].map(d=>p[i*3+d]-rest[i*3+d])),finite:p.every(Number.isFinite)};
  },{id,measure});
  assert.equal(posed.clip,clipOf(id));assert.ok(posed.finite&&posed.moved>.025);
  assert.ok(Math.abs(posed.length-measure.restLength)<.006,JSON.stringify({id,measure,posed}));
  // A3 preview only. Photograph the posed actual model in the renderer.
  await page.evaluate(id=>{const r=window.__a3v.r,c=r.camera,a=r.externalActors.get(id);c.lowerRadiusLimit=2;
   c.setTarget(c.target.clone().set(a.root.position.x,.96,a.root.position.z));c.alpha=.65;c.beta=1.31;c.radius=4.2;c.inertialRadiusOffset=0},id);
  await delay(150);await page.locator('#model-canvas').screenshot({path:path.join(root,id+'-attack.jpg'),type:'jpeg',quality:88});
  await action(id,'idle');
  await page.evaluate(id=>{const r=window.__a3v.r,c=r.camera,a=r.externalActors.get(id);c.lowerRadiusLimit=2;
   c.setTarget(c.target.clone().set(a.root.position.x,.96,a.root.position.z));c.alpha=.65;c.beta=1.31;c.radius=4.2;c.inertialRadiusOffset=0},id);
  await delay(120);await page.locator('#model-canvas').screenshot({path:path.join(root,id+'-idle.jpg'),type:'jpeg',quality:88});
  results.push({id,measure,posed});console.log('A3 rigid equipment:',JSON.stringify({id,measure,posed}));
  for(const next of ['move','pain','dead','idle']){
   await action(id,next);
   assert.ok(await page.evaluate(({id,next})=>window.__a3v.r.externalActors.get(id).clips.get(next).isStarted,{id,next}));
  }
 }
 const sheath=await page.evaluate(()=>{
  const a=window.__a3v.r.externalActors.get('220'),sk=a.entries.skeletons[0],pelvis=sk.bones.find(b=>b.name.endsWith('pelvis')).getIndex(),weapon=sk.bones.find(b=>b.name.endsWith('weapon_R')).getIndex();
  let leatherPelvis=0,leatherWeapon=0;
  for(const m of a.root.getChildMeshes().filter(m=>m.getTotalVertices()>0&&m.material?.name?.endsWith('leather'))){
   const joints=m.getVerticesData('matricesIndices'),weights=m.getVerticesData('matricesWeights');
   for(let i=0;i<m.getTotalVertices();i++){if(weights[i*4]>.999&&joints[i*4]===pelvis)leatherPelvis++;if(weights[i*4]>.999&&joints[i*4]===weapon)leatherWeapon++}
  }
  return {pelvis,weapon,leatherPelvis,leatherWeapon};
 });
 assert.ok(sheath.leatherPelvis>0&&sheath.leatherWeapon>0&&sheath.pelvis!==sheath.weapon);
 await page.evaluate(()=>{const h=window.__a3v,r=h.r,c=r.camera;c.lowerRadiusLimit=2;c.setTarget(c.target.clone().set(0,.9,0));c.alpha=Math.PI/2;c.beta=1.33;c.radius=10.8;c.inertialRadiusOffset=0});
 await delay(200);await page.locator('#model-canvas').screenshot({path:path.join(root,'lineup-preview.jpg'),type:'jpeg',quality:90});
 await page.evaluate(()=>window.__a3v.r.setMode('hybrid-2.5d'));assert.equal(await page.evaluate(()=>window.__a3v.r.externalActors.size),0);
 await page.evaluate(()=>window.__a3v.r.dispose());assert.deepEqual(errors,[]);
 const result={pass:true,scope:'actual expanded model pack in Babylon renderer fixture scene; not natural battle',models:5,loaded,rigidWeapons:results,sheath,allFiveActions:true,modeCleanup:true};
 await fs.writeFile(path.join(root,'browser-validation.json'),JSON.stringify(result,null,2)+'\n');
 console.log('A3 variant browser PASS');
}finally{await browser?.close();server.kill()}
