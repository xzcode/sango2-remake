import type {TroopPoseSpec} from './troopMotion.ts';
import {troopLoop} from './troopMotion.ts';
import type {TroopRigIdentity} from './officerRigCore.ts';
const distance=(a:number,b:number,cyclic:boolean)=>{const d=Math.abs(a-b);return cyclic?Math.min(d,1-d):d;};
export function transitionDistance(a:TroopPoseSpec,b:TroopPoseSpec){
 if(!a.from||!b.from||a.clip!==b.clip||a.from.clip!==b.from.clip)return Infinity;
 return 2*distance(a.bin/a.bins,b.bin/b.bins,troopLoop(a.clip))+
 distance(a.from.bin/a.from.bins,b.from.bin/b.from.bins,troopLoop(a.from.clip))+
 3*Math.abs(a.from.mix/a.from.levels-b.from.mix/b.from.levels);
}
export function transitionKey(id:TroopRigIdentity,s:TroopPoseSpec,facing:1|-1,lod:number){
 const f=s.from;return [id,s.clip,s.bin,s.bins,facing,lod,...(f?['blend',f.clip,f.bin,f.bins,f.mix,f.levels]:[])].join(':');
}
/** Frame-local representative palettes. Budget pressure coalesces nearby
 * compatible transitions, never swaps a requested transition for a bare pose.
 * A previously unseen clip-pair/facing has a mandatory representative, even
 * when the nominal global budget is exhausted. */
export class TransitionPalette{
 private groups=new Map<string,TroopPoseSpec[]>();
 private count=0;private approximated=0;private actors=0;
 private near=false;
 begin(near:boolean){this.near=near;this.groups.clear();this.count=this.approximated=this.actors=0;}
 choose(id:TroopRigIdentity,s:TroopPoseSpec,facing:1|-1):TroopPoseSpec{
  if(!s.from)return s;
  this.actors++;
  const group=[id,s.clip,s.from.clip,facing].join(':'),g=this.groups.get(group)??[];
  const exact=g.find(x=>transitionDistance(x,s)<1e-10);if(exact)return exact;
  if(!g.length||(this.count<(this.near?24:12)&&g.length<(this.near?8:4))){
   g.push(s);this.groups.set(group,g);this.count++;return s;
  }
  this.approximated++;
  return g.reduce((best,x)=>transitionDistance(x,s)<transitionDistance(best,s)?x:best,g[0]);
 }
 get diagnostics(){return {actors:this.actors,batches:this.count,coalesced:this.approximated,budgetOverflow:Math.max(0,this.count-(this.near?24:12))};}
}
