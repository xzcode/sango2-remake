import type {CombatVisualCue} from './contracts.ts';
import {feedbackPriority} from './feedbackBudget.ts';

/** Distant ordinary cues share spatial markers. Confirmed higher priority
 * events always remain independent. Use an actual event's location, not an
 * invented averaged impact. Zero cell size is the detailed near-view path. */
export function feedbackCell(cue:CombatVisualCue,cell:number):string|null{
 if(!(cell>0)||feedbackPriority(cue)>=3||cue.kind==='miss')return null;
 const a=cue.actor,t=cue.target;
 if(cue.kind==='attack'&&(!a||cue.weapon==='other'||cue.weapon==='chain'||cue.weapon==='fist'||cue.weapon==='hammer'))return null;
 const arrow=cue.kind==='attack'&&(cue.weapon==='bow'||cue.weapon==='knife');
 const x=arrow?a!.x:cue.kind==='attack'?a!.x*.34+t.x*.66:t.x;
 const z=arrow?a!.z:cue.kind==='attack'?a!.z*.34+t.z*.66:t.z;
 if(!Number.isFinite(x+z))return null;
 return (arrow?cue.weapon+':':'')+Math.floor(x/cell)+':'+Math.floor(z/cell);
}
export function clusterFeedback(cues:readonly CombatVisualCue[],cell:number){
 const groups=new Map<string,CombatVisualCue>(),separate:CombatVisualCue[]=[];
 let coalesced=0;
 for(const c of cues){
  const k=feedbackCell(c,cell);
  if(k===null){separate.push(c);continue;}
  const old=groups.get(k);
  if(old){coalesced++;if(feedbackPriority(c)>feedbackPriority(old)||feedbackPriority(c)===feedbackPriority(old)&&c.tick>old.tick)groups.set(k,c);}
  else groups.set(k,c);
 }
 return {cues:[...separate,...groups.values()].sort((a,b)=>feedbackPriority(b)-feedbackPriority(a)||b.tick-a.tick),coalesced};
}
export function distantFeedbackCell(pixelsPerUnit:number){return Number.isFinite(pixelsPerUnit)&&pixelsPerUnit>0&&pixelsPerUnit<28?1.8:0;}
