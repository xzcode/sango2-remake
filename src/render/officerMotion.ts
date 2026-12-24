import type {RenderEntity} from './contracts.ts';
import {sampleOfficerPose,blendOfficerPose,OFFICER_RIG_DIMENSIONS,type OfficerClip,type OfficerPose,type OfficerWeaponStyle} from './officerRigCore.ts';

export const officerClipFor=(e:Pick<RenderEntity,'action'|'locomotion'>):OfficerClip=>e.action==='move'?(e.locomotion==='run'?'run':'walk'):e.action==='attack'?'attack':e.action==='pain'?'hit':e.action==='dead'?'down':'idle';
const duration:Record<OfficerClip,number>={idle:1900,walk:1250,run:780,attack:780,hit:420,down:900};
const gait=(c:OfficerClip)=>c==='walk'||c==='run';
const unit=OFFICER_RIG_DIMENSIONS.worldHeight/1000;
// A stance leg travels the authored stride over the stance fraction of the cycle.
export const officerStrideWorld=(c:'walk'|'run')=>(c==='walk'?390/.62:590/.42)*unit;
export class OfficerMotion{
 private clip:OfficerClip='idle';private phase=0;private lastNow:number|null=null;private lastPose:OfficerPose|null=null;
 private from:OfficerPose|null=null;private transitionAt=0;private transitionMs=150;
 private facing:1|-1=1;private attackCue?:string;private tracedAttack=false;
 private readonly style:OfficerWeaponStyle;
 constructor(style:OfficerWeaponStyle='spear'){this.style=style;}
 get diagnostics(){return {clip:this.clip,phase:this.phase,blending:this.from!==null,facing:this.facing,weaponStyle:this.style};}
 update(next:OfficerClip,now:number,distance:number,facing:1|-1,cue?:string){
  const dt=this.lastNow===null?0:Math.max(0,now-this.lastNow);
  const repeat=next==='attack'&&cue!==undefined&&cue!==this.attackCue&&this.clip==='attack';
  if(next==='attack'&&cue!==undefined){this.attackCue=cue;this.tracedAttack=true;}else if(next!=='attack')this.tracedAttack=false;
  if(this.lastNow===null){this.clip=next;this.phase=0;this.facing=facing;}
  else if(next!==this.clip||repeat){
   // Death is one-way within the same actor. Reappearing living entities reset the pose.
   this.from=this.lastPose&&!this.lastPose.released?this.lastPose:null;this.transitionAt=now;
   this.transitionMs=next==='down'?95:next==='attack'&&this.tracedAttack?50:next==='hit'||next==='attack'?100:170;
   this.phase=gait(next)&&gait(this.clip)?this.phase:0;
   if(gait(next))this.phase=(this.phase+Math.max(0,Number.isFinite(distance)?distance:0)/officerStrideWorld(next as 'walk'|'run'))%1;
   this.clip=next;
  }else{
   if(gait(next))this.phase=(this.phase+Math.max(0,Number.isFinite(distance)?distance:0)/officerStrideWorld(next as 'walk'|'run'))%1;
   else this.phase=next==='idle'?(this.phase+dt/duration[next])%1:Math.min(1,this.phase+dt/(next==='attack'&&this.tracedAttack?240:duration[next]));
  }
  this.lastNow=now;this.facing=facing;
  let pose=sampleOfficerPose(this.clip,this.phase,this.style);
  if(this.from){
   const t=Math.max(0,Math.min(1,(now-this.transitionAt)/this.transitionMs));
   if(t>=1||pose.released)this.from=null;
   else pose=blendOfficerPose(this.from,pose,t);
  }
  this.lastPose=pose;return pose;
 }
}
