/** Synthetic domain fixture only; not a recovered historical campaign. */
import {blankChronicle} from '../../src/domain/chronicle.ts';
import {blankSettlement,createSettlement,settleBattle} from '../../src/domain/settlement.ts';
import {parseIni} from '../../src/data/source.ts';
import {OPENING_RULES,type CampaignWorld,type ScenarioSource} from '../../src/domain/campaign.ts';
import {emptyStrategy,dispatchArmy,advanceStrategy,prepareEncounter} from '../../src/domain/strategy.ts';
import {blankCivic,createCivic} from '../../src/domain/civic.ts';
import {startBattle,setBattleOrder,advanceBattle,validateBattle,castBattleMagic} from '../../src/domain/battle.ts';
import {battleSnapshot} from '../../src/render/battleSnapshot.ts';
import {MAGIC_BINDINGS} from '../../src/domain/skillBindings.ts';
import {threshold,type GeneralRuntime,type GeneralConfiguration,type ContentCatalog,type ItemDefinition} from '../../src/domain/general.ts';
const env=(w:CampaignWorld)=>({worldId:w.worldId,expectedRevision:w.revision,issuerKingId:w.playerKingId});
/** Optional learned #42 exists only in this synthetic fixture. It makes no
 * assertion about the historical officer's original skill list. */
export function makeOfficerBattle(count:30|200,withSkill=false,playable=false,forces:readonly [1|2|4|8|16|32|64|128|256,1|2|4|8|16|32|64|128|256]=[2,1]){
 const record=(text:string)=>parseIni('synthetic','synthetic',text).sections[0];
 const item=(sequence:number,type:string):ItemDefinition=>({sequence,name:'Fixture '+sequence,type,level:1,str:0,int:0,maxhp:0,maxmp:0,speed:0,record:record('[ITEM]\nRATE=1')});
 const catalog:ContentCatalog|undefined=withSkill||playable?{items:[item(1,'JEWEL_WEAPON'),item(2,'JEWEL_HORSE')],magic:MAGIC_BINDINGS.map(([sequence,callSign])=>({sequence,name:'Fixture '+sequence,record:record('[MAGIC]\nSCRIPT='+callSign+'\nMP=5\nPOWER=100\nATTACK=25')})),wise:Array.from({length:67},(_,i)=>({sequence:i+1,name:'Fixture wise '+(i+1),record:record('[WISE]\nEXECUTE='+(i+1))}))}:undefined;
 const configuration:GeneralConfiguration={forceAllowed:511,forceSelected:forces[0],formationAllowed:511,ownerFormation:1,candidateFormation:1,formationConflict:false,skills:withSkill?[{raw:'1,42',tuple:[1,42],line:1}]:[],wiseSkills:[],weaponName:'fixture',horseName:'fixture',thingName:''};
 const rec=parseIni('synthetic','synthetic','[CITY]\nMAJOR=\n').sections[0];
 const s={id:'s',name:'Synthetic field encounter',year:184,kings:[{id:'k1',name:'G1',type:1,selectable:true,record:rec},{id:'k2',name:'G2',type:1,selectable:true,record:rec}],cities:[{id:'A',name:'A',ownerName:'G1',ownerId:'k1',flags:4,money:100,population:100000,defense:100,x:0,y:0,record:rec},{id:'B',name:'B',ownerName:'G2',ownerId:'k2',flags:4,money:100,population:100000,defense:100,x:20,y:0,record:rec}],generals:[{id:'g1',name:'赵云',sequence:'310',str:90,int:50,configuration,record:record('[GENERAL]\nSPIRIT=70\nLOYAL=70\nPOS=A A A A A'),loyaltyName:''},{id:'g2',name:'张辽',sequence:'199',str:85,int:60,configuration:{...configuration,forceSelected:forces[1],skills:[]},record:record('[GENERAL]\nSPIRIT=70\nLOYAL=70\nPOS=B B B B B'),loyaltyName:''}],routes:[{id:'P1',from:'A',to:'B',length:20,points:[[0,0],[20,0]],record:rec}]} as unknown as ScenarioSource;
 const runtime=(side:0|1):GeneralRuntime=>({level:40,experience:playable?threshold(40):20000,str:side?85:90,int:50,maxHP:140,maxMP:80,hp:140,mp:80,speedBonus:0,weaponId:1,horseId:2,forceAllowed:511,forceSelected:forces[side],formationAllowed:511,formationSelected:1,firstCapacity:100,secondCapacity:100,firstTroops:Math.min(100,count),secondTroops:Math.max(0,count-100)});
 const w:CampaignWorld={worldId:'officer-test-'+count+(withSkill?'-skill':''),revision:0,scenarioId:'s',sourceFingerprint:'synthetic',ruleset:OPENING_RULES,playerKingId:'officer-test-'+count+(withSkill?'-skill':'')+'/k1',year:184,strategy:emptyStrategy(),civic:blankCivic(),battle:null,settlement:blankSettlement(),chronicle:blankChronicle(),kings:[],cities:[],generals:[]};
 const prefix=w.worldId+'/';
 w.kings=s.kings.map(k=>({id:prefix+k.id,sourceId:k.id,type:1}));
 w.cities=s.cities.map(c=>({id:prefix+c.id,sourceId:c.id,ownerId:prefix+c.ownerId,money:100,population:100000,defense:100}));
 w.generals=[{id:prefix+'g1',sourceId:'g1',cityId:prefix+'A',armyId:null,kingId:prefix+'k1',status:'登',admission:'source-initial',runtime:runtime(0)},{id:prefix+'g2',sourceId:'g2',cityId:prefix+'B',armyId:null,kingId:prefix+'k2',status:'登',admission:'source-initial',runtime:runtime(1)}];
 if(playable){w.civic=createCivic(w,s);w.settlement=createSettlement(w,s);}
 let n=dispatchArmy(w,s,{...env(w),issuerKingId:prefix+'k1',fromCityId:prefix+'A',destinationCityId:prefix+'B',memberIds:[prefix+'g1'],money:0});
 n=dispatchArmy(n,s,{...env(n),issuerKingId:prefix+'k2',fromCityId:prefix+'B',destinationCityId:prefix+'A',memberIds:[prefix+'g2'],money:0});
 n=advanceStrategy(n,s,10);const e=n.strategy.encounters[0];if(!e)throw Error('no encounter');
 n=prepareEncounter(n,{...env(n),encounterId:e.id});
 n=startBattle(n,s,{...env(n),encounterId:e.id,generalId:prefix+'g1',formation:1},catalog);
 if(!validateBattle(n)||n.battle?.terrain!=='field')throw Error('bad field battle');
 const snapshot=()=>battleSnapshot(n,s);
 return {snapshot,get world(){return n},scenario:s,catalog:catalog??null,replace(next:CampaignWorld){if(next.worldId!==n.worldId)throw Error('wrong sample world');n=next;},settle(){if(!n.battle||!catalog)throw Error('no result');n=settleBattle(n,s,catalog,{...env(n),battleId:n.battle.id});return n.settlement.receipts.at(-1)!;},cast(){n=castBattleMagic(n,{...env(n),battleId:n.battle!.id,sequence:42});return snapshot();},get learned(){return n.battle!.skills.books[n.battle!.playerSide].magic.map(x=>x.sequence);},get casts(){return n.battle!.skills.casts.map(x=>({...x}));},restoredSnapshot:()=>battleSnapshot(structuredClone(n),s),order(group:0|'all-soldiers'|'all',order:'hold'|'advance'|'charge'|'back'|'withdraw'){n=setBattleOrder(n,{...env(n),battleId:n.battle!.id,group,order});return snapshot();},
 step(steps=1){if(!n.battle!.result)n=advanceBattle(n,{...env(n),battleId:n.battle!.id,steps});return snapshot();},
 get tick(){return n.battle?.tick??0;},get result(){return n.battle?.result??null;},get valid(){return validateBattle(n);}};
}
