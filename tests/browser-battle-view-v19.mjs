import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
const withRig=process.env.V19_WITH_RIG==='1';
const out=process.env.V19_REPORT_DIR;if(!out)throw Error('Set V19_REPORT_DIR');await fs.mkdir(out,{recursive:true});
const probe=createServer();await new Promise(ok=>probe.listen(0,'127.0.0.1',ok));const port=probe.address().port;await new Promise(ok=>probe.close(ok));const url='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:'inherit'});let browser;
const result={cases:[],errors:[],scope:'Synthetic formations and mock command handlers in production renderer/HUD/quickbar; no physical GPU or historical battle.'};
try{
 let ready=false;for(let i=0;i<80;i++){try{if((await fetch(url)).ok){ready=true;break}}catch{}await delay(250)}assert.ok(ready);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
 const state=()=>page.evaluate(()=>{const {r,snapshot}=window.h,c=document.querySelector('#game-canvas'),cam=r.camera,V=cam.target.constructor,eng=r.engine,s=r.scene,rect=c.getBoundingClientRect();const projection=snapshot.entities.map(e=>V.Project(new V(e.x,0,e.z),r.identityMatrix,s.getTransformMatrix(),cam.viewport.toGlobal(eng.getRenderWidth(),eng.getRenderHeight())));return {view:c.dataset.battleView,layers:JSON.parse(c.dataset.fieldLayers||'null'),entities:r.motion.size,beta:cam.beta,radius:cam.radius,orthoTop:cam.orthoTop,focusY:cam.target.y,width:rect.width,height:rect.height,visibleFeet:projection.filter(p=>p.x>=0&&p.y>=0&&p.x<=eng.getRenderWidth()&&p.y<=eng.getRenderHeight()).length,viewportWidth:innerWidth,viewportHeight:innerHeight,hud:document.querySelector('#hud').getBoundingClientRect().height,bar:document.querySelector('.battle-quickbar').getBoundingClientRect().height}});
 const page=await browser.newPage({viewport:{width:1440,height:900}});page.on('pageerror',e=>result.errors.push(e.message));page.setDefaultTimeout(45000);
 const wait=async(view='side')=>{await page.waitForFunction(view=>document.querySelector('#game-canvas')?.dataset.ready==='true'&&document.querySelector('#game-canvas')?.dataset.battleView===view,view);if(withRig)await page.waitForFunction(()=>document.querySelector('#game-canvas')?.dataset.spearRig==='ready'&&JSON.parse(document.querySelector('#game-canvas').dataset.spearRigStats||'{}').actors>0);await delay(350)};
 await page.goto(url+'/tests/battle-view-v19.html?spriteBatch=1'+(withRig?'&spearRig=1&spearBatch=1':''),{waitUntil:'networkidle'});await wait();
 for(const [width,height,count] of [[1440,900,30],[1440,900,200],[844,390,200],[844,390,30],[390,844,30]]){
  await page.setViewportSize({width,height});await page.selectOption('#count',String(count));await wait();const s=await state();assert.equal(s.entities,count*2+2);assert.equal(s.visibleFeet,s.entities);assert.equal(s.view,'side');assert.ok(s.width<=width&&s.height>=100);result.cases.push({width,height,count,...s});
  await page.screenshot({path:out+'/'+width+'x'+height+'-'+count+'.jpg',type:'jpeg',quality:90});
 }
 await page.setViewportSize({width:1440,height:900});await page.selectOption('#count','30');await wait();
 const baseline=await page.evaluate(()=>JSON.stringify(window.h.snapshot));await page.selectOption('#view','oblique');await wait('oblique');assert.equal((await state()).beta,.67);await page.selectOption('#view','top');await wait('top');assert.ok((await state()).beta<=.011);await page.selectOption('#view','side');await wait();
 assert.equal(await page.evaluate(()=>JSON.stringify(window.h.snapshot)),baseline);
 const start=(await state()).orthoTop;await page.click('#zoom-in');await delay(250);assert.ok((await state()).orthoTop<start);
 await page.click('#reset-view');await delay(250);assert.ok(Math.abs((await state()).orthoTop-start)<1e-6);
 const c=page.locator('#game-canvas'),box=await c.boundingBox();assert.ok(box);
 await page.mouse.move(box.x+box.width*.5,box.y+box.height*.5);await page.mouse.down({button:'right'});await page.mouse.move(box.x+box.width*.5+120,box.y+box.height*.5+35);await page.mouse.up({button:'right'});
 const target=await page.evaluate(()=>window.h.r.camera.target.asArray());assert.ok(Math.abs(target[0])>.1);await page.click('#reset-view');
 await page.click('.battle-quickbar [data-command=run]');await page.waitForFunction(()=>document.querySelector('.battle-quickbar [data-command=run]').textContent==='暂停');
 await page.click('.battle-quickbar [data-command=charge]');assert.deepEqual(await page.evaluate(()=>window.clicked),['run','charge']);assert.ok(await page.locator('.battle-quickbar [data-command=charge]').evaluate(el=>el.classList.contains('active-order')));
 await page.click('.battle-quickbar [data-command=details]');assert.ok(await page.locator('aside').isVisible());await page.selectOption('#battle-group',{label:'主将'});assert.equal(await page.locator('.battle-command-target').innerText(),'主将');
 await page.click('.battle-quickbar [data-command=details]');assert.equal(await page.locator('aside').isVisible(),false);
 await page.evaluate(()=>{document.querySelector('#battle-run').disabled=true;document.querySelector('#battle-settle').hidden=false});await page.waitForFunction(()=>document.querySelector('.battle-quickbar [data-command=run]').disabled&&!document.querySelector('.battle-quickbar [data-command=settle]').hidden);
 await page.click('.battle-quickbar [data-command=settle]');assert.deepEqual(await page.evaluate(()=>window.clicked),['run','charge','settle']);
 // Exercise the actual pack loader with synthetic diagnostic pixel art; never use it as production art.
 await page.evaluate(async()=>{const assets=[],files=[];for(const [layer,color] of [['far','#829ba7'],['mid','rgba(70,80,55,0.55)'],['ground','#7f7950']]){const c=document.createElement('canvas');c.width=64;c.height=32;const x=c.getContext('2d');x.fillStyle=color;x.fillRect(0,layer==='mid'?12:0,64,32);const file=layer+'.png';const blob=await new Promise(ok=>c.toBlob(ok,'image/png'));assets.push({key:'terrain.field.side.'+layer,file});files.push({path:file,blob});}files.push({path:'sango2-art-pack.json',blob:new Blob([JSON.stringify({format:'sango2-art-pack',version:1,name:'Diagnostic only',assets})])});await window.h.loadAssetPack(files);window.h.r.reloadAssets()});await wait();
 assert.deepEqual((await state()).layers,{far:'authored',mid:'authored',ground:'authored'});await page.screenshot({path:out+'/layer-diagnostic.jpg',type:'jpeg',quality:88});
 assert.deepEqual(result.errors,[]);result.pass=true;await fs.writeFile(out+'/report.json',JSON.stringify(result,null,2));console.log('V19 PASS',JSON.stringify(result.cases));
}finally{await browser?.close();server.kill()}
