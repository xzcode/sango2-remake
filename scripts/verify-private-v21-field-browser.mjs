import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright';
import {loadSource,REQUIRED_INI} from '../src/data/source.ts';
import {scenarios,startCampaign,cityRoster,encodeCampaign,decodeCampaign} from '../src/domain/campaign.ts';
import {planRoute,dispatchArmy,advanceStrategy,prepareEncounter,validateStrategy} from '../src/domain/strategy.ts';
import {buildContent} from '../src/domain/general.ts';
import {startBattle,battleRoster,castBattleMagic,setBattleOrder,advanceBattle} from '../src/domain/battle.ts';
import {settleBattle,validateSettlement} from '../src/domain/settlement.ts';
import {battleSnapshot} from '../src/render/battleSnapshot.ts';

const root=process.argv[2],out=process.env.V21_REPORT_DIR,art=process.env.V21_ART_DIR;
if(!root||!out||!art)throw Error('authorized configuration directory and V21_REPORT_DIR required');
await fs.mkdir(out,{recursive:true});
const bundle=await loadSource(REQUIRED_INI.map(name=>({name,async bytes(){const b=await fs.readFile(path.join(root,name));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}})));
const list=scenarios(bundle),catalog=buildContent(bundle),s=list.find(x=>x.id==='times2');assert.ok(s);
const base=startCampaign(bundle,s,s.kings.find(k=>k.selectable).id,'v21-field-scan');
const cityName=id=>s.cities.find(c=>c.id===id)?.name;
const sourceGeneral=g=>s.generals.find(x=>x.id===g.sourceId);
const candidates=[];
for(const from of base.cities.filter(c=>c.ownerId&&s.cities.find(x=>x.id===c.sourceId)?.flags===4)){
 const king=s.kings.find(k=>base.worldId+'/'+k.id===from.ownerId&&k.selectable);if(!king)continue;
 const actor=cityRoster(base,from.id).find(g=>String(sourceGeneral(g)?.sequence)==='199'&&g.runtime?.hp>0&&g.runtime.forceSelected===2);if(!actor)continue;
 for(const to of base.cities.filter(c=>c.ownerId&&c.ownerId!==from.ownerId&&s.cities.find(x=>x.id===c.sourceId)?.flags===4)){
  const defender=cityRoster(base,to.id).find(g=>g.runtime?.hp>0&&g.runtime.forceSelected===1);if(!defender)continue;
  const p=planRoute(s,from.sourceId,to.sourceId),q=planRoute(s,to.sourceId,from.sourceId);if(!p||!q||p.routeIds.join('|')!==q.routeIds.slice().reverse().join('|'))continue;
  candidates.push({from,to,king,actor,defender,p});
 }
}
const env=(w,issuerKingId=w.playerKingId)=>({worldId:w.worldId,expectedRevision:w.revision,issuerKingId});
let chosen=null;
for(const c of candidates.sort((a,b)=>a.p.weight-b.p.weight)){
 const id='v21-field-source',map=x=>id+'/'+x.sourceId,initial=startCampaign(bundle,s,c.king.id,id);
 let w=dispatchArmy(initial,s,{...env(initial),fromCityId:map(c.from),destinationCityId:map(c.to),memberIds:[map(c.actor)],money:0});
 const enemy=w.cities.find(x=>x.id===map(c.to)).ownerId;
 w=dispatchArmy(w,s,{...env(w,enemy),fromCityId:map(c.to),destinationCityId:map(c.from),memberIds:[map(c.defender)],money:0});
 for(let i=0;i<400&&!w.strategy.encounters.length;i++)w=advanceStrategy(w,s,1);
 const e=w.strategy.encounters.find(x=>x.kind==='army');if(!e)continue;
 chosen={w,e,c,initial};break;
}
assert.ok(chosen,'no actual road encounter from legal opposing dispatches');

const {c,initial}=chosen,map=x=>initial.worldId+'/'+x.sourceId;
let transit=dispatchArmy(initial,s,{...env(initial),fromCityId:map(c.from),destinationCityId:map(c.to),memberIds:[map(c.actor)],money:0});
const enemy=transit.cities.find(x=>x.id===map(c.to)).ownerId;
transit=dispatchArmy(transit,s,{...env(transit,enemy),fromCityId:map(c.to),destinationCityId:map(c.from),memberIds:[map(c.defender)],money:0});
transit=advanceStrategy(transit,s,3);assert.equal(transit.strategy.encounters.length,0);
const imported=encodeCampaign(transit,bundle,s);
const report={scope:'Original authorized source, two legal domain dispatch commands seeded in a validated imported save at strategic tick3. Subsequent contact, preparation, battle, cast, victory and settlement through production browser UI; not device FPS.',cases:[],plan:{scenario:s.id,actor:sourceGeneral(c.actor).name,defender:sourceGeneral(c.defender).name,from:cityName(c.from.sourceId),to:cityName(c.to.sourceId)}};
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
 // Load a genuine pre-contact save through the application's normal import UI.
 await tab('menu');await page.locator('#campaign-import').setInputFiles({name:'field-transit.json',mimeType:'application/json',buffer:Buffer.from(imported)});
 await page.waitForFunction(()=>document.querySelector('#quick-save')?.disabled===false);
 await tab('orders');await page.waitForFunction(()=>document.querySelector('#game-canvas')?.dataset.ready==='true');
 assert.deepEqual(await save(),transit);
 // Bounded batches of real single-step DOM actions, no direct state writes.
 const steps=async(n)=>page.evaluate(n=>{let count=0;const button=document.querySelector('#strategy-step');for(let i=0;i<n&&!button.disabled;i++){button.click();count++}return count},n);

 const inTransit=await save();assert.equal(inTransit.strategy.tick,3);
 assert.equal(inTransit.strategy.armies.length,2);assert.equal(inTransit.strategy.armies.filter(a=>a.kingId===inTransit.playerKingId).length,1);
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
 console.log('Imported legal dispatch, mid-route save/reload and UI hostile contact passed:',s.id,'ticks',stepped+3);
 await tab('battle');await page.locator('#battle-start').click();await page.waitForFunction(()=>!document.querySelector('#battle-active')?.hidden&&document.querySelector('#game-canvas')?.dataset.ready==='true');
 await page.waitForFunction(()=>{const c=document.querySelector('#game-canvas'),p=k=>JSON.parse(c.dataset[k]||'{}');return p('officerRigStats').actors>=1&&p('spearRigStats').actors>0&&p('troopRigStats').actors>0});
 await openDetails();
 assert.equal(await page.locator('#hud-battle .officer-portrait:visible').count(),2);
 await openDetails();await page.locator('#magic-choice').selectOption('52');
 assert.equal(await page.locator('#magic-cast').isDisabled(),false,'naturally learned skill unavailable');
 await page.locator('#magic-cast').click();await page.locator('#battle-step').click();
 const first=await save();assert.equal(first.battle.tick,1);assert.equal(first.battle.skills.casts[0].paid,22);
 assert.equal(first.battle.terrain,'field');const visual=battleSnapshot(first,s),caster=first.battle.skills.casts[0],family=first.battle.skills.books[caster.side].magic.find(e=>e.sequence===caster.sequence).family;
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
 await page.locator('#battle-group').selectOption('all-soldiers');await page.locator('#battle-orders [data-order=charge]').click();
 await page.locator('#battle-group').selectOption('0');await page.locator('#battle-orders [data-order=advance]').click();
 await page.locator('#battle-speed').selectOption('12');await page.locator('#battle-run').click();
 await page.waitForFunction(()=>!document.querySelector('#battle-settle')?.hidden,undefined,{timeout:60000});
 const finished=await save();assert.ok(finished.battle.result);assert.notEqual(finished.battle.result.reason,'withdrawal');report.cases.push({case:'natural-result',tick:finished.battle.tick,result:finished.battle.result});await page.screenshot({path:path.join(out,'field-result.jpg'),type:'jpeg',quality:90});assert.deepEqual(finished.strategy,first.strategy);assert.deepEqual(finished.generals,first.generals);
 await openDetails();await page.locator('#battle-settle').click();await page.waitForFunction(()=>document.querySelector('#battle-active')?.hidden);
 const settled=await save();assert.equal(settled.battle,null);assert.equal(settled.settlement.receipts.at(-1).resolution,'road-cleared');assert.equal(settled.worldId,first.worldId);assert.equal(settled.strategy.tick,first.strategy.tick);assert.equal(settled.settlement.totalRounds,first.settlement.totalRounds+1);assert.equal(settled.settlement.receipts.at(-1).battleId,first.battle.id);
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
 assert.deepEqual(errors,[]);report.cases.push({case:'settled',battleId:first.battle.id,resolution:settled.settlement.receipts.at(-1).resolution,continued,rounds:settled.settlement.totalRounds,strategyQuality:await quality()});assert.equal((await quality()).scale,1);report.pass=true;await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log('V21 FIELD BROWSER PASS',JSON.stringify(report.cases.map(c=>({case:c.case,units:c.units,pixelRatio:c.pixelRatio,full:c.full,balanced:c.balanced,resolution:c.resolution,continued:c.continued,officer:c.render?.officer?.actors,spear:c.render?.spear?.actors,troop:c.render?.troop?.actors,paid:c.paid}))));
}finally{await browser?.close();server.kill()}
