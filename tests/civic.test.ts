import {blankChronicle} from '../src/domain/chronicle.ts';
import {blankSettlement} from '../src/domain/settlement.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {parseIni} from '../src/data/source.ts';
import {blankCivic,createCivic,applyCivic,advanceCampaign,civicCity,reserveCapacity,purchaseInterval,itemWeight,validateCivic,YEAR_TICKS} from '../src/domain/civic.ts';
import {OPENING_RULES,type CampaignWorld,type ScenarioSource} from '../src/domain/campaign.ts';
import {emptyStrategy,dispatchArmy} from '../src/domain/strategy.ts';
import type {ContentCatalog,GeneralRuntime,ItemDefinition} from '../src/domain/general.ts';
const rec=(s:string)=>parseIni('synthetic','synthetic',s).sections[0];
const cityRec=rec('[CITY]\nMAJOR=G1\nWISE=G2');
const generalRec=rec('[GENERAL]\nPOS=A A A A A');
const itemRec=rec('[ITEM]\nATTRIB=ONLYONE\nRATE=100\nSEARCHTYPE=1\nFORCE=\nBATTLE=\nSKILL=\nHP=\nMP=\nSPIRIT=\nLOYAL=\nTIRE=');
const item=(sequence:number,type:string,str=0):ItemDefinition=>({sequence,name:'Item '+sequence,type,level:1,str,int:0,maxhp:0,maxmp:0,speed:0,record:itemRec});
const catalog:ContentCatalog={items:[item(1,'JEWEL_WEAPON'),item(2,'JEWEL_HORSE'),item(3,'JEWEL_WEAPON',5)],magic:[],wise:[]};
const runtime:GeneralRuntime={level:2,experience:200,str:70,int:50,maxHP:90,maxMP:60,hp:80,mp:50,speedBonus:0,weaponId:1,horseId:2,forceAllowed:3,forceSelected:1,formationAllowed:3,formationSelected:1,firstCapacity:10,secondCapacity:0,firstTroops:10,secondTroops:0};
function fixture(){
 const s={id:'s',name:'Synthetic',year:184,kings:[{id:'k1',name:'G1',type:1,selectable:true,record:cityRec},{id:'k2',name:'G3',type:1,selectable:true,record:cityRec}],cities:[{id:'A',name:'A',ownerName:'G1',ownerId:'k1',flags:4,money:10000,population:100000,defense:100,x:0,y:0,record:cityRec},{id:'B',name:'B',ownerName:'G3',ownerId:'k2',flags:4,money:10000,population:100000,defense:100,x:20,y:0,record:cityRec}],generals:['G1','G2','G3','G4'].map((name,i)=>({id:'g'+(i+1),name,record:generalRec,loyaltyName:''})),routes:[{id:'P1',from:'A',to:'B',length:20,points:[[0,0],[20,0]],record:cityRec}]} as unknown as ScenarioSource;
 const w:CampaignWorld={worldId:'w',revision:0,scenarioId:'s',sourceFingerprint:'synthetic',ruleset:OPENING_RULES,playerKingId:'w/k1',year:184,strategy:emptyStrategy(),civic:blankCivic(),battle:null,settlement:blankSettlement(),chronicle:blankChronicle(),kings:s.kings.map(k=>({id:'w/'+k.id,sourceId:k.id,type:k.type})),cities:s.cities.map(c=>({id:'w/'+c.id,sourceId:c.id,ownerId:'w/'+c.ownerId,money:c.money,population:c.population,defense:c.defense})),generals:s.generals.map((g,i)=>({id:'w/'+g.id,sourceId:g.id,kingId:i<2?'w/k1':'w/k2',cityId:i<2?'w/A':'w/B',armyId:null,status:'登',admission:'source-initial',runtime:structuredClone(runtime)}))};
 w.civic=createCivic(w,s);return {s,w};
}
const base={cityId:'w/A',generalId:'w/g1'};
const env=(w:CampaignWorld)=>({worldId:w.worldId,expectedRevision:w.revision,issuerKingId:w.playerKingId});
test('reserve purchase and transfer preserve money/troop ledger and reject overdraw atomically',()=>{
 const {s,w}=fixture();let n=applyCivic(w,s,catalog,{...env(w),kind:'purchase',cityId:'w/A',amount:2});
 assert.equal(n.cities[0].money,9800);assert.equal(civicCity(n,'w/A')!.reserve,2);
 n=applyCivic(n,s,catalog,{...env(n),kind:'transfer',...base,direction:'to-reserve',amount:2});assert.equal(n.generals[0].runtime!.firstTroops,8);
 n=applyCivic(n,s,catalog,{...env(n),kind:'transfer',...base,direction:'to-general',amount:2});assert.equal(civicCity(n,'w/A')!.reserve,2);assert.equal(n.generals[0].runtime!.firstTroops,10);
 const snapshot=JSON.stringify(n);assert.throws(()=>applyCivic(n,s,catalog,{...env(n),kind:'purchase',cityId:'w/A',amount:600}));assert.equal(JSON.stringify(n),snapshot);
 assert.equal(w.cities[0].money,10000);assert.equal(reserveCapacity(100000),150);assert.equal(purchaseInterval(100000,999),33);assert.ok(validateCivic(n,s,catalog));
});
test('appointment and departure update the actual current governor',()=>{
 const {s,w}=fixture();const n=applyCivic(w,s,catalog,{...env(w),kind:'appoint',role:'governor',...base,generalId:'w/g2'});
 assert.equal(civicCity(n,'w/A')!.governorId,'w/g2');
 const a=dispatchArmy(n,s,{...env(n),fromCityId:'w/A',destinationCityId:'w/B',memberIds:['w/g2'],money:0});
 assert.equal(civicCity(a,'w/A')!.governorId,'w/g1');assert.equal(civicCity(n,'w/A')!.governorId,'w/g2');
});
test('construction, autonomy once gate and source-weighted discovery',()=>{
 const {s,w}=fixture();let n=applyCivic(w,s,catalog,{...env(w),kind:'build',...base});
 assert.ok(n.cities[0].population>w.cities[0].population);assert.ok(n.civic.acted.includes('w/g1'));assert.throws(()=>applyCivic(n,s,catalog,{...env(n),kind:'build',...base}));
 n=applyCivic(n,s,catalog,{...env(n),kind:'policy',cityId:'w/A',policy:2});
 n=applyCivic(n,s,catalog,{...env(n),kind:'autonomy'});assert.ok(n.civic.autonomyUsed);assert.throws(()=>applyCivic(n,s,catalog,{...env(n),kind:'autonomy'}));
 assert.equal(itemWeight(catalog.items[2],2,false),100);assert.equal(itemWeight(catalog.items[2],6,false),0);assert.equal(itemWeight(catalog.items[2],1,true),0);
});
test('ordinary equipment exchange returns the previous item, preserves current damage and persists discovery',()=>{
 const {s,w}=fixture();w.civic.inventories[0].counts['3']=1;w.civic.discovered.push(3);
 const n=applyCivic(w,s,catalog,{...env(w),kind:'equip',...base,itemId:3});
 assert.equal(n.generals[0].runtime!.str,75);assert.equal(n.generals[0].runtime!.hp,80);assert.equal(n.generals[0].runtime!.weaponId,3);
 assert.deepEqual(n.civic.inventories[0].counts,{'1':1});assert.equal(w.generals[0].runtime!.weaponId,1);
});
test('year boundary pauses, once-only annual consumption and NPC strategic command are integrated',()=>{
 const {s,w}=fixture();const n=advanceCampaign(w,s,120);assert.equal(n.strategy.tick,120);assert.ok(n.strategy.armies.some(a=>a.kingId==='w/k2'));assert.ok(validateCivic(n,s,catalog));
 const due=structuredClone(w);due.strategy.tick=YEAR_TICKS-1;
 const boundary=advanceCampaign(due,s,1);assert.equal(boundary.civic.yearDue,true);assert.equal(boundary.year,184);assert.equal(advanceCampaign(boundary,s,1),boundary);
 const year=applyCivic(boundary,s,catalog,{...env(boundary),kind:'year'});
 assert.equal(year.year,185);assert.equal(year.civic.yearDue,false);assert.equal(year.cities[0].money,boundary.cities[0].money+2250+Math.trunc(75*boundary.cities[0].population/10000));
 assert.throws(()=>applyCivic(year,s,catalog,{...env(year),kind:'year'}));assert.ok(validateCivic(year,s,catalog));
});
test('batched campaign draft matches single-tick progression and leaves prior world untouched',()=>{
 const {s,w}=fixture(),before=JSON.stringify(w);
 const moving=dispatchArmy(w,s,{...env(w),fromCityId:'w/A',destinationCityId:'w/B',memberIds:['w/g2'],money:10});
 const input=JSON.stringify(moving);
 let reference=moving;
 for(let i=0;i<120&&!reference.strategy.encounters.length;i++)reference=advanceCampaign(reference,s,1);
 const batch=advanceCampaign(moving,s,120);
 assert.deepEqual(batch,reference);
 assert.equal(JSON.stringify(moving),input);
 assert.equal(JSON.stringify(w),before);
 const rest=advanceCampaign(w,s,120);
 let one=w;for(let i=0;i<120;i++)one=advanceCampaign(one,s,1);
 assert.deepEqual(rest,one);assert.equal(JSON.stringify(w),before);
});
