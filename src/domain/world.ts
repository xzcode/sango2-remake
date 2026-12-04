export type SourceGeneral = Readonly<{sourceId:string; name:string; hp:number; flags?:number; kingSourceId:string; citySourceId:string}>;
export type SourceKing = Readonly<{sourceId:string; name:string; type:number}>;
export type SourceCity = Readonly<{sourceId:string; name:string; kingSourceId:string; x:number; y:number}>;
export type SourcePath = Readonly<{sourceId:string; from:string; to:string}>;
export type SourceCatalog = Readonly<{scenarioId:string; fingerprint:string; label:string; kings:readonly SourceKing[]; cities:readonly SourceCity[]; generals:readonly SourceGeneral[]; paths:readonly SourcePath[]}>;
export type King = {id:string; sourceId:string; type:number};
export type City = {id:string; sourceId:string; kingId:string};
export type General = {id:string; sourceId:string; hp:number; flags:number; kingId:string; cityId:string};
export type World = {worldId:string; revision:number; scenarioId:string; sourceFingerprint:string; kings:King[]; cities:City[]; generals:General[]; paths: {id:string;sourceId:string;fromCityId:string;toCityId:string}[]};
export type Result<T> = {kind:'applied';value:T}|{kind:'rejected';code:string;unchanged:true}|{kind:'unsupported';ruleId:string;missing:string[];unchanged:true};
const reject=(code:string):Result<never>=>({kind:'rejected',code,unchanged:true});
export function newWorld(c:SourceCatalog,worldId:string):Result<World>{
  if(!worldId||!c.scenarioId||!c.fingerprint)return reject('identity-missing');
  const ids=[...c.kings,...c.cities,...c.generals,...c.paths].map(x=>x.sourceId);
  if(ids.some(x=>!x)||new Set(ids).size!==ids.length)return reject('duplicate-source-id');
  const missing=c.generals.filter(g=>g.flags===undefined).map(g=>g.sourceId+':FLAGS');
  if(missing.length)return {kind:'unsupported',ruleId:'fixture-init-flags',missing,unchanged:true};
  const id=(kind:string,src:string)=>worldId+'/'+kind+'/'+encodeURIComponent(src);
  const kings=c.kings.map(k=>({id:id('king',k.sourceId),sourceId:k.sourceId,type:k.type}));
  const cities=c.cities.map(s=>({id:id('city',s.sourceId),sourceId:s.sourceId,kingId:id('king',s.kingSourceId)}));
  const generals=c.generals.map(g=>({id:id('general',g.sourceId),sourceId:g.sourceId,hp:g.hp,flags:g.flags!,kingId:id('king',g.kingSourceId),cityId:id('city',g.citySourceId)}));
  const paths=c.paths.map(p=>({id:id('path',p.sourceId),sourceId:p.sourceId,fromCityId:id('city',p.from),toCityId:id('city',p.to)}));
  const value={worldId,revision:0,scenarioId:c.scenarioId,sourceFingerprint:c.fingerprint,kings,cities,generals,paths};
  return validateWorld(value,c)?{kind:'applied',value}:reject('invalid-initial-world');
}
const rec=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const integer=(x:unknown,min=0,max=Number.MAX_SAFE_INTEGER)=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min&&x<=max;
const string=(x:unknown):x is string=>typeof x==='string'&&x.length>0;
export function validateWorld(x:unknown,c:SourceCatalog):x is World{
  if(!rec(x)||!string(x.worldId)||!integer(x.revision)||x.scenarioId!==c.scenarioId||x.sourceFingerprint!==c.fingerprint)return false;
  const worldId=x.worldId;
  const group=(values:unknown,kind:string,src:readonly {sourceId:string}[]):values is Record<string,unknown>[]=>{
    if(!Array.isArray(values)||values.length!==src.length)return false;
    const keys=new Set(src.map(s=>s.sourceId));
    const used=new Set<string>();
    return values.every(v=>rec(v)&&string(v.sourceId)&&keys.has(v.sourceId)&&!used.has(v.sourceId)&&!!used.add(v.sourceId)&&v.id===worldId+'/'+kind+'/'+encodeURIComponent(v.sourceId));
  };
  if(!group(x.kings,'king',c.kings)||!group(x.cities,'city',c.cities)||!group(x.generals,'general',c.generals)||!group(x.paths,'path',c.paths))return false;
  const kings=new Set(x.kings.map(k=>k.id)),cities=new Set(x.cities.map(k=>k.id));
  return x.kings.every(k=>integer(k.type,-2147483648,2147483647))
    &&x.cities.every(v=>kings.has(v.kingId))
    &&x.generals.every(g=>integer(g.hp,0,2147483647)&&integer(g.flags,0,4294967295)&&kings.has(g.kingId)&&cities.has(g.cityId))
    &&x.paths.every(p=>cities.has(p.fromCityId)&&cities.has(p.toCityId)&&c.paths.some(s=>s.sourceId===p.sourceId&&p.fromCityId===worldId+'/city/'+encodeURIComponent(s.from)&&p.toCityId===worldId+'/city/'+encodeURIComponent(s.to)));
}
export type FixtureHpCommand={worldId:string;expectedRevision:number;generalId:string;hp:number};
// Engineering fixture only. This is not a recovered game damage rule.
export function applyFixtureHp(w:World,cmd:FixtureHpCommand):Result<World>{
  if(cmd.worldId!==w.worldId||cmd.expectedRevision!==w.revision)return reject('stale-command');
  if(!integer(cmd.hp,0,2147483647)||!w.generals.some(g=>g.id===cmd.generalId)||w.revision>=Number.MAX_SAFE_INTEGER)return reject('invalid-fixture-command');
  return {kind:'applied',value:{...structuredClone(w),revision:w.revision+1,generals:w.generals.map(g=>({...g,hp:g.id===cmd.generalId?cmd.hp:g.hp}))}};
}
export function currentRoster(w:World,c:SourceCatalog){
  return w.generals.map(g=>({...g,name:c.generals.find(s=>s.sourceId===g.sourceId)?.name??g.sourceId})).sort((a,b)=>a.name.localeCompare(b.name,'zh-CN'));
}
