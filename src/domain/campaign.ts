import {blankChronicle,createChronicle,reconcileChronicle,requireRunning,validateChronicle,type ChronicleState} from './chronicle.ts';
import {blankSettlement,createSettlement,validateSettlement,type SettlementState} from './settlement.ts';
import {validateBattle,migrateBattleSkills,migrateV6Battle,type BattleState} from './battle.ts';
import {blankCivic,createCivic,validateCivic,repairCivicRoles,playerEncounter,type CivicState} from './civic.ts';
import {emptyStrategy,validateStrategy,type StrategyState} from './strategy.ts';
import {buildContent,generalConfiguration,initialStats,openingRuntime,validRuntime,type GeneralConfiguration,type InitialStats,type GeneralRuntime} from './general.ts';
import {grouped,single,numberField,fields,type SourceBundle,type SourceSection} from '../data/source.ts';
export type KingSource={readonly id:string;readonly name:string;readonly type:number;readonly selectable:boolean;readonly record:SourceSection};
export type CitySource={readonly id:string;readonly name:string;readonly ownerName:string;readonly ownerId:string|null;readonly flags:number;readonly money:number;readonly population:number;readonly defense:number;readonly x:number;readonly y:number;readonly record:SourceSection};
export type GeneralSource={readonly id:string;readonly sequence:string|null;readonly name:string;readonly status:string;readonly cityId:string|null;readonly rawCity:string;readonly loyaltyName:string;readonly flags:number|null;readonly baseHP:number;readonly baseMP:number;readonly baseEXP:number;readonly str:number;readonly int:number;readonly configuration:GeneralConfiguration;readonly initial:InitialStats|null;readonly record:SourceSection};
export type RouteSource={readonly id:string;readonly from:string;readonly to:string;readonly length:number;readonly points:readonly (readonly [number,number])[];readonly record:SourceSection};
export type ScenarioSource={readonly id:string;readonly name:string;readonly year:number;readonly kings:readonly KingSource[];readonly cities:readonly CitySource[];readonly generals:readonly GeneralSource[];readonly routes:readonly RouteSource[]};
const required=(s:SourceSection,k:string)=>{const v=single(s,k);if(v===undefined)throw Error('missing '+s.header+'/'+k);return v};
const name=(s:SourceSection)=>required(s,'NAME');
const pair=(v:string,separator:RegExp):readonly [number,number]=>{const p=v.trim().split(separator);if(p.length!==2||p.some(x=>!/^[-+]?\d+$/.test(x)||!Number.isSafeInteger(Number(x))))throw Error('invalid coordinate');return Object.freeze([Number(p[0]),Number(p[1])])};
const immutable=<T extends object>(a:T[]):readonly Readonly<T>[]=>Object.freeze(a.map(x=>Object.freeze(x)));
export function scenarios(bundle:SourceBundle):readonly ScenarioSource[]{
  const content=buildContent(bundle);
  return immutable(Array.from({length:5},(_,i)=>{
    const id='times'+(i+1),d=bundle.documents['Times'+(i+1)+'.ini'];if(!d)throw Error('missing '+id);
    const system=grouped(d,'SYSTEM')[0];if(!system)throw Error('missing system');
    const kings=immutable(grouped(d,'KING').map(s=>({id:id+'/'+s.header.toUpperCase(),name:name(s),type:numberField(s,'TYPE'),selectable:numberField(s,'SELECT')!==0,record:s})));
    const kingNames=new Map(kings.map(k=>[k.name,k.id]));
    const cities=immutable(grouped(d,'CITY').map(s=>{
      const ownerName=required(s,'KING'),[x,y]=pair(required(s,'POS'),/\s+/);
      return {id:id+'/'+s.header.toUpperCase(),name:name(s),ownerName,ownerId:kingNames.get(ownerName)??null,flags:numberField(s,'FLAGS'),money:numberField(s,'MONEY'),population:numberField(s,'POPULATION'),defense:numberField(s,'DEFENSE'),x,y,record:s};
    }));
    const cityNames=new Map(cities.map(c=>[c.name,c.id]));
    const generals=immutable(grouped(d,'GENERAL').map(s=>{
      const sequence=single(s,'SEQUENCE')??null,rawCity=required(s,'CITY'),flags=single(s,'FLAGS');
      return {id:id+'/GENERAL/'+s.ordinal,sequence,name:name(s),status:required(s,'STATUS'),rawCity,cityId:cityNames.get(rawCity)??null,loyaltyName:single(s,'LOYALKING')??'',flags:flags===undefined?null:flags===''?0:numberField(s,'FLAGS'),baseHP:numberField(s,'BASEHP'),baseMP:numberField(s,'BASEMP'),baseEXP:numberField(s,'BASEEXP'),str:numberField(s,'STR'),int:numberField(s,'INT'),configuration:generalConfiguration(s),initial:sequence===null?null:initialStats(s,content),record:s};
    }));
    const routes=immutable(grouped(d,'PATH').map(s=>{
      const from=cityNames.get(required(s,'START')),to=cityNames.get(required(s,'END'));if(!from||!to)throw Error('unresolved route '+s.header);
      return {id:id+'/'+s.header.toUpperCase(),from,to,length:numberField(s,'LENGTH'),points:Object.freeze(required(s,'POINT').split(/\s+/).filter(Boolean).map(p=>pair(p,/,/))),record:s};
    }));
    if(kings.length!==[15,19,9,9,6][i]||cities.length!==60||cities.filter(c=>c.flags===4).length!==48||cities.filter(c=>c.flags===2).length!==12||generals.length!==401||generals.filter(g=>g.sequence!==null).length!==400||routes.length!==116||new Set(cities.map(c=>c.id)).size!==60||new Set(generals.map(g=>g.sequence).filter(x=>x!==null)).size!==400)throw Error('unexpected source structure '+id);
    return {id,name:required(system,'TIME'),year:numberField(system,'YEAR'),kings,cities,generals,routes};
  }));
}
export function contentCounts(bundle:SourceBundle){
  return {items:grouped(bundle.documents['Sango.ini'],'ITEM').length,magic:grouped(bundle.documents['Magic.ini'],'MAGIC').length,wise:grouped(bundle.documents['Magic.ini'],'WISE').length,messages:bundle.documents['Message.ini'].sections.flatMap(s=>s.fields).length};
}
export const OPENING_RULES='gdd-r60-c1-arithmetic-owner-source-selection-v1';
export type CampaignGeneral={id:string;sourceId:string;cityId:string|null;armyId:string|null;kingId:string|null;status:string;admission:'source-initial'|'locked-source'|'unresolved';runtime:GeneralRuntime|null};
export type CampaignWorld={worldId:string;revision:number;scenarioId:string;sourceFingerprint:string;ruleset:string;playerKingId:string;year:number;kings:{id:string;sourceId:string;type:number}[];cities:{id:string;sourceId:string;ownerId:string|null;money:number;population:number;defense:number}[];generals:CampaignGeneral[];strategy:StrategyState;civic:CivicState;battle:BattleState|null;settlement:SettlementState;chronicle:ChronicleState};
// Source-backed opening world, using the reviewed A59 arithmetic domain.
// Source-selected formation is an explicit product policy, not observed C1/owner parity.
// Locked/missing FLAGS retain source metadata without publishing a live general.
export function startCampaign(bundle:SourceBundle,s:ScenarioSource,selectedKing:string,worldId:string):CampaignWorld{
  if(!worldId||!s.kings.some(k=>k.id===selectedKing&&k.selectable))throw Error('invalid player king');
  const id=(sourceId:string)=>worldId+'/'+sourceId;
  const w:CampaignWorld={worldId,revision:0,scenarioId:s.id,sourceFingerprint:bundle.fingerprint,ruleset:OPENING_RULES,playerKingId:id(selectedKing),year:s.year,strategy:emptyStrategy(),civic:blankCivic(),battle:null,settlement:blankSettlement(),chronicle:blankChronicle(),
    kings:s.kings.map(k=>({id:id(k.id),sourceId:k.id,type:k.type})),
    cities:s.cities.map(c=>({id:id(c.id),sourceId:c.id,ownerId:c.ownerId===null?null:id(c.ownerId),money:c.money,population:c.population,defense:c.defense})),
    generals:s.generals.map(g=>{
      const admission=g.flags===null?'unresolved':g.flags!==0?'locked-source':'source-initial';
      const owner=admission==='source-initial'&&g.status==='登'?s.cities.find(c=>c.id===g.cityId)?.ownerId??null:null;
      const runtime=admission==='source-initial'&&g.initial?openingRuntime(g.initial,g.configuration):null;
      // Explicit remake opening policy: admitted, assigned officers begin at verified troop capacity.
      if(runtime&&owner!==null){runtime.firstTroops=runtime.firstCapacity;runtime.secondTroops=runtime.secondCapacity}
      return {id:id(g.id),sourceId:g.id,cityId:g.cityId===null?null:id(g.cityId),armyId:null,kingId:owner===null?null:id(owner),status:g.status,admission,runtime};
    })};
  w.civic=createCivic(w,s);w.settlement=createSettlement(w,s);w.chronicle=createChronicle(w,s);return repairCivicRoles(reconcileChronicle(w,s));
}
// A roster query reads current runtime records; it never reinitializes them.
export function cityRoster(w:CampaignWorld,cityId:string){
  return w.generals.filter(g=>g.cityId===cityId&&g.armyId===null&&g.admission==='source-initial'&&g.status==='登'&&g.kingId!==null&&g.runtime!==null);
}
export type SelectionCommand={worldId:string;expectedRevision:number;generalId:string;kind:'force'|'formation';mask:number};
export function selectGeneralConfiguration(w:CampaignWorld,cmd:SelectionCommand):CampaignWorld{
  requireRunning(w);if(w.battle||cmd.worldId!==w.worldId||cmd.expectedRevision!==w.revision)throw Error('stale command');
  if(!Number.isSafeInteger(cmd.mask)||cmd.mask<=0||cmd.mask>8191||(cmd.mask&(cmd.mask-1))!==0)throw Error('invalid selection');
  if(cmd.kind!=='force'&&cmd.kind!=='formation')throw Error('invalid selection kind');
  const general=w.generals.find(g=>g.id===cmd.generalId);
  if(!general||general.admission!=='source-initial'||general.status!=='登'||general.kingId!==w.playerKingId||!general.cityId||general.armyId!==null||!general.runtime)throw Error('general not controllable');
  const city=w.cities.find(c=>c.id===general.cityId);if(city?.ownerId!==w.playerKingId)throw Error('general not in controlled city');
  const r=general.runtime,allowed=cmd.kind==='force'?r.forceAllowed:r.formationAllowed;
  if(allowed===null||(allowed&cmd.mask)===0)throw Error('selection outside known allowed mask');
  const key=cmd.kind==='force'?'forceSelected':'formationSelected';
  if(r[key]===cmd.mask)return w;
  if(w.revision>=Number.MAX_SAFE_INTEGER)throw Error('revision exhausted');
  return {...w,revision:w.revision+1,generals:w.generals.map(g=>g.id===general.id?{...g,runtime:{...r,[key]:cmd.mask}}:g)};
}
export function validateCampaign(value:unknown,bundle:SourceBundle,s:ScenarioSource):value is CampaignWorld{
  if(!value||typeof value!=='object')return false;const w=value as CampaignWorld;
  const validInt=(v:unknown)=>Number.isSafeInteger(v);
  if(typeof w.worldId!=='string'||!w.worldId||!validInt(w.revision)||w.revision<0||w.scenarioId!==s.id||w.sourceFingerprint!==bundle.fingerprint||w.ruleset!==OPENING_RULES||!validInt(w.year)||!Array.isArray(w.kings)||!Array.isArray(w.cities)||!Array.isArray(w.generals))return false;
  const group=(a:unknown[],src:readonly {id:string}[])=>{
    const ids=new Set(src.map(x=>x.id)),seen=new Set<string>();
    return a.length===src.length&&a.every(x=>{if(!x||typeof x!=='object')return false;const r=x as {id:string;sourceId:string};if(!ids.has(r.sourceId)||seen.has(r.sourceId)||r.id!==w.worldId+'/'+r.sourceId)return false;seen.add(r.sourceId);return true});
  };
  if(!group(w.kings,s.kings)||!group(w.cities,s.cities)||!group(w.generals,s.generals)||!s.kings.some(k=>k.selectable&&w.playerKingId===w.worldId+'/'+k.id))return false;
  const kings=new Set(w.kings.map(k=>k.id)),cities=new Set(w.cities.map(c=>c.id)),catalog=buildContent(bundle);
  const sourceById=new Map(s.generals.map(g=>[g.id,g]));
  return w.kings.every(k=>validInt(k.type))&&w.cities.every(c=>(c.ownerId===null||kings.has(c.ownerId))&&[c.money,c.population,c.defense].every(v=>validInt(v)&&v>=0&&v<=2147483647))
    &&w.generals.every(g=>{
      const src=sourceById.get(g.sourceId);
      const admission=src?.flags===null?'unresolved':src?.flags!==0?'locked-source':'source-initial';
      return !!src&&(g.cityId===null||cities.has(g.cityId))&&(g.kingId===null||kings.has(g.kingId))&&(g.armyId===null||typeof g.armyId==='string'&&g.cityId===null)&&['登','野','未','俘'].includes(g.status)&&g.admission===admission
        &&(g.status==='登'||g.kingId===null)
        &&(g.kingId===null||g.admission==='source-initial'&&(g.armyId!==null&&g.cityId===null||g.armyId===null&&g.cityId!==null&&w.cities.find(c=>c.id===g.cityId)?.ownerId===g.kingId))
        &&(admission==='source-initial'?validRuntime(g.runtime,catalog)
          &&g.runtime.forceAllowed===src.configuration.forceAllowed
          &&g.runtime.formationAllowed===src.configuration.formationAllowed
          &&(g.runtime.forceSelected===src.configuration.forceSelected||(g.runtime.forceAllowed!==null&&(g.runtime.forceAllowed&g.runtime.forceSelected)!==0))
          &&(g.runtime.formationSelected===src.configuration.ownerFormation||(g.runtime.formationAllowed&g.runtime.formationSelected)!==0)
          :g.runtime===null&&g.kingId===null&&g.armyId===null);
    })&&validateStrategy(w,s)&&validateCivic(w,s,catalog)&&(!w.battle||playerEncounter(w,w.battle.encounterId))&&validateBattle(w,s,catalog)&&validateSettlement(w,s)&&validateChronicle(w,s);
}
export const CAMPAIGN_SAVE='sango2-remake.campaign.v11';
export const LEGACY_CAMPAIGN_SAVE='sango2-remake.campaign.v10';
export const LEGACY_V9_SAVE='sango2-remake.campaign.v9';
export const LEGACY_V8_SAVE='sango2-remake.campaign.v8';
export const LEGACY_V7_SAVE='sango2-remake.campaign.v7';
export const LEGACY_V6_SAVE='sango2-remake.campaign.v6';
export const LEGACY_V5_SAVE='sango2-remake.campaign.v5';
export const LEGACY_V4_SAVE='sango2-remake.campaign.v4';
export const LEGACY_V3_SAVE='sango2-remake.campaign.v3';
export const LEGACY_V2_SAVE='sango2-remake.campaign.v2';
export function encodeCampaign(w:CampaignWorld,bundle:SourceBundle,s:ScenarioSource):string{
  if(!validateCampaign(w,bundle,s))throw Error('invalid campaign');return JSON.stringify({format:'sango2-remake-campaign',version:11,world:w});
}
export function decodeCampaign(raw:string,bundle:SourceBundle,list:readonly ScenarioSource[]):CampaignWorld{
  const p=JSON.parse(raw);if(p?.format!=='sango2-remake-campaign'||![2,3,4,5,6,7,8,9,10,11].includes(p?.version))throw Error('invalid save format');
  if(p.version===2){
    if(!p.world||!Array.isArray(p.world.generals))throw Error('invalid legacy save');
    // V2 had no active armies. Preserve current attributes/selection; only add missing strategic fields.
    p.world.strategy=emptyStrategy();
    for(const g of p.world.generals){
      if(!g||typeof g!=='object')throw Error('invalid legacy general');
      g.armyId=null;
      if(g.runtime&&g.admission==='source-initial'&&g.status==='登'&&g.kingId!==null){
        if(g.runtime.firstTroops===null)g.runtime.firstTroops=g.runtime.firstCapacity;
        if(g.runtime.secondTroops===null)g.runtime.secondTroops=g.runtime.secondCapacity;
      }
    }
  }
  if(p.version<5&&p.world&&typeof p.world==='object')p.world.battle=null;
  const s=list.find(x=>x.id===p.world?.scenarioId);if(s&&p.version<10){p.world.settlement=createSettlement(p.world,s);if(p.version===9&&p.world.battle?.skills?.tactics?.base)p.world.battle.skills.tactics.base=p.world.battle.skills.tactics.base.map((base:{morale:number;loyalty:number;ruler:boolean;maxHP:number;maxMP:number})=>({morale:base.morale,loyalty:base.loyalty,fatigue:0,ruler:base.ruler,maxHP:base.maxHP,maxMP:base.maxMP}))}if(s&&p.version<4){p.world.civic=createCivic(p.world,s)}if(s&&p.version===5&&p.world.battle)migrateBattleSkills(p.world,s,buildContent(bundle));if(s&&(p.version===6||p.version===7||p.version===8)&&p.world.battle)migrateV6Battle(p.world,s,buildContent(bundle),p.version);if(s&&p.version<11){p.world.chronicle=createChronicle(p.world,s,!!p.world.battle);if(!p.world.battle)p.world=repairCivicRoles(reconcileChronicle(p.world,s))}if(!s||!validateCampaign(p.world,bundle,s))throw Error('invalid save identity or references');return structuredClone(p.world);
}
