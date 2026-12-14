import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {loadSource,SOURCE_HASHES} from '../src/data/source.ts';
import {scenarios,startCampaign,cityRoster,encodeCampaign,decodeCampaign} from '../src/domain/campaign.ts';
import {dispatchArmy,advanceStrategy,planRoute,prepareEncounter} from '../src/domain/strategy.ts';
import {battleRoster,startBattle,setBattleOrder,advanceBattle} from '../src/domain/battle.ts';
import {applyCivic,advanceCampaign,repairCivicRoles,playerEncounter,YEAR_TICKS} from '../src/domain/civic.ts';
import {settleBattle,resolveUncontested} from '../src/domain/settlement.ts';
import {campaignEnded,reconcileChronicle,currentLeader,validateChronicle} from '../src/domain/chronicle.ts';
import {buildContent} from '../src/domain/general.ts';
const root=process.argv[2];if(!root)throw Error('provide authorized source directory');
const bundle=await loadSource(Object.keys(SOURCE_HASHES).map(name=>({name:path.basename(name),async bytes(){const b=await fs.readFile(path.join(root,name));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}})));
const list=scenarios(bundle),catalog=buildContent(bundle),selected=process.argv[3];
const env=w=>({worldId:w.worldId,expectedRevision:w.revision,issuerKingId:w.playerKingId});
const restore=(w,s)=>decodeCampaign(encodeCampaign(w,bundle,s),bundle,list);
const econ=(s,c)=>s.cities.find(x=>x.id===c.sourceId)?.flags===4;
const money=w=>w.cities.reduce((a,c)=>a+c.money,0)+w.strategy.armies.reduce((a,x)=>a+x.money,0)+w.settlement.factions.reduce((a,x)=>a+x.treasury,0);
function roundTrip(w,s){assert.deepEqual(restore(w,s),w)}
function pathPairs(w,s,fromKing,toKing){
 const pairs=[];
 for(const from of w.cities.filter(c=>c.ownerId===fromKing&&econ(s,c)&&cityRoster(w,c.id).some(g=>g.runtime.hp>0)))
 for(const to of w.cities.filter(c=>c.ownerId===toKing&&econ(s,c)&&cityRoster(w,c.id).length)){
  const p=planRoute(s,from.sourceId,to.sourceId);if(!p)continue;
  if(p.cityIds.slice(1,-1).some(id=>w.cities.some(c=>c.sourceId===id&&c.ownerId!==null&&c.ownerId!==fromKing&&econ(s,c))))continue;
  pairs.push({from,to,p});
 }
 return pairs.sort((a,b)=>a.p.weight-b.p.weight||a.from.id.localeCompare(b.from.id));
}
function endingFixture(initial,s,victory){
 let w=structuredClone(initial);const player=w.playerKingId;
 const rivals=w.chronicle.factions.filter(f=>f.status==='active'&&f.kingId!==player);
 let chosen;
 for(const f of rivals){
  const pairs=pathPairs(w,s,victory?player:f.kingId,victory?f.kingId:player);
  if(pairs.length){chosen={...pairs[0],enemy:f.kingId};break}
 }
 assert.ok(chosen,'no final confrontation path');
 const fromKing=victory?player:chosen.enemy,toKing=victory?chosen.enemy:player;
 // Explicit controlled late-game projection. Keep real source IDs, current
 // member relationships and all ledger values. Only remaining final encounter is executed.
 const survivor=cityRoster(w,chosen.to.id).find(g=>g.id===currentLeader(w,s,toKing)?.id)??cityRoster(w,chosen.to.id)[0];
 assert.ok(survivor);
 for(const g of w.generals){
  if(g.kingId!==null&&g.kingId!==fromKing&&g.id!==survivor.id&&g.kingId!==w.chronicle.banditKingId){g.kingId=null;g.armyId=null;g.status='野'}
 }
 for(const c of w.cities)if(c.ownerId!==fromKing&&c.id!==chosen.to.id&&c.ownerId!==w.chronicle.banditKingId)c.ownerId=null;
 survivor.runtime.hp=0;
 w.revision++;
 w=repairCivicRoles(reconcileChronicle(w,s));
 assert.ok(!campaignEnded(w));assert.equal(w.chronicle.factions.filter(f=>f.status==='active'||f.status==='exiled').length,2);
 roundTrip(w,s);
 const total=money(w),actor=cityRoster(w,chosen.from.id).find(g=>g.runtime.hp>0);
 w=dispatchArmy(w,s,{...env(w),issuerKingId:fromKing,fromCityId:chosen.from.id,destinationCityId:chosen.to.id,memberIds:[actor.id],money:Math.min(10,chosen.from.money)});
 for(let i=0;i<500&&!w.strategy.encounters.length;i++)w=advanceStrategy(w,s,120);
 const e=w.strategy.encounters[0];assert.ok(e);assert.equal(e.targetId,chosen.to.id);
 w=prepareEncounter(w,{...env(w),encounterId:e.id});const out=resolveUncontested(w,s,catalog,{...env(w),encounterId:e.id});
 assert.equal(out.chronicle.ending?.result,victory?'victory':'defeat');
 assert.equal(out.worldId,initial.worldId);assert.equal(money(out),total);assert.equal(out.cities.find(c=>c.id===chosen.to.id).ownerId,fromKing);
 assert.equal(out.settlement.totalRounds,0);
 assert.ok(out.cities.some(c=>c.ownerId===null&&econ(s,c)),'victory must not require all cities');
 assert.equal(advanceCampaign(out,s,120,catalog),out);
 assert.throws(()=>applyCivic(out,s,catalog,{...env(out),kind:'year'}),/终局/);
 roundTrip(out,s);return out;
}
function playerRound(w,s,e){
 if(e.state==='pending')w=prepareEncounter(w,{...env(w),encounterId:e.id});
 const r=battleRoster(w,e.id);
 if(!r.player.length||!r.enemy.length)return resolveUncontested(w,s,catalog,{...env(w),encounterId:e.id});
 const g=[...r.player].sort((a,b)=>b.runtime.hp-a.runtime.hp||b.runtime.str-a.runtime.str)[0];
 w=startBattle(w,s,{...env(w),encounterId:e.id,generalId:g.id,formation:g.runtime.formationSelected},catalog);
 try{w=setBattleOrder(w,{...env(w),battleId:w.battle.id,group:'all-soldiers',order:'charge'});w=setBattleOrder(w,{...env(w),battleId:w.battle.id,group:0,order:'advance'})}catch{/* forced persuasion orders */}
 for(let i=0;i<10&&!w.battle.result;i++)w=advanceBattle(w,{...env(w),battleId:w.battle.id,steps:120});
 assert.ok(w.battle.result);return settleBattle(w,s,catalog,{...env(w),battleId:w.battle.id});
}
const results=[];
for(const s of list.filter(s=>!selected||selected===s.id)){
 const k=s.kings.find(k=>k.selectable),initial=startCampaign(bundle,s,k.id,'m7-long-'+s.id);
 assert.ok(!campaignEnded(initial));assert.ok(initial.chronicle.banditKingId);
 roundTrip(initial,s);
 const old=structuredClone(initial);delete old.chronicle;
 assert.deepEqual(decodeCampaign(JSON.stringify({format:'sango2-remake-campaign',version:10,world:old}),bundle,list),initial);
 const victory=endingFixture(startCampaign(bundle,s,k.id,'m7-victory-'+s.id),s,true),defeat=endingFixture(startCampaign(bundle,s,k.id,'m7-defeat-'+s.id),s,false);
 assert.equal(victory.chronicle.ending.result,'victory');assert.equal(defeat.chronicle.ending.result,'defeat');
 let w=initial,annual=0,playerRounds=0,roundTrips=0;
 for(let i=0;i<900&&!campaignEnded(w)&&annual<1;i++){
  const before=w;
  if(w.civic.yearDue){w=applyCivic(w,s,catalog,{...env(w),kind:'year'});annual++;roundTrip(w,s);roundTrips++}
  else {
   const e=w.strategy.encounters.find(e=>playerEncounter(w,e.id));
   if(e){w=playerRound(w,s,e);playerRounds++}
   else w=advanceCampaign(w,s,120,catalog);
  }
  assert.notEqual(w,before,'campaign scheduler stalled');assert.ok(validateChronicle(w,s),'invalid lifecycle '+s.id+' at '+w.strategy.tick);
  if(i%15===0||w.chronicle.ending){roundTrip(w,s);roundTrips++}
 }
 assert.ok(annual===1||campaignEnded(w),'year/ending not reached');
 roundTrip(w,s);roundTrips++;
 const final=w.chronicle.years.at(-1),row={scenario:s.id,annual,ticks:w.strategy.tick,year:w.year,rounds:w.settlement.totalRounds,playerRounds,roundTrips,appearances:final?.appearances??0,associated:final?.associated??0,eliminated:w.chronicle.factions.filter(f=>f.status==='eliminated').length,ending:w.chronicle.ending?.result??null,controlledVictory:1,controlledDefeat:1,migratedV10:1};
 results.push(row);console.log(JSON.stringify(row));
}
assert.equal(results.length,selected?1:5);
console.log(JSON.stringify({results,scope:'one natural-tick year or earlier genuine defeat/victory per scenario; controlled last confrontation victory/defeat cases are separate'}));
