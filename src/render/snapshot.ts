import type {World,SourceCatalog} from '../domain/world.ts';
import type {RenderSnapshot,RenderEntity,SceneKind} from './contracts.ts';
const sideFor=(w:World,kingId:string):0|1=>w.kings.findIndex(k=>k.id===kingId)===0?0:1;
export function buildSnapshot(w:World,c:SourceCatalog,scene:SceneKind):RenderSnapshot{
  if(scene==='strategy'){
    const entities:RenderEntity[]=w.cities.map(city=>{
      const src=c.cities.find(x=>x.sourceId===city.sourceId);
      if(!src)throw Error('missing-city-source:'+city.sourceId);
      return {id:city.id,kind:'city',name:src.name,x:(src.x-340)/20,z:(210-src.y)/20,side:sideFor(w,city.kingId)};
    });
    return {worldId:w.worldId,revision:w.revision,scene,entities,routes:w.paths.map(p=>({from:p.fromCityId,to:p.toCityId}))};
  }
  // Explicit artificial array for visual pipeline validation, not a BattleSession or troop-count rule.
  const entities:RenderEntity[]=[];
  for(const side of [0,1] as const){
    const general=w.generals.find(g=>sideFor(w,g.kingId)===side);
    const x=side===0?-7:7;
    if(general)entities.push({id:general.id,kind:'general',name:c.generals.find(s=>s.sourceId===general.sourceId)?.name??general.sourceId,x:x+(side===0?-2:2),z:0,side,action:'idle',facing:side===0?1:-1});
    for(let i=0;i<12;i++)entities.push({id:w.worldId+'/render-only/soldier/'+side+'/'+i,kind:'soldier',name:'演示士兵 '+(i+1),x:x+(side===0?1:-1)*(i%3)*1.7,z:((Math.floor(i/3)-1.5)*2.3),side,forceMask:1<<((i+side)%13),troopClass:i%4===0?2:1,action:(['idle','move','attack','pain'] as const)[i%4],facing:side===0?1:-1});
  }
  return {worldId:w.worldId,revision:w.revision,scene,entities,routes:[]};
}
/** Rendering may skip a rebuild when only nonvisual world fields/revision change. */
export const visualKey=(snapshot:RenderSnapshot)=>JSON.stringify([snapshot.worldId,snapshot.scene,snapshot.entities,snapshot.routes]);
