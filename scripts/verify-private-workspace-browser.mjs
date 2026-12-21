import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import fs from 'node:fs/promises';
const root=process.argv[2];if(!root)throw Error('provide authorized source folder');
const probe=createServer();await new Promise((ok,fail)=>{probe.once('error',fail);probe.listen(0,'127.0.0.1',ok)});
const port=String(probe.address().port);await new Promise(ok=>probe.close(ok));
const url='http://127.0.0.1:'+port+'/';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',port,'--strictPort'],{stdio:'inherit'});
let browser;
try{
 let ready=false;for(let i=0;i<100;i++){if(server.exitCode!==null)throw Error('preview exited');try{if((await fetch(url)).ok){ready=true;break}}catch{}await delay(200)}assert.ok(ready);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(30000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url+'?entry=workspace',{waitUntil:'networkidle'});await page.waitForFunction(()=>document.querySelector('#game-canvas')?.dataset.ready==='true');
 assert.ok(await page.locator('#welcome-art').isVisible());
 const dir=process.env.M8_SCREENSHOT_DIR;if(dir){await fs.mkdir(dir,{recursive:true});await page.screenshot({path:dir+'/menu.jpg',type:'jpeg',quality:80})}
 await page.locator('#source-folder').setInputFiles(root);await page.waitForFunction(()=>document.querySelector('#campaign-new')?.disabled===false);
 assert.equal(await page.locator('.scenario-card').count(),5);
 await page.locator('.scenario-card').nth(2).click();assert.equal(await page.locator('#scenario-select').inputValue(),'times3');
 await page.locator('#campaign-new').click();await page.waitForFunction(()=>document.querySelector('.source-panel')?.dataset.tab==='orders'&&document.querySelector('#game-canvas')?.dataset.ready==='true');
 assert.equal(await page.locator('#welcome-art').isVisible(),false);
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('.map-label')).filter(b=>!b.hidden).length>=8);
 assert.ok((await page.locator('#hud-stats .hud-stat').count())>=5);
 const box=await page.locator('#game').boundingBox();assert.ok(box.width>=750&&box.height>=400,'desktop viewport too small');
 const mapLabels=page.locator('.map-label:visible');assert.ok(await mapLabels.count()>=8);
 if(dir)await page.screenshot({path:dir+'/strategy.jpg',type:'jpeg',quality:80});
 // Selection via a real screen-space label opens the city inspector.
 await mapLabels.first().click();assert.equal(await page.locator('.source-panel').getAttribute('data-tab'),'roster');assert.ok(await page.locator('#campaign-city').isVisible());
 await page.locator('[data-workspace-tab=civic]').click();assert.ok(await page.locator('.civic-panel').isVisible());
 await page.locator('[data-workspace-tab=chronicle]').click();assert.ok(await page.locator('#faction-list').isVisible());
 await page.locator('[data-workspace-tab=orders]').click();assert.ok(await page.locator('#dispatch-submit').isVisible());
 const visibleBefore=await page.locator('.map-label:visible').count();
 await page.locator('#zoom-in').click();await page.locator('#zoom-in').click();await delay(250);await page.locator('#reset-view').click();await delay(250);
 const initial=await page.locator('#hud-title').innerText();
 for(const mode of ['classic-2d','hybrid-2.5d','full-3d']){
  await page.locator('#render-mode').selectOption(mode);await page.waitForFunction(mode=>{const c=document.querySelector('#game-canvas');return c?.dataset.ready==='true'&&c.dataset.mode===mode},mode);
  assert.equal(await page.locator('#hud-title').innerText(),initial);
 }
 await page.locator('#render-mode').selectOption('hybrid-2.5d');await page.waitForFunction(()=>document.querySelector('#game-canvas')?.dataset.ready==='true');
 await page.locator('#quick-save').click();assert.match(await page.locator('#status').innerText(),/已保存/);
 const before=await page.evaluate(()=>JSON.parse(localStorage.getItem('sango2-remake.campaign.v11')).world);
 assert.equal(before.scenarioId,'times3');assert.equal(before.revision,0);
 // Right click pan / zoom are renderer-only; save content does not change.
 await page.mouse.move(box.x+box.width*.5,box.y+box.height*.5);await page.mouse.wheel(0,-180);await delay(150);
 await page.mouse.move(box.x+box.width*.5,box.y+box.height*.5);await page.mouse.down({button:'right'});await page.mouse.move(box.x+box.width*.57,box.y+box.height*.55,{steps:5});await page.mouse.up({button:'right'});
 await page.locator('#reset-view').click();await page.locator('#quick-save').click();const after=await page.evaluate(()=>JSON.parse(localStorage.getItem('sango2-remake.campaign.v11')).world);assert.deepEqual(after,before);
 await page.setViewportSize({width:390,height:844});await delay(300);
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);assert.equal(overflow,false);
 const mobile=await page.locator('#game').boundingBox();assert.ok(mobile.width>=350&&mobile.height>=280);
 if(dir)await page.screenshot({path:dir+'/mobile.jpg',type:'jpeg',quality:80,fullPage:true});
 await page.locator('#quick-menu').click();assert.equal(await page.locator('.source-panel').getAttribute('data-tab'),'menu');
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({pass:true,scenarioCards:5,desktop:[Math.round(box.width),Math.round(box.height)],mobile:[Math.round(mobile.width),Math.round(mobile.height)],visibleBefore,threeModes:true,saveUnchanged:true,noHorizontalOverflow:true}));
}finally{await browser?.close();server.kill()}
