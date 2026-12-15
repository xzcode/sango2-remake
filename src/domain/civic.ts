import {campaignEnded,requireRunning,currentLeader,factionLife,addChronicleEvent,recordYear,reconcileChronicle} from './chronicle.ts';
import {resolveNpcEncounter,currentProgress} from './settlement.ts';
import type {CampaignWorld,CampaignGeneral,ScenarioSource} from './campaign.ts';
import {cityCapacity,dispatchArmy,advanceStrategyDraft,planRoute,orderedRoster,redirectArmy} from './strategy.ts';
import {levelFor,threshold,type ContentCatalog,type GeneralRuntime,type ItemDefinition} from './general.ts';
import {single,numberField} from '../data/source.ts';

export const CIVIC_RULES='m3-r60-civic-v1';
export const YEAR_TICKS=3600;
export type Autonomy=0|1|2|3|4;
export type CityCivic={cityId:string;governorId:string|null;advisorId:string|null;reserve:number;autonomy:Autonomy;nextPurchase:number};
export type Inventory={kingId:string;counts:Record<string,number>};
export type PendingRecruit={generalId:string;cityId:string;kingId:string};
export type CivicState={rules:string;yearStartTick:number;yearDue:boolean;autonomyUsed:boolean;rng:[number,number];cities:CityCivic[];inventories:Inventory[];discovered:number[];acted:string[];pending:PendingRecruit[];log:string[]};
const int=(v:unknown,min=0,max=2147483647):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const capMoney=2147483647;
const same=(w:CampaignWorld,s:ScenarioSource)=>{if(w.scenarioId!==s.id)throw Error('剧本不匹配')};
const sourceCity=(w:CampaignWorld,s:ScenarioSource,c:string)=>s.cities.find(x=>w.worldId+'/'+x.id===c);
const residents=(w:Pick<CampaignWorld,'generals'>,cityId:string,kingId?:string)=>w.generals.filter(g=>g.cityId===cityId&&g.armyId===null&&g.status==='登'&&g.admission==='source-initial'&&g.runtime!==null&&g.kingId!==null&&(kingId===undefined||g.kingId===kingId));
export function reserveCapacity(population:number){if(!int(population))throw Error('人口无效');return Math.min(600,Math.trunc(population/2500)+110)}
export function purchaseInterval(population:number,defense:number){const b=Math.trunc(4980/reserveCapacity(population));return Math.max(1,b+Math.trunc(b*(999-Math.min(999,Math.max(0,defense)))/2997))}
export function blankCivic():CivicState{return {rules:CIVIC_RULES,yearStartTick:0,yearDue:false,autonomyUsed:false,rng:[1,2],cities:[],inventories:[],discovered:[],acted:[],pending:[],log:[]}}
type OpeningWorld=Pick<CampaignWorld,'worldId'|'generals'|'cities'|'kings'|'strategy'>;
export function createCivic(w:OpeningWorld,s:ScenarioSource):CivicState{
  const c=blankCivic();c.yearStartTick=w.strategy.tick;
  // Engineering initial seed; subsequent draws use the recovered two-word C1 arithmetic.
  let seed=2166136261;for(const ch of w.worldId)seed=Math.imul(seed^ch.charCodeAt(0),16777619)>>>0;
  c.rng=[seed,(seed^0x9e3779b9)>>>0];
  c.cities=w.cities.map(city=>{
    const src=s.cities.find(x=>x.id===city.sourceId);
    const roster=city.ownerId?residents(w,city.id,city.ownerId):[];
    const resolve=(key:string)=>{const label=src?single(src.record,key):undefined;return roster.find(g=>s.generals.find(x=>x.id===g.sourceId)?.name===label)?.id??null};
    return {cityId:city.id,governorId:resolve('MAJOR')??roster[0]?.id??null,advisorId:resolve('WISE'),reserve:0,autonomy:0,nextPurchase:w.strategy.tick+purchaseInterval(city.population,city.defense)};
  });
  c.inventories=w.kings.map(k=>({kingId:k.id,counts:{}}));
  c.discovered=[...new Set(w.generals.flatMap(g=>g.runtime?[g.runtime.weaponId,g.runtime.horseId]:[]))].sort((a,b)=>a-b);
  return c;
}
export function civicCity(w:CampaignWorld,cityId:string){return w.civic?.cities.find(x=>x.cityId===cityId)}
// Called after M2 member/ownership transactions, so departed officers never retain city roles.
export function repairCivicRoles(w:CampaignWorld):CampaignWorld{
  if(!w.civic)return w;
  let changed=false;
  // Preserve source roster order while indexing once instead of scanning all
  // officers for each city. The maps are ephemeral, never serialized.
  const byCity=new Map(w.cities.map(c=>[c.id,c]));
  const rosters=new Map<string,CampaignGeneral[]>();
  for(const g of w.generals){
    if(!g.cityId||g.armyId!==null||g.status!=='登'||g.admission!=='source-initial'||g.runtime===null||g.kingId===null||byCity.get(g.cityId)?.ownerId!==g.kingId)continue;
    let roster=rosters.get(g.cityId);if(!roster){roster=[];rosters.set(g.cityId,roster)}roster.push(g);
  }
  const cities=w.civic.cities.map(c=>{
    const roster=rosters.get(c.cityId)??[];
    const governorId=roster.some(g=>g.id===c.governorId)?c.governorId:roster[0]?.id??null;
    const advisorId=roster.some(g=>g.id===c.advisorId)?c.advisorId:null;
    if(governorId===c.governorId&&advisorId===c.advisorId)return c;
    changed=true;return {...c,governorId,advisorId};
  });
  return changed?{...w,civic:{...w.civic,cities}}:w;
}
function rand(c:CivicState,bound:number):number{
  if(!int(bound,0,0xffffffff))throw Error('随机范围无效');if(!bound)return 0;
  let [a,b]=c.rng;a=(a+1)>>>0;b=(b-1)>>>0;
  const r=a&31;b=((b>>>r)+(b<<((32-r)&31)))>>>0;
  const l=b&31;a=((a<<l)+(a>>>((32-l)&31)))>>>0;
  c.rng=[a,b];return ((a+b)>>>0)%bound;
}
function note(w:CampaignWorld,msg:string){w.civic.log.push(msg);if(w.civic.log.length>40)w.civic.log.splice(0,w.civic.log.length-40)}
const inventory=(w:CampaignWorld,kingId:string)=>{const i=w.civic.inventories.find(x=>x.kingId===kingId);if(!i)throw Error('库存不存在');return i.counts};
const count=(i:Record<string,number>,id:number)=>i[String(id)]??0;
function stock(i:Record<string,number>,id:number,delta:number){const n=count(i,id)+delta;if(!int(n,0,99))throw Error('库存容量或数量不足');if(n===0)delete i[String(id)];else i[String(id)]=n}
function discover(w:CampaignWorld,id:number){if(!w.civic.discovered.includes(id)){w.civic.discovered.push(id);w.civic.discovered.sort((a,b)=>a-b)}}
type Envelope={worldId:string;expectedRevision:number;issuerKingId:string};
export type CivicCommand=Envelope&(
  {kind:'appoint';cityId:string;generalId:string;role:'governor'|'advisor'}|
  {kind:'policy';cityId:string;policy:Autonomy}|
  {kind:'purchase';cityId:string;amount:number}|
  {kind:'transfer';cityId:string;generalId:string;direction:'to-general'|'to-reserve';amount:number}|
  {kind:'build'|'search';cityId:string;generalId:string}|
  {kind:'equip';cityId:string;generalId:string;itemId:number}|
  {kind:'autonomy'}|{kind:'year'});
function checkedCity(w:CampaignWorld,s:ScenarioSource,id:string,king:string){
  const city=w.cities.find(c=>c.id===id),c=civicCity(w,id);
  if(!city||!c||city.ownerId!==king||sourceCity(w,s,id)?.flags!==4)throw Error('只能管理本势力经济城');
  return {city,c};
}
function officer(w:CampaignWorld,city:string,king:string,id:string){
  const g=residents(w,city,king).find(x=>x.id===id);if(!g||!g.runtime)throw Error('武将不在当前可用驻城名册');return g as CampaignGeneral&{runtime:GeneralRuntime};
}
function transfer(w:CampaignWorld,s:ScenarioSource,cityId:string,king:string,gid:string,dir:string,amount:number){
  const {city,c}=checkedCity(w,s,cityId,king),r=officer(w,cityId,king,gid).runtime;
  if(!int(amount,1,600)||r.firstTroops===null||r.secondTroops===null)throw Error('兵额或数量无效');
  if(dir==='to-general'){
    if(c.reserve<amount||r.firstCapacity-r.firstTroops+r.secondCapacity-r.secondTroops<amount)throw Error('预备兵不足或武将兵额已满');
    const first=Math.min(amount,r.firstCapacity-r.firstTroops);r.firstTroops+=first;r.secondTroops+=amount-first;c.reserve-=amount;
  }else if(dir==='to-reserve'){
    if(r.firstTroops+r.secondTroops<amount||c.reserve+amount>reserveCapacity(city.population))throw Error('武将兵额不足或城市储备已满');
    const first=Math.min(amount,r.firstTroops);r.firstTroops-=first;r.secondTroops-=amount-first;c.reserve+=amount;
  }else throw Error('无效调兵方向');
  note(w,(dir==='to-general'?'调拨':'归还')+'兵员 '+amount);
}
function purchase(w:CampaignWorld,s:ScenarioSource,cityId:string,king:string,amount:number){
  const {city,c}=checkedCity(w,s,cityId,king);
  if(!int(amount,1,600)||city.money<100*amount||c.reserve+amount>reserveCapacity(city.population))throw Error('资金不足或预备兵容量不足');
  city.money-=100*amount;c.reserve+=amount;note(w,'采购预备兵 '+amount+'，支出 '+100*amount);
}
function develop(w:CampaignWorld,s:ScenarioSource,cityId:string,king:string,gid:string){
  const {city,c}=checkedCity(w,s,cityId,king),r=officer(w,cityId,king,gid).runtime;
  const mayor=c.governorId?officer(w,cityId,king,c.governorId).runtime:null;if(!mayor)throw Error('建设需要有效太守');
  const change=(b:number)=>Math.max(0,b+Math.trunc(2*b*(mayor.int-70)/300));
  if(city.population<1000000)city.population=Math.min(1000000,city.population+change(rand(w.civic,3000)+Math.trunc(1000*r.int/10)));
  if(city.defense<999)city.defense=Math.min(999,city.defense+change(rand(w.civic,12)+Math.trunc(4*r.str/10)));
  c.reserve=Math.min(c.reserve,reserveCapacity(city.population));note(w,'建设完成：'+cityId);
}
export function itemWeight(item:ItemDefinition,level:number,discovered:boolean){
  const raw=(k:string)=>single(item.record,k);
  if(raw('ATTRIB')==='ONLYONE'&&discovered)return 0;
  const base=numberField(item.record,'RATE'),mode=numberField(item.record,'SEARCHTYPE'),d=Math.abs(level-item.level);
  if(base<0||base>32767)throw Error('物品权重超出支持范围');
  if(mode===1)return d>4?0:d===0?base:Math.trunc(base/d);
  if(mode===2)return level<item.level-4?0:level>=item.level?base:Math.trunc(base/d);
  return base;
}
function findItem(w:CampaignWorld,catalog:ContentCatalog,g:CampaignGeneral&{runtime:GeneralRuntime}){
  const items=[...catalog.items].sort((a,b)=>a.sequence-b.sequence);
  const weights=items.map(i=>itemWeight(i,g.runtime.level,w.civic.discovered.includes(i.sequence)));
  let total=weights.reduce((a,b)=>a+b,0);if(!total){note(w,'搜索：没有符合权重的道具');return}
  let r=rand(w.civic,total);
  for(let j=0;j<items.length;j++){r-=weights[j];if(r>=0)continue;const item=items[j];discover(w,item.sequence);const inv=inventory(w,g.kingId!);
    if(count(inv,item.sequence)<99){stock(inv,item.sequence,1);note(w,'获得道具：'+item.name)}else note(w,'发现道具但库存已满：'+item.name);return}
}
const currentRuler=currentLeader;
function playerExperience(w:CampaignWorld,s:ScenarioSource,fraction:number){
  const ruler=currentRuler(w,s,w.playerKingId);
  const group=w.generals.filter(g=>g.kingId===w.playerKingId&&g.status==='登'&&g.runtime).sort((a,b)=>Number(b.id===ruler?.id)-Number(a.id===ruler?.id)||b.runtime!.experience-a.runtime!.experience);
  if(!group.length)return null;const n=Math.max(1,Math.min(fraction===2?10:group.length,Math.floor(group.length/fraction)));
  return Math.trunc(group.slice(0,n).reduce((a,g)=>a+g.runtime!.experience,0)/n);
}
function grow(w:CampaignWorld,s:ScenarioSource,g:CampaignGeneral,exp:number,fillOnGrowth=false){
  const r=g.runtime,src=s.generals.find(x=>x.id===g.sourceId);if(!r||!src)return;
  // Nondecreasing-level remake policy; source recruit overwrite below current threshold is not modeled as a level loss.
  exp=Math.max(exp,threshold(r.level),17);if(!int(exp))throw Error('经验超出范围');
  const lv=levelFor(exp);if(lv<r.level)return;r.experience=exp;
  if(lv===r.level)return;
  const oldLevel=r.level,oldFirst=r.firstCapacity,oldSecond=r.secondCapacity;
  const eff=r.str>r.int?Math.trunc((r.str+r.int)/2):r.int;
  const deltaHP=Math.trunc(2*lv*r.str/100)-Math.trunc(2*oldLevel*r.str/100);
  const deltaMP=Math.trunc(2*lv*eff/100)-Math.trunc(2*oldLevel*eff/100);
  r.level=lv;r.maxHP=Math.min(32767,r.maxHP+deltaHP);r.maxMP=Math.min(32767,r.maxMP+deltaMP);
  r.firstCapacity=Math.min(100,lv*5);r.secondCapacity=Math.min(100,Math.max(0,(lv-20)*5));
  if(fillOnGrowth)r.firstTroops=r.firstCapacity;else if(r.firstTroops!==null)r.firstTroops=Math.min(r.firstCapacity,r.firstTroops+r.firstCapacity-oldFirst);
  if(fillOnGrowth)r.secondTroops=r.secondCapacity;else if(r.secondTroops!==null)r.secondTroops=Math.min(r.secondCapacity,r.secondTroops+r.secondCapacity-oldSecond);
  if(fillOnGrowth){r.hp=r.maxHP;r.mp=r.maxMP}
}
function admit(w:CampaignWorld,s:ScenarioSource,p:PendingRecruit){
  const city=w.cities.find(c=>c.id===p.cityId),g=w.generals.find(g=>g.id===p.generalId);
  if(!city||!g||!g.runtime||g.status!=='野'||g.kingId!==null||g.armyId!==null||city.ownerId!==p.kingId)return 'invalid';
  if(residents(w,city.id).length>=cityCapacity(city.population))return 'waiting';
  g.status='登';g.kingId=p.kingId;g.cityId=city.id;g.armyId=null;
  g.runtime.firstTroops??=0;g.runtime.secondTroops??=0;
  if(!w.civic.acted.includes(g.id))w.civic.acted.push(g.id);note(w,'武将登用：'+(s.generals.find(x=>x.id===g.sourceId)?.name??g.id));return 'applied';
}
function tryRecruit(w:CampaignWorld,s:ScenarioSource,cityId:string,actor:CampaignGeneral,target:CampaignGeneral){
  const src=s.generals.find(g=>g.id===target.sourceId);if(!src||!target.runtime)return;
  // Source loyalty association is retained; only clear old-king relationships enter this supported domain.
  const old=src.loyaltyName?s.kings.find(k=>k.name===src.loyaltyName):undefined;
  if(src.loyaltyName&&!old){note(w,'搜索：旧归属未决，暂不登用');return}
  if(old&&w.worldId+'/'+old.id!==actor.kingId&&currentRuler(w,s,w.worldId+'/'+old.id)){note(w,'搜索：目标仍有关联势力');return}
  const weight=60+Math.max(target.runtime.int-90,0);
  if((!old||w.worldId+'/'+old.id!==actor.kingId)&&rand(w.civic,weight+40)>=weight){note(w,'搜索：武将拒绝登用');return}
  const baseline=playerExperience(w,s,3);if(baseline===null){note(w,'搜索：缺少主玩家经验基线');return}
  const exp=Math.trunc(Math.trunc(3*baseline/4)*(90+rand(w.civic,30))/100);
  grow(w,s,target,exp,true);
  let destination=cityId;
  const origin=w.cities.find(c=>c.id===cityId)!;
  if(actor.kingId!==w.playerKingId&&residents(w,cityId).length>=cityCapacity(origin.population)){
    destination=w.cities.find(c=>c.ownerId===actor.kingId&&sourceCity(w,s,c.id)?.flags===4&&residents(w,c.id).length<cityCapacity(c.population))?.id??cityId;
  }
  const pending={generalId:target.id,cityId:destination,kingId:actor.kingId!};
  if(admit(w,s,pending)==='waiting'){w.civic.pending.push(pending);note(w,'招募成功，城满等待入城')}
}
function search(w:CampaignWorld,s:ScenarioSource,catalog:ContentCatalog,cityId:string,king:string,gid:string){
  checkedCity(w,s,cityId,king);const actor=officer(w,cityId,king,gid);
  const first=rand(w.civic,100);
  if(first>=80){note(w,'搜索：无结果');return}
  if(first>=50){findItem(w,catalog,actor);return}
  const origin=sourceCity(w,s,cityId)!;
  const neighbors=s.routes.filter(r=>r.from===origin.id||r.to===origin.id).sort((a,b)=>a.id.localeCompare(b.id)).map(r=>w.worldId+'/'+(r.from===origin.id?r.to:r.from));
  const candidates=(id:string)=>w.generals.filter(g=>g.cityId===id&&g.status==='野'&&g.admission==='source-initial'&&g.runtime&&g.kingId===null&&!w.civic.pending.some(p=>p.generalId===g.id));
  let pool:CampaignGeneral[]=[];
  for(let i=0;i<neighbors.length+2;i++){const n=rand(w.civic,neighbors.length+2);pool=candidates(n<2?cityId:neighbors[n-2]);if(pool.length)break}
  if(!pool.length){rand(w.civic,99);findItem(w,catalog,actor);return}
  const n=rand(w.civic,pool.length+1);if(n===pool.length){note(w,'搜索：无结果');return}
  tryRecruit(w,s,cityId,actor,pool[n]);
}
export function canEquip(item:ItemDefinition){
  return ['JEWEL_WEAPON','JEWEL_HORSE'].includes(item.type)&&['FORCE','BATTLE','SKILL','HP','MP','SPIRIT','LOYAL','TIRE'].every(k=>{const v=single(item.record,k);return v===''||v==='0'});
}
function equip(w:CampaignWorld,s:ScenarioSource,catalog:ContentCatalog,city:string,king:string,gid:string,itemId:number){
  const r=officer(w,city,king,gid).runtime,item=catalog.items.find(x=>x.sequence===itemId),inv=inventory(w,king);
  if(!item||!canEquip(item)||r.level<item.level||count(inv,itemId)<1)throw Error('装备不存在、等级不足或类型暂不支持');
  const key=item.type==='JEWEL_WEAPON'?'weaponId':'horseId',old=catalog.items.find(x=>x.sequence===r[key]);
  if(!old||!canEquip(old)||old.sequence===itemId||count(inv,old.sequence)>=99)throw Error('旧装备无法返库');
  const beforeHP=r.maxHP,beforeMP=r.maxMP;
  for(const k of ['str','int'] as const)r[k]+=item[k]-old[k];
  r.maxHP+=item.maxhp-old.maxhp;r.maxMP+=item.maxmp-old.maxmp;r.speedBonus+=item.speed-old.speed;
  if([r.str,r.int,r.maxHP,r.maxMP,r.speedBonus].some(v=>!int(v,0,32767)))throw Error('装备属性超出范围');
  r.hp=Math.max(0,Math.min(r.maxHP,r.hp+r.maxHP-beforeHP));r.mp=Math.max(0,Math.min(r.maxMP,r.mp+r.maxMP-beforeMP));
  stock(inv,old.sequence,1);stock(inv,item.sequence,-1);r[key]=item.sequence;discover(w,item.sequence);note(w,'装备更换：'+item.name);
}
function action(w:CampaignWorld,s:ScenarioSource,catalog:ContentCatalog,city:string,king:string,gid:string,kind:'build'|'search'){
  if(w.civic.acted.includes(gid))throw Error('武将本年度已行动');
  if(kind==='build')develop(w,s,city,king,gid);else search(w,s,catalog,city,king,gid);
  w.civic.acted.push(gid);
}
function autonomy(w:CampaignWorld,s:ScenarioSource,catalog:ContentCatalog){
  if(w.civic.autonomyUsed)throw Error('本年度自治已执行');
  for(const c of w.civic.cities){
    const city=w.cities.find(x=>x.id===c.cityId);if(!city||city.ownerId!==w.playerKingId||sourceCity(w,s,city.id)?.flags!==4||!c.autonomy)continue;
    const b=c.autonomy===4?20+rand(w.civic,60):[0,20,80,50][c.autonomy];
    const roster=residents(w,city.id,w.playerKingId).map(g=>g.id);
    for(const gid of roster){if(w.civic.acted.includes(gid))continue;action(w,s,catalog,city.id,w.playerKingId,gid,rand(w.civic,100)<b?'build':'search')}
  }
  w.civic.autonomyUsed=true;note(w,'本年度自治结束');
}
function historicalAppearances(w:CampaignWorld,s:ScenarioSource){
 const y=w.year,idx=y<187?0:y<195?1:y<205?2:y<214?3:4,forced=[194,204,213].includes(y),divisor=[3,7,9,8,12][idx];
 let appearances=0,associated=0;
 for(const g of w.generals){
  if(g.admission!=='source-initial'||!g.runtime||g.kingId!==null||g.armyId!==null||w.civic.pending.some(p=>p.generalId===g.id))continue;
  const src=s.generals.find(x=>x.id===g.sourceId);if(!src)continue;
  const pos=single(src.record,'POS')?.trim().split(/\s+/)[idx],city=s.cities.find(c=>c.name===pos);
  if(g.status==='未'&&city){
   const relation=single(src.record,'BLOOD')??'';
   if(relation){
    const q=w.generals.find(x=>x.status==='登'&&x.kingId!==null&&x.runtime&&s.generals.find(v=>v.id===x.sourceId)?.name===relation);
    if(!q?.kingId||factionLife(w,q.kingId)?.status==='eliminated')continue;
    if(!forced&&rand(w.civic,divisor)!==0)continue;
    const king=q.kingId,leader=currentLeader(w,s,king),cities=w.cities.filter(c=>c.ownerId===king&&sourceCity(w,s,c.id)?.flags===4);
    const destination=cities.find(c=>c.id===q.cityId)??cities.find(c=>c.id===leader?.cityId)??(cities.length?cities[rand(w.civic,cities.length)]:undefined);
    if(!destination)continue;
    g.status='野';g.cityId=destination.id;
    const baseline=playerExperience(w,s,3);
    if(baseline!==null)grow(w,s,g,Math.trunc(Math.trunc(3*baseline/4)*(90+rand(w.civic,30))/100),true);
    const pending={generalId:g.id,cityId:destination.id,kingId:king};
    if(admit(w,s,pending)==='waiting')w.civic.pending.push(pending);
    appearances++;associated++;
    addChronicleEvent(w,{kind:'appearance',kingId:king,generalId:g.id,cityId:destination.id,detail:'关联人物出场，进入登用或等待入城',amount:1});
   }else if(forced||rand(w.civic,divisor)===0){
    g.status='野';g.cityId=w.worldId+'/'+city.id;appearances++;
    note(w,'历史武将出场：'+src.name);
    addChronicleEvent(w,{kind:'appearance',kingId:null,generalId:g.id,cityId:g.cityId,detail:'历史位置出场',amount:1});
   }
  }else if(g.status==='野'&&!city&&(forced||rand(w.civic,divisor)===0)){g.status='未';g.cityId=null}
 }
 return {appearances,associated};
}
function annual(w:CampaignWorld,s:ScenarioSource,catalog:ContentCatalog){
  if(!w.civic.yearDue)throw Error('年度尚未到期');
  w.year++;w.civic.acted=[];w.civic.autonomyUsed=false;
  const appearances=historicalAppearances(w,s);
  // Scoped NPC annual search/build and player-relative catch-up, not original whole-world AI.
  for(const k of w.kings){
    if(factionLife(w,k.id)?.status==='eliminated')continue;
    if(k.id!==w.playerKingId){
      for(const g of w.generals.filter(g=>g.kingId===k.id&&g.cityId&&g.runtime&&g.status==='登')){
        const c=civicCity(w,g.cityId!);if(!c?.governorId||sourceCity(w,s,g.cityId!)?.flags!==4||w.civic.acted.includes(g.id))continue;
        action(w,s,catalog,g.cityId!,k.id,g.id,rand(w.civic,2)===0?'search':'build');
      }
    }
    const avg=playerExperience(w,s,2);
    if(avg!==null)for(const g of w.generals.filter(g=>g.kingId===k.id&&g.status==='登'&&g.runtime))if(g.runtime!.experience<avg)grow(w,s,g,g.runtime!.experience+Math.trunc((avg-g.runtime!.experience)/2));
    if(k.id!==w.playerKingId){
      const inv=inventory(w,k.id),ruler=currentRuler(w,s,k.id);
      for(const g of w.generals.filter(g=>g.kingId===k.id&&g.cityId&&g.runtime&&g.status==='登').sort((a,b)=>Number(b.id===ruler?.id)-Number(a.id===ruler?.id)||b.runtime!.experience-a.runtime!.experience)){
        for(const type of ['JEWEL_WEAPON','JEWEL_HORSE']){
          const current=type==='JEWEL_WEAPON'?g.runtime!.weaponId:g.runtime!.horseId;
          const item=catalog.items.filter(i=>i.type===type&&i.sequence>current&&i.level<=g.runtime!.level&&count(inv,i.sequence)>0&&count(inv,current)<99&&canEquip(i)).sort((a,b)=>b.sequence-a.sequence)[0];
          if(item)equip(w,s,catalog,g.cityId!,k.id,g.id,item.sequence);
        }
      }
    }
  }
  let income=0;for(const city of w.cities)if(city.ownerId!==null&&sourceCity(w,s,city.id)?.flags===4){const previous=city.money;city.money=Math.min(capMoney,city.money+2250+Math.trunc(75*city.population/10000));income+=city.money-previous}
  w.civic.yearDue=false;w.civic.yearStartTick=w.strategy.tick;note(w,'年度结算完成：'+w.year);recordYear(w,s,income,appearances.appearances,appearances.associated);
}
export function applyCivic(w:CampaignWorld,s:ScenarioSource,catalog:ContentCatalog,c:CivicCommand):CampaignWorld{
  requireRunning(w);same(w,s);if(w.battle)throw Error('战斗期间内政锁定');if(c.worldId!==w.worldId||c.expectedRevision!==w.revision||c.issuerKingId!==w.playerKingId||w.revision>=Number.MAX_SAFE_INTEGER)throw Error('命令失效或无权限');
  if(c.kind!=='year'&&w.civic.yearDue)throw Error('请先完成年度结算');
  const n=structuredClone(w);
  switch(c.kind){
    case 'appoint':{const x=checkedCity(n,s,c.cityId,c.issuerKingId).c;officer(n,c.cityId,c.issuerKingId,c.generalId);if(c.role==='governor')x.governorId=c.generalId;else if(c.role==='advisor')x.advisorId=c.generalId;else throw Error('官职无效');note(n,'官职任命完成');break}
    case 'policy':{if(!int(c.policy,0,4))throw Error('自治策略无效');checkedCity(n,s,c.cityId,c.issuerKingId).c.autonomy=c.policy;note(n,'自治策略已设置');break}
    case 'purchase':purchase(n,s,c.cityId,c.issuerKingId,c.amount);break;
    case 'transfer':transfer(n,s,c.cityId,c.issuerKingId,c.generalId,c.direction,c.amount);break;
    case 'build':case 'search':action(n,s,catalog,c.cityId,c.issuerKingId,c.generalId,c.kind);break;
    case 'equip':equip(n,s,catalog,c.cityId,c.issuerKingId,c.generalId,c.itemId);break;
    case 'autonomy':autonomy(n,s,catalog);break;
    case 'year':annual(n,s,catalog);break;
    default:throw Error('无效内政命令');
  }
  n.revision++;return repairCivicRoles(reconcileChronicle(n,s));
}
export function playerEncounter(w:CampaignWorld,id:string){
  const e=w.strategy.encounters.find(x=>x.id===id);if(!e)return false;
  return w.strategy.armies.find(a=>a.id===e.attackerId)?.kingId===w.playerKingId||(e.kind==='city'?w.cities.find(c=>c.id===e.targetId)?.ownerId:w.strategy.armies.find(a=>a.id===e.targetId)?.kingId)===w.playerKingId;
}
function daily(w:CampaignWorld,s:ScenarioSource){
  const citiesById=new Map(w.cities.map(c=>[c.id,c]));
  for(const c of w.civic.cities){
    const city=citiesById.get(c.cityId)!;
    if(w.strategy.tick<c.nextPurchase)continue;
    if(city.ownerId&&c.governorId&&sourceCity(w,s,city.id)?.flags===4&&city.money>=100&&c.reserve<reserveCapacity(city.population)){city.money-=100;c.reserve++}
    if(city.ownerId&&city.ownerId!==w.playerKingId&&sourceCity(w,s,city.id)?.flags===4&&c.reserve>0){
      for(const g of residents(w,city.id,city.ownerId)){
        const r=g.runtime!;if(r.firstTroops===null||r.secondTroops===null)continue;
        const amount=Math.min(c.reserve,r.firstCapacity-r.firstTroops+r.secondCapacity-r.secondTroops);
        if(amount>0)transfer(w,s,city.id,city.ownerId,g.id,'to-general',amount);
        if(c.reserve===0)break;
      }
    }
    c.nextPurchase=w.strategy.tick+purchaseInterval(city.population,city.defense);
  }
  w.civic.pending=w.civic.pending.filter(p=>admit(w,s,p)==='waiting');
  // Recovery is tied to logical time, not rendering. Separate cadence for HP/MP.
  const recoverFatigue=w.strategy.tick%30===0;
  const progressById=recoverFatigue?new Map(w.settlement?.officers.map(p=>[p.generalId,p])??[]):null;
  for(const g of w.generals){
    if(!g.cityId||!g.runtime||g.admission!=='source-initial')continue;
    const progress=progressById?.get(g.id);if(progress&&progress.fatigue>0)progress.fatigue--;
    const city=citiesById.get(g.cityId);if(!city)continue;
    for(const [key,max,base] of [['hp','maxHP',30],['mp','maxMP',40]] as const){
      const interval=base+Math.trunc(base*(999-Math.min(999,city.defense))/2997);
      if(w.strategy.tick%interval===0&&g.runtime[key]<g.runtime[max])g.runtime[key]++;
    }
  }
}
function npcDecision(w:CampaignWorld,s:ScenarioSource):CampaignWorld{
 if(campaignEnded(w)||w.strategy.encounters.length>=12)return w;
 let next=w;
 // A full friendly destination is re-evaluated for NPCs, not the player.
 for(const a of [...next.strategy.armies]){
  if(a.kingId===next.playerKingId||a.state!=='waiting-capacity')continue;
  const from=a.plan.cityIds[a.leg+1],choices=next.cities.filter(c=>c.ownerId===a.kingId&&c.id!==a.destinationCityId&&sourceCity(next,s,c.id)?.flags===4&&residents(next,c.id).length+a.memberIds.length<=cityCapacity(c.population));
  const plans=choices.map(c=>({c,p:planRoute(s,from,c.sourceId)})).filter(x=>x.p&&x.p.cityIds.slice(1,-1).every(id=>{const c=next.cities.find(c=>c.sourceId===id);return !c?.ownerId||c.ownerId===a.kingId||s.cities.find(v=>v.id===id)?.flags===2})).sort((a,b)=>a.p!.weight-b.p!.weight||a.c.id.localeCompare(b.c.id));
  if(plans.length)try{next=redirectArmy(next,s,{worldId:next.worldId,expectedRevision:next.revision,issuerKingId:a.kingId,armyId:a.id,destinationCityId:plans[0].c.id})}catch{/* remain at the current city */}
 }
 for(const k of w.kings){
  if(k.id===next.playerKingId||factionLife(next,k.id)?.status==='eliminated'||next.strategy.armies.some(a=>a.kingId===k.id)||next.strategy.armies.length>=12)continue;
  const origins=next.cities.filter(c=>c.ownerId===k.id&&sourceCity(next,s,c.id)?.flags===4&&residents(next,c.id,k.id).filter(g=>g.runtime!.hp>0).length>=2);
  for(const city of origins){
   const roster=orderedRoster(next,s,city.id).filter(g=>g.kingId===k.id&&!!g.runtime&&g.runtime.hp>0&&g.runtime.firstTroops!==null&&g.runtime.secondTroops!==null);
   const members=roster.filter(g=>g.id!==civicCity(next,city.id)?.governorId).slice(0,Math.min(3,roster.length-1));
   if(!members.length)continue;
   // Include direct neighbors and routes via auxiliary/friendly nodes. All ordinary
   // factions can contest hostile cities, with different neutral/strength preferences.
   const candidates=next.cities.filter(c=>c.id!==city.id&&sourceCity(next,s,c.id)?.flags===4&&c.ownerId!==k.id&&(c.ownerId!==null||sourceCity(next,s,c.id)?.ownerId!==null||sourceCity(next,s,c.id)?.ownerName==='')&&!next.strategy.armies.some(a=>a.destinationCityId===c.id));
   const plans=candidates.map(c=>({c,p:planRoute(s,city.sourceId,c.sourceId)})).filter(x=>x.p&&x.p.cityIds.slice(1,-1).every(id=>{const c=next.cities.find(c=>c.sourceId===id);return !c?.ownerId||c.ownerId===k.id||s.cities.find(v=>v.id===id)?.flags===2}));
   const scored=plans.map(({c,p})=>({c,score:p!.weight+(c.ownerId?120+35*k.type+residents(next,c.id).length*80+Math.trunc(c.defense/4):0)})).sort((a,b)=>a.score-b.score||a.c.id.localeCompare(b.c.id));
   const target=scored[0]?.c;if(!target)continue;
   try{next=dispatchArmy(next,s,{worldId:next.worldId,expectedRevision:next.revision,issuerKingId:k.id,fromCityId:city.id,destinationCityId:target.id,memberIds:members.map(g=>g.id),money:0});note(next,'NPC出征：'+k.id);break}catch{/* invalid draft remains uncommitted */}
  }
 }
 return next;
}
export function advanceCampaign(w:CampaignWorld,s:ScenarioSource,steps:number,catalog?:ContentCatalog):CampaignWorld{
 same(w,s);if(campaignEnded(w)||w.battle||catalog&&w.strategy.encounters.some(e=>playerEncounter(w,e.id)))return w;
 if(!int(steps,1,120))throw Error('时间步无效');
 if(w.civic.yearDue)return w;
 // Drain one actual NPC round before further movement, so a full encounter
 // queue never prevents the next strategic update indefinitely.
 if(catalog&&w.strategy.encounters.length)return resolveNpcEncounter(w,s,catalog);
 // One detached world per scheduler invocation; every tick still increments
 // the revision and runs the same ordered rules. A thrown transaction never
 // modifies the caller's world.
 let next=structuredClone(w);
 for(let i=0;i<steps;i++){
  const previous=new Set(next.strategy.encounters.map(e=>e.id));
  next=repairCivicRoles(advanceStrategyDraft(next,s,1));
  if(campaignEnded(next)){if(next.strategy.tick-next.civic.yearStartTick>=YEAR_TICKS)next.civic.yearDue=true;break}
  daily(next,s);
  if(next.strategy.tick%120===0)next=npcDecision(next,s);
  if(next.strategy.tick-next.civic.yearStartTick>=YEAR_TICKS){next.civic.yearDue=true;break}
  if(next.strategy.encounters.some(e=>!previous.has(e.id)&&playerEncounter(next,e.id)))break;
 }
 if(catalog&&!campaignEnded(next)&&!next.civic.yearDue&&!next.strategy.encounters.some(e=>playerEncounter(next,e.id)))next=resolveNpcEncounter(next,s,catalog);
 return repairCivicRoles(next);
}
export function validateCivic(w:CampaignWorld,s:ScenarioSource,catalog:ContentCatalog):boolean{
  try{
    const c=w.civic;if(!c||c.rules!==CIVIC_RULES||!int(c.yearStartTick,0,w.strategy.tick)||typeof c.yearDue!=='boolean'||c.yearDue!==(w.strategy.tick-c.yearStartTick>=YEAR_TICKS)||typeof c.autonomyUsed!=='boolean'||!Array.isArray(c.rng)||c.rng.length!==2||!c.rng.every(n=>int(n,0,0xffffffff)))return false;
    const cities=new Set<string>(),kings=new Set<string>(),defs=new Set(catalog.items.map(i=>i.sequence));
    if(!Array.isArray(c.cities)||c.cities.length!==w.cities.length||!Array.isArray(c.inventories)||c.inventories.length!==w.kings.length)return false;
    for(const r of c.cities){
      const city=w.cities.find(x=>x.id===r.cityId);if(!city||cities.has(r.cityId)||!int(r.reserve,0,reserveCapacity(city.population))||!int(r.autonomy,0,4)||!int(r.nextPurchase,0,Number.MAX_SAFE_INTEGER))return false;
      cities.add(r.cityId);
      const roster=city.ownerId?residents(w,city.id,city.ownerId):[];
      if([r.governorId,r.advisorId].some(id=>id!==null&&!roster.some(g=>g.id===id)))return false;
      if(sourceCity(w,s,city.id)?.flags!==4&&(r.reserve!==0||r.autonomy!==0))return false;
    }
    for(const inv of c.inventories){if(!w.kings.some(k=>k.id===inv.kingId)||kings.has(inv.kingId)||!inv.counts||typeof inv.counts!=='object'||Array.isArray(inv.counts))return false;kings.add(inv.kingId);if(!Object.entries(inv.counts).every(([key,n])=>String(Number(key))===key&&defs.has(Number(key))&&int(n,1,99)))return false}
    if(!Array.isArray(c.discovered)||new Set(c.discovered).size!==c.discovered.length||!c.discovered.every(id=>defs.has(id))||!Array.isArray(c.acted)||new Set(c.acted).size!==c.acted.length||!c.acted.every(id=>w.generals.some(g=>g.id===id)))return false;
    if(!Array.isArray(c.pending)||new Set(c.pending.map(p=>p.generalId)).size!==c.pending.length||c.pending.some(p=>{const g=w.generals.find(g=>g.id===p.generalId);return !g||g.status!=='野'||g.kingId!==null||g.armyId!==null||!g.runtime||!w.cities.some(x=>x.id===p.cityId&&x.ownerId===p.kingId)}))return false;
    return Array.isArray(c.log)&&c.log.length<=40&&c.log.every(x=>typeof x==='string'&&x.length<=1024);
  }catch{return false}
}
