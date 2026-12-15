import {requireRunning,reconcileChronicle} from './chronicle.ts';
import {repairCivicRoles,civicCity} from './civic.ts';
import type {CampaignWorld,ScenarioSource,RouteSource} from './campaign.ts';
import {single} from '../data/source.ts';

// Engineering movement scheduler; source PATH.length is a route weight, not elapsed time.
// Original candidate A32 path relaxation and A55 population capacity.
export const STRATEGY_RULES='m2-path-a32-capacity-a55-engineering-tick-v1';
export const MOVE_UNITS=4000; // 4 map pixels per logical tick, thousandths of a pixel
export type RoutePlan={cityIds:string[];routeIds:string[];weight:number};
export type Army={id:string;serial:number;kingId:string;originCityId:string;destinationCityId:string;memberIds:string[];commanderId:string;money:number;plan:RoutePlan;leg:number;progress:number;state:'marching'|'waiting-capacity'|'contact'|'blocked';reason:string|null;retreat?:boolean};
export type Encounter={id:string;kind:'city'|'army';attackerId:string;targetId:string;state:'pending'|'preparation'};
export type StrategyState={rules:string;tick:number;nextSerial:number;armies:Army[];encounters:Encounter[]};
export const emptyStrategy=():StrategyState=>({rules:STRATEGY_RULES,tick:0,nextSerial:1,armies:[],encounters:[]});
const int=(v:unknown,min=0,max=Number.MAX_SAFE_INTEGER)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const id=(w:CampaignWorld,source:string)=>w.worldId+'/'+source;
const sourceCity=(w:CampaignWorld,s:ScenarioSource,city:string)=>s.cities.find(c=>id(w,c.id)===city);
const runtimeCity=(w:CampaignWorld,city:string)=>w.cities.find(c=>c.id===city);
const routeBy=(s:ScenarioSource,route:string)=>s.routes.find(r=>r.id===route);
export function cityCapacity(population:number):number{
  if(!int(population,0,2147483647))throw Error('population outside capacity domain');
  return population<=30000?5:Math.min(15,Math.max(5,Math.trunc((population-30000)/70000)+6));
}
// Scenario sources loaded from pinned input are deeply frozen for graph fields.
// Cache only immutable graph identity; return independent mutable command DTOs.
// Mutable test/filtered graphs deliberately bypass this cache.
const routeCaches=new WeakMap<ScenarioSource,Map<string,RoutePlan|null>>();
const copyPlan=(p:RoutePlan|null):RoutePlan|null=>p?{cityIds:[...p.cityIds],routeIds:[...p.routeIds],weight:p.weight}:null;
export function planRoute(s:ScenarioSource,from:string,to:string):RoutePlan|null{
  if(from===to||s.cities.length>64)return null;
  let cache=routeCaches.get(s);
  if(!cache){
    if(!Object.isFrozen(s)||!Object.isFrozen(s.cities)||!Object.isFrozen(s.routes)||!s.cities.every(Object.isFrozen)||!s.routes.every(Object.isFrozen))return computeRoute(s,from,to);
    cache=new Map();routeCaches.set(s,cache);
  }
  // Do not retain arbitrarily many unknown IDs submitted by callers.
  if(!s.cities.some(c=>c.id===from)||!s.cities.some(c=>c.id===to))return null;
  const key=JSON.stringify([from,to]);
  if(!cache.has(key))cache.set(key,computeRoute(s,from,to));
  return copyPlan(cache.get(key)!);
}
function computeRoute(s:ScenarioSource,from:string,to:string):RoutePlan|null{
  if(from===to||s.cities.length>64)return null;
  const cities=[...s.cities].sort((a,b)=>a.id.localeCompare(b.id));
  const adjacency=new Map(cities.map(c=>[c.id,[] as RouteSource[]]));
  if(!adjacency.has(from)||!adjacency.has(to)||adjacency.size!==cities.length)return null;
  for(const r of [...s.routes].sort((a,b)=>a.id.localeCompare(b.id))){
    if(!adjacency.has(r.from)||!adjacency.has(r.to)||r.from===r.to||!int(r.length,0,65535))return null;
    adjacency.get(r.from)!.push(r);adjacency.get(r.to)!.push(r);
  }
  if([...adjacency.values()].some(a=>a.length>9))return null;
  const cost=new Map(cities.map(c=>[c.id,65536]));cost.set(from,0);
  const pred=new Map<string,{city:string;route:string}>(),active=new Set([from]);
  let best=65536;
  for(let n=0;n<=4096;n++){
    let processed=0;
    for(const c of cities){
      const base=cost.get(c.id)!;if(!active.has(c.id)||base>=best)continue;
      processed++;
      for(const r of adjacency.get(c.id)!){
        const other=r.from===c.id?r.to:r.from,proposal=base+r.length;
        if(proposal<cost.get(other)!&&proposal<best){cost.set(other,proposal);pred.set(other,{city:c.id,route:r.id});active.add(other)}
      }
      active.delete(c.id);
    }
    best=cost.get(to)!;
    if(!processed)break;if(n===4096)return null;
  }
  if(best>=65536)return null;
  const cityIds=[to],routeIds:string[]=[];let cursor=to;
  while(cursor!==from){const p=pred.get(cursor);if(!p||cityIds.length>=cities.length)return null;routeIds.push(p.route);cityIds.push(p.city);cursor=p.city}
  return {cityIds:cityIds.reverse(),routeIds:routeIds.reverse(),weight:best};
}
function orientedPoints(s:ScenarioSource,plan:RoutePlan,leg:number):readonly (readonly [number,number])[]{
  const r=routeBy(s,plan.routeIds[leg]),from=s.cities.find(c=>c.id===plan.cityIds[leg]),to=s.cities.find(c=>c.id===plan.cityIds[leg+1]);
  if(!r||!from||!to||!((r.from===from.id&&r.to===to.id)||(r.to===from.id&&r.from===to.id)))throw Error('invalid route leg');
  // Keep all original waypoints and exact direction, connect the city centers.
  const pts=r.from===from.id?r.points:[...r.points].reverse();
  return [[from.x,from.y],...pts,[to.x,to.y]];
}
const segment=(a:readonly number[],b:readonly number[])=>Math.round(Math.hypot(b[0]-a[0],b[1]-a[1])*1000);
export function legDistance(s:ScenarioSource,plan:RoutePlan,leg:number):number{
  const pts=orientedPoints(s,plan,leg);return pts.slice(1).reduce((sum,p,i)=>sum+segment(pts[i],p),0);
}
export function armyPosition(s:ScenarioSource,a:Army):readonly [number,number]{
  const pts=orientedPoints(s,a.plan,a.leg);let d=a.progress;
  for(let i=1;i<pts.length;i++){const len=segment(pts[i-1],pts[i]);if(!len)continue;
    if(d<=len){const t=d/len;return [pts[i-1][0]+(pts[i][0]-pts[i-1][0])*t,pts[i-1][1]+(pts[i][1]-pts[i-1][1])*t]}d-=len;
  }
  return pts[pts.length-1];
}
const resident=(w:CampaignWorld,c:string)=>w.generals.filter(g=>g.cityId===c&&g.armyId===null&&g.status==='登'&&g.admission==='source-initial'&&g.kingId!==null&&g.runtime!==null);
export function orderedRoster(w:CampaignWorld,s:ScenarioSource,city:string){
  const source=sourceCity(w,s,city),major=source?single(source.record,'MAJOR'):undefined;
  const governor=civicCity(w,city)?.governorId;
  const name=(key:string)=>s.generals.find(g=>g.id===key)?.name??'';
  // Stable remake ordering: mayor first, then source record order (native CP950 sort deferred).
  return resident(w,city).sort((a,b)=>Number(governor?b.id===governor:name(b.sourceId)===major)-Number(governor?a.id===governor:name(a.sourceId)===major)||s.generals.findIndex(g=>g.id===a.sourceId)-s.generals.findIndex(g=>g.id===b.sourceId));
}
type Envelope={worldId:string;expectedRevision:number;issuerKingId:string};
export type DispatchCommand=Envelope&{fromCityId:string;destinationCityId:string;memberIds:readonly string[];money:number};
const guard=(w:CampaignWorld,c:Envelope)=>{
  requireRunning(w);if(w.battle)throw Error('战斗期间战略命令锁定');
  if(c.worldId!==w.worldId||c.expectedRevision!==w.revision||!w.kings.some(k=>k.id===c.issuerKingId))throw Error('stale or unauthorized command');
  if(w.revision>=Number.MAX_SAFE_INTEGER)throw Error('revision exhausted');
};
function commit(w:CampaignWorld,next:CampaignWorld):CampaignWorld{return repairCivicRoles({...next,revision:w.revision+1})}
export function dispatchArmy(w:CampaignWorld,s:ScenarioSource,c:DispatchCommand):CampaignWorld{
  guard(w,c);if(w.scenarioId!==s.id)throw Error('scenario mismatch');if(w.civic?.yearDue)throw Error('请先年度结算');
  const from=runtimeCity(w,c.fromCityId),fromSrc=sourceCity(w,s,c.fromCityId),dest=sourceCity(w,s,c.destinationCityId);
  if(!from||!fromSrc||fromSrc.flags!==4||from.ownerId!==c.issuerKingId||!dest||dest.flags!==4)throw Error('invalid origin or target city');
  if(c.memberIds.length<1||c.memberIds.length>5||new Set(c.memberIds).size!==c.memberIds.length||!int(c.money,0,Math.min(from.money,2147483647)))throw Error('invalid expedition members or money');
  const selected=new Set(c.memberIds),members=orderedRoster(w,s,from.id).filter(g=>selected.has(g.id)&&g.kingId===c.issuerKingId&&!!g.runtime&&g.runtime.hp>0&&g.runtime.firstTroops!==null&&g.runtime?.secondTroops!==null);
  if(members.length!==selected.size)throw Error('member unavailable');
  const plan=planRoute(s,fromSrc.id,dest.id);if(!plan)throw Error('destination unreachable');
  const serial=w.strategy.nextSerial;if(!int(serial,1,Number.MAX_SAFE_INTEGER-1))throw Error('army serial exhausted');
  const army:Army={id:w.worldId+'/army/'+serial,serial,kingId:c.issuerKingId,originCityId:from.id,destinationCityId:c.destinationCityId,memberIds:members.map(g=>g.id),commanderId:members[0].id,money:c.money,plan,leg:0,progress:0,state:'marching',reason:null};
  return commit(w,{...w,cities:w.cities.map(x=>x.id===from.id?{...x,money:x.money-c.money}:x),generals:w.generals.map(g=>selected.has(g.id)?{...g,cityId:null,armyId:army.id}:g),strategy:{...w.strategy,nextSerial:serial+1,armies:[...w.strategy.armies,army]}});
}
function stage(w:CampaignWorld,a:Army,kind:Encounter['kind'],targetId:string){
  if(w.strategy.encounters.some(e=>e.attackerId===a.id||e.kind==='army'&&e.targetId===a.id||kind==='army'&&(e.attackerId===targetId||e.kind==='army'&&e.targetId===targetId)))throw Error('duplicate encounter');
  if(w.strategy.encounters.length>=16)return;
  a.state='contact';a.reason=kind==='city'?'hostile-city':'hostile-army';
  if(kind==='army'){const b=w.strategy.armies.find(x=>x.id===targetId)!;b.state='contact';b.reason='hostile-army'}
  w.strategy.encounters.push({id:w.worldId+'/encounter/'+a.serial+'/'+w.strategy.tick,kind,attackerId:a.id,targetId,state:'pending'});
}
function arrive(w:CampaignWorld,s:ScenarioSource,a:Army){
  const destId=id(w,a.plan.cityIds[a.leg+1]),c=runtimeCity(w,destId)!,src=sourceCity(w,s,destId)!;
  if(src.flags===4&&c.ownerId!==null&&c.ownerId!==a.kingId){stage(w,a,'city',c.id);return}
  if(a.leg<a.plan.routeIds.length-1){a.leg++;a.progress=0;a.state='marching';a.reason=null;return}
  if(src.flags!==4||c.ownerId===null&&src.ownerId===null&&src.ownerName!==''){a.state='blocked';a.reason='unresolved-city-owner';return}
  if(resident(w,c.id).length+a.memberIds.length>cityCapacity(c.population)){a.state='waiting-capacity';a.reason='city-full';return}
  if(!int(c.money+a.money,0,2147483647)){a.state='blocked';a.reason='money-overflow';return}
  c.ownerId=a.kingId;c.money+=a.money;
  for(const g of w.generals)if(g.armyId===a.id){g.armyId=null;g.cityId=c.id}
  w.strategy.armies=w.strategy.armies.filter(x=>x.id!==a.id);
}
function roadContact(s:ScenarioSource,a:Army,b:Army,oldA:Army,oldB:Army):boolean{
  if(a.retreat||b.retreat||a.kingId===b.kingId||a.plan.routeIds[a.leg]!==b.plan.routeIds[b.leg])return false;
  const canonical=(x:Army)=>routeBy(s,x.plan.routeIds[x.leg])!.from===x.plan.cityIds[x.leg]?x.progress:legDistance(s,x.plan,x.leg)-x.progress;
  const previous=canonical(oldA)-canonical(oldB),now=canonical(a)-canonical(b);
  return Math.abs(now)<=2000||previous*now<0;
}
export function advanceStrategy(w:CampaignWorld,s:ScenarioSource,steps=1):CampaignWorld{
  requireRunning(w);if(w.battle)throw Error('战斗期间战略时间锁定');
  if(w.scenarioId!==s.id)throw Error('scenario mismatch');
  if(!int(steps,1,120)||w.revision>=Number.MAX_SAFE_INTEGER||!int(w.strategy.tick,0,Number.MAX_SAFE_INTEGER-steps))throw Error('invalid tick batch');
  return advanceStrategyDraft(structuredClone(w),s,steps);
}
// Internal transaction hot path. The caller exclusively owns this detached
// draft; no externally visible prior world may be passed here. Keep the exact
// existing tick order, encounter break, revision and chronicle reconciliation.
export function advanceStrategyDraft(next:CampaignWorld,s:ScenarioSource,steps=1):CampaignWorld{
  requireRunning(next);if(next.battle)throw Error('战斗期间战略时间锁定');
  if(next.scenarioId!==s.id)throw Error('scenario mismatch');
  if(!int(steps,1,120)||next.revision>=Number.MAX_SAFE_INTEGER||!int(next.strategy.tick,0,Number.MAX_SAFE_INTEGER-steps))throw Error('invalid tick batch');
  const initialEncounters=next.strategy.encounters.length,initialArmies=next.strategy.armies.length;
  const owners=next.cities.map(c=>c.ownerId);
  for(let n=0;n<steps;n++){
    next.strategy.tick++;
    const old=new Map(next.strategy.armies.map(a=>[a.id,structuredClone(a)]));
    for(const a of next.strategy.armies)if(a.state==='marching')a.progress=Math.min(legDistance(s,a.plan,a.leg),a.progress+MOVE_UNITS);
    // Domain collision approximation: opposite factions crossing the same original PATH.
    const active=next.strategy.armies.filter(a=>a.state==='marching');
    for(let i=0;i<active.length;i++)for(let j=i+1;j<active.length;j++){
      const a=active[i],b=active[j];if(a.state==='marching'&&b.state==='marching'&&roadContact(s,a,b,old.get(a.id)!,old.get(b.id)!))stage(next,a,'army',b.id);
    }
    for(const a of [...next.strategy.armies])if((a.state==='marching'&&a.progress===legDistance(s,a.plan,a.leg))||a.state==='waiting-capacity')arrive(next,s,a);
    // Pause the batch at new contact; UI decides whether to resume other armies.
    if(next.strategy.encounters.length>initialEncounters)break;
  }
  const changed=next.strategy.armies.length!==initialArmies||next.cities.some((c,i)=>c.ownerId!==owners[i]);
  const committed=commit(next,next);return changed?repairCivicRoles(reconcileChronicle(committed,s)):committed;
}
export function inspectEncounter(w:CampaignWorld,encounterId:string,allowNpc=false){
  const e=w.strategy.encounters.find(x=>x.id===encounterId);if(!e)throw Error('stale encounter');
  const a=w.strategy.armies.find(x=>x.id===e.attackerId);
  const target=e.kind==='city'?runtimeCity(w,e.targetId):w.strategy.armies.find(x=>x.id===e.targetId);
  if(!a||a.state!=='contact'||!target)throw Error('stale encounter references');
  const enemy='ownerId' in target?target.ownerId:target.kingId;
  if(enemy===null||enemy===a.kingId||(!allowNpc&&a.kingId!==w.playerKingId&&enemy!==w.playerKingId))throw Error('not a current player encounter');
  const attackers=a.memberIds.map(key=>w.generals.find(g=>g.id===key)!);
  const defenders=e.kind==='city'?resident(w,e.targetId):('memberIds' in target?target.memberIds.map(key=>w.generals.find(g=>g.id===key)!):[]);
  return {encounter:e,attacker:a,target,attackers,defenders};
}
export function prepareEncounter(w:CampaignWorld,c:Envelope&{encounterId:string}):CampaignWorld{
  guard(w,c);if(c.issuerKingId!==w.playerKingId)throw Error('player encounter only');const v=inspectEncounter(w,c.encounterId);
  if(v.encounter.state==='preparation')return w;
  return commit(w,{...w,strategy:{...w.strategy,encounters:w.strategy.encounters.map(e=>e.id===c.encounterId?{...e,state:'preparation'}:e)}});
}
export function redirectArmy(w:CampaignWorld,s:ScenarioSource,c:Envelope&{armyId:string;destinationCityId:string}):CampaignWorld{
  guard(w,c);if(w.scenarioId!==s.id)throw Error('scenario mismatch');const a=w.strategy.armies.find(x=>x.id===c.armyId),dest=sourceCity(w,s,c.destinationCityId);
  if(!a||a.kingId!==c.issuerKingId||!dest||dest.flags!==4||a.state==='marching'||a.progress!==legDistance(s,a.plan,a.leg))throw Error('redirect requires army at a city');
  const conflict=w.strategy.encounters.find(e=>e.attackerId===a.id||e.kind==='army'&&e.targetId===a.id);
  if(conflict?.kind==='army')throw Error('road encounter held until battle resolution');
  if(conflict&&runtimeCity(w,c.destinationCityId)?.ownerId!==a.kingId)throw Error('retreat target must be friendly');
  const from=a.plan.cityIds[a.leg+1],plan=planRoute(s,from,dest.id);if(!plan)throw Error('redirect unreachable');
  return commit(w,{...w,strategy:{...w.strategy,armies:w.strategy.armies.map(x=>x.id===a.id?{...x,destinationCityId:c.destinationCityId,plan,leg:0,progress:0,state:'marching',reason:null,retreat:false}:x),encounters:w.strategy.encounters.filter(e=>e.id!==conflict?.id)}});
}
export function validateStrategy(w:CampaignWorld,s:ScenarioSource):boolean{
  try{
    const st=w.strategy;if(w.scenarioId!==s.id||!st||st.rules!==STRATEGY_RULES||!int(st.tick)||!int(st.nextSerial,1)||!Array.isArray(st.armies)||!Array.isArray(st.encounters)||st.encounters.length>16)return false;
    const armyIds=new Set<string>(),serials=new Set<number>(),members=new Set<string>();
    for(const a of st.armies){
      if(!a||!int(a.serial,1,st.nextSerial-1)||a.id!==w.worldId+'/army/'+a.serial||armyIds.has(a.id)||serials.has(a.serial)||!w.kings.some(k=>k.id===a.kingId)||!runtimeCity(w,a.originCityId)||!runtimeCity(w,a.destinationCityId)||sourceCity(w,s,a.originCityId)?.flags!==4||sourceCity(w,s,a.destinationCityId)?.flags!==4||!int(a.money,0,2147483647)||!Array.isArray(a.memberIds)||a.memberIds.length<1||a.memberIds.length>5||!a.memberIds.includes(a.commanderId))return false;
      armyIds.add(a.id);serials.add(a.serial);
      const p=a.plan;if(!p||!Array.isArray(p.cityIds)||!Array.isArray(p.routeIds)||p.cityIds.length!==p.routeIds.length+1||p.routeIds.length<1||p.cityIds.length>64||new Set(p.cityIds).size!==p.cityIds.length||id(w,p.cityIds.at(-1)!)!==a.destinationCityId||!int(a.leg,0,p.routeIds.length-1)||!int(p.weight,0,65535))return false;
      let cost=0;for(let i=0;i<p.routeIds.length;i++){orientedPoints(s,p,i);cost+=routeBy(s,p.routeIds[i])!.length}if(cost!==p.weight)return false;
      const distance=legDistance(s,p,a.leg);
      if(a.retreat!==undefined&&typeof a.retreat!=='boolean'||!int(a.progress,0,distance)||!['marching','waiting-capacity','contact','blocked'].includes(a.state))return false;
      if(a.state==='marching'?a.reason!==null:a.state==='waiting-capacity'?a.reason!=='city-full':a.state==='contact'?!['hostile-city','hostile-army'].includes(a.reason??''):!['unresolved-city-owner','money-overflow'].includes(a.reason??''))return false;
      if(['waiting-capacity','blocked'].includes(a.state)&&(a.progress!==distance||a.leg!==p.routeIds.length-1))return false;
      for(const key of a.memberIds){const g=w.generals.find(x=>x.id===key);if(members.has(key)||!g||g.armyId!==a.id||g.cityId!==null||g.kingId!==a.kingId||g.status!=='登'||g.admission!=='source-initial'||!g.runtime||g.runtime.firstTroops===null||g.runtime.secondTroops===null)return false;members.add(key)}
    }
    if(w.generals.some(g=>g.armyId!==null&&!members.has(g.id)))return false;
    const encounterIds=new Set<string>(),held=new Set<string>();
    for(const e of st.encounters){
      if(!e||typeof e.id!=='string'||!e.id.startsWith(w.worldId+'/encounter/')||encounterIds.has(e.id)||!['city','army'].includes(e.kind)||!['pending','preparation'].includes(e.state))return false;
      encounterIds.add(e.id);const a=st.armies.find(x=>x.id===e.attackerId);if(!a||a.state!=='contact'||held.has(a.id))return false;const eventTick=Number(e.id.split('/').at(-1));if(!int(eventTick,1,st.tick)||e.id!==w.worldId+'/encounter/'+a.serial+'/'+eventTick)return false;held.add(a.id);
      if(e.kind==='city'){const c=runtimeCity(w,e.targetId);if(!c||c.ownerId===null||c.ownerId===a.kingId||a.reason!=='hostile-city'||id(w,a.plan.cityIds[a.leg+1])!==c.id||a.progress!==legDistance(s,a.plan,a.leg))return false}
      else{const b=st.armies.find(x=>x.id===e.targetId);if(!b||b.kingId===a.kingId||b.state!=='contact'||b.reason!=='hostile-army'||a.reason!=='hostile-army'||held.has(b.id)||a.plan.routeIds[a.leg]!==b.plan.routeIds[b.leg])return false;held.add(b.id)}
    }
    return st.armies.every(a=>(a.state==='contact')===held.has(a.id));
  }catch{return false}
}
