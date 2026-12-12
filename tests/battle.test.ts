import test from 'node:test';
import assert from 'node:assert/strict';
import {parseIni} from '../src/data/source.ts';
import {OPENING_RULES,type CampaignWorld,type ScenarioSource} from '../src/domain/campaign.ts';
import {emptyStrategy,dispatchArmy,advanceStrategy,prepareEncounter} from '../src/domain/strategy.ts';
import {blankCivic,advanceCampaign} from '../src/domain/civic.ts';
import {formationCells,startBattle,setBattleOrder,advanceBattle,battleCounts,validateBattle,hitThreshold,COLS,ROWS,type BattleState} from '../src/domain/battle.ts';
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
