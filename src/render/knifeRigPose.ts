import {sampleOfficerPose,solveOfficerIK,blendOfficerPose,OFFICER_RIG_DIMENSIONS,type OfficerClip,type OfficerPose,type Point,type BoneName} from './officerRigCore.ts';
const clamp=(v:number)=>Math.max(0,Math.min(1,v));
const smooth=(v:number)=>{const t=clamp(v);return t*t*(3-2*t);};
const add=(a:Point,b:Point):Point=>[a[0]+b[0],a[1]+b[1]];
const sub=(a:Point,b:Point):Point=>[a[0]-b[0],a[1]-b[1]];
const rot=(p:Point,a:number):Point=>[p[0]*Math.cos(a)-p[1]*Math.sin(a),p[0]*Math.sin(a)+p[1]*Math.cos(a)];
const angle=(p:Point)=>Math.atan2(p[1],p[0]);
const rad=(n:number)=>n*Math.PI/180;
const {upper,fore}=OFFICER_RIG_DIMENSIONS;
export type KnifeControlPose={body:OfficerPose;held:boolean;open:boolean;released:boolean};
/** Authored fictional animation controls in normalized illustration space.
 * These are screen poses for a game, not weapon physics or technique. */
const keys:readonly (readonly [number,number,number,number])[]=[
 [0,124,158,9],[.26,24,36,-48],[.48,242,62,-4],[.65,217,115,15],[.84,90,188,31],[1,124,158,9]
];
function sampleKeys(t:number){
 for(let i=1;i<keys.length;i++)if(t<=keys[i][0]){
  const a=keys[i-1],b=keys[i],u=smooth((t-a[0])/(b[0]-a[0]));
  return {offset:[a[1]+(b[1]-a[1])*u,a[2]+(b[2]-a[2])*u] as Point,angle:rad(a[3]+(b[3]-a[3])*u)};
 }
 return {offset:[124,158] as Point,angle:rad(9)};
}
function setArm(body:OfficerPose,side:'near'|'far',offset:Point,handAngle:number){
 const sh=body.joints[side+'Shoulder'],target=add(sh,offset),handOffset=rot([15,0],handAngle);
 const ik=solveOfficerIK(sh,sub(target,handOffset),upper,fore,1),grip=add(ik.end,handOffset);
 const u=angle(sub(ik.joint,sh)),f=angle(sub(ik.end,ik.joint));
 body.joints[side+'Elbow']=ik.joint;body.joints[side+'Wrist']=ik.end;body.joints[side+'Grip']=grip;
 body.bones[(side+'Upper') as BoneName]={origin:sh,angle:u};
 body.bones[(side+'Fore') as BoneName]={origin:ik.joint,angle:f};
 body.bones[(side+'Pad') as BoneName]={origin:sh,angle:u*.35+Math.PI/2*.65};
 body.bones[(side+'Hand') as BoneName]={origin:grip,angle:handAngle};
 return grip;
}
export function sampleKnifeControlPose(clip:OfficerClip,phase:number):KnifeControlPose{
 const t=clamp(Number.isFinite(phase)?phase:0),body=sampleOfficerPose(clip==='attack'?'idle':clip,t,'sabre');
 body.clip=clip;body.phase=t;
 if(clip==='down')return {body,held:!body.released,open:body.released,released:body.released};
 const wave=Math.sin(t*Math.PI*2),cycle=clip==='walk'||clip==='run';
 const hit=clip==='hit'?Math.sin(Math.PI*t):0;
 const k=clip==='attack'?sampleKeys(t):{offset:[124+(cycle?wave*27:wave*3)-24*hit,158-32*hit+(cycle?Math.cos(t*Math.PI*2)*12:0)] as Point,angle:rad(9+wave*(cycle?8:1)-12*hit)};
 const grip=setArm(body,'near',k.offset,k.angle);
 setArm(body,'far',[20+(cycle?-wave*63:0),150-44*hit],rad(95));
 body.bones.weapon={origin:grip,angle:k.angle};body.gripError=[0,0];
 const released=clip==='attack'&&t>=.48&&t<.84;
 return {body,held:!released,open:released,released};
}
export function blendKnifeControlPose(a:KnifeControlPose,b:KnifeControlPose,t:number):KnifeControlPose{
 if(t<=0)return a;if(t>=1||a.body.released||b.body.released)return b;
 const body=blendOfficerPose(a.body,b.body,t),u=smooth(t);
 // The state of the displayed attachment follows the destination motion, not
 // an interpolated alpha that could render two hands/knives simultaneously.
 const state=u<.5?a:b;
 return {body,held:state.held,open:state.open,released:state.released};
}
