import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import {inspectGLB,parseModelManifest} from '../src/render/modelPack.ts';
const root=process.argv[2];if(!root)throw Error('provide A3 output directory');
const pack=path.join(root,'model-pack'),manifest=parseModelManifest(JSON.parse(await fs.readFile(path.join(pack,'sango2-model-pack.json'),'utf8')));
const report=JSON.parse(await fs.readFile(path.join(root,'report.json'),'utf8'));
const files=[{path:'sango2-model-pack.json',base64:Buffer.from(JSON.stringify(manifest)).toString('base64')}];
for(const a of manifest.assets){
 const bytes=await fs.readFile(path.join(pack,a.file)),info=inspectGLB(bytes);
 const expected=report.models.find(m=>m.key===a.key);
 assert.equal(info.vertices,expected.vertices);assert.equal(info.triangles,expected.triangles);assert.equal(info.joints,22);assert.equal(info.skins,1);assert.deepEqual(info.animations,Object.values(a.clips));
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
  const general={id:'zhao',kind:'general',name:'Zhao Yun',side:0,x:-.7,z:0,officer:officerArt('310',90,50),action:'idle',visible:true,facing:1};
  const soldier={id:'spearman',kind:'soldier',name:'Spear infantry',side:0,x:.65,z:.1,forceMask:2,troopClass:1,action:'idle',visible:true,facing:1};
  const other={...soldier,id:'spearman-copy',x:1.55,z:.32,side:1};
  const snapshot={worldId:'a3-preview',scene:'battle',sceneId:'a3-modular',terrain:'field',revision:0,routes:[],entities:[general,soldier,other]};
  window.__a3={r,snapshot};
  r.setMode('full-3d');r.setSnapshot(snapshot);return info;
 },files);
 assert.equal(imported.count,2);
 await page.waitForFunction(()=>window.__a3.r.externalPending.size===0&&window.__a3.r.externalActors.size===3);
 const loaded=await page.evaluate(()=>{
  const {r}=window.__a3;
  const stats=[...r.externalActors].map(([id,a])=>({id,key:a.key,bones:a.entries.skeletons[0].bones.length,clips:a.clips.size,meshes:a.root.getChildMeshes().filter(m=>m.getTotalVertices()>0).length,allSkinned:a.root.getChildMeshes().filter(m=>m.getTotalVertices()>0).every(m=>!!m.skeleton),fallbackHidden:r.motion.get(id).meshes.every(m=>!m.isEnabled()),targets:[...a.clips.values()].reduce((n,g)=>n+g.targetedAnimations.length,0)}));
  const a=r.externalActors.get('spearman'),b=r.externalActors.get('spearman-copy');
  return {stats,independent:a.entries.skeletons[0]!==b.entries.skeletons[0],independentAnimation:a.clips.get('move').targetedAnimations[0].target!==b.clips.get('move').targetedAnimations[0].target};
 });
 assert.ok(loaded.independent&&loaded.independentAnimation);assert.ok(loaded.stats.every(a=>a.bones===22&&a.clips===5&&a.allSkinned&&a.fallbackHidden));
 console.log('A3 actual skinned actors:',JSON.stringify(loaded));
 const facing=await page.evaluate(()=>{
  const a=window.__a3.r.externalActors.get('zhao'),nodes=a.root.getDescendants(false);
  const hand=nodes.find(n=>n.name.endsWith('::hand_R')),chest=nodes.find(n=>n.name.endsWith('::chest'));
  if(!hand||!chest)throw Error('facing anchors missing');
  hand.computeWorldMatrix(true);chest.computeWorldMatrix(true);
  return hand.getAbsolutePosition().x-chest.getAbsolutePosition().x;
 });
 assert.ok(facing>.08,'model forward axis must face +X, got '+facing);
 console.log('A3 forward anchor:',facing);

 const action=async(id,action)=>{
  await page.evaluate(({id,action})=>{const h=window.__a3;h.snapshot={...h.snapshot,revision:h.snapshot.revision+1,entities:h.snapshot.entities.map(e=>e.id===id?{...e,action}:e)};h.r.setSnapshot(h.snapshot)}, {id,action});
  await page.waitForFunction(({id,action})=>window.__a3.r.externalActors.get(id)?.action===action,{id,action});
 };
 // Read CPU-skinned vertices with the exact weapon joint weights. Compare shaft
 // rigidity and grip relative to joint under a frozen attack pose.
 const measure=await page.evaluate(()=>{
  const r=window.__a3.r,a=r.externalActors.get('zhao'),bone=a.entries.skeletons[0].bones.find(b=>b.name.endsWith('weapon_R')),idx=bone.getIndex();
  const mesh=a.root.getChildMeshes().filter(m=>m.getTotalVertices()>0).find(m=>m.material?.name==='wood'||m.material?.name?.endsWith('wood'));
  if(!mesh)throw Error('wood spear primitive missing');
  const rest=mesh.getVerticesData('position'),joint=mesh.getVerticesData('matricesIndices'),weights=mesh.getVerticesData('matricesWeights');
  const ids=[];for(let i=0;i<mesh.getTotalVertices();i++)if(joint[i*4]===idx&&weights[i*4]>.999)ids.push(i);
  if(ids.length<12)throw Error('weapon skin vertices missing');
  const p=(buf,i)=>Array.from(buf.slice(i*3,i*3+3));
  let pair=[ids[0],ids[1]],max=-1;for(const i of ids)for(const j of ids){const x=p(rest,i),y=p(rest,j),d=Math.hypot(...x.map((v,k)=>v-y[k]));if(d>max){max=d;pair=[i,j]}}
  return {idx,pair,restLength:max,vertices:ids.length};
 });
 assert.ok(measure.restLength>1.8);
 await action('zhao','attack');
 const attacked=await page.evaluate(async measure=>{
  const a=window.__a3.r.externalActors.get('zhao'),g=a.clips.get('attack');g.pause();g.goToFrame(g.from+(g.to-g.from)*.37/.85);
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const mesh=a.root.getChildMeshes().filter(m=>m.getTotalVertices()>0).find(m=>m.material?.name==='wood'||m.material?.name?.endsWith('wood'));
  const pos=mesh.getPositionData(true,false),rest=mesh.getVerticesData('position');
  const p=(buf,i)=>Array.from(buf.slice(i*3,i*3+3)),i=measure.pair[0],j=measure.pair[1],x=p(pos,i),y=p(pos,j);
  return {length:Math.hypot(...x.map((v,k)=>v-y[k])),displacement:Math.hypot(...x.map((v,k)=>v-rest[i*3+k])),positionsFinite:pos.every(Number.isFinite),idleOther:window.__a3.r.externalActors.get('spearman').clips.get('idle').isPlaying};
 },measure);
 assert.ok(attacked.positionsFinite&&attacked.idleOther&&attacked.displacement>.05);
 assert.ok(Math.abs(attacked.length-measure.restLength)<.005,JSON.stringify({measure,attacked}));
 console.log('A3 rigid skinned spear:',JSON.stringify({measure,attacked}));
 // Real screenshot using the actual game's 3D renderer, zoomed for model inspection.
 await page.evaluate(()=>{
  const r=window.__a3.r,c=r.camera;c.lowerRadiusLimit=2;c.setTarget(c.target.clone().set(.18,.86,0));c.alpha=.58;c.beta=1.30;c.radius=4.8;c.inertialRadiusOffset=0;
 });
 await delay(250);await page.locator('#model-canvas').screenshot({path:path.join(root,'attack-preview.jpg'),type:'jpeg',quality:90});
 await action('zhao','idle');await action('spearman','move');await page.waitForFunction(()=>window.__a3.r.externalActors.get('spearman').clips.get('move').isPlaying);
 await delay(180);await page.locator('#model-canvas').screenshot({path:path.join(root,'battle-model-preview.jpg'),type:'jpeg',quality:90});
 // Repeatedly drive the action bindings for the actual prototype, not fixtures.
 for(const a of ['pain','dead']){await action('zhao',a);assert.ok(await page.evaluate(a=>window.__a3.r.externalActors.get('zhao').clips.get(a).isStarted,a))}
 await page.evaluate(()=>window.__a3.r.setMode('hybrid-2.5d'));
 assert.equal(await page.evaluate(()=>window.__a3.r.externalActors.size),0);
 await page.evaluate(()=>window.__a3.r.dispose());
 assert.deepEqual(errors,[]);
 const result={pass:true,scope:'actual generated A3 model pack, renderer fixture scene (not historical battle)',models:imported.count,loaded,weapon:{...measure,...attacked},fiveActions:true,forwardAnchorX:facing,modeCleanup:true,images:['battle-model-preview.jpg','attack-preview.jpg']};
 await fs.writeFile(path.join(root,'browser-validation.json'),JSON.stringify(result,null,2)+'\n');
 console.log('A3 browser PASS');
}finally{await browser?.close();server.kill()}
