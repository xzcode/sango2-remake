import {grouped,single,numberField,fields,type SourceBundle,type SourceSection} from '../data/source.ts';

export const FORCE_ALIASES=Object.freeze(['刀','槍','關','弓','鍊','飛','武','蠻','鐵','籐','賊','弩','女']);
export const FORMATION_ALIASES=Object.freeze(['方','圓','錐','雁','玄','魚','鉤','衝','箭']);
export function maskOf(value:string,aliases:readonly string[]):number|null{
  const tokens=value.trim().split(/[\s,]+/).filter(Boolean);
  if(!tokens.length)return null;
  return tokens.reduce((mask,token)=>{const i=aliases.indexOf(token);if(i<0)throw Error('unsupported source alias');return mask|(1<<i)},0);
}
const need=(s:SourceSection,key:string)=>{const v=single(s,key);if(v===undefined)throw Error('missing '+key);return v};
const optionalInt=(s:SourceSection,key:string)=>{const v=need(s,key);return v===''?0:numberField(s,key)};
export type ItemDefinition=Readonly<{sequence:number;name:string;type:string;level:number;str:number;int:number;maxhp:number;maxmp:number;speed:number;record:SourceSection}>;
export type SkillDefinition=Readonly<{sequence:number;name:string;record:SourceSection}>;
export type ContentCatalog=Readonly<{items:readonly ItemDefinition[];magic:readonly SkillDefinition[];wise:readonly SkillDefinition[]}>;
const freeze=<T extends object>(list:T[])=>Object.freeze(list.map(x=>Object.freeze(x)));
export function buildContent(bundle:SourceBundle):ContentCatalog{
  const items=freeze(grouped(bundle.documents['Sango.ini'],'ITEM').map(record=>({sequence:numberField(record,'SEQUENCE'),name:need(record,'NAME'),type:need(record,'TYPE'),level:optionalInt(record,'LEVEL'),str:optionalInt(record,'STR'),int:optionalInt(record,'INT'),maxhp:optionalInt(record,'MAXHP'),maxmp:optionalInt(record,'MAXMP'),speed:optionalInt(record,'SPEED'),record})));
  const defs=(kind:string)=>freeze(grouped(bundle.documents['Magic.ini'],kind).map(record=>({sequence:numberField(record,'SEQUENCE'),name:need(record,'NAME'),record})));
  const magic=defs('MAGIC'),wise=defs('WISE');
  for(const [entries,expected] of [[items,77],[magic,110],[wise,67]] as const)if(entries.length!==expected||new Set(entries.map(x=>x.sequence)).size!==expected)throw Error('invalid content directory');
  return Object.freeze({items,magic,wise});
}
export function threshold(level:number):number{
  if(!Number.isInteger(level)||level<0||level>100)throw RangeError('level');
  return level===100?9999999:Math.trunc(level*((level-1)*137-34)/2)+17;
}
export function levelFor(exp:number):number{
  if(!Number.isInteger(exp)||exp<0||exp>2147483647)throw RangeError('experience');
  for(let l=0;l<99;l++)if(exp<threshold(l))return l-1;
  return 99;
}
export type InitialStats=Readonly<{level:number;experience:number;str:number;int:number;maxHP:number;maxMP:number;speedBonus:number;weaponId:number;horseId:number;firstCapacity:number;secondCapacity:number}>;
export function initialStats(record:SourceSection,content:ContentCatalog):InitialStats{
  const exp=numberField(record,'BASEEXP'),level=levelFor(exp);
  const str=numberField(record,'STR'),int=numberField(record,'INT'),baseHP=numberField(record,'BASEHP'),baseMP=numberField(record,'BASEMP');
  const weapon=content.items.find(x=>x.name===need(record,'WEAPON')),horse=content.items.find(x=>x.name===need(record,'HORSE'));
  if(!weapon||!horse||weapon.type!=='JEWEL_WEAPON'||horse.type!=='JEWEL_HORSE'||need(record,'THING')!==''||level<1||level<weapon.level||level<horse.level)throw Error('initial equipment out of supported scope');
  // A59 normal opening domain: growth before equipment application.
  for(const v of [str,int,baseHP,baseMP])if(v<0||v>32767)throw Error('initial stat out of domain');
  for(const item of [weapon,horse])for(const key of ['INT','MAXHP','MAXMP','HP','MP','BATTLE','SKILL','SPIRIT','LOYAL'])if(optionalInt(item.record,key)!==0)throw Error('initial item effect out of verified domain');
  const effectiveInt=str>int?Math.trunc((str+int)/2):int;
  const stats={level,experience:exp,str:str+weapon.str+horse.str,int:int+weapon.int+horse.int,maxHP:Math.min(32767,Math.max(baseHP,baseHP+Math.trunc(2*level*str/100)))+weapon.maxhp+horse.maxhp,maxMP:Math.min(32767,Math.max(baseMP,baseMP+Math.trunc(2*level*effectiveInt/100)))+weapon.maxmp+horse.maxmp,speedBonus:weapon.speed+horse.speed,weaponId:weapon.sequence,horseId:horse.sequence,firstCapacity:Math.min(100,level*5),secondCapacity:Math.min(100,Math.max(0,(level-20)*5))};
  if([stats.str,stats.int,stats.maxHP,stats.maxMP,stats.speedBonus].some(v=>v<0||v>32767))throw Error('initial result out of domain');
  return Object.freeze(stats);
}
export type SkillSlot=Readonly<{raw:string;tuple:readonly [number,number]|null;line:number}>;
function slotFields(record:SourceSection,key:string):readonly SkillSlot[]{
  return freeze(fields(record,key).map(f=>{const m=/^([0-9]+)\s*,\s*([0-9]+)$/.exec(f.value);return {raw:f.value,tuple:m?Object.freeze([Number(m[1]),Number(m[2])] as [number,number]):null,line:f.line}}));
}
/** Candidate H-level learning table lookup: first eight field occurrences, first match by level. */
export function learningSlot(slots:readonly SkillSlot[],level:number):number|null{
  if(!Number.isInteger(level)||level<0||level>255)throw RangeError('learning level');
  for(const slot of slots.slice(0,8)){
    if(slot.tuple===null)throw Error('unsupported learning slot');
    if(slot.tuple[0]===level)return slot.tuple[1];
  }
  return null;
}
export type GeneralConfiguration=Readonly<{forceAllowed:number|null;forceSelected:number;formationAllowed:number;ownerFormation:number;candidateFormation:number;formationConflict:boolean;skills:readonly SkillSlot[];wiseSkills:readonly SkillSlot[];weaponName:string;horseName:string;thingName:string}>;
export function generalConfiguration(record:SourceSection):GeneralConfiguration{
  const forceAllowed=maskOf(need(record,'FORCE'),FORCE_ALIASES),forceSelected=maskOf(need(record,'USEFORCE'),FORCE_ALIASES);
  const formationText=need(record,'BATTLEARRAY'),formationAllowed=maskOf(formationText,FORMATION_ALIASES),ownerFormation=maskOf(need(record,'USEBATTLEARRAY'),FORMATION_ALIASES);
  const last=formationText.trim().split(/[\s,]+/).at(-1)??'',candidateFormation=maskOf(last,FORMATION_ALIASES);
  if(forceSelected===null||formationAllowed===null||ownerFormation===null||candidateFormation===null)throw Error('missing selected configuration');
  return Object.freeze({forceAllowed,forceSelected,formationAllowed,ownerFormation,candidateFormation,formationConflict:ownerFormation!==candidateFormation,skills:slotFields(record,'SKILL'),wiseSkills:slotFields(record,'WISESKILL'),weaponName:need(record,'WEAPON'),horseName:need(record,'HORSE'),thingName:need(record,'THING')});
}
export type GeneralRuntime={level:number;experience:number;str:number;int:number;maxHP:number;maxMP:number;hp:number;mp:number;speedBonus:number;weaponId:number;horseId:number;forceAllowed:number|null;forceSelected:number;formationAllowed:number;formationSelected:number;firstCapacity:number;secondCapacity:number;firstTroops:number|null;secondTroops:number|null};
export function openingRuntime(stats:InitialStats,config:GeneralConfiguration):GeneralRuntime{
  // Explicit remake opening policy: use owner source formation; preserve C1 alternative separately.
  // Capacity is evidenced; actual troop initialization stays unknown.
  return {...stats,hp:stats.maxHP,mp:stats.maxMP,forceAllowed:config.forceAllowed,forceSelected:config.forceSelected,formationAllowed:config.formationAllowed,formationSelected:config.ownerFormation,firstTroops:null,secondTroops:null};
}
export function validRuntime(value:unknown,catalog:ContentCatalog):value is GeneralRuntime{
  if(!value||typeof value!=='object')return false;const r=value as GeneralRuntime;
  const integer=(x:unknown,min:number,max:number)=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min&&x<=max;
  return integer(r.level,1,99)&&integer(r.experience,0,2147483647)&&levelFor(r.experience)===r.level&&[r.str,r.int,r.maxHP,r.maxMP,r.speedBonus].every(x=>integer(x,0,32767))&&integer(r.hp,0,r.maxHP)&&integer(r.mp,0,r.maxMP)
    &&catalog.items.some(x=>x.sequence===r.weaponId&&x.type==='JEWEL_WEAPON')&&catalog.items.some(x=>x.sequence===r.horseId&&x.type==='JEWEL_HORSE')
    &&(r.forceAllowed===null||integer(r.forceAllowed,1,8191))&&FORCE_ALIASES.some((_,i)=>r.forceSelected===1<<i)&&integer(r.formationAllowed,1,511)&&FORMATION_ALIASES.some((_,i)=>r.formationSelected===1<<i)
    &&r.firstCapacity===Math.min(100,r.level*5)&&r.secondCapacity===Math.min(100,Math.max(0,(r.level-20)*5))&&(r.firstTroops===null||integer(r.firstTroops,0,r.firstCapacity))&&(r.secondTroops===null||integer(r.secondTroops,0,r.secondCapacity));
}
