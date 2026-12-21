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
import {buildContent,learningSlot} from '../src/domain/general.ts';
import {buildSkillDirectory} from '../src/domain/skills.ts';
import {isBatch4Magic} from '../src/domain/skillProfiles.ts';
const root=process.argv[2];if(!root)throw Error('provide authorized configuration directory');
const bundle=await loadSource(REQUIRED_INI.map(name=>({name,async bytes(){const b=await fs.readFile(path.join(root,name));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}})));
const catalog=buildContent(bundle),directory=buildSkillDirectory(catalog);
const plans=[];
for(const s of scenarios(bundle)){
 const first=s.kings.find(k=>k.selectable),w=startCampaign(bundle,s,first.id,'browser-m5-'+s.id);
 for(const from of w.cities.filter(c=>c.ownerId&&s.cities.find(x=>x.id===c.sourceId)?.flags===4)){
  const king=s.kings.find(k=>w.worldId+'/'+k.id===from.ownerId&&k.selectable);if(!king)continue;
  const candidates=cityRoster(w,from.id).flatMap(g=>{
   const src=s.generals.find(x=>x.id===g.sourceId),ids=[];
   for(let lv=1;lv<=g.runtime.level;lv++){const seq=learningSlot(src.configuration.skills,lv);if(seq!==null)ids.push(seq)}
   const entry=directory.magic.find(e=>isBatch4Magic(e.sequence)&&e.mp<=g.runtime.mp&&ids.includes(e.sequence));
   return entry?[{g,entry}]:[];
  });
  if(!candidates.length)continue;
  for(const to of w.cities.filter(c=>c.ownerId&&c.ownerId!==from.ownerId&&cityRoster(w,c.id).some(g=>g.runtime.hp>0)&&s.cities.find(x=>x.id===c.sourceId)?.flags===4)){
   const defenders=cityRoster(w,to.id).filter(g=>g.runtime.hp>0);
   const advisor=defenders.find(g=>g.id===w.civic.cities.find(c=>c.cityId===to.id)?.advisorId)??[...defenders].sort((a,b)=>b.runtime.int-a.runtime.int||a.id.localeCompare(b.id))[0];
   const src=s.generals.find(g=>g.id===advisor?.sourceId);
   const firstWise=src?Array.from({length:advisor.runtime.level},(_,i)=>learningSlot(src.configuration.wiseSkills,i+1)).filter(id=>id!==null)[0]:null;
   const exec=directory.wise.find(e=>e.sequence===firstWise)?.execute;
   if(exec===33||exec===64)continue;
   const p=planRoute(s,from.sourceId,to.sourceId);if(!p||p.cityIds.slice(1,-1).some(id=>w.cities.some(c=>c.sourceId===id&&c.ownerId&&c.ownerId!==from.ownerId&&s.cities.find(x=>x.id===id)?.flags===4)))continue;
   plans.push({s,king,from,to,p,...candidates[0]});
  }
 }
}
const target=plans.sort((a,b)=>a.p.weight-b.p.weight)[0];assert.ok(target);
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
 await page.locator('#scenario-select').selectOption(target.s.id);await page.locator('#ruler-select').selectOption(target.king.id);
 await menu();await page.locator('#campaign-new').click();await page.waitForFunction(()=>!document.querySelector('.strategy-panel')?.hidden);
 const webgl=await page.evaluate(()=>{const c=document.createElement('canvas');return !!(c.getContext('webgl2')||c.getContext('webgl'))});
 if(webgl)await page.waitForFunction(()=>document.querySelector('#game-canvas')?.dataset.ready==='true');
 else if(process.env.SANGO2_ALLOW_NO_WEBGL!=='1')throw Error('WebGL unavailable');
 const choose=async(id,suffix)=>{await tab(id.startsWith('#civic')?'civic':'orders');const v=await page.locator(id+' option').evaluateAll((opts,s)=>opts.find(o=>o.value.endsWith('/'+s))?.value,suffix);assert.ok(v);await page.locator(id).selectOption(v)};
 await choose('#dispatch-origin',target.from.sourceId);await choose('#dispatch-target',target.to.sourceId);
 const memberValue=await page.locator('#dispatch-members input').evaluateAll((xs,id)=>xs.find(x=>x.value.endsWith('/'+id))?.value,target.g.sourceId);
 assert.ok(memberValue);await page.locator('#dispatch-members input').evaluateAll((xs,value)=>{const x=xs.find(x=>x.value===value);x.click()},memberValue);await tab('orders');await page.locator('#dispatch-submit').click();
 await tab('orders');await page.locator('#strategy-speed').selectOption('4');await tab('orders');await page.locator('#strategy-run').click();
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('#encounter-list button')).some(b=>!b.disabled),undefined,{timeout:60000});
 await tab('orders');await page.locator('#encounter-list button:enabled').first().click();
 await page.getByRole('button',{name:'进入战前准备',exact:true}).click();
 await tab('battle');await page.locator('#battle-start').click();await page.waitForFunction(()=>!document.querySelector('#battle-active')?.hidden);
 await tab('battle');await page.locator('#magic-choice').selectOption(String(target.entry.sequence));
 assert.equal(await page.locator('#magic-cast').isDisabled(),false);
 await tab('battle');await page.locator('#magic-cast').click();assert.match(await page.locator('#status').innerText(),/已支付/);
 await tab('battle');await page.locator('#battle-step').click();await tab('battle');assert.match(await page.locator('#battle-timer').innerText(),/战斗时间 1 /);
 await menu();await page.locator('#campaign-save').click();assert.match(await page.locator('#status').innerText(),/已保存/);
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('sango2-remake.campaign.v11')).world);
 assert.equal(saved.battle.tick,1);assert.equal(saved.battle.skills.casts[0].paid,target.entry.mp);assert.equal(saved.battle.skills.casts[0].status,'active');
 await menu();await page.locator('#campaign-new').click();await menu();await page.locator('#campaign-load').click();
 await page.waitForFunction(()=>!document.querySelector('#battle-active')?.hidden);
 await tab('battle');assert.match(await page.locator('#battle-timer').innerText(),/战斗时间 1 /);
 if(webgl)for(const mode of ['classic-2d','hybrid-2.5d','full-3d']){
   await page.locator('#render-mode').selectOption(mode);await page.waitForFunction(mode=>{const c=document.querySelector('#game-canvas');return c?.dataset.ready==='true'&&c.dataset.scene==='battle'&&c.dataset.mode===mode},mode);
 }
 await tab('battle');await page.locator('#battle-speed').selectOption('12');await tab('battle');await page.locator('#battle-run').click();
 await page.waitForFunction(()=>document.querySelector('#skill-history')?.textContent?.match(/完成|无效果|中断/),undefined,{timeout:60000});
 if(await page.locator('#battle-run').isEnabled()&&await page.locator('#battle-run').innerText()==='暂停战斗时间'){await tab('battle');await page.locator('#battle-run').click()}
 await menu();await page.locator('#campaign-save').click();
 const afterSkill=await page.evaluate(()=>JSON.parse(localStorage.getItem('sango2-remake.campaign.v11')).world);
 assert.notEqual(afterSkill.battle.skills.casts[0].status,'active');assert.equal(afterSkill.battle.skills.casts[0].paid,target.entry.mp);
 if(!afterSkill.battle.result){
  await tab('battle');await page.locator('#battle-group').selectOption('all-soldiers');await tab('battle');await page.locator('#battle-orders button[data-order=charge]').click();await tab('battle');await page.locator('#battle-group').selectOption('0');await tab('battle');await page.locator('#battle-orders button[data-order=advance]').click();
  await tab('battle');await page.locator('#battle-run').click();
 }
 await page.waitForFunction(()=>document.querySelector('#battle-result')?.textContent?.includes('确认后结算当前回合'),undefined,{timeout:60000});
 await menu();await page.locator('#campaign-save').click();const after=await page.evaluate(()=>JSON.parse(localStorage.getItem('sango2-remake.campaign.v11')).world);
 assert.equal(after.worldId,saved.worldId);assert.ok(after.battle.result);assert.deepEqual(after.strategy,saved.strategy);assert.deepEqual(after.generals,saved.generals);
 assert.deepEqual(errors,[]);console.log('Private M5 browser PASS: natural learned skill, payment, active task V11 restore, task completion and battle result; '+(webgl?'three modes':'DOM ONLY, WebGL unavailable'));
}finally{await browser?.close();server.kill()}
