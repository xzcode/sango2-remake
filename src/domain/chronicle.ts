import type {CampaignWorld,CampaignGeneral,ScenarioSource} from './campaign.ts';
import type {ContentCatalog} from './general.ts';
import {single} from '../data/source.ts';

export const CHRONICLE_RULES='m7-gdd57-64-current-leader-v1';
export type FactionStatus='active'|'exiled'|'eliminated'|'bandit';
export type FactionLife={kingId:string;leaderId:string|null;status:FactionStatus;successions:number;eliminatedTick:number|null};
export type ChronicleEvent={serial:number;year:number;tick:number;kind:'succession'|'exile'|'restoration'|'elimination'|'bandit-transfer'|'appearance'|'year'|'ending';kingId:string|null;generalId:string|null;cityId:string|null;detail:string;amount:number};
export type Ending={result:'victory'|'defeat';reason:'last-ordinary-faction'|'player-eliminated';winnerKingId:string|null;year:number;tick:number;revision:number};
export type YearSummary={year:number;tick:number;income:number;appearances:number;associated:number;activeFactions:number;playerCities:number;playerOfficers:number;totalRounds:number};
export type ChronicleState={rules:string;banditKingId:string|null;factions:FactionLife[];events:ChronicleEvent[];nextEvent:number;years:YearSummary[];ending:Ending|null;startYear:number;legacyBattle:boolean};
const int=(n:unknown,min=0,max=Number.MAX_SAFE_INTEGER):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=min&&n<=max;
export const blankChronicle=():ChronicleState=>({rules:CHRONICLE_RULES,banditKingId:null,factions:[],events:[],nextEvent:1,years:[],ending:null,startYear:0,legacyBattle:false});
export const chronicleReady=(w:CampaignWorld)=>!!w.chronicle?.factions.length;
export const campaignEnded=(w:CampaignWorld)=>!!w.chronicle?.ending;
export function requireRunning(w:CampaignWorld){if(campaignEnded(w))throw Error('战役已经终局，只能查看或保存战果')}
export const factionLife=(w:CampaignWorld,id:string)=>w.chronicle?.factions.find(f=>f.kingId===id);
const economic=(w:CampaignWorld,s:ScenarioSource,king:string)=>w.cities.filter(c=>c.ownerId===king&&s.cities.some(x=>x.id===c.sourceId&&x.flags===4));
const enrolled=(w:CampaignWorld,king:string)=>w.generals.filter(g=>g.kingId===king&&g.status==='登'&&g.admission==='source-initial'&&g.runtime!==null);
const validLeader=(w:CampaignWorld,king:string,id:string|null)=>id!==null&&enrolled(w,king).some(g=>g.id===id);
const namedLeader=(w:CampaignWorld,s:ScenarioSource,king:string)=>{
 const name=s.kings.find(k=>w.worldId+'/'+k.id===king)?.name;
 return enrolled(w,king).find(g=>s.generals.find(x=>x.id===g.sourceId)?.name===name);
};
export function currentLeader(w:CampaignWorld,s:ScenarioSource,king:string){
 const row=factionLife(w,king);
 if(row&&!w.chronicle.legacyBattle)return row.leaderId===null?undefined:w.generals.find(g=>g.id===row.leaderId&&g.kingId===king&&g.status==='登'&&g.runtime);
 return namedLeader(w,s,king);
}
export function isCurrentLeader(w:CampaignWorld,s:ScenarioSource,g:CampaignGeneral){
 return g.kingId!==null&&currentLeader(w,s,g.kingId)?.id===g.id;
}
function successor(w:CampaignWorld,king:string){
 return enrolled(w,king).sort((a,b)=>{
  const pa=w.settlement?.officers.find(p=>p.generalId===a.id),pb=w.settlement?.officers.find(p=>p.generalId===b.id);
  return Number(b.runtime!.hp>0)-Number(a.runtime!.hp>0)||(pb?.loyalty??70)-(pa?.loyalty??70)||b.runtime!.experience-a.runtime!.experience||a.id.localeCompare(b.id);
 })[0];
}
export function addChronicleEvent(w:CampaignWorld,event:Omit<ChronicleEvent,'serial'|'year'|'tick'>){
 if(!chronicleReady(w))return;
 const ch=w.chronicle;
 if(!int(ch.nextEvent,1,Number.MAX_SAFE_INTEGER-1))throw Error('战役事件序号耗尽');
 ch.events.push({...event,serial:ch.nextEvent++,year:w.year,tick:w.strategy.tick});
 if(ch.events.length>256)ch.events.shift();
}
function record(w:CampaignWorld,kind:ChronicleEvent['kind'],kingId:string|null,generalId:string|null,cityId:string|null,detail:string,amount=0){
 addChronicleEvent(w,{kind,kingId,generalId,cityId,detail,amount});
}
export function createChronicle(w:CampaignWorld,s:ScenarioSource,legacyBattle=false):ChronicleState{
 const bandit=s.kings.find(k=>k.name==='盜賊'||k.name==='盗贼');
 const banditKingId=bandit?w.worldId+'/'+bandit.id:null;
 const factions=w.kings.map(k=>{
  if(k.id===banditKingId)return {kingId:k.id,leaderId:null,status:'bandit' as const,successions:0,eliminatedTick:null};
  const cities=economic(w,s,k.id),members=enrolled(w,k.id);
  const leader=namedLeader(w,s,k.id)??successor(w,k.id);
  const alive=!!leader&&(cities.length>0||members.some(g=>g.runtime!.hp>0));
  const hasAssets=cities.length>0||members.length>0||w.settlement.prisoners.some(p=>p.captorKingId===k.id);
  return {kingId:k.id,leaderId:alive?leader.id:null,status:alive||hasAssets?(cities.length?'active':'exiled') as FactionStatus:'eliminated' as const,successions:0,eliminatedTick:alive||hasAssets?null:w.strategy.tick};
 });
const deferred=legacyBattle&&!!w.battle&&(factions.some(f=>f.status!=='bandit'&&f.status!=='eliminated'&&!f.leaderId)||w.battle.sides.some(side=>(factions.find(f=>f.kingId===side.kingId)?.leaderId===side.generalId)!==(namedLeader(w,s,side.kingId)?.id===side.generalId)));
 return {...blankChronicle(),banditKingId,factions,startYear:s.year,legacyBattle:deferred};
}
function note(w:CampaignWorld,msg:string){w.civic.log.push(msg);if(w.civic.log.length>40)w.civic.log.shift()}
const fallbackCity=(w:CampaignWorld,s:ScenarioSource,king:string)=>economic(w,s,king)[0]?.id??w.cities.find(c=>s.cities.some(x=>x.id===c.sourceId&&x.flags===4))?.id??null;
// A defeated faction keeps its static source ID and archival inventory/treasury.
// No new ordinary factions are silently created. A cityless incapacitated host
// can become a bandit host, matching the known special KING role at the boundary.
function eliminate(w:CampaignWorld,s:ScenarioSource,row:FactionLife){
 const king=row.kingId,bandit=w.chronicle.banditKingId;
 let moved=0;
 for(const a of [...w.strategy.armies])if(a.kingId===king){
  if(bandit){
   a.kingId=bandit;a.retreat=false;
   for(const g of w.generals.filter(g=>g.armyId===a.id)){g.kingId=bandit;moved++}
  }else{
   const account=w.settlement.factions.find(f=>f.kingId===king);
   if(account){if(!int(account.treasury+a.money))throw Error('流亡资金溢出');account.treasury+=a.money}
   for(const g of w.generals.filter(g=>g.armyId===a.id)){g.kingId=null;g.armyId=null;g.cityId=fallbackCity(w,s,king);g.status='野';if(g.runtime)g.runtime.hp=Math.max(1,g.runtime.hp)}
   w.strategy.armies=w.strategy.armies.filter(x=>x.id!==a.id);
  }
 }
 for(const c of w.cities.filter(c=>c.ownerId===king)){
  c.ownerId=null;const v=w.civic.cities.find(x=>x.cityId===c.id);
  if(v){v.governorId=null;v.advisorId=null;v.autonomy=0}
 }
 for(const g of w.generals.filter(g=>g.kingId===king)){
  g.kingId=null;g.armyId=null;g.status='野';g.cityId=g.cityId??fallbackCity(w,s,king);
  if(g.runtime)g.runtime.hp=Math.max(1,g.runtime.hp);
 }
 for(const p of w.settlement.prisoners.filter(p=>p.captorKingId===king)){
  const g=w.generals.find(x=>x.id===p.generalId);
  if(g?.runtime){g.status='野';g.kingId=null;g.armyId=null;g.cityId=fallbackCity(w,s,p.formerKingId);g.runtime.hp=Math.max(1,g.runtime.hp)}
 }
 w.settlement.prisoners=w.settlement.prisoners.filter(p=>p.captorKingId!==king);
 w.civic.pending=w.civic.pending.filter(p=>p.kingId!==king&&w.cities.some(c=>c.id===p.cityId&&c.ownerId===p.kingId));
 if(moved)record(w,'bandit-transfer',bandit,null,null,'失去有效君主的流亡军团归入盗贼',moved);
 row.status='eliminated';row.leaderId=null;row.eliminatedTick=w.strategy.tick;
 record(w,'elimination',king,null,null,'势力失去可继任的武将，退出竞争');
 note(w,'势力灭亡：'+king);
}
function reconcileEncounters(w:CampaignWorld){
 w.strategy.encounters=w.strategy.encounters.filter(e=>{
  const a=w.strategy.armies.find(x=>x.id===e.attackerId);
  const target=e.kind==='army'?w.strategy.armies.find(x=>x.id===e.targetId):w.cities.find(x=>x.id===e.targetId);
  const owner=target?('ownerId' in target?target.ownerId:target.kingId):null;
  return !!a&&!!target&&owner!==null&&owner!==a.kingId;
 });
 const held=new Set(w.strategy.encounters.flatMap(e=>e.kind==='army'?[e.attackerId,e.targetId]:[e.attackerId]));
 for(const a of w.strategy.armies)if(a.state==='contact'&&!held.has(a.id)){a.state='marching';a.reason=null}
}
// Mutates an already-owned transaction draft. Never call during an active battle.
// Endgame uses the current leader relationship, not total occupied city count.
export function reconcileChronicle(w:CampaignWorld,s:ScenarioSource,evaluateEnding=true):CampaignWorld{
 if(!chronicleReady(w)||w.battle||campaignEnded(w))return w;
 w.chronicle.legacyBattle=false;
 for(const row of w.chronicle.factions){
  if(row.status==='bandit'||row.status==='eliminated')continue;
  const cities=economic(w,s,row.kingId),members=enrolled(w,row.kingId);
  if(!members.length||!cities.length&&!members.some(g=>g.runtime!.hp>0)){eliminate(w,s,row);continue}
  if(!validLeader(w,row.kingId,row.leaderId)){
   const leader=successor(w,row.kingId);
   if(!leader){eliminate(w,s,row);continue}
   row.leaderId=leader.id;row.successions++;
   record(w,'succession',row.kingId,leader.id,leader.cityId,'新君主继任');
   note(w,'君主继任：'+leader.id);
  }
  const status=cities.length?'active':'exiled';
  if(row.status!==status){
   row.status=status;record(w,status==='exiled'?'exile':'restoration',row.kingId,row.leaderId,null,status==='exiled'?'失去城池，保留流亡军团':'流亡势力重新取得城池');
  }
 }
 reconcileEncounters(w);
 // A completed battle with remaining related encounters can continue unless the
 // outcome is already inevitable by the ordinary-faction identity predicate.
 if(evaluateEnding){
  const own=factionLife(w,w.playerKingId);
  const valid=!!own&&['active','exiled'].includes(own.status)&&validLeader(w,w.playerKingId,own.leaderId);
  const enemies=w.chronicle.factions.filter(f=>f.kingId!==w.playerKingId&&f.kingId!==w.chronicle.banditKingId&&['active','exiled'].includes(f.status)&&validLeader(w,f.kingId,f.leaderId));
  if(!valid||!enemies.length){
   const result=valid?'victory':'defeat';
   w.chronicle.ending={result,reason:valid?'last-ordinary-faction':'player-eliminated',winnerKingId:valid?w.playerKingId:null,year:w.year,tick:w.strategy.tick,revision:w.revision};
   record(w,'ending',w.playerKingId,own?.leaderId??null,null,result==='victory'?'普通敌对势力均已灭亡':'玩家势力已灭亡');
   note(w,result==='victory'?'战役胜利':'战役失败');
  }
 }
 return w;
}
export function recordYear(w:CampaignWorld,s:ScenarioSource,income:number,appearances:number,associated:number){
 if(!chronicleReady(w))return;
 const st=w.chronicle;
 const row={year:w.year,tick:w.strategy.tick,income,appearances,associated,activeFactions:st.factions.filter(f=>f.status==='active'||f.status==='exiled').length,playerCities:economic(w,s,w.playerKingId).length,playerOfficers:enrolled(w,w.playerKingId).length,totalRounds:w.settlement.totalRounds};
 if(st.years.some(x=>x.year===row.year))throw Error('年度报告不能重复提交');
 st.years.push(row);if(st.years.length>128)st.years.shift();
 record(w,'year',null,null,null,'年度结算与历史出场完成',income);
}
export function validateChronicle(w:CampaignWorld,s:ScenarioSource){
 try{
  const ch=w.chronicle;
  if(!ch||ch.rules!==CHRONICLE_RULES||!Array.isArray(ch.factions)||ch.factions.length!==w.kings.length||!Array.isArray(ch.events)||ch.events.length>256||!Array.isArray(ch.years)||ch.years.length>128||!int(ch.nextEvent,1)||ch.startYear!==s.year||typeof ch.legacyBattle!=='boolean'||ch.legacyBattle&&!w.battle)return false;
  const bandit=s.kings.find(k=>k.name==='盜賊'||k.name==='盗贼'),banditId=bandit?w.worldId+'/'+bandit.id:null;
  if(ch.banditKingId!==banditId)return false;
  const kings=new Set(w.kings.map(k=>k.id)),generals=new Set(w.generals.map(g=>g.id)),cities=new Set(w.cities.map(c=>c.id)),seen=new Set<string>();
  for(const row of ch.factions){
   if(!row||!kings.has(row.kingId)||seen.has(row.kingId)||!int(row.successions)||!['active','exiled','eliminated','bandit'].includes(row.status))return false;seen.add(row.kingId);
   if(row.kingId===banditId){if(row.status!=='bandit'||row.leaderId!==null||row.eliminatedTick!==null||row.successions!==0)return false;continue}
   if(row.status==='bandit')return false;
   const own=economic(w,s,row.kingId),members=enrolled(w,row.kingId);
   if(row.status==='eliminated'){
    if(row.leaderId!==null||!int(row.eliminatedTick,0,w.strategy.tick)||(!ch.legacyBattle&&(own.length||members.length||w.strategy.armies.some(a=>a.kingId===row.kingId)||w.settlement.prisoners.some(p=>p.captorKingId===row.kingId))))return false;
   }else if((!ch.legacyBattle&&!validLeader(w,row.kingId,row.leaderId))||row.eliminatedTick!==null||row.status!==(own.length?'active':'exiled'))return false;
  }
  let serial=0,tick=-1;
  for(const e of ch.events){
   if(!e||!int(e.serial,serial+1,ch.nextEvent-1)||!int(e.year,s.year,w.year)||!int(e.tick,tick<0?0:tick,w.strategy.tick)||!['succession','exile','restoration','elimination','bandit-transfer','appearance','year','ending'].includes(e.kind)||e.kingId!==null&&!kings.has(e.kingId)||e.generalId!==null&&!generals.has(e.generalId)||e.cityId!==null&&!cities.has(e.cityId)||typeof e.detail!=='string'||e.detail.length>512||!int(e.amount))return false;
   serial=e.serial;tick=e.tick;
  }
  if(ch.events.length&&ch.events.at(-1)!.serial!==ch.nextEvent-1||!ch.events.length&&ch.nextEvent!==1)return false;
  let year=s.year;
  for(const r of ch.years){
   if(!r||!int(r.year,year+1,w.year)||!int(r.tick,0,w.strategy.tick)||![r.income,r.appearances,r.associated,r.activeFactions,r.playerCities,r.playerOfficers,r.totalRounds].every(v=>int(v))||r.associated>r.appearances||r.activeFactions>w.kings.length||r.playerCities>w.cities.length||r.playerOfficers>w.generals.length||r.totalRounds>w.settlement.totalRounds)return false;year=r.year;
  }
  const own=factionLife(w,w.playerKingId),valid=!!own&&['active','exiled'].includes(own.status)&&validLeader(w,w.playerKingId,own.leaderId);
  const enemies=ch.factions.some(f=>f.kingId!==w.playerKingId&&f.kingId!==banditId&&['active','exiled'].includes(f.status)&&validLeader(w,f.kingId,f.leaderId));
  if(ch.ending){
   const e=ch.ending;if(w.battle||ch.legacyBattle||e.year!==w.year||e.tick!==w.strategy.tick||e.revision!==w.revision||!['victory','defeat'].includes(e.result))return false;
   if(e.result==='victory'?(!valid||enemies||e.winnerKingId!==w.playerKingId||e.reason!=='last-ordinary-faction'):(valid||e.winnerKingId!==null||e.reason!=='player-eliminated'))return false;
   if(ch.events.at(-1)?.kind!=='ending')return false;
  }else if(!w.battle&&!ch.legacyBattle&&(!valid||!enemies))return false;
  return true;
 }catch{return false}
}
