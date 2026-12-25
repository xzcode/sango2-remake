import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright';
import {loadSource,REQUIRED_INI} from '../src/data/source.ts';
import {scenarios,startCampaign,cityRoster,decodeCampaign} from '../src/domain/campaign.ts';
import {planRoute} from '../src/domain/strategy.ts';
import {buildContent,learningSlot} from '../src/domain/general.ts';
import {buildSkillDirectory} from '../src/domain/skills.ts';
import {battleSnapshot} from '../src/render/battleSnapshot.ts';

const root=process.argv[2],art=process.env.V21_ART_DIR,out=process.env.V21_REPORT_DIR;if(!root||!art||!out)throw Error('provide authorized configuration directory, V21_ART_DIR and V21_REPORT_DIR');await fs.mkdir(out,{recursive:true});
const bundle=await loadSource(REQUIRED_INI.map(name=>({name,async bytes(){const b=await fs.readFile(path.join(root,name));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}})));
const catalog=buildContent(bundle),directory=buildSkillDirectory(catalog);
const plans=[];
for(const s of scenarios(bundle).filter(s=>s.id==='times2')){
 const first=s.kings.find(k=>k.selectable),w=startCampaign(bundle,s,first.id,'browser-m5-'+s.id);
 for(const from of w.cities.filter(c=>c.ownerId&&s.cities.find(x=>x.id===c.sourceId)?.flags===4)){
  const king=s.kings.find(k=>w.worldId+'/'+k.id===from.ownerId&&k.selectable);if(!king)continue;
  const candidates=cityRoster(w,from.id).flatMap(g=>{
   const src=s.generals.find(x=>x.id===g.sourceId),ids=[];
   for(let lv=1;lv<=g.runtime.level;lv++){const seq=learningSlot(src.configuration.skills,lv);if(seq!==null)ids.push(seq)}
   const entry=directory.magic.find(e=>e.sequence===52&&e.mp<=g.runtime.mp&&ids.includes(e.sequence));
   return entry&&String(src.sequence)==='199'&&g.runtime.forceSelected===2?[{g,entry}]:[];
  });
  if(!candidates.length)continue;
  for(const to of w.cities.filter(c=>c.ownerId&&c.ownerId!==from.ownerId&&cityRoster(w,c.id).some(g=>g.runtime.hp>0)&&s.cities.find(x=>x.id===c.sourceId)?.flags===4)){
   const defenders=cityRoster(w,to.id).filter(g=>g.runtime.hp>0);if(defenders[0]?.runtime.forceSelected!==1)continue;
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
const s=target.s,list=scenarios(bundle);console.log('V21 plan',JSON.stringify({scenario:s.id,king:target.king.name,actor:s.generals.find(g=>g.id===target.g.sourceId)?.name,from:s.cities.find(c=>c.id===target.from.sourceId)?.name,to:s.cities.find(c=>c.id===target.to.sourceId)?.name,skill:target.entry.sequence}));const report={scope:'Authorized private source; real application controls; no source modification; touch browser simulation',cases:[]};
const probe=createServer();await new Promise((ok,fail)=>{probe.once('error',fail);probe.listen(0,'127.0.0.1',ok)});
const port=String(probe.address().port);await new Promise(ok=>probe.close(ok));
const url='http://127.0.0.1:'+port+'/';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',port,'--strictPort'],{stdio:'inherit'});
let browser;
try{
 let ready=false;for(let i=0;i<60;i++){if(server.exitCode!==null)throw Error('preview exited');try{if((await fetch(url)).ok){ready=true;break}}catch{}await delay(250)}assert.ok(ready);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1440,height:1000},hasTouch:true});page.setDefaultTimeout(30000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url+'?entry=workspace&candidateBattle=1&battleQuality=full',{waitUntil:'networkidle'});
 const tab=async(name)=>{const b=page.locator('[data-workspace-tab="'+name+'"]');if(await b.isVisible()&&await b.isEnabled()&&await b.getAttribute('aria-pressed')!=='true')await b.click()};
 const openDetails=async()=>{const b=page.locator('.battle-quickbar [data-command="details"]');if(await b.isVisible()&&await b.getAttribute('aria-expanded')!=='true')await b.click();await tab('battle');};
 const quality=()=>page.evaluate(()=>JSON.parse(document.querySelector('#game-canvas').dataset.battleQuality));
 const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('sango2-remake.campaign.v11')).world);
 const save=async()=>{await page.locator('#quick-save').click();assert.match(await page.locator('#status').innerText(),/已保存/);return saved()};
 await page.locator('#quick-settings').click();await page.locator('#art-pack-folder').setInputFiles(art);await page.waitForFunction(()=>document.querySelector('#art-pack-install')?.disabled===false);await page.locator('#settings-close').click();
 await page.locator('#source-folder').setInputFiles(root);await page.waitForFunction(()=>document.querySelector('#campaign-new')?.disabled===false);
 // Start from the ordinary UI, not a prebuilt battle/preparation save.
 await tab('menu');await page.locator('#scenario-select').selectOption(s.id);
 await page.locator('#ruler-select').selectOption(target.king.id);
 await page.locator('#campaign-new').click();await tab('orders');
 await page.waitForFunction(()=>document.querySelector('#game-canvas')?.dataset.ready==='true');
 const choose=async(id,suffix)=>{
  const v=await page.locator(id+' option').evaluateAll((opts,suffix)=>opts.find(o=>o.value.endsWith('/'+suffix))?.value,suffix);
  assert.ok(v);await page.locator(id).selectOption(v);
 };
 await choose('#dispatch-origin',target.from.sourceId);await choose('#dispatch-target',target.to.sourceId);
 const member=await page.locator('#dispatch-members input').evaluateAll((opts,id)=>opts.find(o=>o.value.endsWith('/'+id))?.value,target.g.sourceId);
 assert.ok(member);
 await page.locator('#dispatch-members input').evaluateAll((opts,value)=>opts.find(o=>o.value===value).click(),member);
 await page.locator('#dispatch-submit').click();
 // Bounded batches of real single-step DOM actions, no direct state writes.
 const steps=async(n)=>page.evaluate(n=>{let count=0;const button=document.querySelector('#strategy-step');for(let i=0;i<n&&!button.disabled;i++){button.click();count++}return count},n);
 assert.equal(await steps(3),3);
 const inTransit=await save();assert.equal(inTransit.strategy.tick,3);
 assert.equal(inTransit.strategy.armies.filter(a=>a.kingId===inTransit.playerKingId).length,1);
 assert.equal(inTransit.battle,null);
 await page.locator('#quick-load').click();assert.deepEqual(await save(),inTransit);
 await tab('orders');
 let stepped=0;
 for(let i=0;i<100;i++){
  if(await page.locator('#encounter-list button:enabled').count())break;
  const n=await steps(4);stepped+=n;
  assert.ok(n>0,'strategic UI stopped before player encounter');
 }
 assert.ok(await page.locator('#encounter-list button:enabled').count(),'no encounter after natural march');
 await page.locator('#encounter-list button:enabled').first().click();
 await page.getByRole('button',{name:'进入战前准备',exact:true}).click();
 await page.waitForFunction(()=>!document.querySelector('#battle-prepare')?.hidden&&document.querySelector('#battle-start')?.disabled===false);
 console.log('Natural UI dispatch, mid-route save/reload and hostile contact passed:',s.id,'ticks',stepped+3);
 await tab('battle');await page.locator('#battle-start').click();await page.waitForFunction(()=>!document.querySelector('#battle-active')?.hidden&&document.querySelector('#game-canvas')?.dataset.ready==='true');
 await page.waitForFunction(()=>{const c=document.querySelector('#game-canvas'),p=k=>JSON.parse(c.dataset[k]||'{}');return p('officerRigStats').actors>=1&&p('spearRigStats').actors>0&&p('troopRigStats').actors>0});
 await openDetails();
 assert.equal(await page.locator('#hud-battle .officer-portrait:visible').count(),2);
 await openDetails();await page.locator('#magic-choice').selectOption(String(target.entry.sequence));
 assert.equal(await page.locator('#magic-cast').isDisabled(),false,'naturally learned skill unavailable');
 await page.locator('#magic-cast').click();await page.locator('#battle-step').click();
 const first=await save();assert.equal(first.battle.tick,1);assert.equal(first.battle.skills.casts[0].paid,target.entry.mp);
 const visual=battleSnapshot(first,s),caster=first.battle.skills.casts[0],family=directory.magic.find(e=>e.sequence===caster.sequence).family;
 assert.ok(visual.effects.some(e=>e.family===family&&e.sequence===caster.sequence));
 assert.ok(visual.entities.every(e=>e.forceMask===first.battle.sides[e.side===0?first.battle.playerSide:1-first.battle.playerSide].force));
 console.log('Real battle HUD, troop profiles and learned cast passed');
 const initialRender=await page.evaluate(()=>{const c=document.querySelector('#game-canvas'),p=k=>JSON.parse(c.dataset[k]||'null');return {officer:p('officerRigStats'),spear:p('spearRigStats'),troop:p('troopRigStats'),sprite:p('spriteBatchStats'),quality:p('battleQuality'),scene:c.dataset.scene};});
 assert.ok(initialRender.officer.actors>=1&&initialRender.spear.actors>0&&initialRender.troop.actors>0);
 report.cases.push({case:'real-source-battle',tick:first.battle.tick,units:first.battle.units.length,render:initialRender,paid:first.battle.skills.casts[0].paid});
 await page.screenshot({path:path.join(out,'campaign-battle.jpg'),type:'jpeg',quality:90});
 await page.locator('#quick-load').click();await page.waitForFunction(()=>!document.querySelector('#battle-active')?.hidden);await openDetails();
 assert.deepEqual(await save(),first);
 // Same campaign and same paused battle at landscape dimensions: compare actual buffer size.
 await page.setViewportSize({width:844,height:390});await page.waitForFunction(()=>{const q=JSON.parse(document.querySelector('#game-canvas').dataset.battleQuality);return q.cssWidth<=844&&q.height>0});
 const full=await quality();assert.equal(full.scale,1);assert.ok(full.touch);
 await page.locator('#quick-settings').click();await page.locator('#battle-quality').selectOption('balanced');await page.locator('#settings-close').click();
 await page.waitForFunction(()=>JSON.parse(document.querySelector('#game-canvas').dataset.battleQuality).scale===1.25);
 const balanced=await quality();assert.ok(balanced.width*balanced.height<full.width*full.height*.7);
 assert.deepEqual(await save(),first);
 await page.screenshot({path:path.join(out,'campaign-mobile-balanced.jpg'),type:'jpeg',quality:90});
 report.cases.push({case:'mobile-buffer',full,balanced,pixelRatio:balanced.width*balanced.height/(full.width*full.height)});
 await page.setViewportSize({width:1440,height:1000});await openDetails();
 await page.locator('#battle-withdraw').click();await page.locator('#battle-speed').selectOption('12');await page.locator('#battle-run').click();
 await page.waitForFunction(()=>!document.querySelector('#battle-settle')?.hidden,undefined,{timeout:60000});
 const finished=await save();assert.ok(finished.battle.result);assert.deepEqual(finished.strategy,first.strategy);assert.deepEqual(finished.generals,first.generals);
 await openDetails();await page.locator('#battle-settle').click();await page.waitForFunction(()=>document.querySelector('#battle-active')?.hidden);
 const settled=await save();assert.equal(settled.battle,null);assert.equal(settled.worldId,first.worldId);assert.equal(settled.strategy.tick,first.strategy.tick);assert.equal(settled.settlement.totalRounds,first.settlement.totalRounds+1);assert.equal(settled.settlement.receipts.at(-1).battleId,first.battle.id);
 await page.waitForFunction(()=>document.querySelector('#game-canvas')?.dataset.ready==='true'&&document.querySelector('#game-canvas')?.dataset.scene==='strategy');
 // Reload the committed result, then execute a strategic command if no other encounter holds time.
 await page.locator('#quick-load').click();assert.deepEqual(await save(),settled);
 await tab('orders');
 let continued=false;
 if(await page.locator('#strategy-step').isEnabled()){
  assert.equal(await steps(1),1);
  const resumed=await save();assert.equal(resumed.strategy.tick,settled.strategy.tick+1);assert.equal(resumed.worldId,settled.worldId);continued=true;
 }
 const raw=await page.evaluate(()=>localStorage.getItem('sango2-remake.campaign.v11'));assert.ok(decodeCampaign(raw,bundle,list));
 assert.deepEqual(errors,[]);report.cases.push({case:'settled',battleId:first.battle.id,resolution:settled.settlement.receipts.at(-1).resolution,continued,rounds:settled.settlement.totalRounds,strategyQuality:await quality()});assert.equal((await quality()).scale,1);report.pass=true;await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log('V21 CAMPAIGN PASS',JSON.stringify(report.cases.map(c=>({case:c.case,units:c.units,pixelRatio:c.pixelRatio,full:c.full,balanced:c.balanced,resolution:c.resolution,continued:c.continued,officer:c.render?.officer?.actors,spear:c.render?.spear?.actors,troop:c.render?.troop?.actors,paid:c.paid}))));
}finally{await browser?.close();server.kill()}
