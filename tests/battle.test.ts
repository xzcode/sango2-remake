import {numericWait,namedWait,magicKind,wiseSupported,applyWiseEffect,battleRandom,magicUnavailable} from '../src/domain/skills.ts';
import {MAGIC_BINDINGS} from '../src/domain/skillBindings.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {parseIni} from '../src/data/source.ts';
import {OPENING_RULES,type CampaignWorld,type ScenarioSource} from '../src/domain/campaign.ts';
import {emptyStrategy,dispatchArmy,advanceStrategy,prepareEncounter} from '../src/domain/strategy.ts';
import {blankCivic,advanceCampaign} from '../src/domain/civic.ts';
import {formationCells,startBattle,setBattleOrder,advanceBattle,battleCounts,validateBattle,castBattleMagic,useBattleWise,hitThreshold,COLS,ROWS,type BattleState} from '../src/domain/battle.ts';
import {battleSnapshot} from '../src/render/battleSnapshot.ts';
import type {GeneralRuntime} from '../src/domain/general.ts';
const rec=parseIni('synthetic','synthetic','[CITY]\nMAJOR=\n').sections[0];
const runtime:GeneralRuntime={level:2,experience:200,str:70,int:50,maxHP:90,maxMP:60,hp:90,mp:60,speedBonus:0,weaponId:1,horseId:2,forceAllowed:3,forceSelected:1,formationAllowed:511,formationSelected:1,firstCapacity:10,secondCapacity:0,firstTroops:10,secondTroops:0};
const env=(w:CampaignWorld)=>({worldId:w.worldId,expectedRevision:w.revision,issuerKingId:w.playerKingId});
function fixture(defend=false,road=false){
 const s={id:'s',name:'Synthetic battle',year:184,kings:[{id:'k1',name:'G1',type:1,selectable:true,record:rec},{id:'k2',name:'G2',type:1,selectable:true,record:rec}],cities:[{id:'A',name:'A',ownerName:'G1',ownerId:'k1',flags:4,money:100,population:100000,defense:100,x:0,y:0,record:rec},{id:'B',name:'B',ownerName:'G2',ownerId:'k2',flags:4,money:100,population:100000,defense:100,x:20,y:0,record:rec}],generals:[{id:'g1',name:'G1'},{id:'g2',name:'G2'}],routes:[{id:'P1',from:'A',to:'B',length:20,points:[[0,0],[20,0]],record:rec}]} as unknown as ScenarioSource;
 const w:CampaignWorld={worldId:'w',revision:0,scenarioId:'s',sourceFingerprint:'synthetic',ruleset:OPENING_RULES,playerKingId:defend?'w/k2':'w/k1',year:184,strategy:emptyStrategy(),civic:blankCivic(),battle:null,kings:s.kings.map(k=>({id:'w/'+k.id,sourceId:k.id,type:1})),cities:s.cities.map(c=>({id:'w/'+c.id,sourceId:c.id,ownerId:'w/'+c.ownerId,money:100,population:100000,defense:100})),generals:[{id:'w/g1',sourceId:'g1',cityId:'w/A',armyId:null,kingId:'w/k1',status:'登',admission:'source-initial',runtime:structuredClone(runtime)},{id:'w/g2',sourceId:'g2',cityId:'w/B',armyId:null,kingId:'w/k2',status:'登',admission:'source-initial',runtime:structuredClone(runtime)}]};
 let n=dispatchArmy(w,s,{...env(w),issuerKingId:'w/k1',fromCityId:'w/A',destinationCityId:'w/B',memberIds:['w/g1'],money:0});
 if(road)n=dispatchArmy(n,s,{...env(n),issuerKingId:'w/k2',fromCityId:'w/B',destinationCityId:'w/A',memberIds:['w/g2'],money:0});
 n=advanceStrategy(n,s,10);const e=n.strategy.encounters[0];assert.ok(e);n=prepareEncounter(n,{...env(n),encounterId:e.id});
 const start={...env(n),encounterId:e.id,generalId:defend?'w/g2':'w/g1',formation:1};
 return {s,w:n,start};
}
function order(w:CampaignWorld,group:number|'all-soldiers'|'all',order:'charge'|'advance'|'withdraw'|'hold'){
 return setBattleOrder(w,{...env(w),battleId:w.battle!.id,group,order});
}
function tick(w:CampaignWorld,steps=1){return advanceBattle(w,{...env(w),battleId:w.battle!.id,steps})}
test('nine formation bit choices fit both sides, distinct cells and 200 soldiers',()=>{
 const shapes=new Set<string>();
 for(let i=0;i<9;i++){
  const a=formationCells(1<<i,0,40);shapes.add(JSON.stringify(a.map(c=>[c.x,c.y])));
  for(const side of [0,1] as const){
   const cells=formationCells(1<<i,side,200);
   assert.equal(cells.length,200);assert.equal(new Set(cells.map(c=>c.x+','+c.y)).size,200);
   assert.ok(cells.every(c=>c.x>=0&&c.x<COLS&&c.y>=0&&c.y<ROWS&&c.group>=1&&c.group<=7));
  }
 }
 assert.equal(shapes.size,9);assert.throws(()=>formationCells(3,0,40));
});
test('actual encounter creates one live general and real troop counts per side; player may defend or fight an army',()=>{
 for(const [defend,road] of [[false,false],[true,false],[false,true]]){
  const {s,w,start}=fixture(defend,road);
  const n=startBattle(w,s,start),b=n.battle!;
  assert.equal(b.playerSide,defend?1:0);assert.equal(b.terrain,road?'field':'city');assert.equal(b.units.length,22);
  assert.equal(battleCounts(b,0).total,10);assert.equal(battleCounts(b,1).total,10);assert.ok(validateBattle(n));assert.equal(battleSnapshot(n,s).scene,'battle');
  assert.equal(w.battle,null);assert.throws(()=>startBattle(n,s,start));assert.throws(()=>advanceStrategy(n,s,1));assert.equal(advanceCampaign(n,s,1),n);
 }
});
test('orders do not immediately inflict damage; deterministic combat moves, attacks, kills and concludes without strategy writes',()=>{
 const {s,w,start}=fixture();let n=startBattle(w,s,start);
 const original=JSON.stringify({generals:n.generals,cities:n.cities,strategy:n.strategy,civic:n.civic});
 n=order(n,'all-soldiers','charge');n=order(n,0,'advance');assert.equal(n.battle!.tick,0);assert.equal(n.battle!.units.filter(u=>!u.alive).length,0);
 const first=n.battle!.units.map(u=>[u.x,u.y]);n=tick(n,15);assert.notDeepEqual(n.battle!.units.map(u=>[u.x,u.y]),first);
 const resume=structuredClone(n);assert.deepEqual(tick(resume,40),tick(n,40));
 for(let i=0;i<12&&!n.battle!.result;i++)n=tick(n,120);
 assert.ok(n.battle!.result);assert.ok(n.battle!.units.some(u=>!u.alive));assert.ok(n.battle!.sides.some(s=>s.hp<s.initialHP));
 assert.ok(validateBattle(n));assert.equal(JSON.stringify({generals:n.generals,cities:n.cities,strategy:n.strategy,civic:n.civic}),original);assert.equal(tick(n),n);
 const invalid=structuredClone(n);invalid.battle!.units[1].id=invalid.battle!.units[0].id;assert.equal(validateBattle(invalid),false);
});
test('candidate threshold arithmetic and committed withdrawal',()=>{
 const {s,w,start}=fixture();let n=startBattle(w,s,start);const b=n.battle!;
 const a=b.units[0],t=b.units.find(u=>u.side===1&&u.kind==='general')!;
 assert.equal(hitThreshold(a,t,b.sides),150);t.action='move';assert.equal(hitThreshold(a,t,b.sides),100);
 n=order(n,'all','withdraw');assert.throws(()=>order(n,0,'hold'));n=tick(n,5);assert.equal(n.battle!.result?.reason,'withdrawal');assert.equal(n.battle!.result?.winner,1);assert.ok(validateBattle(n));
});

function skillFixture(sequence:number,mp=20,attack=30,empty=false,injured=false){
 const {s,w,start}=fixture();
 const g=w.generals.find(g=>g.id===start.generalId)!;
 if(empty){g.runtime!.firstTroops=0;g.runtime!.secondTroops=0}
 if(injured)g.runtime!.hp=50;
 const n=startBattle(w,s,start),b=n.battle!,row=MAGIC_BINDINGS.find(r=>r[0]===sequence)!;
 b.skills.books[b.playerSide].magic=[{sequence,callSign:row[1],family:row[2],mp,power:100,attack,kind:magicKind(sequence)}];
 return {s,w:n};
}
const cast=(w:CampaignWorld,sequence:number)=>castBattleMagic(w,{...env(w),battleId:w.battle!.id,sequence});
test('skill binding directory, numeric immediate wait and exact global root-name barrier',()=>{
 assert.equal(MAGIC_BINDINGS.length,110);assert.equal(new Set(MAGIC_BINDINGS.map(x=>x[2])).size,44);
 assert.equal(MAGIC_BINDINGS.filter(x=>magicKind(x[0])!=='unsupported').length,72);
 assert.equal(Array.from({length:67},(_,i)=>i+1).filter(wiseSupported).length,37);
 const t={delay:1};assert.equal(numericWait(t),true);assert.equal(t.delay,0);assert.equal(numericWait(t),false);
 assert.equal(numericWait({delay:-1}),false);assert.equal(namedWait([{rootName:'ProduceSoldier'}],'ProduceSoldier'),true);assert.equal(namedWait([{rootName:'ProduceSoldier'}],'producesoldier'),false);
});
test('magic fee and task lifecycle: learned guard, atomic payment, unsupported rejection and healing',()=>{
 const {w}=skillFixture(1,20,30,false,true),b=w.battle!;
 const before=JSON.stringify(w);assert.throws(()=>cast(w,2));assert.equal(JSON.stringify(w),before);
 let n=cast(w,1);assert.equal(n.battle!.sides[0].mp,40);assert.equal(n.battle!.sides[0].hp,50);
 assert.throws(()=>cast(n,1));assert.equal(w.battle!.sides[0].mp,60);
 n=tick(n,4);assert.ok(n.battle!.skills.tasks.some(t=>t.role==='effect'));
 const resumed=structuredClone(n);assert.deepEqual(tick(n,6),tick(resumed,6));
 for(let i=0;i<100&&n.battle!.skills.casts[0].status==='active';i++)n=tick(n,1);
 assert.equal(n.battle!.skills.casts[0].status,'completed');assert.equal(n.battle!.skills.casts[0].affected,30);
 assert.ok(validateBattle(n));const bad=structuredClone(n);bad.battle!.sides[0].mp++;assert.equal(validateBattle(bad),false);
 const u=skillFixture(53).w;assert.throws(()=>cast(u,53),/尚未实现/);
});
test('summon uses source capacity, unique new units and paid full-capacity no-effect branch',()=>{
 let n=skillFixture(5,21,0,true).w;n=cast(n,5);
 for(let i=0;i<50&&n.battle!.skills.casts[0].status==='active';i++)n=tick(n,1);
 assert.equal(n.battle!.skills.casts[0].affected,10);assert.ok(validateBattle(n));assert.equal(n.battle!.units.filter(u=>u.side===0&&u.kind==='soldier').length,10);
 const bad=structuredClone(n);bad.battle!.skills.casts[0].affected++;assert.equal(validateBattle(bad),false);
 let full=cast(skillFixture(5,21,0,false).w,5);
 for(let i=0;i<20&&full.battle!.skills.casts[0].status==='active';i++)full=tick(full,1);
 assert.equal(full.battle!.skills.casts[0].status,'no-effect');assert.equal(full.battle!.sides[0].mp,39);
});
test('wise effect is once-only, modifies live attack index and is persisted with skill task state',()=>{
 let n=skillFixture(2,18,15).w;const b=n.battle!;
 b.skills.books[0].wise=[{sequence:17,execute:21,supported:true}];
 n=useBattleWise(n,{...env(n),battleId:b.id,sequence:17});assert.equal(n.battle!.sides[0].attackIndex,160);
 assert.throws(()=>useBattleWise(n,{...env(n),battleId:b.id,sequence:17}));
 assert.ok(validateBattle(n));const tampered=structuredClone(n);tampered.battle!.sides[0].attackIndex=150;assert.equal(validateBattle(tampered),false);
});
test('persistent interceptor stays after the root returns; three independent contacts exhaust it',()=>{
 let {w,s}=skillFixture(12,24,20);
 w.battle!.sides[1].orders.fill('hold');
 w=cast(w,12);
 for(let i=0;i<60&&w.battle!.skills.casts[0].status==='active';i++)w=tick(w,1);
 assert.equal(w.battle!.skills.tasks.length,0);assert.equal(w.battle!.skills.traps.length,8);
 const id=w.battle!.skills.traps[0].id;
 const ids=w.battle!.units.filter(u=>u.side===1&&u.kind==='soldier').slice(0,3).map(u=>u.id);
 for(let i=0;i<3;i++){
  const t=w.battle!.skills.traps.find(t=>t.id===id)!;
  assert.equal(t.remaining,3-i);
  const u=w.battle!.units.find(u=>u.id===ids[i])!;u.x=t.x;u.y=t.y;
  w=tick(w,1);assert.equal(w.battle!.units.find(u=>u.id===ids[i])!.alive,false);assert.ok(validateBattle(w));
 }
 assert.equal(w.battle!.skills.traps.some(t=>t.id===id),false);
 assert.equal(battleSnapshot(w,s).effects!.filter(e=>e.kind==='trap').length,7);
});
test('interceptor counts contacts not standing updates, including zero-HP source variant',()=>{
 let {w}=skillFixture(40,23,0);
 w.battle!.sides[1].orders.fill('hold');w=cast(w,40);
 for(let i=0;i<60&&w.battle!.skills.casts[0].status==='active';i++)w=tick(w);
 const t=w.battle!.skills.traps[0],id=t.id;
 const move=(x:number,y:number)=>{const g=w.battle!.units.find(u=>u.side===1&&u.kind==='general')!;g.x=x;g.y=y};
 move(t.x,t.y);w=tick(w);assert.equal(w.battle!.skills.traps.find(a=>a.id===id)!.remaining,2);
 w=tick(w,3);assert.equal(w.battle!.skills.traps.find(a=>a.id===id)!.remaining,2);
 move(t.x+1,t.y);w=tick(w);move(t.x,t.y);w=tick(w);
 assert.equal(w.battle!.skills.traps.find(a=>a.id===id)!.remaining,1);
 move(t.x+1,t.y);w=tick(w);move(t.x,t.y);w=tick(w);
 assert.ok(!w.battle!.skills.traps.some(a=>a.id===id));assert.equal(w.battle!.sides[1].hp,90);assert.ok(validateBattle(w));
});
test('recovery uses strict accumulator threshold, capped resource and replayable MP payments',()=>{
 let {w}=skillFixture(1,20,30,false,true);w.battle!.sides[1].orders.fill('hold');
 w.battle!.skills.books[0].wise=[{sequence:40,execute:40,supported:true}];
 w=useBattleWise(w,{...env(w),battleId:w.battle!.id,sequence:40});w=cast(w,1);
 w=tick(w,85);assert.equal(w.battle!.sides[0].mp,40);assert.equal(w.battle!.skills.recovery[0].acc,5950);
 w=tick(w);assert.equal(w.battle!.sides[0].mp,41);assert.equal(w.battle!.skills.recovery[0].acc,20);assert.ok(validateBattle(w));
 const bad=structuredClone(w);bad.battle!.skills.recovery[0].mpRestored++;assert.equal(validateBattle(bad),false);
 let n=skillFixture(1,20,30,false,true).w;n.battle!.sides[1].orders.fill('hold');
 n.battle!.skills.books[0].wise=[{sequence:35,execute:35,supported:true}];
 n=useBattleWise(n,{...env(n),battleId:n.battle!.id,sequence:35});
 n=tick(tick(n,120),30);assert.equal(n.battle!.skills.recovery[0].acc,6000);assert.equal(n.battle!.sides[0].hp,50);
 n=tick(n);assert.equal(n.battle!.sides[0].hp,51);assert.equal(n.battle!.skills.recovery[0].hpRestored,1);assert.ok(validateBattle(n));
});
test('preparation-rate modifiers affect engineering cooldown with original seven-tier multipliers',()=>{
 let {w}=skillFixture(1,20,30,false,true);w.battle!.sides[1].orders.fill('hold');
 w.battle!.skills.books[0].wise=[{sequence:52,execute:52,supported:true}];
 w=useBattleWise(w,{...env(w),battleId:w.battle!.id,sequence:52});w=cast(w,1);
 for(let i=0;i<150&&w.battle!.skills.casts[0].status==='active';i++)w=tick(w);
 assert.equal(w.battle!.skills.readyAt[0],w.battle!.skills.casts[0].ended!+10);assert.ok(validateBattle(w));
});
test('volley advances each wave; per-wave major-hit gate survives a save',()=>{
 let {w,s}=skillFixture(62,26,32);
 w.battle!.sides[1].orders.fill('hold');w=cast(w,62);
 const waves=new Set<number>();
 for(let i=0;i<100&&w.battle!.skills.casts[0].status==='active';i++){
  w=tick(w);
  const e=w.battle!.skills.tasks.find(t=>t.role==='effect');
  if(e){waves.add(e.remaining);assert.equal(typeof e.majorHit,'boolean');assert.ok(validateBattle(w));assert.deepEqual(tick(structuredClone(w)),tick(w))}
 }
 assert.deepEqual([...waves],[3,2,1]);assert.equal(w.battle!.skills.casts[0].status,'completed');
 assert.equal(w.battle!.sides[1].hp,58);assert.equal(w.battle!.skills.casts[0].affected,32);
 assert.equal(battleCounts(w.battle!,1).total,10);assert.ok(validateBattle(w));
 assert.equal(battleSnapshot(w,s).effects!.length,0);
});
test('combination executes three stages, drains current MP and rejects a corrupted ledger',()=>{
 let {w}=skillFixture(44,50,30);
 w.battle!.sides[1].orders.fill('hold');w=cast(w,44);
 const seen=new Set<number>();
 for(let i=0;i<80&&w.battle!.skills.casts[0].status==='active';i++){
  w=tick(w);const child=w.battle!.skills.tasks.find(t=>t.role==='effect');if(child)seen.add(child.remaining);
  assert.ok(validateBattle(w));
 }
 assert.deepEqual([...seen],[3,2,1]);assert.equal(w.battle!.sides[0].mp,10);
 assert.equal(w.battle!.sides[1].hp,60);assert.equal(w.battle!.sides[1].mp,10);
 const c=w.battle!.skills.casts[0];assert.equal(c.drain?.amount,50);assert.ok(c.affected>=80);assert.ok(validateBattle(w));
 const bad=structuredClone(w);bad.battle!.skills.casts[0].drain!.amount=49;assert.equal(validateBattle(bad),false);
 const missing=structuredClone(w);delete missing.battle!.skills.casts[0].drain;assert.equal(validateBattle(missing),false);
});
test('preparation debit ratios shorten readiness, not MP cost; seal consumes one RNG draw',()=>{
 for(const [execute,delay] of [[61,14],[62,10],[63,5]] as const){
  let {w}=skillFixture(1,20,30,false,true);w.battle!.sides[1].orders.fill('hold');
  w.battle!.skills.books[0].wise=[{sequence:execute,execute,supported:true}];
  w=useBattleWise(w,{...env(w),battleId:w.battle!.id,sequence:execute});w=cast(w,1);
  for(let i=0;i<100&&w.battle!.skills.casts[0].status==='active';i++)w=tick(w);
  assert.equal(w.battle!.sides[0].mp,40);
  assert.equal(w.battle!.skills.readyAt[0],w.battle!.skills.casts[0].ended!+delay);assert.ok(validateBattle(w));
 }
 const observed=new Set<number>();
 for(let seed=1;seed<150&&observed.size<3;seed++){
  const {w}=skillFixture(1),b=w.battle!;
  b.rng=[seed,123];b.skills.books[1].wise=[{sequence:59,execute:64,supported:true}];
  const expected=structuredClone(b),roll=battleRandom(expected,3);if(observed.has(roll))continue;observed.add(roll);
  applyWiseEffect(b,1,59);assert.equal(b.skills.wiseRoll[1],roll);assert.deepEqual(b.rng,expected.rng);
  assert.ok(validateBattle(w));const before=JSON.stringify(w);
  if(roll===0){assert.throws(()=>cast(w,1),/封印/);assert.equal(JSON.stringify(w),before)}
  else{assert.equal(magicUnavailable(b,0,b.skills.books[0].magic[0]),null);assert.equal(cast(w,1).battle!.sides[0].mp,40)}
 }
 assert.equal(observed.size,3);
});
