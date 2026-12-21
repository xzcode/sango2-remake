import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright';
import {loadSource,REQUIRED_INI} from '../src/data/source.ts';
import {scenarios} from '../src/domain/campaign.ts';
import {sourceMapPoint,sourceMapPixel,sourceMapUV,SOURCE_MAP_GROUND} from '../src/render/sourceMap.ts';
const [root,original,output]=process.argv.slice(2);
if(!root||!original||!output)throw Error('authorized INI directory, original title image and private output required');
await fs.mkdir(output,{recursive:true});
const staged=await fs.mkdtemp(path.join(os.tmpdir(),'sango2-u1-map-config-'));
for(const name of REQUIRED_INI)await fs.copyFile(path.join(root,name),path.join(staged,name));
const bundle=await loadSource(REQUIRED_INI.map(name=>({name,async bytes(){const b=await fs.readFile(path.join(root,name));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}})));
const source=scenarios(bundle);
let nodeCount=0,routeCount=0,pointCount=0,maxPixelError=0;
for(const s of source){
 assert.equal(s.cities.length,60);assert.equal(s.routes.length,116);
 nodeCount+=s.cities.length;routeCount+=s.routes.length;
 for(const [x,y] of [...s.cities.map(c=>[c.x,c.y]),...s.routes.flatMap(r=>r.points)]){
  const p=sourceMapPoint(x,y),q=sourceMapPixel(p.x,p.z),uv=sourceMapUV(p.x,p.z);
  maxPixelError=Math.max(maxPixelError,Math.abs(q.x-x),Math.abs(q.y-y));
  assert.ok(Math.abs(uv.u-x/1280)<1e-10&&Math.abs(uv.v-(1-y/960))<1e-10);
  pointCount++;
 }
}
assert.ok(maxPixelError<1e-8);
const probe=createServer();await new Promise((ok,fail)=>{probe.once('error',fail);probe.listen(0,'127.0.0.1',ok)});
const port=String(probe.address().port);await new Promise(ok=>probe.close(ok));
const url='http://127.0.0.1:'+port+'/';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',port,'--strictPort'],{stdio:'inherit'});
let browser;
const titlePack=path.join(output,'title-preview-pack'),qaPack=path.join(output,'QA-ONLY-alignment-pack'),badPack=path.join(output,'QA-ONLY-invalid-pack');
const writePack=async(dir,name,assets)=>{await fs.mkdir(dir,{recursive:true});await fs.writeFile(path.join(dir,'sango2-art-pack.json'),JSON.stringify({format:'sango2-art-pack',version:1,name,assets},null,2)+'\n')};
const titleEntry={key:'ui.title',file:'title.webp'};
try{
 let ready=false;for(let i=0;i<80;i++){if(server.exitCode!==null)throw Error('preview exited');try{if((await fetch(url)).ok){ready=true;break}}catch{}await delay(200)}assert.ok(ready);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-dev-shm-usage']});
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(45000);
 await page.goto(url+'?entry=workspace',{waitUntil:'networkidle'});await page.waitForFunction(()=>document.querySelector('#game-canvas')?.dataset.ready==='true');
 const raw=await fs.readFile(original);
 const title=await page.evaluate(async b64=>{
  const im=await createImageBitmap(new Blob([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))],{type:'image/png'}));
  const c=document.createElement('canvas');c.width=1600;c.height=900;const ctx=c.getContext('2d');
  const scale=Math.max(c.width/im.width,c.height/im.height),w=im.width*scale,h=im.height*scale;
  ctx.drawImage(im,(c.width-w)/2,(c.height-h)/2,w,h);
  return {original:[im.width,im.height],webp:c.toDataURL('image/webp',.93).split(',')[1]};
 },raw.toString('base64'));
 const titleBytes=Buffer.from(title.webp,'base64');assert.ok(titleBytes.length>10000);
 await writePack(titlePack,'A5 title candidate v01',[titleEntry]);await fs.writeFile(path.join(titlePack,titleEntry.file),titleBytes);
 const s=source[3];
 const colors=['#a13b36','#325c93','#4f8052','#bc7730','#71458c'];
 const fixtures=await page.evaluate(({cities,routes,colors})=>{
  const c=document.createElement('canvas');c.width=2560;c.height=1920;const x=c.getContext('2d');x.scale(2,2);
  x.fillStyle='#23362e';x.fillRect(0,0,1280,960);
  x.strokeStyle='#486052';x.lineWidth=.7;for(let i=0;i<=1280;i+=80){x.beginPath();x.moveTo(i,0);x.lineTo(i,960);x.stroke()}for(let i=0;i<=960;i+=80){x.beginPath();x.moveTo(0,i);x.lineTo(1280,i);x.stroke()}
  x.lineWidth=1;x.strokeStyle='#a79463';for(const r of routes){if(!r.points.length)continue;x.beginPath();r.points.forEach(([px,py],i)=>i?x.lineTo(px,py):x.moveTo(px,py));x.stroke()}
  for(const c of cities){x.beginPath();x.arc(c.x,c.y,c.flags===4?4:3,0,Math.PI*2);x.fillStyle=c.flags===4?'#f5d17f':'#74c9b3';x.fill();x.strokeStyle='#16231b';x.stroke()}
  // Unequal corner color fiducials reveal accidental reflection or stretching in private screenshots.
  for(const [px,py,col] of [[0,0,'#b85b4d'],[1232,0,'#559fc1'],[0,912,'#69a070'],[1232,912,'#d5be70']]){x.fillStyle=col;x.fillRect(px,py,48,48)}
  x.font='bold 14px sans-serif';x.fillStyle='#ddd2ae';x.fillText('QA ONLY · SOURCE ALIGNMENT · 1280 × 960',70,25);
  const map=c.toDataURL('image/png').split(',')[1];
  const periods=colors.map(col=>{const p=document.createElement('canvas');p.width=320;p.height=180;const g=p.getContext('2d');g.fillStyle=col;g.fillRect(0,0,320,180);return p.toDataURL('image/png').split(',')[1]});
  return {map,periods};
 },{cities:s.cities,routes:s.routes,colors});
 const periodEntries=colors.map((_,i)=>({key:'ui.scenario.times'+(i+1),file:'qa-period-'+(i+1)+'.png'}));
 const mapEntry={key:'terrain.strategy.aligned',file:'QA-map-registration.png'};
 await writePack(qaPack,'QA ONLY - title, period color fixtures, source grid',[titleEntry,...periodEntries,mapEntry]);
 await fs.copyFile(path.join(titlePack,titleEntry.file),path.join(qaPack,titleEntry.file));
 await fs.writeFile(path.join(qaPack,mapEntry.file),Buffer.from(fixtures.map,'base64'));
 for(const [i,e] of periodEntries.entries())await fs.writeFile(path.join(qaPack,e.file),Buffer.from(fixtures.periods[i],'base64'));
 await writePack(badPack,'QA invalid dimensions',[{key:mapEntry.key,file:'wrong-size.webp'}]);
 await fs.copyFile(path.join(titlePack,titleEntry.file),path.join(badPack,'wrong-size.webp'));
 const loadPack=async(dir,ok=true)=>{
  await page.locator('#quick-settings').click();
  await page.locator('#art-pack-folder').setInputFiles(dir);
  await page.waitForFunction(ok=>{const t=document.querySelector('#art-pack-status')?.textContent||'';return ok?t.includes('素材键')&&!t.includes('失败'):t.includes('导入失败')},ok);
  const status=await page.locator('#art-pack-status').innerText();
  await page.locator('#settings-close').click();return status;
 };
 await loadPack(titlePack);
 await page.waitForFunction(()=>document.querySelector('#welcome-art')?.dataset.entryArt==='ui.title');
 assert.ok(await page.locator('#entry-hero-art').isVisible());
 const actualTitle=await page.locator('#entry-hero-art').evaluate(c=>Array.from(c.getContext('2d').getImageData(800,450,1,1).data));
 assert.equal(actualTitle[3],255);
 await page.screenshot({path:path.join(output,'desktop-title-candidate.png')});
 await page.locator('#source-folder').setInputFiles(staged);
 await page.waitForFunction(()=>document.querySelector('#source-state')?.dataset.state==='ready');
 await loadPack(qaPack);
 const switches=[];
 for(const [i,period] of source.entries()){
  await page.locator('.scenario-card').filter({hasText:String(period.year)}).click();
  const key='ui.scenario.times'+(i+1);
  await page.waitForFunction(key=>document.querySelector('#welcome-art')?.dataset.entryArt===key,key);
  const color=await page.locator('#entry-hero-art').evaluate(c=>Array.from(c.getContext('2d').getImageData(800,450,1,1).data));
  const expected=colors[i].slice(1).match(/../g).map(x=>parseInt(x,16));
  assert.deepEqual(color,[...expected,255]);switches.push(period.id);
 }
 assert.equal(await page.locator('.scenario-card.has-period-art').count(),5);
 await loadPack(titlePack);
 await page.waitForFunction(()=>document.querySelector('#welcome-art')?.dataset.entryArt==='ui.title');
 assert.equal(await page.locator('.scenario-card.has-period-art').count(),0);
 await page.locator('.scenario-card').filter({hasText:String(s.year)}).click();
 await page.locator('#campaign-new').click();
 await page.waitForFunction(()=>document.querySelector('#app')?.dataset.session==='campaign'&&document.querySelector('#game-canvas')?.dataset.ready==='true');
 await page.locator('#quick-save').click();assert.match(await page.locator('#status').innerText(),/已保存/);
 const save=await page.evaluate(()=>localStorage.getItem('sango2-remake.campaign.v11'));assert.ok(save);
 const old=await page.locator('#game-canvas').getAttribute('data-map-texture-size');assert.equal(old,'1024x768');
 await loadPack(qaPack);
 const results=[];
 for(const mode of ['classic-2d','hybrid-2.5d']){
  await page.locator('#render-mode').selectOption(mode);
  await page.waitForFunction(()=>document.querySelector('#game-canvas')?.dataset.ready==='true'&&document.querySelector('#game-canvas')?.dataset.mapProjection==='owner-1280x960');
  const d=await page.locator('#game-canvas').evaluate(c=>({...c.dataset}));
  assert.equal(d.mapTextureSize,'2560x1920');assert.ok(Number(d.mapRegistrationError)<1e-6,'actual UV registration '+JSON.stringify(d));
  results.push({mode,error:Number(d.mapRegistrationError),texture:d.mapTextureSize});
  await page.screenshot({path:path.join(output,'QA-map-'+mode+'.png')});
 }
 const invalid=await loadPack(badPack,false);assert.match(invalid,/1280×960/);
 assert.equal(await page.locator('#game-canvas').getAttribute('data-map-projection'),'owner-1280x960');
 await loadPack(titlePack);await page.waitForFunction(()=>document.querySelector('#game-canvas')?.dataset.ready==='true'&&!document.querySelector('#game-canvas')?.dataset.mapProjection);
 assert.equal(await page.locator('#game-canvas').getAttribute('data-map-texture-size'),'1024x768');
 await page.locator('#quick-save').click();assert.deepEqual(JSON.parse(await page.evaluate(()=>localStorage.getItem('sango2-remake.campaign.v11'))),JSON.parse(save));
 const phone=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});phone.on('pageerror',e=>errors.push(e.message));
 await phone.goto(url+'?entry=workspace',{waitUntil:'networkidle'});await phone.locator('#quick-settings').click();await phone.locator('#art-pack-folder').setInputFiles(titlePack);
 await phone.waitForFunction(()=>document.querySelector('#art-pack-status')?.textContent?.includes('素材键'));
 await phone.locator('#settings-close').click();await phone.waitForFunction(()=>document.querySelector('#welcome-art')?.dataset.entryArt==='ui.title');
 await phone.evaluate(()=>window.scrollTo(0,0));
 const width=await phone.evaluate(()=>({inner:innerWidth,doc:document.documentElement.scrollWidth}));assert.ok(width.doc<=width.inner+1);
 await phone.screenshot({path:path.join(output,'mobile-title-candidate.png')});
 assert.deepEqual(errors,[]);
 const report={pass:true,title:{original:title.original,sha256:createHash('sha256').update(raw).digest('hex'),game:[1600,900],gameBytes:titleBytes.length,gameSha256:createHash('sha256').update(titleBytes).digest('hex'),previewOnly:true},source:{scenarios:source.length,nodeCount,routeCount,coordinatesChecked:pointCount,maxPixelError,ground:SOURCE_MAP_GROUND},fivePeriodSwitchFixtures:switches,actualMapRenderer:results,invalidSizeRejected:true,previousPackPreserved:true,legacyFallback:true,saveUnchanged:true,mobile:width,pageErrors:errors,scope:'title original candidate only; five colored scenario images and coordinate map are diagnostic, not production artwork'};
 await fs.writeFile(path.join(output,'validation.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
}finally{await browser?.close();server.kill();await fs.rm(staged,{recursive:true,force:true})}
