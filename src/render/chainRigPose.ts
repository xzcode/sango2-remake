import {sampleOfficerPose,blendOfficerPose,type OfficerClip,type OfficerPose,type Point} from './officerRigCore.ts';
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
const smooth=(n:number)=>{const t=clamp(n);return t*t*(3-2*t);};
const rad=(n:number)=>n*Math.PI/180;
export const CHAIN_LINKS=12;
export const CHAIN_STEP=27; // normalized artwork coordinates only
export type ChainControlPose={body:OfficerPose;angles:number[];headAngle:number};
function artAngle(t:number){
 // Authored, stylized timing, not a physical flail simulation.
 const keys=[[0,76],[.18,68],[.35,-63],[.55,-8],[.68,42],[.84,73],[1,76]];
 for(let i=1;i<keys.length;i++){if(t<=keys[i][0]){const [a,x]=keys[i-1],[b,y]=keys[i];return rad(x+(y-x)*smooth((t-a)/(b-a)));}}
 return rad(76);
}
export function sampleChainControlPose(clip:OfficerClip,phase:number):ChainControlPose{
 const t=clamp(Number.isFinite(phase)?phase:0),body=sampleOfficerPose(clip,t,'chain');
 const wave=Math.sin(t*Math.PI*2);
 const angles=Array.from({length:CHAIN_LINKS},(_,i)=>{
  const q=(i+.5)/CHAIN_LINKS;
  if(clip==='attack')return artAngle(clamp(t-.12*q*Math.sin(Math.PI*t)))+rad(21*(q-.5)*Math.sin(Math.PI*t));
  if(clip==='walk'||clip==='run')return rad((clip==='run'?49:61)+(clip==='run'?11:7)*wave+12*(q-.5));
  if(clip==='hit')return rad(93+38*Math.sin(Math.PI*t)*(1-q*.45));
  if(clip==='down'){
   const settle=smooth((t-.35)/.65),rest=rad(i<4?-28:i<8?8:12);
   return rad(94)*(1-settle)+rest*settle;
  }
  return rad(76+5*wave+10*(q-.5));
 });
 const settle=clip==='down'?smooth((t-.45)/.55):0;
 return {body,angles,headAngle:angles.at(-1)!*(1-settle)};
}
export function blendChainControlPose(a:ChainControlPose,b:ChainControlPose,t:number):ChainControlPose{
 if(t<=0)return a;if(t>=1||a.body.released||b.body.released)return b;
 const u=smooth(t),arc=(x:number,y:number)=>x+Math.atan2(Math.sin(y-x),Math.cos(y-x))*u;
 return {body:blendOfficerPose(a.body,b.body,t),angles:a.angles.map((x,i)=>arc(x,b.angles[i])),headAngle:arc(a.headAngle,b.headAngle)};
}
/** Preserve the authored segment spacing, including the constrained floor pose.
 * The ring texture overlaps neighboring links. No physics or combat changes. */
export function chainNodes(anchor:Point,angles:readonly number[],headLimit:number):Point[]{
 const points:Point[]=[anchor];
 for(let i=0;i<CHAIN_LINKS;i++){
  const [x,y]=points.at(-1)!,angle=angles[i]??Math.PI/2;
  const ceiling=Math.min(974,headLimit+(CHAIN_LINKS-i-1)*CHAIN_STEP*.46);
  const dy=Math.max(-CHAIN_STEP,Math.min(CHAIN_STEP,Math.sin(angle)*CHAIN_STEP,ceiling-y));
  const dx=(Math.cos(angle)<0?-1:1)*Math.sqrt(Math.max(0,CHAIN_STEP*CHAIN_STEP-dy*dy));
  points.push([x+dx,y+dy]);
 }
 return points;
}
