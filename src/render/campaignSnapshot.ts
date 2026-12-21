import {SOURCE_MAP,sourceMapPoint} from './sourceMap.ts';
import {currentLeader} from '../domain/chronicle.ts';
import {armyPosition} from '../domain/strategy.ts';
import type {CampaignWorld,ScenarioSource} from '../domain/campaign.ts';
import type {RenderSnapshot,RenderEntity} from './contracts.ts';
export function campaignSnapshot(w:CampaignWorld,s:ScenarioSource):RenderSnapshot{
  const point=sourceMapPoint;
  const entities:RenderEntity[]=w.cities.map(c=>{const src=s.cities.find(x=>x.id===c.sourceId);if(!src)throw Error('missing city');return {id:c.id,kind:'city',name:src.name,...point(src.x,src.y),side:c.ownerId===null?2:c.ownerId===w.playerKingId?0:1,factionKey:c.ownerId?.slice(w.worldId.length+1),factionName:s.kings.find(k=>w.worldId+'/'+k.id===c.ownerId)?.name,auxiliary:src.flags!==4}});
  for(const a of w.strategy.armies){
    const [x,y]=armyPosition(s,a),general=w.generals.find(g=>g.id===a.commanderId);
    const name=s.generals.find(g=>g.id===general?.sourceId)?.name??'軍團';
    entities.push({id:a.id,kind:'army',name:name+'軍',...point(x,y),side:a.kingId===w.playerKingId?0:1,factionKey:a.kingId.slice(w.worldId.length+1),factionName:s.kings.find(k=>w.worldId+'/'+k.id===a.kingId)?.name});
  }
  const own=w.cities.filter(c=>c.ownerId===w.playerKingId&&s.cities.some(x=>x.id===c.sourceId&&x.flags===4)),ruler=currentLeader(w,s,w.playerKingId);
  const factions=w.chronicle.factions.filter(f=>f.status==='active'||f.status==='exiled').length;
  return {hud:{title:s.name,subtitle:w.year+'年 · '+(s.generals.find(g=>g.id===ruler?.sourceId)?.name??'无有效君主'),stats:[{label:'城池',value:own.length+'/48'},{label:'武将',value:String(w.generals.filter(g=>g.kingId===w.playerKingId&&g.status==='登').length)},{label:'军团',value:String(w.strategy.armies.filter(a=>a.kingId===w.playerKingId).length)},{label:'城池资金',value:own.reduce((a,c)=>a+c.money,0).toLocaleString('en-US')},{label:'普通势力',value:String(factions)}],ending:w.chronicle.ending?.result},worldId:w.worldId,revision:w.revision,scene:'strategy',mapProjection:SOURCE_MAP.id,
    entities,
    routes:s.routes.map(r=>({from:w.worldId+'/'+r.from,to:w.worldId+'/'+r.to,points:r.points.map(([x,y])=>point(x,y))}))};
}
