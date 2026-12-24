import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
const root=process.env.FIELD_PACK_DIR,out=process.env.V19_REPORT_DIR;
if(!root||!out)throw Error('Private FIELD_PACK_DIR and V19_REPORT_DIR required');
await fs.mkdir(out,{recursive:true});
const manifest=JSON.parse(await fs.readFile(path.join(root,'sango2-art-pack.json'),'utf8'));
const names=['sango2-art-pack.json',...new Set(manifest.assets.map(e=>e.file))];
const files=await Promise.all(names.map(async file=>({path:file,bytes:(await fs.readFile(path.join(root,file))).toString('base64')})));
const withRig=process.env.V19_WITH_RIG==='1';
const probe=createServer();await new Promise(ok=>probe.listen(0,'127.0.0.1',ok));const port=probe.address().port;await new Promise(ok=>probe.close(ok));
const url='http://127.0.0.1:'+port,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:'inherit'});
let browser;const report={scope:'candidate landscape pack and real Babylon renderer; synthetic battle, mock command handlers; no device GPU claim',cases:[],errors:[]};
try{
 let ready=false;for(let i=0;i<80;i++){try{if((await fetch(url)).ok){ready=true;break}}catch{}await delay(250)}assert.ok(ready);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
 for(const device of [{width:1440,height:900,mobile:false},{width:844,height:390,mobile:true},{width:390,height:844,mobile:true}]){
  const {width,height,mobile}=device,page=await browser.newPage({viewport:{width,height},hasTouch:mobile,isMobile:mobile,deviceScaleFactor:1});page.setDefaultTimeout(45000);page.on('pageerror',e=>report.errors.push(e.message));
  await page.goto(url+'/tests/battle-view-v19.html?spriteBatch=1'+(withRig?'&spearRig=1&spearBatch=1':''),{waitUntil:'networkidle'});
  await page.waitForFunction(()=>!!window.h);
  await page.evaluate(async files=>{await window.h.loadAssetPack(files.map(f=>({path:f.path,blob:new Blob([Uint8Array.from(atob(f.bytes),c=>c.charCodeAt(0))])})));window.h.r.reloadAssets()},files);
  const wait=async n=>{
   await page.waitForFunction(({n,withRig})=>{const c=document.querySelector('#game-canvas'),r=window.h.r,scene=r.scene,mat=scene?.getMeshByName('ground')?.material;return c.dataset.ready==='true'&&r.motion.size===n*2+2&&scene?.getMeshByName('field-mid')&&mat?.diffuseTexture?.uScale>1&&(!withRig||JSON.parse(c.dataset.spearRigStats||'{}').actors===n)},{n,withRig});
   await delay(500);
  };
  const state=()=>page.evaluate(()=>{const {r,snapshot}=window.h,cam=r.camera,V=cam.target.constructor,eng=r.engine,s=r.scene,c=document.querySelector('#game-canvas'),rect=c.getBoundingClientRect(),ground=s.getMeshByName('ground'),tex=ground.material.diffuseTexture;const projection=snapshot.entities.map(e=>V.Project(new V(e.x,0,e.z),r.identityMatrix,s.getTransformMatrix(),cam.viewport.toGlobal(eng.getRenderWidth(),eng.getRenderHeight())));
   return {viewportWidth:innerWidth,viewportHeight:innerHeight,width:rect.width,height:rect.height,engineWidth:eng.getRenderWidth(),engineHeight:eng.getRenderHeight(),orthoTop:cam.orthoTop,view:c.dataset.battleView,visibleFeet:projection.filter(p=>p.x>=0&&p.y>=0&&p.x<=eng.getRenderWidth()&&p.y<=eng.getRenderHeight()).length,entities:r.motion.size,layers:JSON.parse(c.dataset.fieldLayers||'{}'),rig:JSON.parse(c.dataset.spearRigStats||'{}').actors??0,tile:[tex.uScale,tex.vScale],farWidth:s.getMeshByName('field-far').getBoundingInfo().boundingBox.extendSize.x*2,midAlpha:s.getMeshByName('field-mid').material.opacityTexture.hasAlpha,hud:document.querySelector('#hud').getBoundingClientRect().height,bar:document.querySelector('.battle-quickbar').getBoundingClientRect().height,buttonHeight:document.querySelector('.battle-quickbar button').getBoundingClientRect().height,legacyGeneral:r.motion.get('g0').meshes[0].scaling.y,legacySoldier:r.motion.get('s1-0').meshes[0].scaling.y};});
  for(const n of width===390?[30]:[30,200]){
   await page.selectOption('#count',String(n));await wait(n);const data=await state();assert.equal(data.entities,2*n+2);assert.equal(data.visibleFeet,data.entities);assert.equal(data.layers.ground,'authored-tile');assert.equal(data.layers.far,'authored');assert.equal(data.layers.mid,'authored');assert.ok(data.midAlpha);assert.ok(data.tile.every(v=>v>1));assert.ok(Math.abs(data.legacyGeneral/data.legacySoldier-1.25)<1e-6);if(mobile)assert.ok(data.buttonHeight>=44);if(width===844)assert.ok(data.height>=185,'landscape canvas '+data.height);
   report.cases.push({...data,count:n});await page.screenshot({path:path.join(out,width+'x'+height+'-'+n+'.jpg'),type:'jpeg',quality:92});
  }
  if(width===1440){
   await page.selectOption('#count','30');await wait(30);
   await page.evaluate(()=>{const r=window.h.r,a=r.motion.get('s0-10');r.zoom(2.8);r.camera.setTarget(new r.camera.target.constructor(a.x,1.3,a.z))});await delay(600);
   await page.screenshot({path:path.join(out,'close-rig.jpg'),type:'jpeg',quality:94});
   await page.click('#reset-view');await delay(350);
   await page.selectOption('#view','oblique');await page.waitForFunction(()=>document.querySelector('#game-canvas').dataset.battleView==='oblique'&&document.querySelector('#game-canvas').dataset.ready==='true');assert.equal(await page.evaluate(()=>!!window.h.r.scene.getMeshByName('field-mid')),false);
   await page.selectOption('#view','side');await wait(30);
   await page.click('.battle-quickbar [data-command=charge]');assert.deepEqual(await page.evaluate(()=>window.clicked),['charge']);
  }
  await page.close();
 }
 assert.deepEqual(report.errors,[]);report.pass=true;await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log('V19.2 PASS',JSON.stringify(report.cases));
}finally{await browser?.close();server.kill()}
