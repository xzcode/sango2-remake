import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright';
import {loadSource,REQUIRED_INI} from '../src/data/source.ts';
import {scenarios,startCampaign,cityRoster} from '../src/domain/campaign.ts';
import {planRoute} from '../src/domain/strategy.ts';
const root=process.argv[2];if(!root)throw Error('provide authorized configuration directory');
const bundle=await loadSource(REQUIRED_INI.map(name=>({name,async bytes(){const b=await fs.readFile(path.join(root,name));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}})));
const s=scenarios(bundle)[0],king=s.kings.find(k=>k.selectable),w=startCampaign(bundle,s,king.id,'browser-m6');
const plans=[];
for(const from of w.cities.filter(c=>c.ownerId===w.playerKingId&&cityRoster(w,c.id).some(g=>g.runtime.hp>0)))for(const to of w.cities.filter(c=>c.ownerId&&c.ownerId!==w.playerKingId&&cityRoster(w,c.id).some(g=>g.runtime.hp>0))){
 const p=planRoute(s,from.sourceId,to.sourceId);if(!p||p.cityIds.slice(1,-1).some(id=>w.cities.some(c=>c.sourceId===id&&c.ownerId&&c.ownerId!==w.playerKingId&&s.cities.find(x=>x.id===id)?.flags===4)))continue;
 plans.push({from,to,p,defenders:cityRoster(w,to.id).filter(g=>g.runtime.hp>0).length});
}
const target=plans.sort((a,b)=>a.defenders-b.defenders||a.p.weight-b.p.weight)[0];assert.ok(target);
const probe=createServer();await new Promise((ok,fail)=>{probe.once('error',fail);probe.listen(0,'127.0.0.1',ok)});
const port=String(probe.address().port);await new Promise(ok=>probe.close(ok));
const url='http://127.0.0.1:'+port+'/';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',port,'--strictPort'],{stdio:'inherit'});
let browser;
try{
 let ready=false;for(let i=0;i<60;i++){if(server.exitCode!==null)throw Error('preview exited');try{if((await fetch(url)).ok){ready=true;break}}catch{}await delay(250)}assert.ok(ready&&server.exitCode===null);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1440,height:1000}});page.setDefaultTimeout(30000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url+'?entry=workspace',{waitUntil:'networkidle'});
 const tab=async(name)=>{const b=page.locator('[data-workspace-tab="'+name+'"]');if(await b.isVisible()&&await b.isEnabled()&&await b.getAttribute('aria-pressed')!=='true')await b.click()};
 const menu=()=>tab('menu');
 await page.locator('#source-folder').setInputFiles(root);
 await page.waitForFunction(()=>document.querySelector('#campaign-new')?.disabled===false);
 await menu();await page.locator('#campaign-new').click();await page.waitForFunction(()=>!document.querySelector('.strategy-panel')?.hidden);
 const webgl=await page.evaluate(()=>{const c=document.createElement('canvas');return !!(c.getContext('webgl2')||c.getContext('webgl'))});
 if(webgl)await page.waitForFunction(()=>document.querySelector('#game-canvas')?.dataset.ready==='true');
 else if(process.env.SANGO2_ALLOW_NO_WEBGL!=='1')throw Error('WebGL unavailable');
 const choose=async(id,suffix)=>{await tab(id.startsWith('#civic')?'civic':'orders');const v=await page.locator(id+' option').evaluateAll((opts,s)=>opts.find(o=>o.value.endsWith('/'+s))?.value,suffix);assert.ok(v);await page.locator(id).selectOption(v)};
 await choose('#dispatch-origin',target.from.sourceId);await choose('#dispatch-target',target.to.sourceId);
 await tab('orders');await page.locator('#dispatch-members input').first().check();await tab('orders');await page.locator('#dispatch-submit').click();
 await tab('orders');await page.locator('#strategy-speed').selectOption('4');await tab('orders');await page.locator('#strategy-run').click();
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('#encounter-list button')).some(b=>!b.disabled),undefined,{timeout:60000});
 await tab('orders');await page.locator('#encounter-list button:enabled').first().click();
 await page.getByRole('button',{name:'进入战前准备',exact:true}).click();
 await tab('battle');await page.locator('#battle-start').click();await page.waitForFunction(()=>!document.querySelector('#battle-active')?.hidden);
 await tab('battle');await page.locator('#battle-orders button[data-order=charge]').click();await tab('battle');await page.locator('#battle-group').selectOption('0');await tab('battle');await page.locator('#battle-orders button[data-order=advance]').click();
 await tab('battle');await page.locator('#battle-step').click();await tab('battle');assert.match(await page.locator('#battle-timer').innerText(),/战斗时间 1 /);
 await menu();await page.locator('#campaign-save').click();assert.match(await page.locator('#status').innerText(),/已保存/);
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('sango2-remake.campaign.v11')).world);
 assert.equal(saved.battle.tick,1);assert.ok(saved.battle.units.length>2);
 await menu();await page.locator('#campaign-new').click();await menu();await page.locator('#campaign-load').click();
 await page.waitForFunction(()=>!document.querySelector('#battle-active')?.hidden);
 await tab('battle');assert.match(await page.locator('#battle-timer').innerText(),/战斗时间 1 /);
 if(webgl)for(const mode of ['classic-2d','hybrid-2.5d','full-3d']){
   await page.locator('#render-mode').selectOption(mode);await page.waitForFunction(mode=>{const c=document.querySelector('#game-canvas');return c?.dataset.ready==='true'&&c.dataset.scene==='battle'&&c.dataset.mode===mode},mode);
 }
 await tab('battle');await page.locator('#battle-speed').selectOption('12');await tab('battle');await page.locator('#battle-run').click();
 await page.waitForFunction(()=>document.querySelector('#battle-result')?.textContent?.includes('确认后结算当前回合'),undefined,{timeout:60000});
 await menu();await page.locator('#campaign-save').click();const after=await page.evaluate(()=>JSON.parse(localStorage.getItem('sango2-remake.campaign.v11')).world);
 assert.equal(after.worldId,saved.worldId);assert.ok(after.battle.result);assert.deepEqual(after.strategy,saved.strategy);assert.deepEqual(after.generals,saved.generals);
 // M6: submit the actual outcome once, and resume the same strategic world.
 const battleId=after.battle.id,originalTick=after.strategy.tick,initialReceiptCount=after.settlement.totalRounds;
 await tab('battle');await page.locator('#battle-settle').click();
 await page.waitForFunction(()=>document.querySelector('#battle-active')?.hidden);
 await menu();await page.locator('#campaign-save').click();assert.match(await page.locator('#status').innerText(),/已保存/);
 let settled=await page.evaluate(()=>JSON.parse(localStorage.getItem('sango2-remake.campaign.v11')).world);
 assert.equal(settled.battle,null);assert.equal(settled.worldId,after.worldId);assert.equal(settled.strategy.tick,originalTick);
 assert.equal(settled.settlement.totalRounds,initialReceiptCount+1);
 assert.equal(settled.settlement.receipts.at(-1).battleId,battleId);
 assert.equal(settled.settlement.receipts.at(-1).round.length,2);
 if(webgl)await page.waitForFunction(()=>document.querySelector('#game-canvas')?.dataset.ready==='true'&&document.querySelector('#game-canvas')?.dataset.scene==='strategy');
 const old=settled;
 await menu();await page.locator('#campaign-new').click();await menu();await page.locator('#campaign-load').click();
 await page.waitForFunction(()=>!document.querySelector('.settlement-panel')?.hidden);
 await menu();await page.locator('#campaign-save').click();
 settled=await page.evaluate(()=>JSON.parse(localStorage.getItem('sango2-remake.campaign.v11')).world);assert.deepEqual(settled,old);
 // If the first duel did not end the encounter, the next roster is now available.
 if(settled.settlement.receipts.at(-1).resolution==='continue'){
  assert.equal(await page.locator('#battle-start').isEnabled(),true);
  await tab('battle');await page.locator('#battle-start').click();await page.waitForFunction(()=>!document.querySelector('#battle-active')?.hidden);
  await tab('battle');await page.locator('#battle-withdraw').click();await tab('battle');await page.locator('#battle-speed').selectOption('12');await tab('battle');await page.locator('#battle-run').click();
  await page.waitForFunction(()=>!document.querySelector('#battle-settle')?.hidden,undefined,{timeout:60000});
  await tab('battle');await page.locator('#battle-settle').click();await menu();await page.locator('#campaign-save').click();
  settled=await page.evaluate(()=>JSON.parse(localStorage.getItem('sango2-remake.campaign.v11')).world);
  assert.equal(settled.battle,null);assert.equal(settled.settlement.totalRounds,initialReceiptCount+2);
 }
 assert.ok(settled.settlement.receipts.at(-1).resolution!=='continue');
 const cap=settled.settlement.prisoners.find(p=>p.captorKingId===settled.playerKingId);
 if(cap&&await page.locator('#prisoner-release').isEnabled()){
  await tab('settlement');await page.locator('#prisoner-choice').selectOption(cap.generalId);await tab('settlement');await page.locator('#prisoner-release').click();await menu();await page.locator('#campaign-save').click();
  const released=await page.evaluate(()=>JSON.parse(localStorage.getItem('sango2-remake.campaign.v11')).world);
  assert.ok(!released.settlement.prisoners.some(p=>p.generalId===cap.generalId));assert.equal(released.generals.find(g=>g.id===cap.generalId).status,'野');
  settled=released;
 }
 assert.ok(!settled.strategy.encounters.some(e=>e.id===after.battle.encounterId));
 if(await page.locator('#strategy-step').isEnabled()){
  await tab('orders');await page.locator('#strategy-step').click();await menu();await page.locator('#campaign-save').click();
  const continued=await page.evaluate(()=>JSON.parse(localStorage.getItem('sango2-remake.campaign.v11')).world);
  assert.equal(continued.worldId,settled.worldId);assert.equal(continued.strategy.tick,settled.strategy.tick+1);
 }
 assert.deepEqual(errors,[]);console.log('Private M6 browser PASS: natural dispatch, combat, V11 reload, actual result submission, strategic return/reload and continuation; '+(webgl?'three modes':'DOM ONLY, WebGL unavailable'));
}finally{await browser?.close();server.kill()}
