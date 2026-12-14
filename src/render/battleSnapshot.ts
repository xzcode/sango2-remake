import {battleCounts} from '../domain/battle.ts';
import type {HudSide} from '../sceneHud.ts';
import type {CampaignWorld,ScenarioSource} from '../domain/campaign.ts';
import type {RenderSnapshot,RenderEffect} from './contracts.ts';
export function battleSnapshot(w:CampaignWorld,s:ScenarioSource):RenderSnapshot{
 const b=w.battle;if(!b)throw Error('no current battle');
 const names=b.sides.map(side=>s.generals.find(g=>g.id===w.generals.find(x=>x.id===side.generalId)?.sourceId)?.name??'主将');
 const effects:RenderEffect[]=b.skills.tasks.map(t=>{
  const cast=b.skills.casts.find(c=>c.serial===t.serial)!;
  const entry=b.skills.books[cast.side].magic.find(e=>e.sequence===cast.sequence)!;
  const g=b.units.find(u=>u.side===cast.side&&u.kind==='general')!;
  const x=t.role==='effect'&&['projectile','area','sweep','trap','strike','volley','burst','combo','orbit','charge','hazard','duel'].includes(entry.kind)?t.x:g.x,y=t.role==='effect'&&['projectile','area','sweep','trap','strike','volley','burst','combo','orbit','charge','hazard','duel'].includes(entry.kind)?t.y:g.y;
  return {id:t.id,kind:t.role==='root'?'cast':entry.kind==='unsupported'?'cast':entry.kind,x:(x-35)*.56,z:(6.5-y)*1.35,side:cast.side===b.playerSide?0:1};
 });
 for(const t of b.skills.traps)effects.push({id:t.id,kind:'trap',x:(t.x-35)*.56,z:(6.5-t.y)*1.35,side:t.side===b.playerSide?0:1});
 for(const h of b.skills.hazards)effects.push({id:h.id,kind:'hazard',x:(h.x-35)*.56,z:(6.5-h.y)*1.35,side:h.side===b.playerSide?0:1});
 for(const side of [0,1] as const)if(b.skills.freezeUntil[side]>b.tick){
  const g=b.units.find(u=>u.side===side&&u.kind==='general')!;
  effects.push({id:b.id+'/freeze/'+side,kind:'freeze',x:(g.x-35)*.56,z:(6.5-g.y)*1.35,side:side===b.playerSide?0:1});
 }
 const sideHud=(side:0|1):HudSide=>{const v=b.sides[side];return {name:names[side],level:v.level,hp:v.hp,maxHP:v.maxHP,mp:v.mp,maxMP:v.maxMP,troops:battleCounts(b,side).total,capacity:Math.min(100,v.level*5)+Math.min(100,Math.max(0,(v.level-20)*5))}};
 return {hud:{title:b.terrain==='city'?'城池攻防':'军团遭遇',subtitle:'即时战斗 · '+w.year+'年',stats:[],sides:[sideHud(b.playerSide),sideHud(b.playerSide===0?1:0)],timer:{tick:b.tick,limit:b.limit}},worldId:w.worldId,revision:w.revision,scene:'battle',sceneId:b.id,terrain:b.terrain,effects,routes:[],entities:b.units.map(u=>{
  const name=names[u.side];
  return {id:u.id,kind:u.kind,name:u.kind==='general'?name:'士兵 '+u.slot,x:(u.x-35)*.56,z:(6.5-u.y)*1.35,side:u.side===b.playerSide?0:1,action:u.action,visible:u.alive||u.deathTick!==null&&b.tick-u.deathTick<6,troopClass:u.troopClass};
 })};
}
