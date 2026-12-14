import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {loadSource,SOURCE_HASHES} from '../src/data/source.ts';
import {scenarios,startCampaign,cityRoster,encodeCampaign,decodeCampaign} from '../src/domain/campaign.ts';
import {dispatchArmy,advanceStrategy,planRoute,prepareEncounter,validateStrategy} from '../src/domain/strategy.ts';
import {battleRoster,startBattle,setBattleOrder,advanceBattle,battleCounts,validateBattle} from '../src/domain/battle.ts';
import {buildContent} from '../src/domain/general.ts';
import {settleBattle,resolveUncontested,prisonerCommand,validateSettlement,currentProgress} from '../src/domain/settlement.ts';
const root=process.argv[2];if(!root)throw Error('provide authorized source directory');
const bundle=await loadSource(Object.keys(SOURCE_HASHES).map(name=>({name:path.basename(name),async bytes(){const b=await fs.readFile(path.join(root,name));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}})));
const list=scenarios(bundle),catalog=buildContent(bundle);
const env=w=>({worldId:w.worldId,expectedRevision:w.revision,issuerKingId:w.playerKingId});
const step=(w,steps)=>advanceBattle(w,{...env(w),battleId:w.battle.id,steps});
const gold=w=>w.cities.reduce((a,c)=>a+c.money,0)+w.strategy.armies.reduce((a,x)=>a+x.money,0)+w.settlement.factions.reduce((a,x)=>a+x.treasury,0);
const restore=(w,s)=>decodeCampaign(encodeCampaign(w,bundle,s),bundle,list);
let scenariosDone=0,rounds=0,multi=0,capturedCities=0,heldCities=0,disengaged=0,prisoners=0,retreats=0,roundTrips=0,migrated9=0,continued=0,controlledUncontested=0,controlledRecruit=0;
for(const s of list){
 const king=s.kings.find(k=>k.selectable),initial=startCampaign(bundle,s,king.id,'m6-private-'+s.id);
 const own=initial.cities.filter(c=>c.ownerId===initial.playerKingId&&s.cities.find(x=>x.id===c.sourceId)?.flags===4&&cityRoster(initial,c.id).some(g=>g.runtime.hp>0));
 const targets=initial.cities.filter(c=>c.ownerId&&c.ownerId!==initial.playerKingId&&s.cities.find(x=>x.id===c.sourceId)?.flags===4&&cityRoster(initial,c.id).some(g=>g.runtime.hp>0));
 const plans=[];
 for(const from of own)for(const to of targets){
  const p=planRoute(s,from.sourceId,to.sourceId);if(!p||p.cityIds.slice(1,-1).some(id=>initial.cities.some(c=>c.sourceId===id&&c.ownerId&&c.ownerId!==initial.playerKingId&&s.cities.find(x=>x.id===id)?.flags===4)))continue;
  const count=cityRoster(initial,to.id).filter(g=>g.runtime.hp>0).length;
  const ownCount=cityRoster(initial,from.id).filter(g=>g.runtime.hp>0).length;
  plans.push({from,to,p,count,ownCount});
 }
 const p=plans.sort((a,b)=>Number(b.ownCount>=2&&b.count>=2&&b.count<=4)-Number(a.ownCount>=2&&a.count>=2&&a.count<=4)||a.p.weight-b.p.weight)[0];
 assert.ok(p,'no playable siege');
 const selected=cityRoster(initial,p.from.id).filter(g=>g.runtime.hp>0).sort((a,b)=>b.runtime.str-a.runtime.str||b.runtime.hp-a.runtime.hp).slice(0,3).map(g=>g.id);
 const beforeMoney=gold(initial);
 const launch=(w)=>dispatchArmy(w,s,{...env(w),fromCityId:p.from.id,destinationCityId:p.to.id,memberIds:selected,money:Math.min(p.from.money,100)});
 const approach=(w)=>{for(let i=0;i<500&&!w.strategy.encounters.length;i++)w=advanceStrategy(w,s,120);assert.ok(w.strategy.encounters[0]);assert.equal(w.strategy.encounters[0].targetId,p.to.id);return prepareEncounter(w,{...env(w),encounterId:w.strategy.encounters[0].id})};
 let w=approach(launch(initial)),encounter=w.strategy.encounters[0].id,duels=0;
 while(w.strategy.encounters.some(e=>e.id===encounter)){
  const r=battleRoster(w,encounter);
  if(!r.player.length||!r.enemy.length){w=resolveUncontested(w,s,catalog,{...env(w),encounterId:encounter});break}
  assert.ok(duels<20,'encounter does not converge');
  const chosen=r.player.sort((a,b)=>b.runtime.hp-a.runtime.hp||b.runtime.str-a.runtime.str)[0];
  w=startBattle(w,s,{...env(w),encounterId:encounter,generalId:chosen.id,formation:chosen.runtime.formationSelected},catalog);
  assert.ok(validateBattle(w,s,catalog));
  if(!migrated9){
   const old=structuredClone(w);delete old.settlement;for(const base of old.battle.skills.tactics.base)delete base.fatigue;
   const migrated=decodeCampaign(JSON.stringify({format:'sango2-remake-campaign',version:9,world:old}),bundle,list);
   assert.deepEqual(migrated,w);assert.deepEqual(step(migrated,1),step(w,1));migrated9++;
  }
  try{w=setBattleOrder(w,{...env(w),battleId:w.battle.id,group:'all-soldiers',order:'charge'});w=setBattleOrder(w,{...env(w),battleId:w.battle.id,group:0,order:'advance'})}catch{/* A successfully persuaded side cannot issue new orders. */}
  w=step(w,12);const mid=restore(w,s);assert.deepEqual(mid,w);assert.deepEqual(step(mid,4),step(w,4));roundTrips++;
  for(let i=0;i<10&&!w.battle.result;i++)w=step(w,120);
  assert.ok(w.battle.result);assert.ok(validateBattle(w,s,catalog));
  const final=restore(w,s);assert.deepEqual(final,w);roundTrips++;
  const frozen=JSON.stringify(w),oldBattle=w.battle,cmd={...env(w),battleId:oldBattle.id};
  const n=settleBattle(w,s,catalog,cmd);assert.equal(JSON.stringify(w),frozen);assert.equal(n.battle,null);assert.equal(n.worldId,w.worldId);assert.equal(n.strategy.tick,w.strategy.tick);
  assert.throws(()=>settleBattle(n,s,catalog,cmd));assert.equal(gold(n),beforeMoney);
  for(const side of [0,1]){
   const bs=oldBattle.sides[side],g=n.generals.find(g=>g.id===bs.generalId),oldG=w.generals.find(g=>g.id===bs.generalId),counts=battleCounts(oldBattle,side);
   assert.equal(g.runtime.hp,Math.min(oldG.runtime.maxHP,bs.hp));assert.equal(g.runtime.mp,Math.min(oldG.runtime.maxMP,bs.mp));
   assert.equal(g.runtime.firstTroops,counts.first);assert.equal(g.runtime.secondTroops,counts.second);assert.ok(g.runtime.experience>=oldG.runtime.experience);
  }
  assert.ok(validateSettlement(n,s));assert.ok(validateStrategy(n,s));assert.deepEqual(restore(n,s),n);roundTrips++;
  w=n;duels++;rounds++;
 }
 const last=w.settlement.receipts.at(-1);assert.ok(last&&last.resolution!=='continue');if(last.resolution==='city-captured')capturedCities++;else if(last.resolution==='city-held')heldCities++;else if(last.resolution==='disengaged')disengaged++;
 assert.equal(w.settlement.totalEncounters,1);assert.ok(!w.strategy.encounters.some(e=>e.id===encounter));assert.equal(gold(w),beforeMoney);
 if(duels>1)multi++;
 prisoners+=w.settlement.prisoners.length;retreats+=w.settlement.receipts.flatMap(x=>x.retreated).length;
 // Resume the same world clock and round trip, without forcing a new campaign.
 const next=advanceStrategy(w,s,1);assert.equal(next.worldId,initial.worldId);assert.equal(next.strategy.tick,w.strategy.tick+1);assert.deepEqual(restore(next,s),next);continued++;
 // Controlled no-defender branch using the same sourced roster, without creating a duel.
 const control=structuredClone(initial);
 for(const g of cityRoster(control,p.to.id))g.runtime.hp=0;
 let empty=approach(launch(control));empty=resolveUncontested(empty,s,catalog,{...env(empty),encounterId:empty.strategy.encounters[0].id});
 assert.equal(empty.cities.find(c=>c.id===p.to.id).ownerId,initial.playerKingId);assert.equal(empty.settlement.totalRounds,0);assert.equal(gold(empty),beforeMoney);
 assert.deepEqual(restore(empty,s),empty);controlledUncontested++;
 const prisoner=empty.settlement.prisoners.find(x=>x.captorKingId===empty.playerKingId&&(currentProgress(empty,x.generalId).loyalty<=80||!empty.cities.some(c=>c.ownerId===x.formerKingId)));
 const receiving=empty.cities.find(c=>c.id===p.to.id);
 if(prisoner&&receiving.money>=200&&cityRoster(empty,receiving.id).length<5){
  const recruited=prisonerCommand(empty,s,catalog,{...env(empty),kind:'recruit',cityId:receiving.id,generalId:prisoner.generalId});
  assert.equal(recruited.generals.find(g=>g.id===prisoner.generalId).kingId,empty.playerKingId);
  assert.equal(gold(recruited),beforeMoney-200);assert.deepEqual(restore(recruited,s),recruited);controlledRecruit++;
 }
 scenariosDone++;console.log(s.id+': '+duels+' real rounds, '+last.resolution+', same-world continuation and controlled uncontested passed');
}
assert.equal(scenariosDone,5);assert.equal(continued,5);assert.equal(controlledUncontested,5);assert.ok(rounds>=5&&multi>0);assert.equal(migrated9,1);
console.log(JSON.stringify({scenariosDone,rounds,multi,capturedCities,heldCities,disengaged,prisoners,retreats,roundTrips,migrated9,continued,controlledUncontested,controlledRecruit,scope:'source-backed remake settlement; controlled undefended/recruit cases separate from natural tactical results'}));
