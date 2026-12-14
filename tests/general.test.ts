import {blankChronicle} from '../src/domain/chronicle.ts';
import {blankSettlement} from '../src/domain/settlement.ts';
import {blankCivic} from '../src/domain/civic.ts';
import {emptyStrategy} from '../src/domain/strategy.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import {levelFor,threshold,maskOf,FORCE_ALIASES,FORMATION_ALIASES,learningSlot,openingRuntime,type InitialStats,type GeneralConfiguration} from '../src/domain/general.ts';
import {selectGeneralConfiguration,cityRoster,OPENING_RULES,type CampaignWorld} from '../src/domain/campaign.ts';
test('candidate integer level threshold and source alias semantics',()=>{
  assert.equal(levelFor(16),-1);assert.equal(threshold(1),0);assert.equal(levelFor(17),1);assert.equal(levelFor(threshold(2)-1),1);
  assert.equal(levelFor(threshold(99)),99);assert.equal(threshold(100),9999999);
  assert.equal(maskOf('刀 槍',FORCE_ALIASES),3);assert.equal(maskOf('',FORCE_ALIASES),null);
  assert.equal(maskOf('方 魚',FORMATION_ALIASES),33);assert.throws(()=>maskOf('invalid',FORCE_ALIASES));
});
test('candidate skill lookup keeps first repeated level and eight-occurrence boundary',()=>{
  const slots=Array.from({length:9},(_,i)=>({raw:'synthetic',line:i,tuple:[i<2?1:i+1,100+i] as [number,number]}));
  assert.equal(learningSlot(slots,1),100);assert.equal(learningSlot(slots,9),null);
  assert.throws(()=>learningSlot([{raw:'synthetic invalid',line:1,tuple:null}],1));
});
const initial:InitialStats={level:2,experience:200,str:70,int:50,maxHP:90,maxMP:60,speedBonus:0,weaponId:1,horseId:2,firstCapacity:10,secondCapacity:0};
const config:GeneralConfiguration={forceAllowed:3,forceSelected:1,formationAllowed:3,ownerFormation:1,candidateFormation:2,formationConflict:true,skills:[],wiseSkills:[],weaponName:'fixture',horseName:'fixture',thingName:''};
test('current selection commits only to a controlled resident general and preserves prior revision',()=>{
  const runtime=openingRuntime(initial,config);
  const world:CampaignWorld={worldId:'fixture',revision:0,scenarioId:'fixture',sourceFingerprint:'synthetic',ruleset:OPENING_RULES,strategy:emptyStrategy(),civic:blankCivic(),battle:null,settlement:blankSettlement(),chronicle:blankChronicle(),playerKingId:'k1',year:1,kings:[{id:'k1',sourceId:'1',type:1},{id:'k2',sourceId:'2',type:1}],cities:[{id:'c1',sourceId:'1',ownerId:'k1',money:0,population:0,defense:0},{id:'c2',sourceId:'2',ownerId:'k2',money:0,population:0,defense:0}],generals:[{id:'g1',sourceId:'1',cityId:'c1',armyId:null,kingId:'k1',status:'登',admission:'source-initial',runtime},{id:'g2',sourceId:'2',cityId:'c2',armyId:null,kingId:'k2',status:'登',admission:'source-initial',runtime:structuredClone(runtime)}]};
  const cmd={worldId:'fixture',expectedRevision:0,generalId:'g1',kind:'formation' as const,mask:2};
  const next=selectGeneralConfiguration(world,cmd);
  assert.equal(next.revision,1);assert.equal(cityRoster(next,'c1')[0].runtime?.formationSelected,2);
  assert.equal(world.generals[0].runtime?.formationSelected,1);assert.equal(config.ownerFormation,1);
  assert.equal(next.generals[0].runtime?.hp,90);assert.equal(next.generals[0].runtime?.firstTroops,null);
  assert.throws(()=>selectGeneralConfiguration(next,cmd));assert.throws(()=>selectGeneralConfiguration(world,{...cmd,generalId:'g2'}));
  assert.throws(()=>selectGeneralConfiguration(world,{...cmd,mask:4}));
});
