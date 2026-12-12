import type {CampaignWorld,ScenarioSource} from '../domain/campaign.ts';
import type {RenderSnapshot} from './contracts.ts';
export function battleSnapshot(w:CampaignWorld,s:ScenarioSource):RenderSnapshot{
 const b=w.battle;if(!b)throw Error('no current battle');
 const names=b.sides.map(side=>s.generals.find(g=>g.id===w.generals.find(x=>x.id===side.generalId)?.sourceId)?.name??'主将');
 return {worldId:w.worldId,revision:w.revision,scene:'battle',sceneId:b.id,terrain:b.terrain,routes:[],entities:b.units.map(u=>{
  const name=names[u.side];
  return {id:u.id,kind:u.kind,name:u.kind==='general'?name:'士兵 '+u.slot,x:(u.x-35)*.56,z:(6.5-u.y)*1.35,side:u.side===b.playerSide?0:1,action:u.action,visible:u.alive||u.deathTick!==null&&b.tick-u.deathTick<6,troopClass:u.troopClass};
 })};
}
