import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
const url='http://127.0.0.1:43127/';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','43127','--strictPort'],{stdio:'inherit'});
let browser;
try{
 let ready=false;
 for(let i=0;i<60;i++){if(server.exitCode!==null)throw Error('preview exited');try{if((await fetch(url)).ok){ready=true;break}}catch{}await delay(250)}
 if(!ready)throw Error('preview unavailable');
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
 const page=await browser.newPage({viewport:{width:1280,height:800}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url+'?entry=workspace',{waitUntil:'networkidle'});
 const canvas=page.locator('#game-canvas');
 await page.waitForFunction(()=>document.querySelector('#game-canvas')?.dataset.ready==='true');
 await page.locator('.fixture-tools summary').click();
 const identity=await page.locator('#identity').innerText();
 const roster=await page.locator('#roster').innerText();
 for(const scene of ['strategy','battle-preview']){
  await page.selectOption('#scene-kind',scene);
  for(const mode of ['classic-2d','hybrid-2.5d','full-3d']){
   await page.selectOption('#render-mode',mode);
   await page.waitForFunction(({mode,scene})=>{const c=document.querySelector('#game-canvas');return c?.dataset.ready==='true'&&c.dataset.mode===mode&&c.dataset.scene===scene},{mode,scene});
   assert.equal(await page.locator('#identity').innerText(),identity);
   assert.equal(await page.locator('#roster').innerText(),roster);
  }
 }
 assert.ok(await canvas.isVisible());
 await page.locator('#hp').click();assert.match(await page.locator('#identity').innerText(),/revision 1/);
 await page.locator('#save').click();assert.match(await page.locator('#status').innerText(),/已保存/);
 const savedIdentity=await page.locator('#identity').innerText();
 await page.locator('#new').click();assert.notEqual(await page.locator('#identity').innerText(),savedIdentity);
 await page.locator('#load').click();assert.equal(await page.locator('#identity').innerText(),savedIdentity);
 await page.evaluate(()=>localStorage.setItem('sango2-remake.demo.v1','{broken'));
 await page.locator('#load').click();assert.match(await page.locator('#status').innerText(),/读取失败/);assert.equal(await page.locator('#identity').innerText(),savedIdentity);
 await page.reload();await page.waitForFunction(()=>document.querySelector('#game-canvas')?.dataset.ready==='true');
 assert.equal(await page.locator('#render-mode').inputValue(),'full-3d');
 assert.deepEqual(errors,[]);
 console.log('Browser smoke PASS: 6 scene/mode combinations, isolated world, HP, save/restore, corrupt save rejection, preference, no page errors');
}finally{await browser?.close();server.kill()}
