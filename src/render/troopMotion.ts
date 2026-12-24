import type {OfficerClip} from './officerRigCore.ts';
export const troopLoop=(c:OfficerClip)=>c==='idle'||c==='walk'||c==='run';
const gait=(c:OfficerClip)=>c==='walk'||c==='run';
const duration:Record<OfficerClip,number>={idle:1800,walk:1250,run:780,attack:240,hit:280,down:620};
export type TroopPoseSpec={clip:OfficerClip;bin:number;bins:number;from?:{clip:OfficerClip;bin:number;bins:number;mix:number;levels:number}};
/** Per-unit clocks, shared pose geometry. The far LOD has eight gait samples;
 * transitions quantize source pose and progress to keep the cache bounded. */
export class TroopMotion{
 private current:OfficerClip;private phase:number;private since:number;private last:number;
 private source:{clip:OfficerClip;phase:number}|null=null;private fade=0;private attackCue?:string;
 constructor(clip:OfficerClip,now:number,cohort:number){this.current=clip;this.phase=troopLoop(clip)?cohort/4:0;this.since=now;this.last=now;}
 update(clip:OfficerClip,now:number,distance:number,worldHeight:number,cue?:string){
  const dt=Math.max(0,now-this.last),repeat=clip==='attack'&&cue!==undefined&&cue!==this.attackCue&&this.current==='attack';
  if(clip==='attack'&&cue!==undefined)this.attackCue=cue;
  if(clip!==this.current||repeat){
   this.source=this.current==='down'?null:{clip:this.current,phase:this.phase};
   this.fade=clip==='down'?75:clip==='attack'?55:clip==='hit'?65:140;
   this.since=now;this.phase=gait(clip)&&troopLoop(this.current)?this.phase:0;this.current=clip;
  }
  if(gait(clip)){const stride=(clip==='walk'?390/.62:590/.42)*worldHeight/1000;this.phase=(this.phase+Math.max(0,Number.isFinite(distance)?distance:0)/stride)%1;}
  else if(clip==='idle')this.phase=(this.phase+dt/duration.idle)%1;
  else this.phase=Math.min(1,(now-this.since)/duration[clip]);
  if(this.source&&now-this.since>=this.fade)this.source=null;
  this.last=now;
 }
 spec(near:boolean):TroopPoseSpec{
  const bins=near?24:8,bin=troopLoop(this.current)?Math.min(bins-1,Math.floor(this.phase*bins)):Math.min(bins,Math.floor(this.phase*bins));
  const result:TroopPoseSpec={clip:this.current,bin,bins};
  if(this.source){
   const fromBins=near?8:4,levels=near?4:2;
   const fromBin=Math.min(troopLoop(this.source.clip)?fromBins-1:fromBins,Math.floor(this.source.phase*fromBins));
   const mix=Math.min(levels,Math.max(0,Math.floor((this.last-this.since)/this.fade*levels)));
   if(mix<levels)result.from={clip:this.source.clip,bin:fromBin,bins:fromBins,mix,levels};
  }
  return result;
 }
 get diagnostics(){return {clip:this.current,phase:this.phase,blending:this.source!==null,attackCue:this.attackCue};}
}
