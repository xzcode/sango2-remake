import {CombatTrace} from './combatTrace.ts';
import {requireRunning} from './chronicle.ts';
import {sideTactics,openingTactics,tacticalOrder,tacticalBlocked,tacticalHitAdjustment,tacticalDamage} from './tactics.ts';
import {newSkills,battleRandom,queueMagic,advanceSkillTasks,advanceTraps,advanceHazards,advanceRecovery,upgradeSkillState,interruptSkills,maybeNpcMagic,applyWiseEffect,validateSkills,type SkillState,type SkillImpact} from './skills.ts';
import type {ContentCatalog} from './general.ts';
import type {CampaignWorld,CampaignGeneral,ScenarioSource} from './campaign.ts';
import {inspectEncounter} from './strategy.ts';

export const BATTLE_RULES='m5-grid-skill-tasks-v4';
export const COLS=71,ROWS=14,MAX_SOLDIERS=200,BATTLE_LIMIT=1200;
export type Side=0|1;
export type Order='hold'|'advance'|'charge'|'back'|'spread'|'converge'|'follow'|'withdraw';
export type UnitAction='idle'|'move'|'attack'|'pain'|'dead';
export type Unit={id:string;side:Side;kind:'general'|'soldier';slot:number;group:number;troopClass:0|1|2;x:number;y:number;alive:boolean;action:UnitAction;cooldown:number;targetId:string|null;deathTick:number|null};
export type BattleSide={kingId:string;generalId:string;formation:number;force:number;str:number;level:number;initialHP:number;initialMP:number;maxHP:number;maxMP:number;hp:number;mp:number;hitBonus:number;initialFirst:number;initialSecond:number;attackIndex:number;orders:Order[]};
export type BattleResult={winner:Side|null;reason:'general-defeat'|'withdrawal'|'time-limit';tick:number};
export type BattleState={id:string;rules:string;worldId:string;encounterId:string;startRevision:number;tick:number;limit:number;terrain:'city'|'field';playerSide:Side;rng:[number,number];sides:[BattleSide,BattleSide];units:Unit[];result:BattleResult|null;log:string[];skills:SkillState};
const int=(x:unknown,min:number,max:number):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min&&x<=max;
const ORDERS:readonly Order[]=['hold','advance','charge','back','spread','converge','follow','withdraw'];
const opposite=(s:Side):Side=>s===0?1:0;
const singleBit=(n:number,max:number)=>int(n,1,max)&&(n&(n-1))===0;
const pos=(x:number,y:number)=>y*COLS+x;
const distance=(a:Pick<Unit,'x'|'y'>,b:Pick<Unit,'x'|'y'>)=>Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y));
const validPos=(x:number,y:number)=>int(x,0,COLS-1)&&int(y,0,ROWS-1);
const playable=(g:CampaignGeneral)=>g.admission==='source-initial'&&g.status==='登'&&g.kingId!==null&&g.runtime!==null&&g.runtime.hp>0&&g.runtime.firstTroops!==null&&g.runtime.secondTroops!==null;
export function battleRoster(w:CampaignWorld,encounterId:string,allowNpc=false){
 const e=inspectEncounter(w,encounterId,allowNpc);
 const attackers=e.attackers.filter(playable),defenders=e.defenders.filter(playable);
 const enemyKing='ownerId' in e.target?e.target.ownerId:e.target.kingId;
 const playerSide:Side=e.attacker.kingId===w.playerKingId||allowNpc&&enemyKing!==w.playerKingId?0:1;
 return {encounter:e.encounter,attackers,defenders,playerSide,player:playerSide===0?attackers:defenders,enemy:playerSide===0?defenders:attackers};
}
// Nine distinct engineering opening patterns. Preserve the source bit, not a claimed mapping to native 33 layouts.
export function formationCells(mask:number,side:Side,count:number):readonly {x:number;y:number;group:number}[]{
 if(!singleBit(mask,256)||!int(count,0,MAX_SOLDIERS))throw Error('invalid formation or troop count');
 const type=Math.log2(mask),cells:{x:number;y:number;rank:number;group:number}[]=[];
 for(let col=3;col<=19;col++)for(let y=0;y<ROWS;y++){
  const d=Math.abs(y-6.5),front=19-col;
  const scores=[front*2+d/20,Math.hypot(front-5,d*1.3),front+d*1.6,front+Math.abs(front-d*1.7)*2,front+Math.abs(d-3.5)*2,front+Math.abs(d-Math.min(6.5,front*.65))*1.7,front+Math.abs(d-5.5)*1.5,front*1.1+d*.4+(y<7?0:2),front+d*2.6];
  cells.push({x:side===0?col:COLS-1-col,y,rank:scores[type],group:1+Math.min(6,Math.floor(y/2))});
 }
 return cells.sort((a,b)=>a.rank-b.rank||a.y-b.y||a.x-b.x).slice(0,count).map(({x,y,group})=>({x,y,group}));
}
function unitsFor(id:string,side:Side,b:BattleSide):Unit[]{
 const make=(slot:number,kind:Unit['kind'],group:number,troopClass:Unit['troopClass'],x:number,y:number):Unit=>({id:id+'/'+side+'/'+slot,side,kind,slot,group,troopClass,x,y,alive:true,action:'idle',cooldown:0,targetId:null,deathTick:null});
 const list=[make(0,'general',0,0,side===0?1:COLS-2,6)];
 for(const [index,c] of formationCells(b.formation,side,b.initialFirst+b.initialSecond).entries())list.push(make(index+1,'soldier',c.group,index<b.initialFirst?1:2,c.x,c.y));
 return list;
}
function sideFrom(g:CampaignGeneral,formation:number,player:boolean):BattleSide{
 const r=g.runtime;if(!r||!playable(g)||!singleBit(formation,256)||(formation!==r.formationSelected&&(r.formationAllowed&formation)===0))throw Error('invalid battle general or formation');
 if(r.firstTroops!+r.secondTroops!>MAX_SOLDIERS)throw Error('troop limit exceeded');
 return {kingId:g.kingId!,generalId:g.id,formation,force:r.forceSelected,str:r.str,level:r.level,initialHP:r.hp,initialMP:r.mp,maxHP:r.maxHP,maxMP:r.maxMP,hp:r.hp,mp:r.mp,hitBonus:0,initialFirst:r.firstTroops!,initialSecond:r.secondTroops!,attackIndex:150,orders:Array.from({length:8},(_,i)=>player?'hold':i===0?'hold':'charge')};
}
type Envelope={worldId:string;expectedRevision:number;issuerKingId:string};
function guard(w:CampaignWorld,c:Envelope){
 requireRunning(w);if(c.worldId!==w.worldId||c.expectedRevision!==w.revision||c.issuerKingId!==w.playerKingId||w.revision>=Number.MAX_SAFE_INTEGER)throw Error('stale or unauthorized battle command');
}
export function startBattle(w:CampaignWorld,s:ScenarioSource,c:Envelope&{encounterId:string;generalId:string;formation:number},catalog?:ContentCatalog,autonomous=false):CampaignWorld{
 guard(w,c);if(w.scenarioId!==s.id||w.battle||w.civic.yearDue)throw Error('battle unavailable');
 const roster=battleRoster(w,c.encounterId,autonomous);
 if(roster.encounter.state!=='preparation')throw Error('prepare encounter first');
 const own=roster.player.find(g=>g.id===c.generalId);
 const enemy=roster.enemy.find(g=>g.runtime&&g.runtime.hp>0);
 if(!own||!enemy)throw Error('both sides require a living current general; undefended entry deferred to settlement');
 const player=sideFrom(own,c.formation,true),opponent=sideFrom(enemy,enemy.runtime!.formationSelected,false);
 const sides:[BattleSide,BattleSide]=roster.playerSide===0?[player,opponent]:[opponent,player];
 const id=w.worldId+'/battle/'+(w.revision+1);
 const battle:BattleState={id,rules:BATTLE_RULES,worldId:w.worldId,encounterId:c.encounterId,startRevision:w.revision+1,tick:0,limit:BATTLE_LIMIT,terrain:roster.encounter.kind==='city'?'city':'field',playerSide:roster.playerSide,rng:[...w.civic.rng],sides,units:[...unitsFor(id,0,sides[0]),...unitsFor(id,1,sides[1])],result:null,log:[],skills:null!};
 battle.skills=newSkills(w,s,battle,catalog);
 const npc=opposite(battle.playerSide),wise=battle.skills.books[npc].wise.find(e=>e.supported);
 if(wise)applyWiseEffect(battle,npc,wise.sequence);
 if(autonomous){
  const ownWise=battle.skills.books[battle.playerSide].wise.find(e=>e.supported);
  if(ownWise)applyWiseEffect(battle,battle.playerSide,ownWise.sequence);
  for(const side of battle.sides)side.orders.fill('charge');
 }
 return {...w,revision:w.revision+1,battle};
}
// Internal NPC encounter entry uses the same source eligibility and tactical engine.
export function startNpcBattle(w:CampaignWorld,s:ScenarioSource,encounterId:string,catalog:ContentCatalog):CampaignWorld{
 const current=inspectEncounter(w,encounterId,true),r=battleRoster(w,encounterId,true);
 const enemy='ownerId' in current.target?current.target.ownerId:current.target.kingId;
 if(current.attacker.kingId===w.playerKingId||enemy===w.playerKingId)throw Error('玩家遭遇不可自动消耗');
 const general=r.attackers[0];if(!general?.runtime||!r.defenders.length)throw Error('无可交战武将');
 const n={...w,strategy:{...w.strategy,encounters:w.strategy.encounters.map(e=>e.id===encounterId?{...e,state:'preparation' as const}:e)}};
 return startBattle(n,s,{worldId:n.worldId,expectedRevision:n.revision,issuerKingId:n.playerKingId,encounterId,generalId:general.id,formation:general.runtime.formationSelected},catalog,true);
}
export function battleCounts(b:BattleState,side:Side){
 const alive=b.units.filter(u=>u.side===side&&u.kind==='soldier'&&u.alive);
 return {first:alive.filter(u=>u.troopClass===1).length,second:alive.filter(u=>u.troopClass===2).length,total:alive.length};
}
export function setBattleOrder(w:CampaignWorld,c:Envelope&{battleId:string;group:number|'all-soldiers'|'all';order:Order}):CampaignWorld{
 guard(w,c);const b=w.battle;if(!b||b.id!==c.battleId||b.result||!ORDERS.includes(c.order))throw Error('battle command unavailable');
 const groups=c.group==='all-soldiers'?[1,2,3,4,5,6,7]:c.group==='all'?[0,1,2,3,4,5,6,7]:int(c.group,0,7)?[c.group]:[];
 if(b.sides[b.playerSide].orders[0]==='withdraw'||sideTactics(b,b.playerSide).persuaded)throw Error('withdrawal already committed');
 if(!groups.length||c.order==='withdraw'&&c.group!=='all'||c.order!=='withdraw'&&c.group==='all'||c.group===0&&['follow','spread','converge'].includes(c.order))throw Error('unsupported order/group');
 const battle=structuredClone(b);
 for(const g of groups)battle.sides[b.playerSide].orders[g]=c.order;
 return {...w,revision:w.revision+1,battle};
}
function reformUnits(battle:BattleState,side:Side,formation:number){
 const data=battle.sides[side];data.formation=formation;
 const cells=formationCells(formation,side,data.initialFirst+data.initialSecond);
 for(const u of battle.units.filter(u=>u.side===side&&u.kind==='soldier')){
  const cell=cells[u.slot-1];u.x=cell.x;u.y=cell.y;u.group=cell.group;
 }
 battle.skills.tactics.reselected[side]=true;
}
// Late selection is an explicit remake consumer of WISE34: re-form the selected
// officer's opening troops once, after seeing the opponent. No new unit identities.
export function reformBattle(w:CampaignWorld,c:Envelope&{battleId:string;formation:number}):CampaignWorld{
 guard(w,c);const b=w.battle;
 if(!b||b.id!==c.battleId||b.tick!==0||b.result||b.skills.casts.length||!sideTactics(b,b.playerSide).reselect||b.skills.tactics.reselected[b.playerSide])throw Error('无法后选出阵');
 const side=b.playerSide,r=w.generals.find(g=>g.id===b.sides[side].generalId)?.runtime;
 if(!r||!singleBit(c.formation,256)||(c.formation!==r.formationSelected&&!(r.formationAllowed&c.formation)))throw Error('阵型未学习');
 const battle=structuredClone(b);reformUnits(battle,side,c.formation);
 return {...w,revision:w.revision+1,battle};
}
export function castBattleMagic(w:CampaignWorld,c:Envelope&{battleId:string;sequence:number}):CampaignWorld{
 guard(w,c);const b=w.battle;if(!b||b.id!==c.battleId)throw Error('battle unavailable');
 const battle=structuredClone(b);queueMagic(battle,battle.playerSide,c.sequence);return {...w,revision:w.revision+1,battle};
}
export function useBattleWise(w:CampaignWorld,c:Envelope&{battleId:string;sequence:number}):CampaignWorld{
 guard(w,c);const b=w.battle;if(!b||b.id!==c.battleId)throw Error('battle unavailable');
 const battle=structuredClone(b);applyWiseEffect(battle,battle.playerSide,c.sequence);return {...w,revision:w.revision+1,battle};
}
export function migrateBattleSkills(w:CampaignWorld,s:ScenarioSource,catalog:ContentCatalog){
 const b=w.battle;if(!b)return;
 if(b.rules!=='m4-grid-c1-hit-engineering-scheduler-v1')throw Error('invalid legacy battle rules');
 b.rules=BATTLE_RULES;
 for(const side of b.sides){const r=w.generals.find(g=>g.id===side.generalId)?.runtime;if(!r)throw Error('invalid legacy general');side.maxHP=r.maxHP;side.maxMP=r.maxMP;side.hitBonus=0}
 b.skills=newSkills(w,s,b,catalog);
}
export function migrateV6Battle(w:CampaignWorld,s:ScenarioSource,catalog:ContentCatalog,version=6){
 const b=w.battle;if(!b)return;
 if(b.rules!==(version===6?'m5-grid-skill-tasks-v1':version===7?'m5-grid-skill-tasks-v2':'m5-grid-skill-tasks-v3'))throw Error('invalid legacy battle rules');
 upgradeSkillState(w,s,b,catalog);b.rules=BATTLE_RULES;
}
const rand=battleRandom;
export function hitThreshold(attacker:Unit,target:Unit,sides:BattleState['sides']){
 const a=sides[attacker.side],d=sides[target.side];let t=attacker.kind==='general'?(target.kind==='general'?150+Math.trunc((a.str-d.str)/2):150+Math.trunc(a.str/(target.troopClass===2?3:2))):target.kind==='general'?150-Math.trunc(d.str*20/100):a.attackIndex;
 if(attacker.kind==='general')t+=a.hitBonus;
 return target.action==='move'?Math.trunc(t*2/3):t;
}
function hits(b:BattleState,a:Unit,t:Unit){const n=hitThreshold(a,t,b.sides)+tacticalHitAdjustment(b,sideTactics(b,a.side),a);return rand(b,300)<n||(a.kind==='soldier'&&a.troopClass===2&&rand(b,300)<Math.trunc(n*2/3))}
function damage(b:BattleState,a:Unit){
 const side=b.sides[a.side];
 if(a.kind==='general'){const h=Math.trunc(side.str/2);return Math.max(1,Math.trunc((h+rand(b,side.str-h))/10))}
 return Math.max(1,Math.trunc((a.troopClass===2?Math.trunc(side.attackIndex*120/100):side.attackIndex)*4/192));
}
function note(b:BattleState,msg:string){b.log.push(msg);if(b.log.length>24)b.log.shift()}
function kill(b:BattleState,u:Unit,occupied:Map<number,Unit>){
 u.alive=false;u.action='dead';u.targetId=null;u.deathTick=b.tick;u.cooldown=0;occupied.delete(pos(u.x,u.y));
 if(u.kind==='general'){b.sides[u.side].hp=0;b.result={winner:opposite(u.side),reason:'general-defeat',tick:b.tick};note(b,'主将败阵')}
}
function strike(b:BattleState,a:Unit,t:Unit,occupied:Map<number,Unit>,trace?:CombatTrace){
 if(!hits(b,a,t)){trace?.emit(b,'miss',t,a);return;}
 if(t.kind==='soldier'){kill(b,t,occupied);trace?.emit(b,'hit',t,a,undefined,true);return}
 const s=b.sides[t.side],before=s.hp;s.hp=Math.max(0,s.hp-tacticalDamage(b,t,damage(b,a)));t.action='pain';
 if(s.hp===0)kill(b,t,occupied);
 trace?.emit(b,'hit',t,a,before-s.hp,!t.alive);
}
const range=(b:BattleState,u:Unit)=>u.kind==='soldier'&&[8,2048].includes(b.sides[u.side].force)?3:1;
function nearest(b:BattleState,u:Unit,enemies:Unit[],preferGeneral=false){
 let target:Unit|undefined,best=Infinity;
 for(const e of enemies){if(!e.alive)continue;const d=distance(u,e)+(preferGeneral&&e.kind==='soldier'?2:0);if(d<best){best=d;target=e}}
 return target;
}
function move(u:Unit,goal:{x:number;y:number},occupied:Map<number,Unit>){
 if(distance(u,goal)===0)return false;
 const options:{x:number;y:number;score:number}[]=[];
 for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
  if(!dx&&!dy)continue;const x=u.x+dx,y=u.y+dy;
  if(!validPos(x,y)||occupied.has(pos(x,y)))continue;
  const score=Math.abs(x-goal.x)+Math.abs(y-goal.y);
  if(score<Math.abs(u.x-goal.x)+Math.abs(u.y-goal.y))options.push({x,y,score});
 }
 options.sort((a,b)=>a.score-b.score||Math.abs(a.y-goal.y)-Math.abs(b.y-goal.y)||a.y-b.y||a.x-b.x);
 const p=options[0];if(!p)return false;
 occupied.delete(pos(u.x,u.y));u.x=p.x;u.y=p.y;occupied.set(pos(u.x,u.y),u);u.action='move';return true;
}
function step(b:BattleState,autonomous=false,trace?:CombatTrace){
 b.tick++;trace?.begin(b.tick);
 if(b.tick===1)openingTactics(b);
 advanceRecovery(b);
 const hurt=(target:Unit,amount:number,impact?:SkillImpact)=>{
  if(!target.alive||amount<=0)return;
  const occupied=new Map(b.units.filter(u=>u.alive).map(u=>[pos(u.x,u.y),u]));
  if(target.kind==='soldier'){kill(b,target,occupied);trace?.emit(b,'skill-hit',target,undefined,undefined,true,impact);return}
  const s=b.sides[target.side],before=s.hp;s.hp=Math.max(0,s.hp-tacticalDamage(b,target,amount));target.action='pain';
  if(s.hp===0)kill(b,target,occupied);
  trace?.emit(b,'skill-hit',target,undefined,before-s.hp,!target.alive,impact);
 };
 advanceSkillTasks(b,hurt);
 if(b.result)return;
 maybeNpcMagic(b,autonomous);
 const active=b.units.filter(u=>u.alive),occupied=new Map(active.map(u=>[pos(u.x,u.y),u]));
 const byId=new Map(b.units.map(u=>[u.id,u])),sides=[active.filter(u=>u.side===0),active.filter(u=>u.side===1)];
 const tactics=[sideTactics(b,0),sideTactics(b,1)] as const;
 const order=[...active].sort((a,c)=>((a.side+b.tick)%2)-((c.side+b.tick)%2)||a.slot-c.slot);
 for(const u of order){
  if(!u.alive||b.result)continue;
  const side=b.sides[u.side],tactic=tactics[u.side],command=tacticalOrder(tactic,u,side.orders[u.group],b.tick),enemy=sides[opposite(u.side)];
  const withdrawing=command==='withdraw';
  if(u.kind==='soldier'&&b.tick<b.skills.freezeUntil[u.side]||!withdrawing&&tacticalBlocked(tactic,u,b.tick)){
   u.targetId=null;u.action='idle';continue;
  }
  if(u.targetId!==null){
   const t=byId.get(u.targetId);u.targetId=null;
   if(t?.alive&&t.side!==u.side&&distance(u,t)<=range(b,u)&&!withdrawing){u.action='attack';strike(b,u,t,occupied,trace)}
   else u.action='idle';
   u.cooldown=2;continue;
  }
  if(u.cooldown>0){u.cooldown--;u.action='idle';continue}
  u.action='idle';
  if(withdrawing||command==='back'){
   const x=u.side===0?0:COLS-1;
   if(withdrawing&&u.kind==='general'&&u.x===x){b.result={winner:opposite(u.side),reason:'withdrawal',tick:b.tick};note(b,'主将撤离战场');break}
   move(u,{x,y:u.y},occupied);if(withdrawing&&tactic.escape)move(u,{x,y:u.y},occupied);continue;
  }
  const t=nearest(b,u,enemy,command==='charge');
  if(t&&distance(u,t)<=range(b,u)){u.targetId=t.id;u.action='attack';trace?.emit(b,'attack',t,u);continue}
  const general=sides[u.side].find(x=>x.kind==='general'&&x.alive);
  const npcGeneral=u.side!==b.playerSide&&u.kind==='general'&&command==='hold'&&!sides[u.side].some(x=>x.kind==='soldier'&&x.alive);
  if(command==='charge'||command==='advance'||npcGeneral){
   if(t)move(u,t,occupied);
  }else if(command==='spread')move(u,{x:u.x,y:u.y<7?0:ROWS-1},occupied);
  else if(command==='converge')move(u,{x:u.x,y:6},occupied);
  else if(command==='follow'&&general&&distance(u,general)>2)move(u,general,occupied);
 }
 if(!b.result)advanceTraps(b,hurt);
 if(!b.result)advanceHazards(b,hurt);
 if(!b.result&&b.tick>=b.limit){b.result={winner:null,reason:'time-limit',tick:b.tick};note(b,'战斗时间到')}
 if(b.result)interruptSkills(b);
}
export function advanceBattle(w:CampaignWorld,c:Envelope&{battleId:string;steps:number},autonomous=false):CampaignWorld{
 guard(w,c);const b=w.battle;if(!b||b.id!==c.battleId||!int(c.steps,1,120))throw Error('invalid battle step');
 if(b.result)return w;
 const battle=structuredClone(b);
 if(battle.tick===0){
  const npc=opposite(battle.playerSide);
  if(sideTactics(battle,npc).reselect&&!battle.skills.tactics.reselected[npc]){
   const r=w.generals.find(g=>g.id===battle.sides[npc].generalId)?.runtime;
   if(r){
    const enemyIndex=Math.log2(battle.sides[battle.playerSide].formation);
    const options=Array.from({length:9},(_,i)=>1<<((enemyIndex+4+i)%9)).filter(mask=>mask!==battle.sides[npc].formation&&(r.formationAllowed&mask)!==0);
    if(options.length)reformUnits(battle,npc,options[0]);
    else battle.skills.tactics.reselected[npc]=true;
    note(battle,'敌将已完成后选阵型');
   }
  }
 }
 const trace=autonomous?undefined:new CombatTrace();
 for(let i=0;i<c.steps&&!battle.result;i++)step(battle,autonomous,trace);
 trace?.finish(battle);
 return {...w,revision:w.revision+1,battle};
}
// M4 deliberately keeps result in the current world until M6 settlement. No strategic writes on combat ticks.
export function validateBattle(w:CampaignWorld,scenario?:ScenarioSource,catalog?:ContentCatalog):boolean{
 try{
  const b=w.battle;if(b===null)return true;
  if(!b||b.rules!==BATTLE_RULES||b.worldId!==w.worldId||!int(b.startRevision,1,w.revision)||b.id!==w.worldId+'/battle/'+b.startRevision||b.limit!==BATTLE_LIMIT||!int(b.tick,0,b.limit)||!int(b.playerSide,0,1)||!Array.isArray(b.rng)||b.rng.length!==2||!b.rng.every(n=>int(n,0,0xffffffff))||!Array.isArray(b.sides)||b.sides.length!==2||!Array.isArray(b.units)||b.units.length>4096)return false;
  const r=battleRoster(w,b.encounterId,true);if(r.encounter.state!=='preparation'||r.playerSide!==b.playerSide||b.terrain!==(r.encounter.kind==='city'?'city':'field'))return false;
  const ids=new Set<string>(),occupied=new Set<number>();
  for(const side of [0,1] as const){
   const s=b.sides[side],g=(side===0?r.attackers:r.defenders).find(g=>g.id===s.generalId),v=g?.runtime;
   if(!v||s.kingId!==g.kingId||s.str!==v.str||s.level!==v.level||s.initialHP!==v.hp||s.initialMP!==v.mp||s.initialFirst!==v.firstTroops||s.initialSecond!==v.secondTroops||s.force!==v.forceSelected||!singleBit(s.formation,256)||(s.formation!==v.formationSelected&&(s.formation&v.formationAllowed)===0)||!int(s.maxHP,s.initialHP,32767)||!int(s.maxMP,s.initialMP,32767)||!int(s.hp,0,s.maxHP)||!int(s.mp,0,s.maxMP)||!int(s.attackIndex,90,210)||!int(s.hitBonus,0,20)||!Array.isArray(s.orders)||s.orders.length!==8||!s.orders.every(o=>ORDERS.includes(o)))return false;
   const units=b.units.filter(u=>u.side===side);
   if(units.length<s.initialFirst+s.initialSecond+1||s.initialFirst+s.initialSecond>MAX_SOLDIERS||units.filter(u=>u.kind==='general').length!==1)return false;
   for(const u of units){
    if(!int(u.slot,0,units.length-1)||u.id!==b.id+'/'+side+'/'+u.slot||ids.has(u.id)||!validPos(u.x,u.y)||typeof u.alive!=='boolean'||!['idle','move','attack','pain','dead'].includes(u.action)||!int(u.cooldown,0,2))return false;
    if(u.slot===0?(u.kind!=='general'||u.group!==0||u.troopClass!==0||u.alive!==(s.hp>0)):(u.kind!=='soldier'||!int(u.group,1,7)||(![1,2].includes(u.troopClass)||u.slot<=s.initialFirst+s.initialSecond&&u.troopClass!==(u.slot<=s.initialFirst?1:2))))return false;
    ids.add(u.id);
    if(u.alive){const k=pos(u.x,u.y);if(occupied.has(k)||u.deathTick!==null||u.action==='dead')return false;occupied.add(k)}
    else if(!int(u.deathTick,0,b.tick)||u.action!=='dead'||u.targetId!==null)return false;
   }
  }
  if(ids.size!==b.units.length||b.units.some(u=>u.targetId!==null&&!b.units.some(t=>t.id===u.targetId&&t.side!==u.side)))return false;
  if(b.result===null){if(b.tick===b.limit||b.sides.some(s=>s.hp===0))return false}
  else{
   const z=b.result;if(z.tick!==b.tick||!['general-defeat','withdrawal','time-limit'].includes(z.reason))return false;
   if(z.reason==='time-limit'){if(z.winner!==null||b.tick!==b.limit||b.sides.some(s=>s.hp===0))return false}
   else if(!int(z.winner,0,1)||b.sides[z.winner].hp===0)return false;
   else if(z.reason==='general-defeat'&&b.sides[opposite(z.winner)].hp!==0)return false;
   else if(z.reason==='withdrawal'){const loser=opposite(z.winner),g=b.units.find(u=>u.side===loser&&u.kind==='general');if(!g?.alive||g.x!==(loser===0?0:COLS-1)||b.sides[loser].orders.some(o=>o!=='withdraw'))return false}
  }
  return Array.isArray(b.log)&&b.log.length<=24&&b.log.every(x=>typeof x==='string'&&x.length<=128)&&validateSkills(w,b,scenario,catalog);
 }catch{return false}
}
