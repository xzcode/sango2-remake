import {blankChronicle} from '../src/domain/chronicle.ts';
import {blankSettlement} from '../src/domain/settlement.ts';
import {blankCivic} from '../src/domain/civic.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import {parseIni} from '../src/data/source.ts';
import {OPENING_RULES,cityRoster,type CampaignWorld,type ScenarioSource,type CampaignGeneral} from '../src/domain/campaign.ts';
import {emptyStrategy,planRoute,dispatchArmy,advanceStrategy,armyPosition,cityCapacity,prepareEncounter,inspectEncounter,redirectArmy,validateStrategy} from '../src/domain/strategy.ts';
import type {GeneralRuntime} from '../src/domain/general.ts';

const record=parseIni('synthetic','synthetic','[CITY]\nMAJOR=\n').sections[0];
const runtime:GeneralRuntime={level:2,experience:200,str:70,int:50,maxHP:90,maxMP:60,hp:90,mp:60,speedBonus:0,weaponId:1,horseId:2,forceAllowed:3,forceSelected:1,formationAllowed:3,formationSelected:1,firstCapacity:10,secondCapacity:0,firstTroops:10,secondTroops:0};
function fixture(){
  const rows=[{id:'A',x:0,y:0,ownerId:'k1',flags:4},{id:'B',x:20,y:0,ownerId:'k1',flags:4},{id:'C',x:40,y:0,ownerId:'k2',flags:4},{id:'D',x:20,y:20,ownerId:null,flags:4},{id:'E',x:0,y:20,ownerId:null,flags:2}];
  const cities=rows.map(c=>({...c,name:c.id,ownerName:c.ownerId??'',money:100,population:30000,defense:10,record}));
  const routes=[{id:'P01',from:'A',to:'B',length:20,points:[[0,0],[10,0],[20,0]] as const,record},{id:'P03',from:'B',to:'C',length:20,points:[[20,0],[40,0]] as const,record},{id:'P04',from:'B',to:'D',length:20,points:[[20,0],[20,20]] as const,record},{id:'P05',from:'A',to:'E',length:15,points:[[0,0],[0,20]] as const,record},{id:'P06',from:'E',to:'D',length:15,points:[[0,20],[20,20]] as const,record}];
  const generals:CampaignGeneral[]=[];
  const add=(id:string,city:string,king:string)=>generals.push({id:'w/'+id,sourceId:id,cityId:'w/'+city,armyId:null,kingId:'w/'+king,status:'登',admission:'source-initial',runtime:structuredClone(runtime)});
  for(let i=1;i<=6;i++)add('g'+i,'A','k1');add('g7','B','k1');add('g8','C','k2');
  const scenario={id:'s',name:'Synthetic strategy',year:1,cities,routes,kings:[{id:'k1',name:'K1',type:1,selectable:true,record},{id:'k2',name:'K2',type:1,selectable:true,record}],generals:generals.map(g=>({id:g.sourceId,name:g.sourceId}))} as unknown as ScenarioSource;
  const w:CampaignWorld={worldId:'w',revision:0,scenarioId:'s',sourceFingerprint:'synthetic',ruleset:OPENING_RULES,playerKingId:'w/k1',year:1,kings:scenario.kings.map(k=>({id:'w/'+k.id,sourceId:k.id,type:k.type})),cities:cities.map(c=>({id:'w/'+c.id,sourceId:c.id,ownerId:c.ownerId?'w/'+c.ownerId:null,money:c.money,population:c.population,defense:c.defense})),generals,strategy:emptyStrategy(),civic:blankCivic(),battle:null,settlement:blankSettlement(),chronicle:blankChronicle()};
  return {w,s:scenario};
}
const cmd=(w:CampaignWorld,from='A',to='B',members=['g1'],money=10,king='k1')=>({worldId:w.worldId,expectedRevision:w.revision,issuerKingId:'w/'+king,fromCityId:'w/'+from,destinationCityId:'w/'+to,memberIds:members.map(x=>'w/'+x),money});
test('weighted original graph preserves route gaps, auxiliary waypoints and reversed traversal',()=>{
 const {s}=fixture();assert.deepEqual(planRoute(s,'A','D'),{cityIds:['A','E','D'],routeIds:['P05','P06'],weight:30});
 assert.deepEqual(planRoute(s,'D','A'),{cityIds:['D','E','A'],routeIds:['P06','P05'],weight:30});assert.equal(planRoute(s,'A','A'),null);assert.equal(planRoute(s,'A','missing'),null);
 assert.equal(cityCapacity(30000),5);assert.equal(cityCapacity(30001),6);assert.equal(cityCapacity(1000000),15);
});
test('expedition is atomic, source roster and funds are guarded, friendly arrival returns members and funds',()=>{
 const {s,w}=fixture(),before=JSON.stringify(w);assert.throws(()=>dispatchArmy(w,s,cmd(w,'A','B',['g1','g2','g3','g4','g5','g6'])));
 assert.throws(()=>dispatchArmy(w,s,cmd(w,'A','B',['g1','g1'])));assert.throws(()=>dispatchArmy(w,s,cmd(w,'A','B',['g8'])));
 assert.throws(()=>dispatchArmy(w,s,cmd(w,'A','B',['g1'],101)));assert.equal(JSON.stringify(w),before);
 const moving=dispatchArmy(w,s,cmd(w,'A','B',['g2','g1'],25));assert.equal(moving.cities[0].money,75);assert.equal(cityRoster(moving,'w/A').length,4);
 assert.deepEqual(moving.strategy.armies[0].memberIds,['w/g1','w/g2']);assert.equal(moving.generals[0].cityId,null);assert.ok(validateStrategy(moving,s));assert.throws(()=>dispatchArmy(moving,s,cmd(w)));
 const mid=advanceStrategy(moving,s,2);assert.deepEqual(armyPosition(s,mid.strategy.armies[0]),[8,0]);assert.equal(mid.cities[0].money,75);assert.equal(mid.generals[0].runtime?.firstTroops,10);
 const end=advanceStrategy(mid,s,3);assert.equal(end.strategy.armies.length,0);assert.equal(end.cities[1].money,125);assert.equal(cityRoster(end,'w/B').length,3);assert.ok(validateStrategy(end,s));assert.equal(JSON.stringify(w),before);
});
test('full friendly city retains army and retries when capacity becomes available',()=>{
 const {s,w}=fixture();for(let i=0;i<4;i++)w.generals.push({...structuredClone(w.generals[6]),id:'w/extra'+i,sourceId:'extra'+i});
 let next=dispatchArmy(w,s,cmd(w));next=advanceStrategy(next,s,5);
 assert.equal(next.strategy.armies[0].state,'waiting-capacity');assert.equal(next.cities[1].money,100);
 next=advanceStrategy(next,s,2);assert.equal(next.strategy.armies[0].money,10);assert.equal(next.strategy.armies[0].state,'waiting-capacity');
 next.cities[1].population=30001;next=advanceStrategy(next,s,1);assert.equal(next.strategy.armies.length,0);assert.equal(next.cities[1].money,110);
});
test('neutral economic destination joins kingdom; auxiliary point does not become a city occupation',()=>{
 const {s,w}=fixture();let n=dispatchArmy(w,s,cmd(w,'A','D'));n=advanceStrategy(n,s,5);assert.equal(n.strategy.armies[0].leg,1);assert.equal(n.cities[4].ownerId,null);
 n=advanceStrategy(n,s,5);assert.equal(n.strategy.armies.length,0);assert.equal(n.cities[3].ownerId,'w/k1');assert.equal(n.generals[0].cityId,'w/D');assert.ok(validateStrategy(n,s));
});
test('enemy city contact is not conquest; battle preparation uses live references and retreat reuses real routes',()=>{
 const {s,w}=fixture();let n=dispatchArmy(w,s,cmd(w,'A','C'));n=advanceStrategy(n,s,20);assert.equal(n.strategy.tick,10);assert.equal(n.cities[2].ownerId,'w/k2');assert.equal(n.strategy.encounters.length,1);
 const e=n.strategy.encounters[0];assert.equal(e.kind,'city');assert.equal(inspectEncounter(n,e.id).attackers[0].id,'w/g1');assert.equal(inspectEncounter(n,e.id).defenders[0].id,'w/g8');
 const rev=n.revision;n=prepareEncounter(n,{worldId:'w',expectedRevision:rev,issuerKingId:'w/k1',encounterId:e.id});assert.equal(n.strategy.encounters[0].state,'preparation');assert.ok(validateStrategy(n,s));
 n=redirectArmy(n,s,{worldId:'w',expectedRevision:n.revision,issuerKingId:'w/k1',armyId:e.attackerId,destinationCityId:'w/B'});assert.equal(n.strategy.encounters.length,0);assert.throws(()=>inspectEncounter(n,e.id));
 n=advanceStrategy(n,s,5);assert.equal(n.strategy.armies.length,0);assert.equal(n.generals[0].cityId,'w/B');
});
test('opposing armies on one PATH produce a separate held army encounter; corrupted references fail validation',()=>{
 const {s,w}=fixture();let n=dispatchArmy(w,s,cmd(w,'B','C',['g7'],0));n=dispatchArmy(n,s,cmd(n,'C','B',['g8'],0,'k2'));
 n=advanceStrategy(n,s,10);assert.equal(n.strategy.encounters.length,1);const e=n.strategy.encounters[0];assert.equal(e.kind,'army');assert.equal(n.strategy.armies.every(a=>a.state==='contact'),true);assert.ok(validateStrategy(n,s));
 assert.equal(inspectEncounter(n,e.id).defenders.length,1);
 const bad=structuredClone(n);bad.strategy.armies[0].memberIds.push(bad.strategy.armies[1].memberIds[0]);assert.equal(validateStrategy(bad,s),false);
 const stale=structuredClone(n);stale.strategy.encounters[0].targetId='w/army/99';assert.equal(validateStrategy(stale,s),false);
});
test('immutable route cache does not leak writable plans or cache mutable graph variants',()=>{
 const {s}=fixture();
 const frozen=Object.freeze({...s,cities:Object.freeze(s.cities.map(c=>Object.freeze({...c}))),routes:Object.freeze(s.routes.map(r=>Object.freeze({...r})))});
 const expected=planRoute(s,'A','D')!;
 const first=planRoute(frozen,'A','D')!;assert.deepEqual(first,expected);
 first.cityIds[0]='wrong';first.routeIds.length=0;first.weight=999;
 assert.deepEqual(planRoute(frozen,'A','D'),expected);
 const changed={...s,routes:s.routes.map(r=>r.id==='P05'?{...r,length:200}:r)};
 assert.deepEqual(planRoute(changed,'A','D')?.cityIds,['A','B','D']);
 assert.deepEqual(planRoute(frozen,'A','D'),expected);
});
