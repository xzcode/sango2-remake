import {requireRunning,campaignEnded,chronicleReady,reconcileChronicle,validateChronicle,isCurrentLeader} from './chronicle.ts';
import type {CampaignWorld,CampaignGeneral,ScenarioSource} from './campaign.ts';
import type {BattleState,Side} from './battle.ts';
import {battleCounts,validateBattle,startNpcBattle,advanceBattle} from './battle.ts';
import {battleSettlementModifiers,experienceWithTactics} from './tactics.ts';
import {levelFor,validRuntime,type ContentCatalog} from './general.ts';
import {cityCapacity,inspectEncounter,legDistance,planRoute,validateStrategy,type Army,type Encounter,type RoutePlan} from './strategy.ts';
import {repairCivicRoles,validateCivic,civicCity,playerEncounter} from './civic.ts';
import {single} from '../data/source.ts';
const other=(s:Side):Side=>s===0?1:0;
const clamp=(n:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,n));
const int=(n:unknown,min=0,max=Number.MAX_SAFE_INTEGER):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=min&&n<=max;
const MAX_MONEY=2147483647;
export const SETTLEMENT_RULES='m6-gdd40-round-transaction-v1';
export type OfficerProgress={generalId:string;morale:number;loyalty:number;fatigue:number;wins:number;losses:number;draws:number};
export type FactionProgress={kingId:string;experience:number;treasury:number};
export type Prisoner={generalId:string;formerKingId:string;captorKingId:string;encounterId:string;capturedTick:number;accepted:boolean};
export type RoundWrite={generalId:string;kingId:string;hp:number;mp:number;first:number;second:number;experience:number;levelBefore:number;levelAfter:number};
export type SettlementReceipt={id:string;encounterId:string;battleId:string|null;revision:number;tick:number;reason:'general-defeat'|'withdrawal'|'time-limit'|'uncontested';kingIds:[string,string];winner:Side|null;resolution:'continue'|'city-captured'|'city-held'|'road-cleared'|'disengaged';round:RoundWrite[];captured:string[];retreated:string[];cityId:string|null;fundsMoved:number;experienceAwarded:number};
export type SettlementState={rules:string;officers:OfficerProgress[];factions:FactionProgress[];prisoners:Prisoner[];receipts:SettlementReceipt[];totalRounds:number;totalEncounters:number};
export const blankSettlement=():SettlementState=>({rules:SETTLEMENT_RULES,officers:[],factions:[],prisoners:[],receipts:[],totalRounds:0,totalEncounters:0});
export function sourceProgress(s:ScenarioSource,g:CampaignGeneral):OfficerProgress{
 const src=s.generals.find(x=>x.id===g.sourceId);
 const read=(key:string)=>{const v=src?.record?single(src.record,key):undefined;return v!==undefined&&/^\d+$/.test(v)?clamp(Number(v),0,100):70};
 return {generalId:g.id,morale:read('SPIRIT'),loyalty:read('LOYAL'),fatigue:0,wins:0,losses:0,draws:0};
}
export function createSettlement(w:CampaignWorld,s:ScenarioSource):SettlementState{
 return {...blankSettlement(),officers:w.generals.filter(g=>g.runtime!==null).map(g=>sourceProgress(s,g)),factions:w.kings.map(k=>({kingId:k.id,experience:0,treasury:0}))};
}
export function currentProgress(w:CampaignWorld,gid:string){return w.settlement?.officers.find(g=>g.generalId===gid)}
const faction=(w:CampaignWorld,king:string)=>{const f=w.settlement.factions.find(x=>x.kingId===king);if(!f)throw Error('势力结算状态缺失');return f};
const general=(w:CampaignWorld,id:string)=>{const g=w.generals.find(g=>g.id===id);if(!g?.runtime)throw Error('结算武将不存在');return g};
const city=(w:CampaignWorld,id:string)=>{const c=w.cities.find(c=>c.id===id);if(!c)throw Error('结算城池不存在');return c};
const sourceCity=(w:CampaignWorld,s:ScenarioSource,id:string)=>s.cities.find(c=>w.worldId+'/'+c.id===id);
const sourceId=(w:CampaignWorld,id:string)=>city(w,id).sourceId;
const residents=(w:CampaignWorld,id:string)=>w.generals.filter(g=>g.cityId===id&&g.armyId===null&&g.kingId!==null&&g.status==='登'&&g.runtime);
const ready=(g:CampaignGeneral)=>g.status==='登'&&g.kingId!==null&&g.admission==='source-initial'&&!!g.runtime&&g.runtime.hp>0&&g.runtime.firstTroops!==null&&g.runtime.secondTroops!==null;
const log=(w:CampaignWorld,msg:string)=>{w.civic.log.push(msg);if(w.civic.log.length>40)w.civic.log.shift()};
const ruler=isCurrentLeader;
function progress(w:CampaignWorld,g:CampaignGeneral){const p=currentProgress(w,g.id);if(!p)throw Error('武将成长记录缺失');return p}
type Envelope={worldId:string;expectedRevision:number;issuerKingId:string};
function guard(w:CampaignWorld,s:ScenarioSource,c:Envelope){
 requireRunning(w);if(w.worldId!==c.worldId||w.scenarioId!==s.id||w.revision!==c.expectedRevision||w.playerKingId!==c.issuerKingId||w.revision>=Number.MAX_SAFE_INTEGER)throw Error('战后命令过期或无权限');
}
function copy(w:CampaignWorld,s:ScenarioSource){
 const n=structuredClone(w);
 // Synthetic test fixtures may use the blank state. All real saves require a complete directory.
 if(!n.settlement?.officers.length)n.settlement=createSettlement(n,s);
 return n;
}
export function weightedLoss(beforeFirst:number,beforeSecond:number,currentFirst:number,currentSecond:number){
 return Math.max(0,6*(beforeFirst-currentFirst)+12*(beforeSecond-currentSecond));
}
// GDD40 normal-domain temporary score; tactical result mapping is an explicit remake policy.
export function duelCredits(b:BattleState):[number,number]{
 const r=b.result;if(!r)throw Error('战斗未结束');
 const loss=[0,1].map(i=>{const s=b.sides[i],c=battleCounts(b,i as Side);return weightedLoss(s.initialFirst,s.initialSecond,c.first,c.second)});
 if(r.winner===null)return [loss[1]+17*b.sides[1].level,loss[0]+17*b.sides[0].level];
 const win=r.winner,lose=other(win),v:[number,number]=[0,0];
 const persuaded=battleSettlementModifiers(b,lose).persuasionAccepted;
 if(persuaded){v[win]=loss[lose]+17*b.sides[lose].level;v[lose]=loss[win]+17*b.sides[win].level}
 else if(r.reason==='withdrawal'){v[win]=loss[lose]+51*b.sides[lose].level;v[lose]=Math.trunc(loss[win]/2)}
 else {v[win]=loss[lose]+34*b.sides[lose].level;v[lose]=loss[win]+Math.trunc(34*b.sides[win].level/4)}
 return v;
}
// Preserve equipment deltas, actual current resources and surviving troop counts.
// Do not spawn new soldiers simply because a capacity grows.
export function awardExperience(w:CampaignWorld,g:CampaignGeneral,amount:number){
 const r=g.runtime;if(!r||!g.kingId||!int(amount,0,MAX_MONEY))throw Error('经验输入无效');
 const old=r.level,actual=Math.min(amount,MAX_MONEY-r.experience);
 r.experience+=actual;const lv=levelFor(r.experience);
 if(lv>old){
  const effective=r.str>r.int?Math.trunc((r.str+r.int)/2):r.int;
  r.maxHP=clamp(r.maxHP+Math.trunc(2*lv*r.str/100)-Math.trunc(2*old*r.str/100),0,32767);
  r.maxMP=clamp(r.maxMP+Math.trunc(2*lv*effective/100)-Math.trunc(2*old*effective/100),0,32767);
  r.level=lv;r.firstCapacity=Math.min(100,lv*5);r.secondCapacity=Math.min(100,Math.max(0,(lv-20)*5));
  r.hp=Math.min(r.hp,r.maxHP);r.mp=Math.min(r.mp,r.maxMP);
 }
 const f=faction(w,g.kingId);f.experience=Math.min(Number.MAX_SAFE_INTEGER,f.experience+actual);
 return actual;
}
function receipt(w:CampaignWorld,e:Encounter,b:BattleState|null,winner:Side|null):SettlementReceipt{
 const current=inspectEncounter(w,e.id,true),defender='ownerId' in current.target?current.target.ownerId:current.target.kingId;if(!defender)throw Error('防守势力缺失');
 return {kingIds:[current.attacker.kingId,defender],id:b?b.id:w.worldId+'/resolve/'+(w.revision+1),encounterId:e.id,battleId:b?.id??null,revision:w.revision+1,tick:w.strategy.tick,reason:b?.result?.reason??'uncontested',winner,resolution:'continue',round:[],captured:[],retreated:[],cityId:null,fundsMoved:0,experienceAwarded:0};
}
function applyRound(w:CampaignWorld,b:BattleState,r:ReturnType<typeof inspectEncounter>,out:SettlementReceipt){
 const credits=duelCredits(b),winner=b.result!.winner;
 const winning=winner===null?[]:(winner===0?r.attackers:r.defenders).filter(ready);
 const losing=winner===null?[]:(winner===0?r.defenders:r.attackers).filter(g=>g.runtime);
 const bonus=winning.length?Math.trunc(32*losing.reduce((a,g)=>a+g.runtime!.level,0)/winning.length):0;
 const awards=new Map<string,number>();
 for(const side of [0,1] as const){
  const bs=b.sides[side],g=general(w,bs.generalId),rt=g.runtime!,counts=battleCounts(b,side),p=progress(w,g),m=battleSettlementModifiers(b,side);
  const levelBefore=rt.level;
  rt.hp=Math.min(rt.maxHP,bs.hp);rt.mp=Math.min(rt.maxMP,bs.mp);
  rt.firstTroops=Math.min(rt.firstCapacity,counts.first);rt.secondTroops=Math.min(rt.secondCapacity,counts.second);
  rt.formationSelected=bs.formation;
  p.morale=clamp(p.morale+m.moraleDelta+(winner===null?0:winner===side?5:-5),0,100);
  p.loyalty=clamp(p.loyalty+m.loyaltyDelta,0,100);p.fatigue=clamp(p.fatigue+10+m.fatigueDelta*5,0,100);
  if(winner===null)p.draws++;else if(winner===side)p.wins++;else p.losses++;
  const base=2*(credits[side]+(winner===side?bonus:0)),amount=awardExperience(w,g,experienceWithTactics(base,b,side));
  awards.set(g.id,amount);out.experienceAwarded+=amount;
  out.round.push({generalId:g.id,kingId:g.kingId!,hp:rt.hp,mp:rt.mp,first:rt.firstTroops,second:rt.secondTroops,experience:amount,levelBefore,levelAfter:rt.level});
 }
 for(const g0 of winning){
  if(awards.has(g0.id))continue;
  const g=general(w,g0.id);out.experienceAwarded+=awardExperience(w,g,2*bonus);
 }
 // Continue the same battle RNG stream, not a freshly seeded campaign stream.
 w.civic.rng=[...b.rng];
}
function addFunds(w:CampaignWorld,king:string,amount:number,target?:{money:number}){
 if(!int(amount,0,MAX_MONEY))throw Error('结算资金无效');
 if(target){const moved=Math.min(amount,MAX_MONEY-target.money);target.money+=moved;amount-=moved}
 const f=faction(w,king);if(!int(f.treasury+amount))throw Error('势力储备金溢出');f.treasury+=amount;
}
function detach(w:CampaignWorld,g:CampaignGeneral){
 const a=w.strategy.armies.find(a=>a.id===g.armyId);
 if(a){a.memberIds=a.memberIds.filter(id=>id!==g.id);if(a.memberIds.length)a.commanderId=a.memberIds[0]}
 g.armyId=null;g.cityId=null;return a;
}
function capture(w:CampaignWorld,g:CampaignGeneral,captor:string,e:Encounter,out:SettlementReceipt,accepted=false){
 const previous=g.kingId;if(!previous||previous===captor||w.settlement.prisoners.some(p=>p.generalId===g.id))throw Error('俘虏归属冲突');
 detach(w,g);g.kingId=null;g.status='俘';g.cityId=null;
 w.settlement.prisoners.push({generalId:g.id,formerKingId:previous,captorKingId:captor,encounterId:e.id,capturedTick:w.strategy.tick,accepted});out.captured.push(g.id);
}
function releaseWild(w:CampaignWorld,g:CampaignGeneral,location:string|null){
 detach(w,g);g.kingId=null;g.status='野';g.cityId=location;
}
// Retreat routes may use auxiliary/unowned nodes and friendly economic cities only.
// The first edge is preserved/reversed at the exact current progress for a road army.
function friendlyRoute(w:CampaignWorld,s:ScenarioSource,king:string,from:string,to:string,excluded:readonly string[]=[]):RoutePlan|null{
 const allowed=new Set(s.cities.filter(c=>{
  if(c.id===from||c.id===to)return true;
  const owner=w.cities.find(x=>x.sourceId===c.id)?.ownerId;
  return !excluded.includes(c.id)&&(c.flags===2||owner===king||owner===null&&!c.ownerName);
 }).map(c=>c.id));
 if(!allowed.has(from)||!allowed.has(to)||excluded.includes(to))return null;
 const graph={...s,cities:s.cities.filter(c=>allowed.has(c.id)),routes:s.routes.filter(r=>allowed.has(r.from)&&allowed.has(r.to))};
 return planRoute(graph,from,to);
}
type EscapePlan={plan:RoutePlan;progress:number;destinationCityId:string;cost:number};
function retreatPlan(w:CampaignWorld,s:ScenarioSource,king:string,fromArmy:Army|undefined,fromCity:string|null,excludeCity:string|null):EscapePlan|null{
 const destinations=w.cities.filter(c=>c.ownerId===king&&c.id!==excludeCity&&sourceCity(w,s,c.id)?.flags===4);
 const candidates:EscapePlan[]=[];
 if(fromArmy){
  const p=fromArmy.plan,leg=fromArmy.leg,route=p.routeIds[leg],len=legDistance(s,p,leg),routeWeight=s.routes.find(x=>x.id===route)!.length;
  for(const endpoint of [0,1]){
   if(fromArmy.progress!==(endpoint===0?0:len))continue;
   const start=p.cityIds[leg+endpoint];
   for(const dest of destinations){
    const suffix=friendlyRoute(w,s,king,start,dest.sourceId,excludeCity?[sourceId(w,excludeCity)]:[]);
    if(suffix)candidates.push({plan:suffix,progress:0,destinationCityId:dest.id,cost:suffix.weight});
   }
  }
  for(const forward of [false,true]){
   const a=p.cityIds[leg+(forward?0:1)],z=p.cityIds[leg+(forward?1:0)],initial=forward?fromArmy.progress:len-fromArmy.progress;
   const endpoint=w.cities.find(c=>c.sourceId===z)!,src=s.cities.find(c=>c.id===z)!;
   if(src.flags===4&&endpoint.ownerId!==king&&!(endpoint.ownerId===null&&!src.ownerName))continue;
   if(endpoint.id===excludeCity)continue;
   for(const dest of destinations){
    const suffix=dest.sourceId===z?null:friendlyRoute(w,s,king,z,dest.sourceId,[a,...(excludeCity?[sourceId(w,excludeCity)]:[])]);
    if(dest.sourceId!==z&&!suffix)continue;
    const plan:RoutePlan={cityIds:[a,z,...(suffix?.cityIds.slice(1)??[])],routeIds:[route,...(suffix?.routeIds??[])],weight:routeWeight+(suffix?.weight??0)};
    if(new Set(plan.cityIds).size!==plan.cityIds.length||plan.weight>65535)continue;
    candidates.push({plan,progress:initial,destinationCityId:dest.id,cost:(len?routeWeight*(len-initial)/len:0)+(suffix?.weight??0)});
   }
  }
 }else if(fromCity){
  const from=sourceId(w,fromCity);
  for(const dest of destinations){
   const plan=friendlyRoute(w,s,king,from,dest.sourceId,excludeCity&&excludeCity!==fromCity?[sourceId(w,excludeCity)]:[]);
   if(plan)candidates.push({plan,progress:0,destinationCityId:dest.id,cost:plan.weight});
  }
 }
 return candidates.sort((a,b)=>a.cost-b.cost||a.destinationCityId.localeCompare(b.destinationCityId))[0]??null;
}
function makeRetreat(w:CampaignWorld,s:ScenarioSource,members:CampaignGeneral[],fromArmy:Army|undefined,fromCity:string|null,excludeCity:string|null,money:number,out:SettlementReceipt){
 const king=members[0]?.kingId;if(!king||members.some(g=>g.kingId!==king)||members.length>5)return false;
 const p=retreatPlan(w,s,king,fromArmy,fromCity,excludeCity);if(!p)return false;
 const serial=w.strategy.nextSerial;if(!int(serial,1,Number.MAX_SAFE_INTEGER-1))throw Error('军团编号耗尽');w.strategy.nextSerial++;
 const a:Army={id:w.worldId+'/army/'+serial,serial,kingId:king,originCityId:fromArmy?.originCityId??fromCity!,destinationCityId:p.destinationCityId,memberIds:members.map(g=>g.id),commanderId:members[0].id,money,plan:p.plan,leg:0,progress:p.progress,state:'marching',reason:null,retreat:true};
 for(const g of members){detach(w,g);g.armyId=a.id;out.retreated.push(g.id)}
 w.strategy.armies.push(a);return true;
}
function removeEmpty(w:CampaignWorld,a:Army,beneficiary:string|null,out:SettlementReceipt,target?:{money:number}){
 if(a.memberIds.length)return;
 if(a.money){addFunds(w,beneficiary??a.kingId,a.money,target);if(beneficiary&&beneficiary!==a.kingId)out.fundsMoved+=a.money;a.money=0}
 w.strategy.armies=w.strategy.armies.filter(x=>x.id!==a.id);
}
function routeOfficer(w:CampaignWorld,s:ScenarioSource,g:CampaignGeneral,e:Encounter,out:SettlementReceipt,beneficiary:string|null,excludeCity:string|null){
 const a=w.strategy.armies.find(a=>a.id===g.armyId),c=g.cityId;
 const money=a?.memberIds.length===1?a.money:0;
 if(makeRetreat(w,s,[g],a,c,excludeCity,money,out)){if(a&&money)a.money=0}
 else if(beneficiary)capture(w,g,beneficiary,e,out);
 else releaseWild(w,g,c??(a?w.worldId+'/'+a.plan.cityIds[a.leg+1]:null));
 if(a)removeEmpty(w,a,beneficiary,out);
}
function routeArmy(w:CampaignWorld,s:ScenarioSource,a:Army,e:Encounter,out:SettlementReceipt,beneficiary:string|null,excludeCity:string|null){
 const members=a.memberIds.map(id=>general(w,id)),money=a.money;
 if(members.length&&makeRetreat(w,s,members,a,null,excludeCity,money,out)){a.money=0;removeEmpty(w,a,null,out);return}
 for(const g of members)if(beneficiary)capture(w,g,beneficiary,e,out);else releaseWild(w,g,w.worldId+'/'+a.plan.cityIds[a.leg+1]);
 removeEmpty(w,a,beneficiary,out);
}
function finalize(w:CampaignWorld,s:ScenarioSource,e:Encounter,out:SettlementReceipt,winner:Side|null){
 const a=w.strategy.armies.find(a=>a.id===e.attackerId),d=e.kind==='army'?w.strategy.armies.find(a=>a.id===e.targetId):undefined;
 const target=e.kind==='city'?city(w,e.targetId):null;
 const atkKing=a?.kingId??out.kingIds[0],defKing=d?.kingId??target?.ownerId??out.kingIds[1];
 w.strategy.encounters=w.strategy.encounters.filter(x=>x.id!==e.id);
 out.winner=winner;
 if(winner===null){
  if(a)routeArmy(w,s,a,e,out,null,target?.id??null);
  if(d)routeArmy(w,s,d,e,out,null,null);
  out.resolution='disengaged';return;
 }
 if(e.kind==='city'&&target){
  out.cityId=target.id;
  if(winner===0){
   if(!a||!atkKing||!defKing)throw Error('胜方军团缺失');
   for(const g of residents(w,target.id))if(g.kingId===defKing){
    if(ruler(w,s,g)&&makeRetreat(w,s,[g],undefined,target.id,target.id,0,out))continue;
    capture(w,g,atkKing,e,out);
   }
   target.ownerId=atkKing;
   const civ=civicCity(w,target.id);if(civ){civ.governorId=null;civ.advisorId=null;civ.autonomy=0}
   w.civic.pending=w.civic.pending.filter(p=>p.cityId!==target.id||p.kingId===atkKing);
   if(residents(w,target.id).length+a.memberIds.length>cityCapacity(target.population))throw Error('占城驻将容量冲突');
   addFunds(w,atkKing,a.money,target);out.fundsMoved+=a.money;a.money=0;
   for(const gid of [...a.memberIds]){const g=general(w,gid);detach(w,g);g.cityId=target.id}
   removeEmpty(w,a,null,out);
   // Other same-king armies waiting at this now-friendly city may resume their real arrival path.
   for(const conflict of [...w.strategy.encounters])if(conflict.kind==='city'&&conflict.targetId===target.id){
    const army=w.strategy.armies.find(x=>x.id===conflict.attackerId);
    if(army?.kingId===atkKing){army.state='marching';army.reason=null;w.strategy.encounters=w.strategy.encounters.filter(x=>x.id!==conflict.id)}
   }
   out.resolution='city-captured';
  }else{
   if(a)routeArmy(w,s,a,e,out,defKing??null,target.id);
   out.resolution='city-held';
  }
 }else{
  const win=winner===0?a:d,lose=winner===0?d:a;
  if(lose)routeArmy(w,s,lose,e,out,win?.kingId??(winner===0?atkKing:defKing)??null,null);
  if(win){win.state='marching';win.reason=null}
  out.resolution='road-cleared';
 }
}
function validateRelations(w:CampaignWorld,catalog:ContentCatalog){
 return w.generals.every(g=>{
  if(g.runtime&&!validRuntime(g.runtime,catalog))return false;
  if(g.kingId===null)return g.armyId===null;
  if(g.status!=='登'||g.admission!=='source-initial'||!g.runtime||!w.kings.some(k=>k.id===g.kingId))return false;
  if(g.armyId!==null)return g.cityId===null&&w.strategy.armies.some(a=>a.id===g.armyId&&a.kingId===g.kingId&&a.memberIds.includes(g.id));
  return !!g.cityId&&w.cities.some(c=>c.id===g.cityId&&c.ownerId===g.kingId);
 });
}
const gold=(w:CampaignWorld)=>w.cities.reduce((n,c)=>n+c.money,0)+w.strategy.armies.reduce((n,a)=>n+a.money,0)+w.settlement.factions.reduce((n,f)=>n+f.treasury,0);
function finish(w:CampaignWorld,s:ScenarioSource,catalog:ContentCatalog,out:SettlementReceipt,previousGold:number){
 if(gold(w)!==previousGold)throw Error('战后资金账本不平衡，未提交');
 w.battle=null;w.revision++;
 w.settlement.totalRounds+=Number(out.battleId!==null);w.settlement.totalEncounters+=Number(out.resolution!=='continue');
 w.settlement.receipts.push(out);if(w.settlement.receipts.length>128)w.settlement.receipts.shift();
 log(w,'战后结算：'+out.resolution+' · 武将 '+out.round.length+' · 俘虏 '+out.captured.length+' · 撤退 '+out.retreated.length);
 const n=repairCivicRoles(reconcileChronicle(w,s));
 if(gold(n)!==previousGold||chronicleReady(n)&&!validateChronicle(n,s)||!validateStrategy(n,s)||!validateCivic(n,s,catalog)||!validateSettlement(n,s)||!validateRelations(n,catalog))throw Error('战后事务引用核验失败，未提交');
 return n;
}
export function settleBattle(w:CampaignWorld,s:ScenarioSource,catalog:ContentCatalog,c:Envelope&{battleId:string}):CampaignWorld{
 guard(w,s,c);const b=w.battle;
 if(!b?.result||b.id!==c.battleId||w.settlement?.receipts.some(r=>r.battleId===b.id)||!validateBattle(w,s,catalog))throw Error('战果不存在、已结算或无效');
 const n=copy(w,s),e=n.strategy.encounters.find(e=>e.id===b.encounterId);if(!e)throw Error('战后遭遇已失效');
 const r=inspectEncounter(n,e.id,true),out=receipt(n,e,b,b.result.winner),previousGold=gold(n);
 applyRound(n,b,r,out);
 const win=b.result.winner;
 if(win===null)finalize(n,s,e,out,null);
 else {
  const losing=other(win),g=general(n,b.sides[losing].generalId),beneficiary=b.sides[win].kingId,m=battleSettlementModifiers(b,losing),a=n.strategy.armies.find(a=>a.id===g.armyId);
  if(m.persuasionAccepted)capture(n,g,beneficiary,e,out,true);
  else if(b.result.reason==='withdrawal'||m.escaped||ruler(n,s,g))routeOfficer(n,s,g,e,out,beneficiary,e.kind==='city'?e.targetId:null);
  else capture(n,g,beneficiary,e,out);
  if(a)removeEmpty(n,a,beneficiary,out);
  const attackers=n.strategy.armies.find(a=>a.id===e.attackerId)?.memberIds.map(id=>general(n,id)).filter(ready)??[];
  const defenders=e.kind==='city'?residents(n,e.targetId).filter(ready):n.strategy.armies.find(a=>a.id===e.targetId)?.memberIds.map(id=>general(n,id)).filter(ready)??[];
  if(!attackers.length||!defenders.length)finalize(n,s,e,out,attackers.length?0:defenders.length?1:null);
 }
 return finish(n,s,catalog,out,previousGold);
}
export function resolveUncontested(w:CampaignWorld,s:ScenarioSource,catalog:ContentCatalog,c:Envelope&{encounterId:string},npc=false){
 guard(w,s,c);if(w.battle)throw Error('当前战斗未结算');
 const r=inspectEncounter(w,c.encounterId,npc);
 if(!npc&&r.encounter.state!=='preparation')throw Error('请先战前准备');
 const left=r.attackers.some(ready),right=r.defenders.some(ready);
 if(left&&right)throw Error('双方仍有可出战武将');
 const n=copy(w,s),e=n.strategy.encounters.find(e=>e.id===c.encounterId)!,win=left?0:right?1:null,out=receipt(n,e,null,win);
 const previousGold=gold(n);finalize(n,s,e,out,win);return finish(n,s,catalog,out,previousGold);
}
function recruitOrRelease(w:CampaignWorld,s:ScenarioSource,p:Prisoner,cityId:string,kind:'recruit'|'release'){
 const c=city(w,cityId),g=general(w,p.generalId),r=g.runtime!;
 if(c.ownerId!==p.captorKingId||sourceCity(w,s,c.id)?.flags!==4||g.status!=='俘')throw Error('俘虏与城池不匹配');
 if(kind==='recruit'){
  if(residents(w,c.id).length>=cityCapacity(c.population))throw Error('城市驻将已满');
  // Successful tactical persuasion is guaranteed once placed; other captives
  // require a bounded allegiance threshold, with explicit gold for amnesty.
  const o=progress(w,g);if(!p.accepted&&o.loyalty>80&&w.cities.some(x=>x.ownerId===p.formerKingId))throw Error('该俘虏忠诚过高，暂不接受登用');
  if(!p.accepted&&c.money<200)throw Error('登用需要200金');
  if(!p.accepted)c.money-=200;
  g.status='登';g.kingId=p.captorKingId;g.cityId=c.id;r.hp=Math.max(1,r.hp);o.loyalty=clamp(Math.max(50,o.loyalty),0,100);
  r.firstTroops??=0;r.secondTroops??=0;
 }else {g.status='野';g.kingId=null;g.cityId=c.id;r.hp=Math.max(1,r.hp)}
 w.settlement.prisoners=w.settlement.prisoners.filter(x=>x.generalId!==p.generalId);
 log(w,kind==='recruit'?'俘虏登用完成':'俘虏已释放');
}
export function prisonerCommand(w:CampaignWorld,s:ScenarioSource,catalog:ContentCatalog,c:Envelope&{kind:'recruit'|'release'|'claim-treasury';cityId:string;generalId?:string;amount?:number}){
 guard(w,s,c);if(w.battle)throw Error('战斗期间不能处理俘虏');
 const n=copy(w,s),dst=city(n,c.cityId);
 if(dst.ownerId!==n.playerKingId||sourceCity(n,s,dst.id)?.flags!==4)throw Error('必须选择本势力经济城');
 if(c.kind==='claim-treasury'){const f=faction(n,n.playerKingId);if(!int(c.amount,1,Math.min(f.treasury,MAX_MONEY-dst.money)))throw Error('储备金或城池容量不足');f.treasury-=c.amount;dst.money+=c.amount}
 else if(c.kind==='recruit'||c.kind==='release'){
  const p=n.settlement.prisoners.find(p=>p.generalId===c.generalId&&p.captorKingId===n.playerKingId);if(!p)throw Error('俘虏不存在或不归本势力');
  recruitOrRelease(n,s,p,dst.id,c.kind);
 }else throw Error('无效俘虏操作');
 n.revision++;const result=repairCivicRoles(reconcileChronicle(n,s));
 if(!validateStrategy(result,s)||!validateCivic(result,s,catalog)||!validateSettlement(result,s)||!validateRelations(result,catalog))throw Error('俘虏事务未通过校验');
 return result;
}
// One real tactical round per scheduler invocation, using the same combat and settlement engine.
export function resolveNpcEncounter(w:CampaignWorld,s:ScenarioSource,catalog:ContentCatalog):CampaignWorld{
 if(campaignEnded(w)||w.battle||w.civic.yearDue)return w;
 const e=w.strategy.encounters.find(e=>!playerEncounter(w,e.id));if(!e)return w;
 const env=(x:CampaignWorld)=>({worldId:x.worldId,expectedRevision:x.revision,issuerKingId:x.playerKingId});
 const r=inspectEncounter(w,e.id,true);
 if(!r.attackers.some(ready)||!r.defenders.some(ready))return resolveUncontested(w,s,catalog,{...env(w),encounterId:e.id},true);
 let n=startNpcBattle(w,s,e.id,catalog);
 // Both AIs begin with charge orders. Run actual combat ticks, then commit once.
 for(let i=0;i<10&&!n.battle!.result;i++)n=advanceBattle(n,{...env(n),battleId:n.battle!.id,steps:120},true);
 if(!n.battle?.result)throw Error('NPC战斗未在限定时钟内结束');
 n=settleBattle(n,s,catalog,{...env(n),battleId:n.battle.id});if(campaignEnded(n))return n;
 // NPC captors may recruit accepted/low loyalty prisoners when a city has room.
 const npc=n.settlement.prisoners.find(p=>p.captorKingId!==n.playerKingId&&(p.accepted||progress(n,general(n,p.generalId)).loyalty<=50));
 if(npc){const c=n.cities.find(c=>c.ownerId===npc.captorKingId&&sourceCity(n,s,c.id)?.flags===4&&residents(n,c.id).length<cityCapacity(c.population)&&(npc.accepted||c.money>=200));if(c){recruitOrRelease(n,s,npc,c.id,'recruit');n=repairCivicRoles(n);if(!validateSettlement(n,s)||!validateCivic(n,s,catalog)||!validateRelations(n,catalog))throw Error('NPC登用事务未通过校验')}}
 return n;
}
export function validateSettlement(w:CampaignWorld,s:ScenarioSource){
 try{
  const st=w.settlement;
  if(!st||st.rules!==SETTLEMENT_RULES||!Array.isArray(st.officers)||!Array.isArray(st.factions)||!Array.isArray(st.prisoners)||!Array.isArray(st.receipts)||st.receipts.length>128||!int(st.totalRounds)||!int(st.totalEncounters)||st.totalRounds<st.receipts.filter(r=>r.battleId!==null).length||st.totalEncounters<st.receipts.filter(r=>r.resolution!=='continue').length)return false;
  const officers=new Set(w.generals.filter(g=>g.runtime).map(g=>g.id)),kings=new Set(w.kings.map(k=>k.id)),cities=new Set(w.cities.map(c=>c.id));
  if(st.officers.length!==officers.size||new Set(st.officers.map(x=>x.generalId)).size!==officers.size||st.officers.some(x=>!officers.has(x.generalId)||![x.morale,x.loyalty,x.fatigue].every(v=>int(v,0,100))||![x.wins,x.losses,x.draws].every(v=>int(v))))return false;
  if(st.factions.length!==kings.size||new Set(st.factions.map(x=>x.kingId)).size!==kings.size||st.factions.some(x=>!kings.has(x.kingId)||!int(x.experience)||!int(x.treasury)))return false;
  const prisoners=new Set<string>();
  for(const p of st.prisoners){
   const g=w.generals.find(x=>x.id===p.generalId);
   if(!g||!g.runtime||g.status!=='俘'||g.kingId!==null||g.cityId!==null||g.armyId!==null||prisoners.has(g.id)||!kings.has(p.formerKingId)||!kings.has(p.captorKingId)||p.formerKingId===p.captorKingId||typeof p.accepted!=='boolean'||!int(p.capturedTick,0,w.strategy.tick)||typeof p.encounterId!=='string'||!p.encounterId.startsWith(w.worldId+'/encounter/'))return false;
   prisoners.add(g.id);
  }
  if(w.generals.some(g=>(g.status==='俘')!==prisoners.has(g.id)))return false;
  const receipts=new Set<string>(),battles=new Set<string>();let revision=-1;
  for(const r of st.receipts){
   if(!r||typeof r.id!=='string'||!r.id.startsWith(w.worldId+'/')||receipts.has(r.id)||!int(r.revision,revision+1,w.revision)||!int(r.tick,0,w.strategy.tick)||typeof r.encounterId!=='string'||!r.encounterId.startsWith(w.worldId+'/encounter/')||!['general-defeat','withdrawal','time-limit','uncontested'].includes(r.reason)||!Array.isArray(r.kingIds)||r.kingIds.length!==2||r.kingIds[0]===r.kingIds[1]||r.kingIds.some(id=>!kings.has(id))||!(r.winner===null||r.winner===0||r.winner===1)||!['continue','city-captured','city-held','road-cleared','disengaged'].includes(r.resolution)||!int(r.fundsMoved)||!int(r.experienceAwarded)||r.cityId!==null&&!cities.has(r.cityId))return false;
   if(r.battleId!==null){if(r.id!==r.battleId||battles.has(r.battleId)||r.battleId===w.battle?.id||r.reason==='uncontested'||r.round.length!==2)return false;battles.add(r.battleId)}
   else if(r.reason!=='uncontested'||r.round.length!==0||r.id!==w.worldId+'/resolve/'+r.revision)return false;
   if(!Array.isArray(r.round)||new Set(r.round.map(g=>g.generalId)).size!==r.round.length||r.round.some(g=>!officers.has(g.generalId)||!r.kingIds.includes(g.kingId)||![g.hp,g.mp].every(v=>int(v,0,32767))||![g.first,g.second].every(v=>int(v,0,100))||!int(g.experience)||!int(g.levelBefore,1,99)||!int(g.levelAfter,g.levelBefore,99)))return false;
   if(!Array.isArray(r.captured)||!Array.isArray(r.retreated)||new Set(r.captured).size!==r.captured.length||new Set(r.retreated).size!==r.retreated.length||[...r.captured,...r.retreated].some(id=>!officers.has(id)))return false;
   receipts.add(r.id);revision=r.revision;
  }
  return true;
 }catch{return false}
}
