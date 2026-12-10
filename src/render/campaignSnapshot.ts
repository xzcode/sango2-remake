import type {CampaignWorld,ScenarioSource} from '../domain/campaign.ts';
import type {RenderSnapshot} from './contracts.ts';
export function campaignSnapshot(w:CampaignWorld,s:ScenarioSource):RenderSnapshot{
  const point=(x:number,y:number)=>({x:(x-640)/36,z:(480-y)/36});
  return {worldId:w.worldId,revision:w.revision,scene:'strategy',
    entities:w.cities.map(c=>{const src=s.cities.find(x=>x.id===c.sourceId);if(!src)throw Error('missing city');return {id:c.id,kind:'city',name:src.name,...point(src.x,src.y),side:c.ownerId===null?2:c.ownerId===w.playerKingId?0:1}}),
    routes:s.routes.map(r=>({from:w.worldId+'/'+r.from,to:w.worldId+'/'+r.to,points:r.points.map(([x,y])=>point(x,y))}))};
}
