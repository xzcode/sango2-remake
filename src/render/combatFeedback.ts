import type {RenderSnapshot,CombatVisualCue} from './contracts.ts';
/** A battle tick is the delivery watermark. Restore, repeated snapshots and
 * camera rebuilds cannot replay old hits. On accelerated simulation, show only
 * recent events, favour confirmed hits over decorative trails. */
export class CombatFeedback{
 private key='';private tick=-1;
 accept(s:RenderSnapshot):readonly CombatVisualCue[]{
  const tick=s.combatTick,key=s.scene==='battle'?s.worldId+'/'+s.sceneId:'';
  if(!key||tick===undefined){this.key='';this.tick=-1;return [];}
  if(key!==this.key||tick<this.tick){this.key=key;this.tick=tick;return [];}
  if(tick===this.tick)return [];
  const start=Math.max(this.tick+1,tick-2);this.tick=tick;
  const seen=new Set<string>(),cues=(s.combatCues??[]).filter(c=>{
   if(c.tick<start||c.tick>tick||seen.has(c.id))return false;seen.add(c.id);return true;
  });
  const priority=(c:CombatVisualCue)=>c.kind==='hit'||c.kind==='skill-hit'?2:c.kind==='attack'?1:0;
  return cues.sort((a,b)=>priority(b)-priority(a)||b.tick-a.tick).slice(0,64);
 }
}
