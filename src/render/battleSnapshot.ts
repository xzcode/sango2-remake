import {officerArt,troopArt} from './visualProfiles.ts';
import {battleCounts} from '../domain/battle.ts';
import {battleCombatCues,type CombatPoint} from '../domain/combatTrace.ts';
import type {HudSide} from '../sceneHud.ts';
import type {CampaignWorld,ScenarioSource} from '../domain/campaign.ts';
import type {RenderSnapshot,RenderEffect,CombatVisualCue} from './contracts.ts';
export function battleSnapshot(w:CampaignWorld,s:ScenarioSource):RenderSnapshot{
 const b=w.battle;if(!b)throw Error('no current battle');
 const byId=new Map(b.units.map(u=>[u.id,u]));
 const names=b.sides.map(side=>s.generals.find(g=>g.id===w.generals.find(x=>x.id===side.generalId)?.sourceId)?.name??'主将');
 const officials=b.sides.map(side=>{const g=w.generals.find(x=>x.id===side.generalId),src=s.generals.find(x=>x.id===g?.sourceId);return officerArt(src?.sequence??src?.name??side.generalId,src?.str??side.str,src?.int??50)});
 const attacks=new Map<string,string>();
 const visualPoint=(u:CombatPoint)=>({id:u.id,x:(u.x-35)*.56,z:(6.5-u.y)*1.35,kind:u.kind});
 const combatCues:CombatVisualCue[]=battleCombatCues(b).map(c=>{
  const actor=c.actor;
  if(c.kind==='attack'&&actor)attacks.set(actor.id,c.id);
  const weapon:CombatVisualCue['weapon']=!actor?'other':actor.kind==='general'?officials[actor.side].key==='199'?'blade':officials[actor.side].key==='310'?'spear':'other':[1,4,128].includes(b.sides[actor.side].force)?'blade':b.sides[actor.side].force===2?'spear':b.sides[actor.side].force===8?'bow':b.sides[actor.side].force===16?'chain':b.sides[actor.side].force===32?'knife':b.sides[actor.side].force===64?'fist':b.sides[actor.side].force===256?'hammer':'other';
  return {...c,actor:actor?visualPoint(actor):undefined,target:visualPoint(c.target),weapon};
 });
 const effects:RenderEffect[]=b.skills.tasks.map(t=>{
  const cast=b.skills.casts.find(c=>c.serial===t.serial)!;
  const entry=b.skills.books[cast.side].magic.find(e=>e.sequence===cast.sequence)!;
  const g=b.units.find(u=>u.side===cast.side&&u.kind==='general')!;
  const x=t.role==='effect'&&['projectile','area','sweep','trap','strike','volley','burst','combo','orbit','charge','hazard','duel'].includes(entry.kind)?t.x:g.x,y=t.role==='effect'&&['projectile','area','sweep','trap','strike','volley','burst','combo','orbit','charge','hazard','duel'].includes(entry.kind)?t.y:g.y;
  return {id:t.id,kind:t.role==='root'?'cast':entry.kind==='unsupported'?'cast':entry.kind,x:(x-35)*.56,z:(6.5-y)*1.35,side:cast.side===b.playerSide?0:1,facing:cast.side===0?1:-1,family:entry.family,sequence:entry.sequence};
 });
 const retained=(serial:number,side:0|1)=>{const c=b.skills.casts.find(c=>c.serial===serial),e=c&&b.skills.books[side].magic.find(e=>e.sequence===c.sequence);return {family:e?.family,sequence:e?.sequence,facing:(side===0?1:-1) as 1|-1}};
 for(const t of b.skills.traps)effects.push({id:t.id,kind:'trap',x:(t.x-35)*.56,z:(6.5-t.y)*1.35,side:t.side===b.playerSide?0:1,...retained(t.serial,t.side)});
 for(const h of b.skills.hazards)effects.push({id:h.id,kind:'hazard',x:(h.x-35)*.56,z:(6.5-h.y)*1.35,side:h.side===b.playerSide?0:1,...retained(h.serial,h.side)});
 for(const side of [0,1] as const)if(b.skills.freezeUntil[side]>b.tick){
  const g=b.units.find(u=>u.side===side&&u.kind==='general')!;
  effects.push({id:b.id+'/freeze/'+side,kind:'freeze',x:(g.x-35)*.56,z:(6.5-g.y)*1.35,side:side===b.playerSide?0:1});
 }
 const sideHud=(side:0|1):HudSide=>{const v=b.sides[side];return {name:names[side],level:v.level,hp:v.hp,maxHP:v.maxHP,mp:v.mp,maxMP:v.maxMP,troops:battleCounts(b,side).total,capacity:Math.min(100,v.level*5)+Math.min(100,Math.max(0,(v.level-20)*5)),officer:officials[side],force:troopArt(v.force).label}};
 return {hud:{title:b.terrain==='city'?'城池攻防':'军团遭遇',subtitle:'即时战斗 · '+w.year+'年',stats:[],sides:[sideHud(b.playerSide),sideHud(b.playerSide===0?1:0)],timer:{tick:b.tick,limit:b.limit}},worldId:w.worldId,revision:w.revision,scene:'battle',sceneId:b.id,terrain:b.terrain,battleOutcome:b.result?(b.result.winner===null?'draw':b.result.winner===b.playerSide?'win':'loss'):undefined,effects,combatTick:b.tick,combatCues,routes:[],entities:b.units.map(u=>{
  const name=names[u.side];
  const target=u.targetId?byId.get(u.targetId):null;
  return {id:u.id,kind:u.kind,name:u.kind==='general'?name:troopArt(b.sides[u.side].force).label+' '+u.slot,forceMask:b.sides[u.side].force,officer:u.kind==='general'?officials[u.side]:undefined,facing:target&&target.x!==u.x?(target.x>u.x?1:-1):(u.side===0?1:-1),x:(u.x-35)*.56,z:(6.5-u.y)*1.35,side:u.side===b.playerSide?0:1,action:u.action,attackCue:u.action==='attack'?attacks.get(u.id):undefined,locomotion:b.sides[u.side].orders[u.group]==='charge'?'run':'walk',visible:u.alive||u.deathTick!==null&&b.tick-u.deathTick<6,troopClass:u.troopClass};
 })};
}
