import {sampleOfficerPose,solveOfficerIK,OFFICER_RIG_DIMENSIONS,type OfficerClip,type OfficerPose,type BoneName,type Point} from './officerRigCore.ts';
const add=(a:Point,b:Point):Point=>[a[0]+b[0],a[1]+b[1]];
const sub=(a:Point,b:Point):Point=>[a[0]-b[0],a[1]-b[1]];
const scale=(a:Point,n:number):Point=>[a[0]*n,a[1]*n];
const rot=(a:Point,t:number):Point=>[a[0]*Math.cos(t)-a[1]*Math.sin(t),a[0]*Math.sin(t)+a[1]*Math.cos(t)];
const len=(a:Point)=>Math.hypot(...a);
const angle=(a:Point)=>Math.atan2(a[1],a[0]);
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
const ease=(n:number)=>{const x=clamp(n);return x*x*(3-2*x)};
const mix=(a:Point,b:Point,t:number):Point=>add(scale(a,1-t),scale(b,t));
const {upper,fore}=OFFICER_RIG_DIMENSIONS;
function project(p:Point,center:Point,r:number):Point{
 const d=sub(p,center),n=len(d);return n>r?add(center,scale(d,r/n)):p;
}
export type BowControlPose={
 body:OfficerPose;grip:Point;upperTip:Point;lowerTip:Point;nock:Point;aim:Point;
 drawing:boolean;arrowAttached:boolean;released:boolean;draw:number;
};
/** Render-only bow control prototype. Body remains the existing fixed-length
 * biped. The bow arm supports one grip; the draw hand follows a moving nock
 * until release, not the second fixed grip of a polearm. Coordinates are
 * normalized art pixels, not physical dimensions or a projectile simulation.
 * No troop uses this prototype until its independent art pack is validated. */
export function sampleBowControlPose(clip:OfficerClip,phase:number):BowControlPose{
 const t=clamp(Number.isFinite(phase)?phase:0),body=sampleOfficerPose(clip,t,'sabre');
 const attack=clip==='attack',raise=attack?ease(t/.24)*(1-ease((t-.72)/.28)):0;
 const pull=attack?ease((t-.18)/.34):0,shot=attack&&t>=.62,returnString=shot?ease((t-.62)/.09):0;
 const drawing=attack&&t>=.18&&!shot,draw=pull*(1-returnString),released=body.released;
 const axis=body.bones.torso.angle+Math.PI/2+(1-raise)*.22;
 const aim=rot([1,0],axis),handOffset=rot([15,0],axis);
 const far=body.joints.farShoulder,near=body.joints.nearShoulder;
 const nockOffset=rot([-65-175*draw,0],axis);
 let grip=add(far,rot([115+115*raise,120-110*raise],axis));
 // Restrict the supported grip to the intersection of both arms' reachable
 // targets while the string is held. The fixed limb lengths do not stretch.
 const reach=upper+fore-6;
 const farBase=add(far,handOffset),nearBase=add(sub(near,nockOffset),handOffset);
 for(let i=0;i<32;i++){grip=project(grip,farBase,reach);if(drawing)grip=project(grip,nearBase,reach);}
 if(released)grip=mix(grip,add(body.joints.pelvis,[180,8]),ease((t-.48)/.52));
 const bowAxis=released?axis+(Math.PI/2-axis)*ease((t-.48)/.52):axis;
 const nock=add(grip,rot([-65-175*draw,0],bowAxis));
 const upperTip=add(grip,rot([-54,-235+draw*23],bowAxis)),lowerTip=add(grip,rot([-54,235-draw*23],bowAxis));
 const freeNear=add(near,rot([35-(shot?85*(1-ease((t-.62)/.38)):0),125-raise*40],axis));
 const targets=[drawing?nock:freeNear,released?add(far,rot([65,80],axis)):grip] as const;
 for(const [i,side] of (['near','far'] as const).entries()){
  const sh=body.joints[side+'Shoulder'],target=targets[i],ik=solveOfficerIK(sh,sub(target,handOffset),upper,fore,i===0?-1:1);
  const hand=add(ik.end,handOffset),a=angle(sub(ik.joint,sh)),b=angle(sub(ik.end,ik.joint));
  body.joints[side+'Elbow']=ik.joint;body.joints[side+'Wrist']=ik.end;body.joints[side+'Grip']=hand;
  body.bones[(side+'Upper') as BoneName]={origin:sh,angle:a};
  body.bones[(side+'Fore') as BoneName]={origin:ik.joint,angle:b};
  body.bones[(side+'Pad') as BoneName]={origin:sh,angle:a*.35+Math.PI/2*.65};
  body.bones[(side+'Hand') as BoneName]={origin:hand,angle:axis};
 }
 body.bones.weapon={origin:grip,angle:bowAxis};
 return {body,grip,upperTip,lowerTip,nock,aim,drawing,arrowAttached:attack&&t>=.18&&!shot&&!released,released,draw};
}
