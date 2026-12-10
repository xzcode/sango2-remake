import {grouped,single,numberField,fields,type SourceBundle,type SourceSection} from '../data/source.ts';
export type KingSource={readonly id:string;readonly name:string;readonly type:number;readonly selectable:boolean;readonly record:SourceSection};
export type CitySource={readonly id:string;readonly name:string;readonly ownerName:string;readonly ownerId:string|null;readonly flags:number;readonly money:number;readonly population:number;readonly defense:number;readonly x:number;readonly y:number;readonly record:SourceSection};
export type GeneralSource={readonly id:string;readonly sequence:string|null;readonly name:string;readonly status:string;readonly cityId:string|null;readonly rawCity:string;readonly loyaltyName:string;readonly flags:number|null;readonly baseHP:number;readonly baseMP:number;readonly baseEXP:number;readonly str:number;readonly int:number;readonly record:SourceSection};
export type RouteSource={readonly id:string;readonly from:string;readonly to:string;readonly length:number;readonly points:readonly (readonly [number,number])[];readonly record:SourceSection};
export type ScenarioSource={readonly id:string;readonly name:string;readonly year:number;readonly kings:readonly KingSource[];readonly cities:readonly CitySource[];readonly generals:readonly GeneralSource[];readonly routes:readonly RouteSource[]};
const required=(s:SourceSection,k:string)=>{const v=single(s,k);if(v===undefined)throw Error('missing '+s.header+'/'+k);return v};
const name=(s:SourceSection)=>required(s,'NAME');
const pair=(v:string,separator:RegExp):readonly [number,number]=>{const p=v.trim().split(separator);if(p.length!==2||p.some(x=>!/^[-+]?\d+$/.test(x)||!Number.isSafeInteger(Number(x))))throw Error('invalid coordinate');return Object.freeze([Number(p[0]),Number(p[1])])};
const immutable=<T extends object>(a:T[]):readonly Readonly<T>[]=>Object.freeze(a.map(x=>Object.freeze(x)));
export function scenarios(bundle:SourceBundle):readonly ScenarioSource[]{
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
      return {id:id+'/GENERAL/'+s.ordinal,sequence,name:name(s),status:required(s,'STATUS'),rawCity,cityId:cityNames.get(rawCity)??null,loyaltyName:single(s,'LOYALKING')??'',flags:flags===undefined?null:flags===''?0:numberField(s,'FLAGS'),baseHP:numberField(s,'BASEHP'),baseMP:numberField(s,'BASEMP'),baseEXP:numberField(s,'BASEEXP'),str:numberField(s,'STR'),int:numberField(s,'INT'),record:s};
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
export type CampaignWorld={worldId:string;revision:number;scenarioId:string;sourceFingerprint:string;playerKingId:string;year:number;kings:{id:string;sourceId:string;type:number}[];cities:{id:string;sourceId:string;ownerId:string|null;money:number;population:number;defense:number}[];generals:{id:string;sourceId:string;cityId:string|null;status:string;admission:'source-initial'|'locked-source'|'unresolved';hp:number|null;mp:number|null}[]};
// Source-backed opening world. Source membership/HP are not claimed as observed owner runtime.
// Unnumbered first record retained in catalog but isolated, never given invented FLAGS.
export function startCampaign(bundle:SourceBundle,s:ScenarioSource,selectedKing:string,worldId:string):CampaignWorld{
  if(!worldId||!s.kings.some(k=>k.id===selectedKing&&k.selectable))throw Error('invalid player king');
  const id=(sourceId:string)=>worldId+'/'+sourceId;
  return {worldId,revision:0,scenarioId:s.id,sourceFingerprint:bundle.fingerprint,playerKingId:id(selectedKing),year:s.year,
    kings:s.kings.map(k=>({id:id(k.id),sourceId:k.id,type:k.type})),
    cities:s.cities.map(c=>({id:id(c.id),sourceId:c.id,ownerId:c.ownerId===null?null:id(c.ownerId),money:c.money,population:c.population,defense:c.defense})),
    generals:s.generals.map(g=>({id:id(g.id),sourceId:g.id,cityId:g.cityId===null?null:id(g.cityId),status:g.status,admission:g.flags===null?'unresolved':g.flags!==0?'locked-source':'source-initial',hp:null,mp:null}))};
}
export function validateCampaign(value:unknown,bundle:SourceBundle,s:ScenarioSource):value is CampaignWorld{
  if(!value||typeof value!=='object')return false;const w=value as CampaignWorld;
  const validInt=(v:unknown)=>Number.isSafeInteger(v);
  if(typeof w.worldId!=='string'||!w.worldId||!validInt(w.revision)||w.revision<0||w.scenarioId!==s.id||w.sourceFingerprint!==bundle.fingerprint||!validInt(w.year)||!Array.isArray(w.kings)||!Array.isArray(w.cities)||!Array.isArray(w.generals))return false;
  const group=(a:unknown[],src:readonly {id:string}[])=>{
    const ids=new Set(src.map(x=>x.id)),seen=new Set<string>();
    return a.length===src.length&&a.every(x=>{if(!x||typeof x!=='object')return false;const r=x as {id:string;sourceId:string};if(!ids.has(r.sourceId)||seen.has(r.sourceId)||r.id!==w.worldId+'/'+r.sourceId)return false;seen.add(r.sourceId);return true});
  };
  if(!group(w.kings,s.kings)||!group(w.cities,s.cities)||!group(w.generals,s.generals)||!s.kings.some(k=>k.selectable&&w.playerKingId===w.worldId+'/'+k.id))return false;
  const kings=new Set(w.kings.map(k=>k.id)),cities=new Set(w.cities.map(c=>c.id));
  return w.kings.every(k=>validInt(k.type))&&w.cities.every(c=>(c.ownerId===null||kings.has(c.ownerId))&&[c.money,c.population,c.defense].every(v=>validInt(v)&&v>=0))
    &&w.generals.every(g=>(g.cityId===null||cities.has(g.cityId))&&['登','野','未'].includes(g.status)&&g.admission===(s.generals.find(x=>x.id===g.sourceId)?.flags===null?'unresolved':s.generals.find(x=>x.id===g.sourceId)?.flags!==0?'locked-source':'source-initial')&&[g.hp,g.mp].every(v=>v===null||validInt(v)&&v>=0));
}
export const CAMPAIGN_SAVE='sango2-remake.campaign.v1';
export function encodeCampaign(w:CampaignWorld,bundle:SourceBundle,s:ScenarioSource):string{
  if(!validateCampaign(w,bundle,s))throw Error('invalid campaign');return JSON.stringify({format:'sango2-remake-campaign',version:1,world:w});
}
export function decodeCampaign(raw:string,bundle:SourceBundle,list:readonly ScenarioSource[]):CampaignWorld{
  const p=JSON.parse(raw);if(p?.format!=='sango2-remake-campaign'||p?.version!==1)throw Error('invalid save format');
  const s=list.find(x=>x.id===p.world?.scenarioId);if(!s||!validateCampaign(p.world,bundle,s))throw Error('invalid save identity or references');return structuredClone(p.world);
}
