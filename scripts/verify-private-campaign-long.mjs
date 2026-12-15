import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {loadSource,SOURCE_HASHES} from '../src/data/source.ts';
import {scenarios,startCampaign,cityRoster,encodeCampaign,decodeCampaign} from '../src/domain/campaign.ts';
import {dispatchArmy,planRoute,prepareEncounter,cityCapacity} from '../src/domain/strategy.ts';
import {battleRoster,startBattle,setBattleOrder,advanceBattle} from '../src/domain/battle.ts';
import {applyCivic,advanceCampaign,playerEncounter} from '../src/domain/civic.ts';
import {settleBattle,resolveUncontested} from '../src/domain/settlement.ts';
import {campaignEnded} from '../src/domain/chronicle.ts';
import {buildContent} from '../src/domain/general.ts';
const root=process.argv[2];if(!root)throw Error('provide authorized source directory');
const selected=process.argv[3]??'times5',years=Number(process.argv[4]??3),policy=process.argv[5]??'offensive';
if(!Number.isInteger(years)||years<1||years>30||!['offensive','defensive'].includes(policy))throw Error('invalid test limits');
const bundle=await loadSource(Object.keys(SOURCE_HASHES).map(name=>({name:path.basename(name),async bytes(){const b=await fs.readFile(path.join(root,name));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}})));
const list=scenarios(bundle),catalog=buildContent(bundle);
if(selected!=='all'&&!list.some(s=>s.id===selected))throw Error('unknown scenario');
const env=w=>({worldId:w.worldId,expectedRevision:w.revision,issuerKingId:w.playerKingId});
const digest=w=>createHash('sha256').update(JSON.stringify(w)).digest('hex');
const econ=(s,c)=>s.cities.find(x=>x.id===c.sourceId)?.flags===4;
const stats=w=>({tick:w.strategy.tick,year:w.year,revision:w.revision,rounds:w.settlement.totalRounds,encounters:w.settlement.totalEncounters,playerCities:w.cities.filter(c=>c.ownerId===w.playerKingId).length,active:w.chronicle.factions.filter(f=>['active','exiled'].includes(f.status)).length,ending:w.chronicle.ending?.result??null});
function roundTrip(w,s){
 const raw=encodeCampaign(w,bundle,s),n=decodeCampaign(raw,bundle,list);assert.deepEqual(n,w);return {n,bytes:Buffer.byteLength(raw)};
}
function playerRound(w,s,e){
 if(e.state==='pending')w=prepareEncounter(w,{...env(w),encounterId:e.id});
 const r=battleRoster(w,e.id);
 if(!r.player.length||!r.enemy.length)return resolveUncontested(w,s,catalog,{...env(w),encounterId:e.id});
 const g=[...r.player].sort((a,b)=>b.runtime.hp-a.runtime.hp||b.runtime.str-a.runtime.str||a.id.localeCompare(b.id))[0];
 w=startBattle(w,s,{...env(w),encounterId:e.id,generalId:g.id,formation:g.runtime.formationSelected},catalog);
 try{w=setBattleOrder(w,{...env(w),battleId:w.battle.id,group:'all-soldiers',order:'charge'});w=setBattleOrder(w,{...env(w),battleId:w.battle.id,group:0,order:'advance'})}catch{/* orders can be restricted by tactics */}
 for(let i=0;i<10&&!w.battle.result;i++)w=advanceBattle(w,{...env(w),battleId:w.battle.id,steps:120});
 assert.ok(w.battle.result,'battle stalled');
 return settleBattle(w,s,catalog,{...env(w),battleId:w.battle.id});
}
// Ordinary player commands only. No direct mutation of runtime, roster, HP,
// RNG, clock, or faction ownership. The driver is not an original-game AI.
function expedition(w,s){
 if(w.strategy.armies.some(a=>a.kingId===w.playerKingId)||w.strategy.armies.length>=12)return w;
 const own=w.cities.filter(c=>c.ownerId===w.playerKingId&&econ(s,c));
 const candidates=[];
 for(const from of own){
  const roster=cityRoster(w,from.id).filter(g=>g.runtime.hp>=Math.ceil(g.runtime.maxHP*.65)&&g.runtime.firstTroops!==null&&g.runtime.secondTroops!==null);
  if(roster.length<2)continue;
  for(const to of w.cities.filter(c=>c.ownerId!==w.playerKingId&&econ(s,c)&&!w.strategy.armies.some(a=>a.destinationCityId===c.id))){
   const p=planRoute(s,from.sourceId,to.sourceId);if(!p||p.cityIds.slice(1,-1).some(id=>w.cities.some(c=>c.sourceId===id&&c.ownerId&&c.ownerId!==w.playerKingId&&econ(s,c))))continue;
   const defenders=cityRoster(w,to.id).filter(g=>g.runtime.hp>0).length;
   if(defenders>=roster.length)continue;
   candidates.push({from,to,roster,p,score:p.weight+defenders*150+(to.ownerId?50:0)});
  }
 }
 const best=candidates.sort((a,b)=>a.score-b.score||a.to.id.localeCompare(b.to.id))[0];if(!best)return w;
 const members=best.roster.sort((a,b)=>b.runtime.hp+b.runtime.str-a.runtime.hp-a.runtime.str||a.id.localeCompare(b.id)).slice(0,Math.min(5,best.roster.length-1));
 return dispatchArmy(w,s,{...env(w),fromCityId:best.from.id,destinationCityId:best.to.id,memberIds:members.map(g=>g.id),money:0});
}
for(const s of list.filter(s=>selected==='all'||s.id===selected)){
 const king=s.kings.find(k=>k.selectable);
 let w=startCampaign(bundle,s,king.id,'m9-long-'+policy+'-'+s.id);
 const start=performance.now();let annual=0,playerRounds=0,dispatches=0,roundTrips=0,peakBytes=0,commands=0;const timings=[];
 const checkpoint=()=>{const t=roundTrip(w,s);w=t.n;roundTrips++;peakBytes=Math.max(peakBytes,t.bytes)};
 checkpoint();
 for(let i=0;i<years*1200&&!campaignEnded(w)&&annual<years;i++){
  const before=w;
  try{
   if(w.civic.yearDue){w=applyCivic(w,s,catalog,{...env(w),kind:'year'});annual++;checkpoint();console.log(JSON.stringify({stage:'year',scenario:s.id,...stats(w),hash:digest(w),elapsedMs:Math.round(performance.now()-start)}))}
   else if(w.strategy.encounters.some(e=>playerEncounter(w,e.id))){w=playerRound(w,s,w.strategy.encounters.find(e=>playerEncounter(w,e.id)));playerRounds++}
   else {
    if(policy==='offensive'&&w.strategy.tick%120===0){
     const next=expedition(w,s);if(next!==w){dispatches++;w=next}
    }
    const t=performance.now();w=advanceCampaign(w,s,120,catalog);timings.push(performance.now()-t);
   }
   assert.ok(w.revision>before.revision,'campaign did not advance revision');
   assert.equal(w.worldId,before.worldId);assert.ok(w.strategy.tick>=before.strategy.tick);
   if(i%50===0||campaignEnded(w))checkpoint();
   commands++;
  }catch(error){console.log(JSON.stringify({stage:'failed',scenario:s.id,...stats(w),hash:digest(w),message:String(error)}));throw error}
 }
 assert.ok(annual===years||campaignEnded(w),'command budget exhausted');
 checkpoint();timings.sort((a,b)=>a-b);
 console.log(JSON.stringify({stage:'complete',scenario:s.id,policy,annual,...stats(w),playerRounds,dispatches,commands,roundTrips,peakBytes,elapsedMs:Math.round(performance.now()-start),advanceP50Ms:Math.round(timings[Math.floor(timings.length*.5)]??0),advanceP95Ms:Math.round(timings[Math.floor(timings.length*.95)]??0),hash:digest(w)}));
}
