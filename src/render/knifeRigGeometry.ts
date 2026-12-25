import {groundOfficerPose,officerGeometry,officerContactBottom,type RigTriangles,type TroopRigPack} from './officerRigCore.ts';
import type {KnifeControlPose} from './knifeRigPose.ts';
function hide(chunk:RigTriangles,x:number,y:number){
 // Stable topology, but zero area for the inactive alternative attachment.
 return {...chunk,vertices:chunk.vertices.map((v,i)=>i%4===0?x:i%4===1?y:v)};
}
export function knifeRigGeometry(pack:TroopRigPack,control:KnifeControlPose,lod=1){
 const solid={attachments:pack.attachments.filter(a=>a.name!=='open-hand')};
 const pose=groundOfficerPose(solid,control.body),grip=pose.joints.nearGrip;
 const chunks=officerGeometry(pack,pose,lod).map(c=>{
  if(c.file==='parts/open-hand.png'&&!control.open)return hide(c,grip[0],grip[1]);
  if(c.file==='parts/near-hand.png'&&control.open)return hide(c,grip[0],grip[1]);
  if(c.file==='parts/weapon.png'&&!control.held&&!pose.released)return hide(c,grip[0],grip[1]);
  return c;
 });
 const visible={attachments:pack.attachments.filter(a=>a.name!==(control.open?'near-hand':'open-hand')&&(a.name!=='weapon'||control.held||pose.released))};
 return {pose,chunks,contactBottom:officerContactBottom(visible,pose),control:{held:control.held,open:control.open,released:control.released}};
}
