import test from 'node:test';
import assert from 'node:assert/strict';
import {parseIni} from '../src/data/source.ts';
import {OPENING_RULES,type CampaignWorld,type ScenarioSource,type CampaignGeneral,selectGeneralConfiguration} from '../src/domain/campaign.ts';
import {blankCivic,createCivic,applyCivic,advanceCampaign,YEAR_TICKS,validateCivic,repairCivicRoles} from '../src/domain/civic.ts';
import {emptyStrategy,dispatchArmy,advanceStrategy,prepareEncounter,validateStrategy} from '../src/domain/strategy.ts';
import {blankSettlement,createSettlement,resolveUncontested,settleBattle,prisonerCommand,validateSettlement} from '../src/domain/settlement.ts';
import {blankChronicle,createChronicle,reconcileChronicle,currentLeader,isCurrentLeader,campaignEnded,validateChronicle} from '../src/domain/chronicle.ts';
import {startBattle,advanceBattle,setBattleOrder} from '../src/domain/battle.ts';
import type {ContentCatalog,GeneralRuntime,ItemDefinition} from '../src/domain/general.ts';
const rec=(s:string)=>parseIni('synthetic','synthetic',s).sections[0];
const cityRec=rec('[CITY]\nMAJOR=\nWISE=');
const genRec=rec('[GENERAL]\nSPIRIT=70\nLOYAL=60\nPOS=A A A A A\nBLOOD=');
const item=(sequence:number,type:string):ItemDefinition=>({sequence,name:'fixture',type,level:1,str:0,int:0,maxhp:0,maxmp:0,speed:0,record:rec('[ITEM]\nRATE=100\nSEARCHTYPE=1\nATTRIB=\nFORCE=\nBATTLE=\nSKILL=\nHP=\nMP=\nSPIRIT=\nLOYAL=\nTIRE=')});
const catalog:ContentCatalog={items:[item(1,'JEWEL_WEAPON'),item(2,'JEWEL_HORSE')],magic:[],wise:[]};
const runtime:GeneralRuntime={level:2,experience:200,str:70,int:50,maxHP:90,maxMP:60,hp:90,mp:60,speedBonus:0,weaponId:1,horseId:2,forceAllowed:3,forceSelected:1,formationAllowed:511,formationSelected:1,firstCapacity:10,secondCapacity:0,firstTroops:10,secondTroops:0};
const cfg={forceAllowed:3,forceSelected:1,formationAllowed:511,ownerFormation:1,candidateFormation:1,formationConflict:false,skills:[],wiseSkills:[],weaponName:'fixture',horseName:'fixture',thingName:''};
const env=(w:CampaignWorld)=>({worldId:w.worldId,expectedRevision:w.revision,issuerKingId:w.playerKingId});
function fixture(associated=false){
 const kings=[{id:'k1',name:'R1',type:1,selectable:true,record:cityRec},{id:'k2',name:'R2',type:1,selectable:true,record:cityRec},{id:'bandit',name:'盜賊',type:4,selectable:false,record:cityRec}];
 const cs=[['A','k1',0],['B','k2',20],['C',null,40],['D','k2',60]] as const;
 const cities=cs.map(([id,ownerId,x])=>({id,name:id,ownerId,ownerName:ownerId??'',flags:4,x,y:0,money:500,population:100000,defense:100,record:cityRec}));
 const generals=[{id:'a',name:'R1',record:genRec,configuration:cfg,loyaltyName:''},{id:'b',name:'R2',record:genRec,configuration:cfg,loyaltyName:''},{id:'c',name:'Deputy',record:genRec,configuration:cfg,loyaltyName:''},...(associated?[{id:'new',name:'Child',record:rec('[GENERAL]\nSPIRIT=70\nLOYAL=60\nPOS=A A A A A\nBLOOD=R1'),configuration:cfg,loyaltyName:''}]:[])];
 const s={id:'s',name:'Synthetic chronicle',year:193,kings,cities,generals,routes:[{id:'P1',from:'A',to:'B',length:20,points:[[0,0],[20,0]],record:cityRec},{id:'P2',from:'B',to:'C',length:20,points:[[20,0],[40,0]],record:cityRec},{id:'P3',from:'C',to:'D',length:20,points:[[40,0],[60,0]],record:cityRec}]} as unknown as ScenarioSource;
 const gs:CampaignGeneral[]=generals.map((g,i)=>({id:'w/'+g.id,sourceId:g.id,cityId:i===0?'w/A':i===1?'w/B':i===2?'w/D':null,armyId:null,kingId:i===0?'w/k1':i<3?'w/k2':null,status:i<3?'登':'未',admission:'source-initial',runtime:structuredClone(runtime)}));
 const w:CampaignWorld={worldId:'w',revision:0,scenarioId:'s',sourceFingerprint:'synthetic',ruleset:OPENING_RULES,playerKingId:'w/k1',year:193,kings:kings.map(k=>({id:'w/'+k.id,sourceId:k.id,type:k.type})),cities:cities.map(c=>({id:'w/'+c.id,sourceId:c.id,ownerId:c.ownerId?'w/'+c.ownerId:null,money:c.money,population:c.population,defense:c.defense})),generals:gs,strategy:emptyStrategy(),civic:blankCivic(),battle:null,settlement:blankSettlement(),chronicle:blankChronicle()};
 w.civic=createCivic(w,s);w.settlement=createSettlement(w,s);w.chronicle=createChronicle(w,s);
 return {w,s};
}
const g=(w:CampaignWorld,id:string)=>w.generals.find(g=>g.id==='w/'+id)!;
const life=(w:CampaignWorld,id:string)=>w.chronicle.factions.find(f=>f.kingId==='w/'+id)!;
function assertValid(w:CampaignWorld,s:ScenarioSource){w=repairCivicRoles(w);assert.ok(validateChronicle(w,s));assert.ok(validateStrategy(w,s));assert.ok(validateCivic(w,s,catalog));assert.ok(validateSettlement(w,s))}
test('current leader survives incapacitation while owning territory; loss of identity elects one stable successor',()=>{
 const {w,s}=fixture();assert.equal(currentLeader(w,s,'w/k2')?.id,'w/b');
 g(w,'b').runtime!.hp=0;reconcileChronicle(w,s);assert.equal(life(w,'k2').leaderId,'w/b');
 g(w,'b').kingId=null;g(w,'b').status='野';w.revision++;
 reconcileChronicle(w,s);assert.equal(life(w,'k2').leaderId,'w/c');assert.equal(life(w,'k2').successions,1);
 assert.ok(isCurrentLeader(w,s,g(w,'c')));assert.equal(isCurrentLeader(w,s,g(w,'b')),false);
 const before=JSON.stringify(w);reconcileChronicle(w,s);assert.equal(JSON.stringify(w),before);assertValid(w,s);
});
test('cityless living army is exiled rather than defeated, and its arrival restores faction',()=>{
 let {w,s}=fixture();
 w=dispatchArmy(w,s,{...env(w),issuerKingId:'w/k2',fromCityId:'w/D',destinationCityId:'w/C',memberIds:['w/c'],money:20});
 g(w,'b').kingId=null;g(w,'b').status='野';w.cities[1].ownerId=null;w.cities[3].ownerId=null;w.civic.cities[1].governorId=null;w.civic.cities[3].governorId=null;w.revision++;
 reconcileChronicle(w,s);
 assert.equal(life(w,'k2').status,'exiled');assert.equal(life(w,'k2').leaderId,'w/c');assert.equal(campaignEnded(w),false);
 w=advanceStrategy(w,s,10);assert.equal(life(w,'k2').status,'active');assert.equal(g(w,'c').cityId,'w/C');assert.equal(w.cities[2].ownerId,'w/k2');assert.ok(w.chronicle.events.some(e=>e.kind==='restoration'));assertValid(w,s);
});
test('cityless incapacitated host becomes bandits; bandits and neutral cities do not prevent ordinary victory',()=>{
 let {w,s}=fixture();
 w=dispatchArmy(w,s,{...env(w),issuerKingId:'w/k2',fromCityId:'w/D',destinationCityId:'w/C',memberIds:['w/c'],money:20});
 g(w,'b').kingId=null;g(w,'b').status='野';w.cities[1].ownerId=null;w.cities[3].ownerId=null;w.civic.cities[1].governorId=null;w.civic.cities[3].governorId=null;g(w,'c').runtime!.hp=0;w.revision++;
 const funds=w.strategy.armies[0].money;
 reconcileChronicle(w,s);
 assert.equal(life(w,'k2').status,'eliminated');assert.equal(w.strategy.armies[0].kingId,'w/bandit');assert.equal(g(w,'c').kingId,'w/bandit');assert.equal(w.strategy.armies[0].money,funds);
 assert.equal(w.chronicle.ending?.result,'victory');assert.ok(w.cities.some(c=>c.ownerId===null));assert.ok(w.chronicle.events.some(e=>e.kind==='bandit-transfer'));assertValid(w,s);
 assert.equal(advanceCampaign(w,s,120,catalog),w);assert.throws(()=>advanceStrategy(w,s,1),/终局/);
 assert.throws(()=>applyCivic(w,s,catalog,{...env(w),kind:'purchase',cityId:'w/A',amount:1}),/终局/);
 assert.throws(()=>selectGeneralConfiguration(w,{worldId:w.worldId,expectedRevision:w.revision,generalId:'w/a',kind:'formation',mask:1}),/终局/);
});
test('player elimination releases former captives and persists defeat without an extra annual settlement',()=>{
 const {w,s}=fixture();g(w,'a').kingId=null;g(w,'a').status='野';w.cities[0].ownerId=null;w.civic.cities[0].governorId=null;
 g(w,'b').kingId=null;g(w,'b').cityId=null;g(w,'b').status='俘';w.settlement.prisoners.push({generalId:'w/b',formerKingId:'w/k2',captorKingId:'w/k1',encounterId:'w/encounter/1/1',capturedTick:0,accepted:false});
 w.strategy.tick=YEAR_TICKS;w.civic.yearDue=true;w.revision++;
 reconcileChronicle(w,s);
 assert.equal(w.chronicle.ending?.result,'defeat');assert.equal(w.year,193);assert.equal(w.settlement.prisoners.length,0);assert.equal(g(w,'b').status,'野');assert.equal(w.civic.yearDue,true);
 assert.throws(()=>applyCivic(w,s,catalog,{...env(w),kind:'year'}),/终局/);assertValid(w,s);
});
test('last enemy city capture uses real settlement and freezes terminal commands',()=>{
 let {w,s}=fixture();g(w,'b').runtime!.hp=0;g(w,'c').kingId=null;g(w,'c').status='野';w.cities[3].ownerId=null;w.civic.cities[3].governorId=null;
 w=dispatchArmy(w,s,{...env(w),fromCityId:'w/A',destinationCityId:'w/B',memberIds:['w/a'],money:30});w=advanceStrategy(w,s,10);w=prepareEncounter(w,{...env(w),encounterId:w.strategy.encounters[0].id});
 const n=resolveUncontested(w,s,catalog,{...env(w),encounterId:w.strategy.encounters[0].id});
 assert.equal(n.chronicle.ending?.result,'victory');assert.equal(n.cities[1].ownerId,'w/k1');assert.equal(n.settlement.totalRounds,0);assert.equal(n.settlement.prisoners[0].generalId,'w/b');assertValid(n,s);
 assert.throws(()=>prisonerCommand(n,s,catalog,{...env(n),kind:'release',cityId:'w/B',generalId:'w/b'}),/终局/);
});
test('annual associated appearance uses current related officer faction/location and records one year',()=>{
 const {w,s}=fixture(true);
 w.strategy.tick=YEAR_TICKS;w.civic.yearDue=true;
 // Force year 194, using an actual related officer and a different destination than source POS.
 g(w,'a').cityId='w/C';w.cities[2].ownerId='w/k1';w.civic.cities[0].governorId=null;w.civic.cities[2].governorId='w/a';
 // Consume only the actual yearly command; no extra direct appearance mutation.
 const n=applyCivic(w,s,catalog,{...env(w),kind:'year'});
 assert.equal(n.year,194);assert.equal(g(n,'new').kingId,'w/k1');assert.equal(g(n,'new').cityId,'w/C');assert.equal(n.chronicle.years.length,1);assert.equal(n.chronicle.years[0].associated,1);
 assert.ok(n.chronicle.events.some(e=>e.kind==='appearance'&&e.generalId==='w/new'&&e.cityId==='w/C'));assert.throws(()=>applyCivic(n,s,catalog,{...env(n),kind:'year'}));assertValid(n,s);
});
test('invalid ending, invalid leader and duplicate chronicle events are rejected',()=>{
 const {w,s}=fixture();const bad=structuredClone(w);bad.chronicle.factions[0].leaderId='w/b';assert.equal(validateChronicle(bad,s),false);
 bad.chronicle=structuredClone(w.chronicle);bad.chronicle.ending={result:'victory',reason:'last-ordinary-faction',winnerKingId:w.playerKingId,year:w.year,tick:0,revision:0};assert.equal(validateChronicle(bad,s),false);
 const duplicate=structuredClone(w);duplicate.chronicle.nextEvent=2;const e={serial:1,year:w.year,tick:0,kind:'year' as const,kingId:null,generalId:null,cityId:null,detail:'test',amount:0};duplicate.chronicle.events=[e,{...e}];assert.equal(validateChronicle(duplicate,s),false);
});
