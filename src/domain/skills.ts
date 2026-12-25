import {effectiveWise,rawWise,makeTactics,validateTactics,persuasionEligible,sideTactics,type TacticState} from './tactics.ts';
import {extraProfile,isBatch3Magic,isBatch4Magic,type ExtraMagicKind} from './skillProfiles.ts';
import type {BattleState,BattleSide,Side,Unit} from './battle.ts';
import type {CampaignWorld,ScenarioSource} from './campaign.ts';
import {learningSlot,type ContentCatalog} from './general.ts';
import {numberField} from '../data/source.ts';
import {MAGIC_BINDINGS,MAGIC_FAMILIES} from './skillBindings.ts';

export const SKILL_RULES='m5-source-bindings-bounded-effects-v4';
const int=(x:unknown,min:number,max:number):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min&&x<=max;
const other=(s:Side):Side=>s===0?1:0;
const SUMMON_CAP:Readonly<Record<number,number>>=Object.freeze({5:17,17:32,19:25,31:35,37:45,57:25,81:42});
export type MagicKind='heal'|'summon'|'projectile'|'freeze'|ExtraMagicKind|'unsupported';
export type MagicEntry={sequence:number;callSign:number;family:number;mp:number;power:number;attack:number;kind:MagicKind};
export type WiseEntry={sequence:number;execute:number;supported:boolean};
export type SkillBook={advisorId:string;magic:MagicEntry[];wise:WiseEntry[]};
export type ManaDrain={tick:number;amount:number};
export type CastRecord={drain?:ManaDrain;hazardHits?:number;serial:number;side:Side;sequence:number;paid:number;started:number;ended:number|null;affected:number;status:'active'|'completed'|'no-effect'|'interrupted'};
export type SkillTask={majorHit?:boolean;id:string;rootName:string;serial:number;role:'root'|'effect';phase:'prepare'|'waiting'|'recover'|'effect';delay:number;remaining:number;x:number;y:number};
export type Trap={id:string;serial:number;side:Side;x:number;y:number;remaining:number;occupantId:string|null};
export type Hazard={id:string;serial:number;side:Side;x:number;y:number;created:number;remaining:number;nextTick:number};
export type RecoveryState={acc:number;hpRestored:number;mpRestored:number};
const emptyRecovery=():RecoveryState=>({acc:0,hpRestored:0,mpRestored:0});
export type SkillState={rules:string;books:[SkillBook,SkillBook];wiseUsed:[number|null,number|null];wiseRoll:[number|null,number|null];readyAt:[number,number];freezeUntil:[number,number];nextSerial:number;casts:CastRecord[];tasks:SkillTask[];traps:Trap[];hazards:Hazard[];tactics:TacticState;recovery:[RecoveryState,RecoveryState]};
export const magicKind=(sequence:number):MagicKind=>sequence===1||sequence===60?'heal':SUMMON_CAP[sequence]!==undefined?'summon':[2,13,52,59].includes(sequence)?'projectile':sequence===58?'freeze':extraProfile(sequence)?.kind??'unsupported';
const wiseV7=(execute:number)=>execute>=15&&execute<=29||execute>=35&&execute<=43||execute>=50&&execute<=52||execute>=58&&execute<=60||execute>=65&&execute<=67;
const wiseV8=(execute:number)=>wiseV7(execute)||execute>=61&&execute<=64;
export const wiseSupported=(execute:number)=>int(execute,1,67);
const chosenWise=effectiveWise;
export function buildSkillDirectory(catalog:ContentCatalog){
 const magic=catalog.magic.map(d=>{
  const binding=MAGIC_BINDINGS.find(r=>r[0]===d.sequence),callSign=numberField(d.record,'SCRIPT');
  if(!binding||binding[1]!==callSign)throw Error('skill source identity mismatch');
  const mp=numberField(d.record,'MP'),power=numberField(d.record,'POWER'),attack=numberField(d.record,'ATTACK');
  if(!int(mp,1,32767)||!int(power,0,10000)||!int(attack,0,32767))throw Error('skill field outside supported domain');
  return {sequence:d.sequence,callSign,family:binding[2],mp,power,attack,kind:magicKind(d.sequence)};
 });
 const wise=catalog.wise.map(d=>{const execute=numberField(d.record,'EXECUTE');if(!int(execute,1,67))throw Error('wise source identity mismatch');return {sequence:d.sequence,execute,supported:wiseSupported(execute)}});
 if(magic.length!==110||wise.length!==67||new Set(magic.map(x=>x.callSign)).size!==110||new Set(magic.map(x=>x.family)).size!==MAGIC_FAMILIES||new Set(wise.map(x=>x.execute)).size!==67)throw Error('skill directory incomplete');
 return {magic,wise};
}
function learned(slots:Parameters<typeof learningSlot>[0],level:number){
 const ids:number[]=[];
 for(let n=1;n<=level;n++){const id=learningSlot(slots,n);if(id!==null&&!ids.includes(id))ids.push(id)}
 return ids;
}
function bookFor(w:CampaignWorld,s:ScenarioSource,b:BattleState,side:Side,directory:ReturnType<typeof buildSkillDirectory>):SkillBook{
 const fighter=w.generals.find(g=>g.id===b.sides[side].generalId)!;
 const e=w.strategy.encounters.find(e=>e.id===b.encounterId)!;
 const army=side===0?w.strategy.armies.find(a=>a.id===e.attackerId):e.kind==='army'?w.strategy.armies.find(a=>a.id===e.targetId):null;
 const candidates=w.generals.filter(g=>g.kingId===fighter.kingId&&g.status==='登'&&g.admission==='source-initial'&&g.runtime&&g.runtime.hp>0&&(army?g.armyId===army.id:g.cityId===e.targetId&&g.armyId===null));
 const appointed=side===1&&e.kind==='city'?w.civic.cities.find(c=>c.cityId===e.targetId)?.advisorId:null;
 const advisor=candidates.find(g=>g.id===appointed)??[...candidates].sort((a,b)=>b.runtime!.int-a.runtime!.int||a.id.localeCompare(b.id))[0]??fighter;
 const source=(id:string)=>s.generals.find(g=>g.id===w.generals.find(x=>x.id===id)?.sourceId);
 const m=source(fighter.id)?.configuration,wc=source(advisor.id)?.configuration;
 const mids=m?learned(m.skills,fighter.runtime!.level):[],wids=wc?learned(wc.wiseSkills,advisor.runtime!.level):[];
 return {advisorId:advisor.id,magic:mids.map(id=>directory.magic.find(x=>x.sequence===id)).filter((x):x is MagicEntry=>!!x),wise:wids.map(id=>directory.wise.find(x=>x.sequence===id)).filter((x):x is WiseEntry=>!!x)};
}
export function newSkills(w:CampaignWorld,s:ScenarioSource,b:BattleState,catalog?:ContentCatalog):SkillState{
 const d=catalog?buildSkillDirectory(catalog):null;
 const books=[0,1].map(i=>d?bookFor(w,s,b,i as Side,d):{advisorId:b.sides[i].generalId,magic:[],wise:[]}) as [SkillBook,SkillBook];
 return {rules:SKILL_RULES,books,wiseUsed:[null,null],wiseRoll:[null,null],readyAt:[0,0],freezeUntil:[0,0],nextSerial:1,casts:[],tasks:[],traps:[],hazards:[],tactics:makeTactics(w,s,b),recovery:[emptyRecovery(),emptyRecovery()]};
}
export function upgradeSkillState(w:CampaignWorld,s:ScenarioSource,b:BattleState,catalog:ContentCatalog){
 const st=b.skills,version=st.rules==='m5-source-bindings-bounded-effects-v1'?6:st.rules==='m5-source-bindings-bounded-effects-v2'?7:st.rules==='m5-source-bindings-bounded-effects-v3'?8:0;
 if(!version||!Array.isArray(st.books)||st.books.length!==2)throw Error('invalid legacy skills');
 const next=newSkills(w,s,b,catalog);
 for(const side of [0,1] as const){
  const expected=next.books[side],old=st.books[side];
  const oldShape={...expected,magic:expected.magic.map(e=>({...e,kind:(version===6?!!extraProfile(e.sequence):version===7?isBatch3Magic(e.sequence)||isBatch4Magic(e.sequence):isBatch4Magic(e.sequence))?'unsupported':e.kind})),wise:expected.wise.map(e=>({...e,supported:version===6?(e.execute>=15&&e.execute<=29||e.execute>=41&&e.execute<=43||e.execute>=58&&e.execute<=60):version===7?wiseV7(e.execute):wiseV8(e.execute)}))};
  if(JSON.stringify(old)!==JSON.stringify(oldShape))throw Error('invalid legacy learned directory');
  const used=old.wise.find(e=>e.sequence===st.wiseUsed[side]);
  if(st.wiseUsed[side]!==null&&!used?.supported)throw Error('invalid legacy wise');
 }
 for(const cast of st.casts){const old=st.books[cast.side].magic.find(e=>e.sequence===cast.sequence);if(!old||old.kind==='unsupported'||version<8&&cast.drain!==undefined||cast.hazardHits!==undefined)throw Error('invalid legacy cast')}
 if(version<8&&st.tasks.some(t=>t.majorHit!==undefined))throw Error('invalid legacy projectile state');
 b.skills={...st,rules:SKILL_RULES,books:next.books,wiseRoll:version===8?st.wiseRoll:next.wiseRoll,traps:version===6?[]:st.traps,hazards:[],tactics:next.tactics,recovery:version===6?next.recovery:st.recovery};
}
export function battleRandom(b:BattleState,bound:number):number{
 if(bound===0)return 0;let [a,c]=b.rng;a=(a+1)>>>0;c=(c-1)>>>0;
 const r=a&31;c=((c>>>r)+(c<<((32-r)&31)))>>>0;const l=c&31;a=((a<<l)+(a>>>((32-l)&31)))>>>0;
 b.rng=[a,c];return ((a+c)>>>0)%bound;
}
const note=(b:BattleState,msg:string)=>{b.log.push(msg);if(b.log.length>24)b.log.shift()};
export function numericWait(task:{delay:number}):boolean{if(task.delay>0){task.delay--;return true}return false}
export function namedWait(tasks:readonly Pick<SkillTask,'rootName'>[],name:string):boolean{return tasks.some(t=>t.rootName===name)}
const major=(b:BattleState,side:Side)=>b.units.find(u=>u.side===side&&u.kind==='general'&&u.alive);
const alive=(b:BattleState,side:Side)=>b.units.filter(u=>u.side===side&&u.kind==='soldier'&&u.alive);
export function magicUnavailable(b:BattleState,side:Side,entry:MagicEntry):string|null{
 if(entry.kind==='unsupported')return '执行主体尚未实现';
 if(sideTactics(b,side).persuaded)return '本方已接受劝降，等待撤退';
 if(chosenWise(b,other(side))===64&&b.skills.wiseRoll[other(side)]===0)return '军师技封印，无法施法';
 if(b.result||!major(b,side)||b.sides[side].orders[0]==='withdraw')return '主将或战斗状态不允许';
 if(b.skills.tasks.length)return '技能任务正在执行';
 if(b.tick<b.skills.readyAt[side])return '技力准备中';
 if(b.sides[side].mp<entry.mp)return '技力不足';
 return null;
}
export function queueMagic(b:BattleState,side:Side,sequence:number){
 const entry=b.skills.books[side].magic.find(x=>x.sequence===sequence);
 if(!entry)throw Error('未学习该武将技');
 const reason=magicUnavailable(b,side,entry);if(reason)throw Error(reason);
 const serial=b.skills.nextSerial++,caster=major(b,side)!;
 b.sides[side].mp-=entry.mp;
 b.skills.casts.push({serial,side,sequence,paid:entry.mp,started:b.tick,ended:null,affected:0,status:'active'});
 // Separate root normal return and child completion; not a general SO bytecode interpreter.
 const root:SkillTask={id:b.id+'/skill/'+serial+'/root',rootName:'Cast:'+entry.callSign,serial,role:'root',phase:'prepare',delay:3,remaining:0,x:caster.x,y:caster.y};
 numericWait(root);b.skills.tasks.push(root);note(b,'武将技 #'+sequence+' 已支付');
}
const effectName=(e:MagicEntry)=>extraProfile(e.sequence)?'Family:'+e.family+':'+e.kind:e.kind==='heal'?'IncreaseHP':e.kind==='summon'?(e.family===13?'ProduceBackSoldier':'ProduceSoldier'):e.kind==='projectile'?'ShootObjectCallback':'StopAllSoldier';
function spawnSoldier(b:BattleState,side:Side):boolean{
 const current=alive(b,side),first=current.filter(u=>u.troopClass===1).length,second=current.length-first,s=b.sides[side];
 if(b.units.length>=4096||current.length>=200)return false;
 const cls=first<Math.min(100,s.level*5)?1:second<Math.min(100,Math.max(0,(s.level-20)*5))?2:null;
 if(cls===null)return false;
 const occupied=new Set(b.units.filter(u=>u.alive).map(u=>u.y*71+u.x));
 for(let x=2;x<=20;x++)for(let y=0;y<14;y++){
  const px=side===0?x:70-x;if(occupied.has(y*71+px))continue;
  const slot=b.units.filter(u=>u.side===side).length;
  b.units.push({id:b.id+'/'+side+'/'+slot,side,slot,kind:'soldier',troopClass:cls,group:1+Math.min(6,Math.floor(y/2)),x:px,y,alive:true,action:'idle',cooldown:0,targetId:null,deathTick:null});
  return true;
 }
 return false;
}
function finish(b:BattleState,cast:CastRecord,status:CastRecord['status']){
 cast.status=status;cast.ended=b.tick;
 b.skills.readyAt[cast.side]=b.tick+cooldown(b,cast.side,b.skills.books[cast.side].magic.find(e=>e.sequence===cast.sequence)!);
 note(b,'武将技 #'+cast.sequence+' '+(status==='completed'?'完成':status==='no-effect'?'无有效目标或已满额':'中断'));
}
export function interruptSkills(b:BattleState){
 for(const cast of b.skills.casts)if(cast.status==='active')finish(b,cast,'interrupted');
 b.skills.tasks=[];
}
export type SkillImpact=Readonly<{sequence:number;family:number}>;
type Hurt=(target:Unit,amount:number,impact?:SkillImpact)=>void;
function affectedDamage(b:BattleState,target:Unit,amount:number,hurt:Hurt){
 if(!target.alive)return 0;
 const hp=b.sides[target.side].hp;
 hurt(target,amount);
 return target.kind==='soldier'?Number(!target.alive):hp-b.sides[target.side].hp;
}
const within=(u:Pick<Unit,'x'|'y'>,x:number,y:number,r:number)=>Math.max(Math.abs(u.x-x),Math.abs(u.y-y))<=r;
function newTrap(b:BattleState,cast:CastRecord,entry:MagicEntry,task:SkillTask){
 const slot=8-task.remaining,ys=[0,2,4,6,7,9,11,13];
 const x=cast.side===0?25:45,y=ys[slot];
 if(y===undefined||b.skills.traps.some(t=>t.x===x&&t.y===y))return false;
 b.skills.traps.push({id:b.id+'/trap/'+cast.serial+'/'+slot,serial:cast.serial,side:cast.side,x,y,remaining:3,occupantId:null});
 task.x=x;task.y=y;return true;
}
export function advanceTraps(b:BattleState,hurt:Hurt){
 if(b.result)return;
 for(const t of b.skills.traps){
  if(b.result)break;
  const u=b.units.find(u=>u.alive&&u.side!==t.side&&u.x===t.x&&u.y===t.y);
  if(!u){t.occupantId=null;continue}
  if(t.occupantId===u.id)continue;
  const cast=b.skills.casts.find(c=>c.serial===t.serial)!;
  const e=b.skills.books[t.side].magic.find(e=>e.sequence===cast.sequence)!;
  // Contacts consume charges even when a general is not damaged (zero source ATTACK).
  t.occupantId=u.id;t.remaining--;
  affectedDamage(b,u,u.kind==='soldier'?1:e.attack,(target,amount)=>hurt(target,amount,{sequence:e.sequence,family:e.family}));
 }
 b.skills.traps=b.skills.traps.filter(t=>t.remaining>0);
 if(b.result)interruptSkills(b);
}
export function advanceHazards(b:BattleState,hurt:Hurt){
 if(b.result)return;
 for(const h of b.skills.hazards){
  if(b.result)break;if(b.tick<h.nextTick)continue;
  const cast=b.skills.casts.find(c=>c.serial===h.serial)!;
  const e=b.skills.books[h.side].magic.find(e=>e.sequence===cast.sequence)!;
  const p=extraProfile(e.sequence)!;
  const damage=pulseDamage(e,p.pulses,h.remaining);
  for(const u of b.units.filter(u=>u.alive&&u.side!==h.side&&(p.target==='lane'?Math.abs(u.x-h.x)<=1:within(u,h.x,h.y,p.radius)))){
   if(b.result)break;
   cast.hazardHits=(cast.hazardHits??0)+affectedDamage(b,u,u.kind==='soldier'?1:damage,(target,amount)=>hurt(target,amount,{sequence:e.sequence,family:e.family}));
  }
  h.remaining--;h.nextTick+=6;
 }
 b.skills.hazards=b.skills.hazards.filter(h=>h.remaining>0);
 if(b.result)interruptSkills(b);
}
function cooldown(b:BattleState,side:Side,entry:MagicEntry){
 const own=chosenWise(b,side),enemy=chosenWise(b,other(side));
 const stage=(own>=50&&own<=52?own-49:0)-(enemy>=65&&enemy<=67?enemy-64:0);
 // GDD 44 preparation debit ratio, GDD 68 regeneration multiplier;
 // both mapped to bounded engineering cooldown (not native 120000 state).
 const pct=[50,66,76,100,130,150,200][stage+3]??100;
 const retained=own>=61&&own<=63?[66,50,25][own-61]:100;
 return Math.max(1,Math.ceil(20*entry.power*retained/(100*pct)));
}
const recoverySpec=(b:BattleState,side:Side)=>{
 const e=chosenWise(b,side);
 return e>=35&&e<=37?{key:'hp' as const,rate:[40,60,80][e-35]}:e>=38&&e<=40?{key:'mp' as const,rate:[30,50,70][e-38]}:null;
};
export function advanceRecovery(b:BattleState){
 for(const side of [0,1] as const){
  const spec=recoverySpec(b,side);if(!spec)continue;
  const r=b.skills.recovery[side],s=b.sides[side];
  r.acc+=spec.rate;
  if(r.acc>6000){r.acc-=6000;const limit=spec.key==='hp'?s.maxHP:s.maxMP;
   if(s[spec.key]<limit){s[spec.key]++;if(spec.key==='hp')r.hpRestored++;else r.mpRestored++}
  }
 }
}
const pulseDamage=(entry:MagicEntry,count:number,remaining:number)=>Math.floor(entry.attack/count)+(count-remaining<entry.attack%count?1:0);
function burstTargets(b:BattleState,side:Side,x:number,y:number,preferGeneral:boolean){
 const troops=alive(b,side).sort((a,c)=>Math.abs(a.x-x)+Math.abs(a.y-y)-Math.abs(c.x-x)-Math.abs(c.y-y)||a.slot-c.slot);
 return preferGeneral?major(b,side):troops[0]??major(b,side);
}
function aimLane(b:BattleState,cast:CastRecord,entry:MagicEntry,remaining:number){
 const p=extraProfile(entry.sequence)!,target=major(b,other(cast.side));
 if(!target)return 6;
 // Precision repeating crossbows stay aimed at the major; other volleys fan over lanes.
 const offsets=[0,-2,2,-4];
 return Math.min(13,Math.max(0,target.y+(p.target==='general'?0:offsets[p.pulses-remaining]??0)));
}
export function advanceSkillTasks(b:BattleState,hurt:Hurt){
 if(b.result){interruptSkills(b);return}
 const st=b.skills;
 // Queue roots and effects have independent lifetimes. Newly enqueued tasks are visited next pump.
 for(const task of [...st.tasks]){
  if(b.result)break;
  const cast=st.casts.find(c=>c.serial===task.serial)!;
  const entry=st.books[cast.side].magic.find(e=>e.sequence===cast.sequence)!;
  const impact:Hurt=(target,amount)=>hurt(target,amount,{sequence:entry.sequence,family:entry.family});
  const remove=()=>{st.tasks=st.tasks.filter(t=>t.id!==task.id)};
  if(numericWait(task))continue;
  if(task.role==='root'){
   if(task.phase==='prepare'){
    const caster=major(b,cast.side);
    if(!caster){remove();finish(b,cast,'interrupted');continue}
    const profile=extraProfile(entry.sequence);
    const count=profile?(profile.kind==='sweep'?71:profile.kind==='hazard'?1:profile.pulses):entry.kind==='heal'?entry.attack:entry.kind==='summon'?Math.min(Math.max(5*Math.min(b.sides[cast.side].level,40)-alive(b,cast.side).length,0),SUMMON_CAP[entry.sequence]):entry.kind==='projectile'?71:1;
    const target=major(b,other(cast.side));
    const child:SkillTask={id:b.id+'/skill/'+cast.serial+'/effect',rootName:effectName(entry),serial:cast.serial,role:'effect',phase:'effect',delay:0,remaining:count,x:caster.x,y:profile?.kind==='volley'||profile?.kind==='charge'?aimLane(b,cast,entry,count):profile?.kind==='sweep'&&target?target.y:caster.y};
    if(profile?.kind==='volley'||profile?.kind==='charge')child.majorHit=false;
    if(count>0)st.tasks.push(child);
    task.phase='waiting';
   }else if(task.phase==='waiting'){
    if(namedWait(st.tasks,effectName(entry)))continue;
    task.phase='recover';task.delay=3;numericWait(task);
   }else if(task.phase==='recover'){remove();finish(b,cast,cast.affected>0?'completed':'no-effect')}
   continue;
  }
  const side=b.sides[cast.side],enemy=other(cast.side);
  const profile=extraProfile(entry.sequence);
  if(profile){
   if(profile.kind==='trap'){
    if(newTrap(b,cast,entry,task))cast.affected++;
    task.remaining--;task.delay=1;
   }else if(profile.kind==='volley'||profile.kind==='charge'){
    const direction=cast.side===0?1:-1,from=task.x,to=Math.min(70,Math.max(0,from+direction*(profile.kind==='charge'?3:6)));
    const damage=pulseDamage(entry,profile.pulses,task.remaining);
    task.x=to;
    const hits=b.units.filter(u=>u.alive&&u.side===enemy&&Math.abs(u.y-task.y)<=profile.radius&&(direction===1?u.x>from&&u.x<=to:u.x<from&&u.x>=to));
    for(const u of hits){
     if(b.result)break;
     if(u.kind==='soldier'){
      if(profile.target!=='general')cast.affected+=affectedDamage(b,u,1,impact);
     }else if(!task.majorHit){task.majorHit=true;cast.affected+=affectedDamage(b,u,damage,impact)}
    }
    if(to===0||to===70){
     task.remaining--;
     if(task.remaining>0){const caster=major(b,cast.side);if(!caster){remove();continue}task.x=caster.x;task.y=aimLane(b,cast,entry,task.remaining);task.majorHit=false;task.delay=1}
    }
   }else if(profile.kind==='hazard'){
    const target=profile.target==='lane'?major(b,enemy):burstTargets(b,enemy,task.x,task.y,false);
    if(target&&st.hazards.length<16){
     const h:Hazard={id:b.id+'/hazard/'+cast.serial,serial:cast.serial,side:cast.side,x:target.x,y:target.y,created:b.tick,remaining:profile.pulses,nextTick:b.tick+2};
     task.x=h.x;task.y=h.y;st.hazards.push(h);cast.hazardHits=0;cast.affected=1;
    }
    task.remaining=0;
   }else if(profile.kind==='orbit'){
    const target=burstTargets(b,enemy,task.x,task.y,false);
    if(!target){remove();continue}
    const offsets=[[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,1],[-1,-1],[1,-1]];
    const [dx,dy]=offsets[(profile.pulses-task.remaining)%offsets.length];
    task.x=Math.min(70,Math.max(0,target.x+dx));task.y=Math.min(13,Math.max(0,target.y+dy));
    const amount=pulseDamage(entry,profile.pulses,task.remaining);
    for(const u of b.units.filter(u=>u.alive&&u.side===enemy&&within(u,task.x,task.y,profile.radius))){
     if(b.result)break;cast.affected+=affectedDamage(b,u,u.kind==='soldier'?1:amount,impact);
    }
    task.remaining--;task.delay=2;
   }else if(profile.kind==='duel'){
    const target=major(b,enemy);
    if(!target){remove();continue}
    task.x=target.x;task.y=target.y;
    cast.affected+=affectedDamage(b,target,pulseDamage(entry,profile.pulses,task.remaining),impact);
    task.remaining--;task.delay=1;
   }else if(profile.kind==='burst'){
    const target=burstTargets(b,enemy,task.x,task.y,profile.target==='general');
    if(!target){remove();continue}
    task.x=target.x;task.y=target.y;
    const damage=pulseDamage(entry,profile.pulses,task.remaining);
    for(const u of b.units.filter(u=>u.alive&&u.side===enemy&&within(u,task.x,task.y,profile.radius))){
     if(b.result)break;
     cast.affected+=affectedDamage(b,u,u.kind==='soldier'?1:damage,impact);
    }
    task.remaining--;task.delay=2;
   }else if(profile.kind==='combo'){
    const target=major(b,enemy);
    if(!target){remove();continue}
    // Three separate ordered effects: troop eruption, lane fire, targeted lightning and MP reduction.
    // MP cap 50 comes from the observed F18 fixture, applied here as a declared remake policy.
    if(task.remaining===3){
     const center=burstTargets(b,enemy,task.x,task.y,false)??target;
     task.x=center.x;task.y=center.y;
     for(const u of alive(b,enemy).filter(u=>within(u,task.x,task.y,profile.radius)))cast.affected+=affectedDamage(b,u,1,impact);
    }else if(task.remaining===2){
     task.x=target.x;task.y=target.y;
     for(const u of alive(b,enemy).filter(u=>Math.abs(u.y-target.y)<=1))cast.affected+=affectedDamage(b,u,1,impact);
     cast.affected+=affectedDamage(b,target,Math.trunc(entry.attack/3),impact);
    }else{
     task.x=target.x;task.y=target.y;
     if(entry.sequence===44){const amount=Math.min(50,b.sides[enemy].mp);b.sides[enemy].mp-=amount;cast.drain={tick:b.tick,amount};cast.affected+=amount;}else for(const u of alive(b,enemy).filter(u=>within(u,target.x,target.y,profile.radius)))cast.affected+=affectedDamage(b,u,1,impact);
     cast.affected+=affectedDamage(b,target,entry.attack-Math.trunc(entry.attack/3),impact);
    }
    task.remaining--;task.delay=3;
   }else if(profile.kind==='sweep'){
    const from=task.x,to=Math.min(70,Math.max(0,from+(cast.side===0?4:-4)));
    task.x=to;
    // Half-open interval avoids repeated damage when a target stays at a segment boundary.
    const hits=b.units.filter(u=>u.alive&&u.side===enemy&&Math.abs(u.y-task.y)<=profile.radius&&(cast.side===0?u.x>from&&u.x<=to:u.x<from&&u.x>=to));
    for(const u of hits){if(b.result)break;cast.affected+=affectedDamage(b,u,u.kind==='soldier'?1:entry.attack,impact)}
    if(to===0||to===70)task.remaining=0;else task.remaining--;
   }else{
    const targets=alive(b,enemy),target=profile.target==='general'?major(b,enemy):targets.sort((a,c)=>Math.abs(a.x-task.x)+Math.abs(a.y-task.y)-Math.abs(c.x-task.x)-Math.abs(c.y-task.y)||a.slot-c.slot)[0];
    if(!target){remove();continue}
    task.x=target.x;task.y=target.y;
    const targetsInArea=b.units.filter(u=>u.alive&&u.side===enemy&&within(u,task.x,task.y,profile.radius)&&(u.kind==='soldier'||profile.target==='general'));
    for(const u of targetsInArea){if(b.result)break;cast.affected+=affectedDamage(b,u,u.kind==='soldier'?1:entry.attack,impact)}
    task.remaining--;task.delay=2;
   }
  }else if(entry.kind==='heal'){
   const amount=Math.min(1,side.maxHP-side.hp);if(amount<=0){remove();continue}
   side.hp+=amount;cast.affected+=amount;task.remaining--;task.delay=1;
  }else if(entry.kind==='summon'){
   if(spawnSoldier(b,cast.side)){cast.affected++;task.remaining--}
   else{remove();continue}
  }else if(entry.kind==='freeze'){
   const count=alive(b,enemy).length;
   if(count){st.freezeUntil[enemy]=Math.max(st.freezeUntil[enemy],b.tick+25);cast.affected=count}
   task.remaining=0;
  }else if(entry.kind==='projectile'){
   // Remake grid collision for the source ShootObject callback: a horizontal projectile, no invented area damage.
   const target=major(b,enemy),from=task.x,to=Math.min(70,Math.max(0,from+(cast.side===0?4:-4)));
   task.x=to;
   if(target&&target.x>=Math.min(from,to)&&target.x<=Math.max(from,to)&&Math.abs(target.y-task.y)<=1){
    const hp=b.sides[enemy].hp;impact(target,entry.attack);cast.affected=hp-b.sides[enemy].hp;task.remaining=0;
   }else if(to===0||to===70)task.remaining=0;
   else task.remaining--;
  }
  if(task.remaining<=0)remove();
 }
 if(b.result)interruptSkills(b);
}
export function maybeNpcMagic(b:BattleState,autonomous=false){
 if(b.tick===0||b.tick%24!==0||b.result)return;
 for(const side of (autonomous?[other(b.playerSide),b.playerSide]:[other(b.playerSide)])){
 const entries=b.skills.books[side].magic.filter(e=>!magicUnavailable(b,side,e));
 const chosen=entries.find(e=>e.kind==='heal'&&b.sides[side].maxHP-b.sides[side].hp>=8)
   ??entries.find(e=>e.kind==='summon'&&alive(b,side).length<5*Math.min(b.sides[side].level,40)-4)
   ??entries.find(e=>e.kind==='freeze'&&alive(b,other(side)).length>=5&&b.skills.freezeUntil[other(side)]<=b.tick)
   ??entries.find(e=>['area','sweep','strike','volley','burst','combo','orbit','charge','hazard','duel'].includes(e.kind)&&alive(b,other(side)).length>=4)
   ??entries.find(e=>e.kind==='trap'&&alive(b,other(side)).length>=6&&!b.skills.traps.some(t=>t.side===side))
   ??entries.find(e=>e.attack>0&&['duel','burst','strike','volley','combo','charge','hazard','orbit'].includes(e.kind)&&major(b,other(side)))
   ??entries.find(e=>e.kind==='projectile'&&Math.abs((major(b,side)?.y??-10)-(major(b,other(side))?.y??10))<=1);
 if(chosen){queueMagic(b,side,chosen.sequence);return}
 }
}
type WiseModifiers={hpPct:number;mpPct:number;attack:number;hit:number;lossPct:number};
function modifiers(execute:number):WiseModifiers{
 const m={hpPct:0,mpPct:0,attack:0,hit:0,lossPct:0};
 if(execute>=15&&execute<=17)m.hpPct=[20,35,50][execute-15];
 if(execute>=18&&execute<=20)m.mpPct=[25,40,60][execute-18];
 if(execute>=21&&execute<=29)m.attack=[10,20,30,10,20,30,5,10,15][execute-21];
 if(execute>=41&&execute<=43)m.hit=[10,15,20][execute-41];
 if(execute>=58&&execute<=60)m.lossPct=[10,15,25][execute-58];
 return m;
}
function rebuildOpeningWise(b:BattleState){
 for(const side of [0,1] as const){
  const base=b.skills.tactics.base[side],v=b.sides[side];
  v.maxHP=base.maxHP;v.maxMP=base.maxMP;v.hp=v.initialHP;v.mp=v.initialMP;v.attackIndex=150;v.hitBonus=0;
 }
 for(const u of b.units)if(u.deathTick===0){u.alive=true;u.action='idle';u.deathTick=null;u.cooldown=0;u.targetId=null}
 for(const side of [0,1] as const){
  const execute=chosenWise(b,side),m=modifiers(execute),own=b.sides[side],enemy=b.sides[other(side)];
  if(m.hpPct){const d=Math.min(32767-own.maxHP,Math.trunc(own.maxHP*m.hpPct/100));own.maxHP+=d;own.hp+=d}
  if(m.mpPct){const d=Math.min(32767-own.maxMP,Math.trunc(own.maxMP*m.mpPct/100));own.maxMP+=d;own.mp+=d}
  if(execute>=21&&execute<=23)own.attackIndex+=m.attack;
  if(execute>=24&&execute<=26)enemy.attackIndex-=m.attack;
  if(execute>=27&&execute<=29){own.attackIndex+=m.attack;enemy.attackIndex-=m.attack}
  own.hitBonus+=m.hit;
  if(m.lossPct)for(const cls of [1,2]){
   const group=alive(b,other(side)).filter(u=>u.troopClass===cls),loss=Math.trunc(group.length*m.lossPct/100);
   for(const u of group.slice(0,loss)){u.alive=false;u.action='dead';u.targetId=null;u.cooldown=0;u.deathTick=0}
  }
 }
}
export function applyWiseEffect(b:BattleState,side:Side,sequence:number){
 const entry=b.skills.books[side].wise.find(x=>x.sequence===sequence);
 if(!entry||!entry.supported)throw Error('军师技未学习或执行分支未接入');
 if(b.tick!==0||b.result||b.skills.wiseUsed[side]!==null||b.skills.casts.length)throw Error('军师技仅限开战前一次');
 b.skills.wiseUsed[side]=sequence;
 if(entry.execute===64){const roll=battleRandom(b,3);b.skills.wiseRoll[side]=roll;note(b,'军师技 #'+sequence+(roll===0?' 封印敌将技':' 封印未命中'))}
 else if(entry.execute===33){const roll=persuasionEligible(b,side)?battleRandom(b,3):null;b.skills.tactics.persuasion[side]=roll;note(b,'军师技 #'+sequence+(roll===0?' 劝降请求已接受':' 劝降未成功'))}
 else note(b,'军师技 #'+sequence+' 已执行');
 rebuildOpeningWise(b);
 if(chosenWise(b,side)!==entry.execute)note(b,'本次计策被敌军化解');
 if(entry.execute===57&&rawWise(b,other(side)))note(b,'已化解敌方军师技');
}
export function validateSkills(w:CampaignWorld,b:BattleState,s?:ScenarioSource,catalog?:ContentCatalog):boolean{
 try{
  const st=b.skills;
  if(!st||st.rules!==SKILL_RULES||!Array.isArray(st.books)||st.books.length!==2||!Array.isArray(st.wiseUsed)||st.wiseUsed.length!==2||!Array.isArray(st.wiseRoll)||st.wiseRoll.length!==2||!Array.isArray(st.readyAt)||st.readyAt.length!==2||!st.readyAt.every(n=>int(n,0,b.tick+40))||!Array.isArray(st.freezeUntil)||st.freezeUntil.length!==2||!st.freezeUntil.every(n=>int(n,0,b.tick+25))||!Array.isArray(st.casts)||st.casts.length>4096||st.nextSerial!==st.casts.length+1||!Array.isArray(st.tasks)||st.tasks.length>2||!Array.isArray(st.traps)||st.traps.length>16||!Array.isArray(st.hazards)||st.hazards.length>16||!validateTactics(w,b,s)||!Array.isArray(st.recovery)||st.recovery.length!==2)return false;
  if(s&&catalog&&JSON.stringify(st.books)!==JSON.stringify(newSkills(w,s,b,catalog).books))return false;
  const expectedReady=[0,0];
  const values=b.sides.map(side=>{
   const r=w.generals.find(g=>g.id===side.generalId)?.runtime;if(!r)throw Error('missing general');
   return {maxHP:r.maxHP,maxMP:r.maxMP,mp:side.initialMP,attackIndex:150,hitBonus:0,initialLoss:0,spawned:0};
  });
  for(const side of [0,1] as const){
   const book=st.books[side];if(!book||!w.generals.some(g=>g.id===book.advisorId)||!Array.isArray(book.magic)||!Array.isArray(book.wise)||new Set(book.magic.map(e=>e.sequence)).size!==book.magic.length||new Set(book.wise.map(e=>e.sequence)).size!==book.wise.length)return false;
   for(const e of book.magic){const row=MAGIC_BINDINGS.find(r=>r[0]===e.sequence);if(!row||row[1]!==e.callSign||row[2]!==e.family||e.kind!==magicKind(e.sequence)||!int(e.mp,1,32767)||!int(e.power,0,10000)||!int(e.attack,0,32767))return false}
   if(book.wise.some(e=>!int(e.sequence,1,67)||!int(e.execute,1,67)||e.supported!==wiseSupported(e.execute)))return false;
   const chosen=st.wiseUsed[side];if(chosen===null){if(st.wiseRoll[side]!==null)return false;continue}
   const e=book.wise.find(e=>e.sequence===chosen&&e.supported);if(!e)return false;if(e.execute===64?!int(st.wiseRoll[side],0,2):st.wiseRoll[side]!==null)return false;
   const execute=chosenWise(b,side),m=modifiers(execute),v=values[side],op=values[other(side)];
   if(m.hpPct)v.maxHP=Math.min(32767,v.maxHP+Math.trunc(v.maxHP*m.hpPct/100));
   if(m.mpPct){const d=Math.min(32767-v.maxMP,Math.trunc(v.maxMP*m.mpPct/100));v.maxMP+=d;v.mp+=d}
   if(execute>=21&&execute<=23)v.attackIndex+=m.attack;
   if(execute>=24&&execute<=26)op.attackIndex-=m.attack;
   if(execute>=27&&execute<=29){v.attackIndex+=m.attack;op.attackIndex-=m.attack}
   v.hitBonus+=m.hit;
   if(m.lossPct)op.initialLoss=Math.trunc(b.sides[other(side)].initialFirst*m.lossPct/100)+Math.trunc(b.sides[other(side)].initialSecond*m.lossPct/100);
  }
  let active:CastRecord|null=null,previousEnd=0;
  for(const [i,c] of st.casts.entries()){
   if(c.serial!==i+1||!int(c.side,0,1)||!int(c.started,previousEnd,b.tick)||!['active','completed','no-effect','interrupted'].includes(c.status)||!int(c.affected,0,4096+32767+50))return false;
   const entry=st.books[c.side].magic.find(e=>e.sequence===c.sequence);
   if(!entry||entry.kind==='unsupported'||c.paid!==entry.mp)return false;
   if(c.started<expectedReady[c.side]||chosenWise(b,other(c.side))===64&&st.wiseRoll[other(c.side)]===0)return false;
   if(c.status==='active'){if(active||c.ended!==null||i!==st.casts.length-1||b.result)return false;active=c}
   else{if(!int(c.ended,c.started,b.tick)||c.status==='completed'&&c.affected===0||c.status==='no-effect'&&c.affected!==0)return false;previousEnd=c.ended;expectedReady[c.side]=c.ended+cooldown(b,c.side,entry)}
   const profile=extraProfile(entry.sequence);
   const max=profile?profile.kind==='trap'?8:profile.kind==='hazard'?1:profile.kind==='area'?4096:profile.kind==='combo'?4096+entry.attack+(entry.sequence===44?50:0):['volley','charge','burst','orbit','duel'].includes(profile.kind)?4096+entry.attack:4096+32767:entry.kind==='summon'?SUMMON_CAP[entry.sequence]:entry.kind==='freeze'?200:entry.attack;
   if(c.affected>max)return false;
   if(c.hazardHits!==undefined&&(entry.kind!=='hazard'||c.affected!==1||!int(c.hazardHits,0,4096+entry.attack)))return false;
   if(entry.kind==='hazard'&&c.affected===1&&c.hazardHits===undefined)return false;
   if(c.drain!==undefined&&(!c.drain||entry.sequence!==44||!int(c.drain.tick,c.started+1,c.ended??b.tick)||!int(c.drain.amount,0,50)||c.drain.amount>c.affected))return false;
   if(entry.sequence===44&&c.status==='completed'&&c.drain===undefined&&b.result===null)return false;
   // MP is replayed against recovery pulses below; payment may use regenerated MP.
   if(entry.kind==='summon')values[c.side].spawned+=c.affected;
  }
  if(!!active!==!!st.tasks.length||st.readyAt.some((v,i)=>v!==expectedReady[i]))return false;
  if(active){
   const e=st.books[active.side].magic.find(e=>e.sequence===active!.sequence)!;
   if(st.tasks.filter(t=>t.role==='root').length!==1||new Set(st.tasks.map(t=>t.id)).size!==st.tasks.length)return false;
   for(const t of st.tasks){
    if(t.serial!==active.serial||!['root','effect'].includes(t.role)||t.id!==b.id+'/skill/'+active.serial+'/'+t.role||!int(t.delay,0,3)||!int(t.remaining,0,32767)||!int(t.x,0,70)||!int(t.y,0,13))return false;
    if(t.role==='effect'&&(e.kind==='volley'||e.kind==='charge')?typeof t.majorHit!=='boolean':t.majorHit!==undefined)return false;
    if(t.role==='root'?(t.rootName!=='Cast:'+e.callSign||!['prepare','waiting','recover'].includes(t.phase)||t.remaining!==0):(t.rootName!==effectName(e)||t.phase!=='effect'||t.remaining<1))return false;
   }
   const root=st.tasks.find(t=>t.role==='root')!;
   if(st.tasks.length===2&&root.phase!=='waiting')return false;
   const effect=st.tasks.find(t=>t.role==='effect');if(active.drain&&effect)return false;
   const profile=extraProfile(e.sequence);const limit=profile?profile.kind==='sweep'?71:profile.kind==='hazard'?1:profile.pulses:e.kind==='heal'?e.attack:e.kind==='summon'?SUMMON_CAP[e.sequence]:e.kind==='projectile'?71:1;
   if(effect&&(effect.remaining>limit||!profile&&e.kind!=='projectile'&&e.kind!=='freeze'&&effect.remaining+active.affected>limit||profile?.kind==='trap'&&effect.remaining+active.affected>8))return false;
  }
  const trapIds=new Set<string>(),trapCells=new Set<string>(),trapCounts=new Map<number,number>();
  for(const t of st.traps){
   const cast=st.casts.find(c=>c.serial===t.serial);
   const e=cast&&st.books[cast.side].magic.find(x=>x.sequence===cast.sequence);
   const slot=[0,2,4,6,7,9,11,13].indexOf(t.y);
   if(!cast||e?.kind!=='trap'||cast.side!==t.side||slot<0||t.x!==(t.side===0?25:45)||t.id!==b.id+'/trap/'+t.serial+'/'+slot||trapIds.has(t.id)||trapCells.has(t.x+','+t.y)||!int(t.remaining,1,3)||t.occupantId!==null&&!b.units.some(u=>u.id===t.occupantId&&u.side!==t.side))return false;
   trapIds.add(t.id);trapCells.add(t.x+','+t.y);trapCounts.set(t.serial,(trapCounts.get(t.serial)??0)+1);
   if(trapCounts.get(t.serial)!>cast.affected)return false;
  }
  const hazardIds=new Set<string>();
  for(const h of st.hazards){
   const cast=st.casts.find(c=>c.serial===h.serial),entry=cast&&st.books[cast.side].magic.find(e=>e.sequence===cast.sequence);
   const p=entry&&extraProfile(entry.sequence);
   if(!cast||!p||p.kind!=='hazard'||cast.side!==h.side||cast.affected!==1||h.id!==b.id+'/hazard/'+cast.serial||hazardIds.has(h.id)||!int(h.x,0,70)||!int(h.y,0,13)||!int(h.created,cast.started+1,cast.ended??b.tick)||!int(h.remaining,1,p.pulses)||h.nextTick!==h.created+2+6*(p.pulses-h.remaining)||h.nextTick<b.tick&&!b.result)return false;
   hazardIds.add(h.id);
  }
  for(const side of [0,1] as const){
   const v=values[side],r=b.sides[side],rec=st.recovery[side],spec=recoverySpec(b,side);
   if(!rec||!int(rec.acc,0,6000)||!int(rec.hpRestored,0,b.tick)||!int(rec.mpRestored,0,b.tick))return false;
   let acc=0,mp=v.mp,mpRestored=0,pulses=0;
   const casts=st.casts.filter(c=>c.side===side),drains=st.casts.filter(c=>c.side!==side&&c.drain).map(c=>c.drain!);let cursor=0,drainCursor=0;
   for(let tick=0;tick<=b.tick;tick++){
    if(tick>0&&spec){acc+=spec.rate;if(acc>6000){acc-=6000;pulses++;if(spec.key==='mp'&&mp<v.maxMP){mp++;mpRestored++}}}
    while(drainCursor<drains.length&&drains[drainCursor].tick===tick){const d=drains[drainCursor++];if(d.amount!==Math.min(50,mp))return false;mp-=d.amount}
    while(cursor<casts.length&&casts[cursor].started===tick){mp-=casts[cursor++].paid;if(mp<0)return false}
   }
   if(cursor!==casts.length||drainCursor!==drains.length||rec.acc!==acc||rec.mpRestored!==mpRestored||(spec?.key==='hp'?rec.hpRestored>pulses:rec.hpRestored!==0))return false;
   v.mp=mp;
  }
  for(const side of [0,1] as const){
   const v=values[side],r=b.sides[side],units=b.units.filter(u=>u.side===side),troops=alive(b,side);
   if(r.maxHP!==v.maxHP||r.maxMP!==v.maxMP||r.mp!==v.mp||r.attackIndex!==v.attackIndex||r.hitBonus!==v.hitBonus||units.length!==r.initialFirst+r.initialSecond+1+v.spawned||units.filter(u=>u.deathTick===0).length!==v.initialLoss||troops.filter(u=>u.troopClass===1).length>Math.min(100,r.level*5)||troops.filter(u=>u.troopClass===2).length>Math.min(100,Math.max(0,(r.level-20)*5)))return false;
  }
  return true;
 }catch{return false}
}
