import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import {loadSource,REQUIRED_INI} from '../src/data/source.ts';
import {scenarios,startCampaign,cityRoster} from '../src/domain/campaign.ts';
import {planRoute,cityCapacity} from '../src/domain/strategy.ts';
import fs from 'node:fs/promises';
import path from 'node:path';
const root=process.argv[2];if(!root)throw Error('supply authorized source directory');
const bundle=await loadSource(REQUIRED_INI.map(name=>({name,async bytes(){const b=await fs.readFile(path.join(root,name));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}})));
const s=scenarios(bundle)[0],king=s.kings.find(k=>k.selectable),world=startCampaign(bundle,s,king.id,'browser-test');
const plans=[];
for(const from of world.cities.filter(c=>c.ownerId===world.playerKingId&&cityRoster(world,c.id).length))for(const to of world.cities){
 if(from===to||s.cities.find(c=>c.id===to.sourceId)?.flags!==4)continue;
 const plan=planRoute(s,from.sourceId,to.sourceId);if(!plan)continue;
 if(plan.cityIds.slice(1,-1).some(id=>world.cities.some(c=>c.sourceId===id&&c.ownerId&&c.ownerId!==world.playerKingId)))continue;
 if((to.ownerId===world.playerKingId||to.ownerId===null&&!s.cities.find(c=>c.id===to.sourceId).ownerName)&&cityRoster(world,to.id).length<cityCapacity(to.population))plans.push({from,to,plan});
}
const p=plans.sort((a,b)=>a.plan.weight-b.plan.weight)[0];assert.ok(p);
const probe=createServer();
await new Promise((resolve,reject)=>{probe.once('error',reject);probe.listen(0,'127.0.0.1',resolve)});
const port=String(probe.address().port);await new Promise(resolve=>probe.close(resolve));
const url='http://127.0.0.1:'+port+'/';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',port,'--strictPort'],{stdio:'inherit'});
let browser;
try{
 let ready=false;
 for(let i=0;i<60;i++){if(server.exitCode!==null)throw Error('preview exited');try{if((await fetch(url)).ok){ready=true;break}}catch{}await delay(250)}
 assert.ok(ready&&server.exitCode===null);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1440,height:1000}});page.setDefaultTimeout(30000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')console.log('browser console error:',m.text().slice(0,500))});
 await page.goto(url+'?entry=workspace',{waitUntil:'networkidle'});
 const tab=async(name)=>{const b=page.locator('[data-workspace-tab="'+name+'"]');if(await b.isVisible()&&await b.isEnabled()&&await b.getAttribute('aria-pressed')!=='true')await b.click()};
 const menu=()=>tab('menu');
 await page.locator('#source-folder').setInputFiles(root);
 await page.waitForFunction(()=>document.querySelector('#campaign-new')?.disabled===false);
 await menu();await page.locator('#campaign-new').click();
 await page.waitForFunction(()=>!document.querySelector('.strategy-panel')?.hidden);
 const webgl=await page.evaluate(()=>{const c=document.createElement('canvas');return !!(c.getContext('webgl2')||c.getContext('webgl'))});
 if(webgl)await page.waitForFunction(()=>document.querySelector('#game-canvas')?.dataset.ready==='true');
 else if(process.env.SANGO2_ALLOW_NO_WEBGL!=='1')throw Error('WebGL unavailable; graphical browser acceptance not run');
 const choose=async(id,suffix)=>{await tab(id.startsWith('#civic')?'civic':'orders');
  const value=await page.locator(id+' option').evaluateAll((opts,s)=>opts.find(o=>o.value.endsWith('/'+s))?.value,suffix);
  assert.ok(value,'expected option not found');await page.locator(id).selectOption(value);
 };
 // Exercise M3 real UI commands before the M2 regression path.
 await choose('#civic-city',p.from.sourceId);
 await tab('civic');await page.locator('#civic-count').fill('1');await tab('civic');await page.locator('#civic-buy').click();
 assert.match(await page.locator('#status').innerText(),/采购预备兵/);
 await tab('civic');await page.locator('#civic-return').click();assert.match(await page.locator('#status').innerText(),/归还兵员/);
 await tab('civic');await page.locator('#civic-fill').click();assert.match(await page.locator('#status').innerText(),/调拨兵员/);
 await tab('civic');await page.locator('#civic-governor').click();assert.match(await page.locator('#status').innerText(),/官职任命/);
 await tab('civic');await page.locator('#civic-build').click();assert.match(await page.locator('#status').innerText(),/建设完成/);
 await tab('civic');await page.locator('#civic-policy').selectOption('2');await tab('civic');await page.locator('#civic-autonomy').click();
 assert.match(await page.locator('#status').innerText(),/自治结束/);
 assert.equal(await page.locator('#civic-autonomy').isDisabled(),true);
 await choose('#dispatch-origin',p.from.sourceId);await choose('#dispatch-target',p.to.sourceId);
 await tab('orders');await page.locator('#dispatch-members input').first().check();await tab('orders');await page.locator('#dispatch-money').fill('1');
 await tab('orders');await page.locator('#dispatch-submit').click();
 await page.waitForFunction(()=>document.querySelectorAll('#army-list button').length===1);
 await tab('orders');await page.locator('#strategy-step').click();await tab('orders');assert.match(await page.locator('#strategy-clock').innerText(),/逻辑时间 1/);
 await menu();await page.locator('#campaign-save').click();assert.match(await page.locator('#status').innerText(),/已保存/);
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('sango2-remake.campaign.v11')).world);
 assert.equal(saved.strategy.armies.length,1);
 await menu();await page.locator('#campaign-new').click();await menu();await page.locator('#campaign-load').click();
 await page.waitForFunction(()=>document.querySelectorAll('#army-list button').length===1);
 await tab('orders');assert.match(await page.locator('#strategy-clock').innerText(),/逻辑时间 1/);
 for(const mode of webgl?['classic-2d','hybrid-2.5d','full-3d']:[]){
   await page.locator('#render-mode').selectOption(mode);await page.waitForFunction(mode=>{const c=document.querySelector('#game-canvas');return c?.dataset.ready==='true'&&c.dataset.mode===mode},mode);
 }
 await page.locator('#render-mode').selectOption('hybrid-2.5d');
 await tab('orders');await page.locator('#strategy-speed').selectOption('4');await tab('orders');await page.locator('#strategy-run').click();
 await page.waitForFunction(()=>document.querySelector('#army-progress')===null&&document.querySelectorAll('#army-list button').length===0,undefined,{timeout:60000});
 await tab('orders');await page.locator('#strategy-run').click();
 await menu();await page.locator('#campaign-save').click();
 const after=await page.evaluate(()=>JSON.parse(localStorage.getItem('sango2-remake.campaign.v11')).world);
 assert.equal(after.worldId,saved.worldId);assert.ok(!after.strategy.armies.some(a=>a.id===saved.strategy.armies[0].id));
 const g=after.generals.find(x=>x.id===saved.strategy.armies[0].memberIds[0]);
 assert.ok(g.cityId.endsWith('/'+p.to.sourceId));assert.equal(g.armyId,null);
 assert.deepEqual(errors,[]);
 console.log('Private browser M3/M2 PASS: import, city commands, reserve ledger, appointment, development, autonomy gate, dispatch, save/restore and arrival; no page errors; '+(webgl?'3 render modes passed':'DOM ONLY, WebGL unavailable'));
}finally{await browser?.close();server.kill()}
