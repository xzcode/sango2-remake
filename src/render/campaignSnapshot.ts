import {armyPosition} from '../domain/strategy.ts';
import type {CampaignWorld,ScenarioSource} from '../domain/campaign.ts';
import type {RenderSnapshot,RenderEntity} from './contracts.ts';
export function campaignSnapshot(w:CampaignWorld,s:ScenarioSource):RenderSnapshot{
  const point=(x:number,y:number)=>({x:(x-640)/36,z:(480-y)/36});
  const entities:RenderEntity[]=w.cities.map(c=>{const src=s.cities.find(x=>x.id===c.sourceId);if(!src)throw Error('missing city');return {id:c.id,kind:'city',name:src.name,...point(src.x,src.y),side:c.ownerId===null?2:c.ownerId===w.playerKingId?0:1}});
  for(const a of w.strategy.armies){
    const [x,y]=armyPosition(s,a),general=w.generals.find(g=>g.id===a.commanderId);
    const name=s.generals.find(g=>g.id===general?.sourceId)?.name??'軍團';
    entities.push({id:a.id,kind:'army',name:name+'軍',...point(x,y),side:a.kingId===w.playerKingId?0:1});
  }
  return {worldId:w.worldId,revision:w.revision,scene:'strategy',
    entities,
    routes:s.routes.map(r=>({from:w.worldId+'/'+r.from,to:w.worldId+'/'+r.to,points:r.points.map(([x,y])=>point(x,y))}))};
}
