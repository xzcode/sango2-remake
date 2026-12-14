import {blankChronicle} from '../src/domain/chronicle.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import {parseIni} from '../src/data/source.ts';
import {OPENING_RULES,type CampaignWorld,type CampaignGeneral,type ScenarioSource} from '../src/domain/campaign.ts';
import {createCivic,blankCivic,validateCivic} from '../src/domain/civic.ts';
import {dispatchArmy,advanceStrategy,prepareEncounter,validateStrategy,armyPosition} from '../src/domain/strategy.ts';
import {startBattle,advanceBattle,castBattleMagic,useBattleWise,setBattleOrder,validateBattle,battleCounts,BATTLE_LIMIT} from '../src/domain/battle.ts';
import {battleRandom} from '../src/domain/skills.ts';
import {MAGIC_BINDINGS} from '../src/domain/skillBindings.ts';
import {blankSettlement,createSettlement,settleBattle,resolveUncontested,prisonerCommand,resolveNpcEncounter,validateSettlement,weightedLoss,duelCredits,currentProgress,awardExperience} from '../src/domain/settlement.ts';
import type {ContentCatalog,GeneralRuntime,ItemDefinition,SkillSlot} from '../src/domain/general.ts';
const rec=(s:string)=>parseIni('synthetic','synthetic',s).sections[0];
const cityRec=rec('[CITY]\nMAJOR=\nWISE='),generalRec=rec('[GENERAL]\nSPIRIT=70\nLOYAL=60\nPOS=A A A A A');
const itemRec=rec('[ITEM]\nRATE=1');
const item=(sequence:number,type:string):ItemDefinition=>({sequence,name:'Item '+sequence,type,level:1,str:0,int:0,maxhp:0,maxmp:0,speed:0,record:itemRec});
const catalog:ContentCatalog={items:[item(1,'JEWEL_WEAPON'),item(2,'JEWEL_HORSE')],magic:MAGIC_BINDINGS.map(([sequence,callSign])=>({sequence,name:'Fixture '+sequence,record:rec('[MAGIC]\nSCRIPT='+callSign+'\nMP=5\nPOWER=100\nATTACK=25')})),wise:Array.from({length:67},(_,i)=>({sequence:i+1,name:'Fixture wise '+(i+1),record:rec('[WISE]\nEXECUTE='+(i+1))}))};
const runtime:GeneralRuntime={level:2,experience:200,str:70,int:50,maxHP:90,maxMP:60,hp:90,mp:60,speedBonus:0,weaponId:1,horseId:2,forceAllowed:3,forceSelected:1,formationAllowed:511,formationSelected:1,firstCapacity:10,secondCapacity:0,firstTroops:10,secondTroops:0};
const slot=(sequence:number):SkillSlot=>({raw:'1,'+sequence,tuple:[1,sequence],line:1});
const config=(magic:boolean,wise?:number)=>({forceAllowed:3,forceSelected:1,formationAllowed:511,ownerFormation:1,candidateFormation:1,formationConflict:false,skills:magic?[slot(2)]:[],wiseSkills:wise?[slot(wise)]:[],weaponName:'fixture',horseName:'fixture',thingName:''});
const env=(w:CampaignWorld)=>({worldId:w.worldId,expectedRevision:w.revision,issuerKingId:w.playerKingId});
function fixture(opts:{multi?:boolean;road?:boolean;npc?:boolean;wise?:number;uncontested?:boolean;tie?:boolean}={}){
 const rows=[{id:'A',name:'A',ownerId:'k1',ownerName:'K1',flags:4,x:0,y:0,money:500,population:100000,defense:100,record:cityRec},{id:'B',name:'B',ownerId:'k2',ownerName:'K2',flags:4,x:20,y:0,money:500,population:100000,defense:100,record:cityRec},{id:'C',name:'C',ownerId:opts.npc?'k3':'k2',ownerName:opts.npc?'K3':'K2',flags:4,x:40,y:0,money:500,population:100000,defense:100,record:cityRec}];
 const kings=[{id:'k1',name:'K1',type:1,selectable:true,record:cityRec},{id:'k2',name:'K2',type:1,selectable:true,record:cityRec},...(opts.npc?[{id:'k3',name:'K3',type:1,selectable:true,record:cityRec}]:[])];
 const roster=[{id:'a1',city:'A',king:'k1',magic:!opts.tie,wise:opts.wise,hp:90,troops:opts.tie?1:10},{id:'d1',city:'B',king:'k2',magic:false,wise:undefined,hp:opts.uncontested?0:opts.tie?90:8,troops:opts.tie?1:0}];
 if(opts.multi){roster.push({id:'a2',city:'A',king:'k1',magic:true,wise:undefined,hp:90,troops:10},{id:'d2',city:'B',king:'k2',magic:false,wise:undefined,hp:8,troops:0})}
 const generals=roster.map(g=>({id:g.id,name:g.id,record:generalRec,loyaltyName:'',configuration:config(g.magic,g.wise)}));
 const s={id:'s',name:'Synthetic settlement',year:184,kings,cities:rows,generals,routes:[{id:'P1',from:'A',to:'B',length:20,points:[[0,0],[20,0]],record:cityRec},{id:'P2',from:'B',to:'C',length:20,points:[[20,0],[40,0]],record:cityRec}]} as unknown as ScenarioSource;
 const w:CampaignWorld={worldId:'w',revision:0,scenarioId:'s',sourceFingerprint:'synthetic',ruleset:OPENING_RULES,playerKingId:opts.npc?'w/k3':'w/k1',year:184,strategy:{rules:'m2-path-a32-capacity-a55-engineering-tick-v1',tick:0,nextSerial:1,armies:[],encounters:[]},civic:blankCivic(),battle:null,settlement:blankSettlement(),chronicle:blankChronicle(),kings:kings.map(k=>({id:'w/'+k.id,sourceId:k.id,type:1})),cities:rows.map(c=>({id:'w/'+c.id,sourceId:c.id,ownerId:'w/'+c.ownerId,money:c.money,population:c.population,defense:c.defense})),generals:roster.map(g=>({id:'w/'+g.id,sourceId:g.id,cityId:'w/'+g.city,armyId:null,kingId:'w/'+g.king,status:'登',admission:'source-initial',runtime:{...structuredClone(runtime),hp:g.hp,firstTroops:g.troops,mp:g.magic?60:0}}))};
 w.civic=createCivic(w,s);w.settlement=createSettlement(w,s);
 let n=dispatchArmy(w,s,{...env(w),issuerKingId:'w/k1',fromCityId:'w/A',destinationCityId:'w/B',memberIds:opts.multi?['w/a1','w/a2']:['w/a1'],money:100});
 if(opts.road)n=dispatchArmy(n,s,{...env(n),issuerKingId:'w/k2',fromCityId:'w/B',destinationCityId:'w/A',memberIds:['w/d1'],money:50});
 n=advanceStrategy(n,s,10);assert.ok(n.strategy.encounters[0]);if(!opts.npc)n=prepareEncounter(n,{...env(n),encounterId:n.strategy.encounters[0].id});
 return {s,w:n};
}
function enter(w:CampaignWorld,s:ScenarioSource,id='w/a1'){
 return startBattle(w,s,{...env(w),encounterId:w.strategy.encounters[0].id,generalId:id,formation:w.generals.find(g=>g.id===id)!.runtime!.formationSelected},catalog);
}
const tick=(w:CampaignWorld,steps=1)=>advanceBattle(w,{...env(w),battleId:w.battle!.id,steps});
const settle=(w:CampaignWorld,s:ScenarioSource)=>settleBattle(w,s,catalog,{...env(w),battleId:w.battle!.id});
const g=(w:CampaignWorld,id:string)=>w.generals.find(g=>g.id==='w/'+id)!;
function assertValid(w:CampaignWorld,s:ScenarioSource){assert.ok(validateStrategy(w,s));assert.ok(validateCivic(w,s,catalog));assert.ok(validateSettlement(w,s));assert.ok(validateBattle(w,s,catalog))}
function fire(w:CampaignWorld){
 const n=castBattleMagic(w,{...env(w),battleId:w.battle!.id,sequence:2});
 let x=n;for(let i=0;i<20&&!x.battle!.result;i++)x=tick(x,10);
 assert.equal(x.battle!.result?.winner,0);return x;
}
test('multi-officer siege commits once per duel, carries HP/MP/XP into the next duel, then occupies city',()=>{
 let {s,w}=fixture({multi:true,wise:53});const initial=JSON.stringify(w);
 w=enter(w,s);w=useBattleWise(w,{...env(w),battleId:w.battle!.id,sequence:53});w=fire(w);
 const firstBattle=w.battle!,credits=duelCredits(firstBattle),counts=battleCounts(firstBattle,0),old=g(w,'a1').runtime!.experience,firstCommand={...env(w),battleId:firstBattle.id};
 assert.equal(weightedLoss(10,2,8,1),24);assert.equal(credits[0],68);
 const beforeCommit=JSON.stringify(w),n=settleBattle(w,s,catalog,firstCommand);
 assert.equal(JSON.stringify(w),beforeCommit);assert.notEqual(beforeCommit,initial);
 assert.equal(n.battle,null);assert.equal(n.strategy.encounters.length,1);assert.equal(n.settlement.receipts.at(-1)!.resolution,'continue');
 assert.equal(g(n,'d1').status,'俘');assert.equal(g(n,'a1').runtime!.mp,firstBattle.sides[0].mp);assert.equal(g(n,'a1').runtime!.firstTroops,counts.first);
 assert.ok(g(n,'a1').runtime!.experience>old);assert.equal(g(n,'a1').runtime!.firstTroops,10);assert.equal(n.cities[1].ownerId,'w/k2');assert.equal(n.settlement.prisoners.length,1);
 assert.throws(()=>settleBattle(n,s,catalog,firstCommand));assertValid(n,s);
 w=enter(n,s);assert.notEqual(w.battle!.id,firstBattle.id);assert.equal(w.battle!.sides[0].initialMP,g(n,'a1').runtime!.mp);assert.equal(w.battle!.skills.tactics.base[0].morale,currentProgress(n,'w/a1')!.morale);
 w=fire(w);w=settle(w,s);assert.equal(w.settlement.totalRounds,2);assert.equal(w.settlement.totalEncounters,1);assert.equal(w.settlement.prisoners.length,2);
 assert.equal(w.cities[1].ownerId,'w/k1');assert.equal(w.cities[1].money,600);assert.equal(w.strategy.armies.length,0);assert.equal(w.strategy.encounters.length,0);
 assert.equal(g(w,'a1').cityId,'w/B');assert.equal(g(w,'a2').cityId,'w/B');assertValid(w,s);
 const cmd={...env(w),kind:'recruit' as const,cityId:'w/B',generalId:'w/d1'};
 const recruited=prisonerCommand(w,s,catalog,cmd);assert.equal(g(recruited,'d1').kingId,'w/k1');assert.equal(g(recruited,'d1').cityId,'w/B');assert.equal(recruited.cities[1].money,400);assert.equal(recruited.settlement.prisoners.length,1);
 assert.throws(()=>prisonerCommand(recruited,s,catalog,cmd));assertValid(recruited,s);
 const released=prisonerCommand(recruited,s,catalog,{...env(recruited),kind:'release',cityId:'w/B',generalId:'w/d2'});assert.equal(g(released,'d2').status,'野');assert.equal(g(released,'d2').kingId,null);assert.equal(released.settlement.prisoners.length,0);assertValid(released,s);
});
test('withdrawal reverses exact route progress, conserves funds and arrives at friendly city',()=>{
 let {s,w}=fixture();w=enter(w,s);w=setBattleOrder(w,{...env(w),battleId:w.battle!.id,group:'all',order:'withdraw'});w=tick(w,5);assert.equal(w.battle!.result?.reason,'withdrawal');
 const p=armyPosition(s,w.strategy.armies[0]);const oldFunds=w.strategy.armies[0].money;
 w=settle(w,s);assert.equal(w.battle,null);assert.equal(w.settlement.receipts.at(-1)!.resolution,'city-held');assert.equal(w.cities[1].ownerId,'w/k2');
 assert.equal(w.strategy.armies.length,1);assert.ok(w.strategy.armies[0].retreat);assert.deepEqual(armyPosition(s,w.strategy.armies[0]),p);assert.equal(w.strategy.armies[0].money,oldFunds);
 assertValid(w,s);w=advanceStrategy(w,s,10);assert.equal(g(w,'a1').cityId,'w/A');assert.equal(w.cities[0].money,500);assert.equal(w.strategy.armies.length,0);assertValid(w,s);
});
test('road retreat retains the exact edge position and releases the winning army to continue',()=>{
 let {s,w}=fixture({road:true});w=enter(w,s);w=setBattleOrder(w,{...env(w),battleId:w.battle!.id,group:'all',order:'withdraw'});w=tick(w,5);
 const p=armyPosition(s,w.strategy.armies.find(a=>a.kingId==='w/k1')!);
 w=settle(w,s);assert.equal(w.settlement.receipts.at(-1)!.resolution,'road-cleared');assert.equal(w.strategy.encounters.length,0);
 const own=w.strategy.armies.find(a=>a.kingId==='w/k1')!,enemy=w.strategy.armies.find(a=>a.kingId==='w/k2')!;
 assert.ok(own.retreat);assert.deepEqual(armyPosition(s,own),p);assert.equal(enemy.state,'marching');assertValid(w,s);
 for(let i=0;i<5&&g(w,'a1').cityId===null;i++)w=advanceStrategy(w,s,5);assert.equal(g(w,'a1').cityId,'w/A');assertValid(w,s);
});
test('uncontested hostile city is occupied without inventing a duel or awarding duel XP',()=>{
 const {s,w}=fixture({uncontested:true});const n=resolveUncontested(w,s,catalog,{...env(w),encounterId:w.strategy.encounters[0].id});
 assert.equal(n.settlement.totalRounds,0);assert.equal(n.settlement.totalEncounters,1);assert.equal(n.settlement.receipts[0].reason,'uncontested');assert.equal(n.cities[1].ownerId,'w/k1');assert.equal(g(n,'d1').status,'俘');assert.equal(g(n,'a1').runtime!.experience,200);assertValid(n,s);
 assert.throws(()=>resolveUncontested(n,s,catalog,{...env(n),encounterId:w.strategy.encounters[0].id}));
});
test('time limit disengages attacking army and preserves defender ownership',()=>{
 let {s,w}=fixture({tie:true});w=enter(w,s);w.battle!.sides[1].orders.fill('hold');
 for(let i=0;i<BATTLE_LIMIT/120&&!w.battle!.result;i++)w=tick(w,120);
 assert.equal(w.battle!.result?.reason,'time-limit');assert.deepEqual(duelCredits(w.battle!),[34,34]);w=settle(w,s);
 assert.equal(w.settlement.receipts[0].resolution,'disengaged');assert.equal(w.cities[1].ownerId,'w/k2');assert.equal(w.settlement.prisoners.length,0);assert.ok(w.strategy.armies[0].retreat);assertValid(w,s);
});
test('successful persuasion transfers accepted captive through a real settlement and free placement',()=>{
 let {s,w}=fixture({wise:33});w=enter(w,s);for(let a=1;a<1000;a++){w.battle!.rng=[a,123];if(battleRandom(structuredClone(w.battle!),3)===0)break}
 w=useBattleWise(w,{...env(w),battleId:w.battle!.id,sequence:33});w=tick(w,10);assert.equal(w.battle!.result?.reason,'withdrawal');w=settle(w,s);
 assert.equal(w.settlement.prisoners[0].accepted,true);const money=w.cities[1].money;
 w=prisonerCommand(w,s,catalog,{...env(w),kind:'recruit',cityId:'w/B',generalId:'w/d1'});
 assert.equal(g(w,'d1').kingId,'w/k1');assert.equal(w.cities[1].money,money);assertValid(w,s);
});
test('NPC-versus-NPC completes an actual tactical round and leaves player identity untouched',()=>{
 const {s,w}=fixture({npc:true});const n=resolveNpcEncounter(w,s,catalog);
 assert.equal(n.battle,null);assert.equal(n.playerKingId,'w/k3');assert.equal(n.settlement.totalRounds,1);assert.ok(n.settlement.receipts[0].round.length===2);assertValid(n,s);
});
test('growth preserves current resources and soldiers while expanding capacity; invalid histories reject',()=>{
 const {s,w}=fixture(),n=structuredClone(w),r=g(n,'a1').runtime!;r.hp=25;r.mp=10;r.firstTroops=3;
 const oldCap=r.firstCapacity,awarded=awardExperience(n,g(n,'a1'),100000);assert.equal(awarded,100000);assert.ok(r.level>2&&r.firstCapacity>oldCap);assert.equal(r.firstTroops,3);assert.equal(r.hp,25);assert.equal(r.mp,10);assertValid(n,s);
 n.settlement.officers[0].morale=101;assert.equal(validateSettlement(n,s),false);
});

