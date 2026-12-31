import {groundOfficerPose,officerGeometry,officerContactBottom,type RigTriangles,type TroopRigPack} from './officerRigCore.ts';
import type {KnifeControlPose} from './knifeRigPose.ts';
function hide(chunk:RigTriangles,x:number,y:number){
 // Stable topology, but zero area for the inactive alternative attachment.
 return {...chunk,vertices:chunk.vertices.map((v,i)=>i%4===0?x:i%4===1?y:v)};
}
export function knifeRigGeometry(pack:TroopRigPack,control:KnifeControlPose,lod=1){
 const hidden=(file:string)=>file==='parts/open-hand.png'&&!control.open||
  file==='parts/near-hand.png'&&control.open||
  file==='parts/weapon.png'&&!control.held&&!control.body.released;
 // Ground only the visible silhouette; a collapsed alternative cannot support the body.
 const visible={attachments:pack.attachments.filter(a=>!hidden(a.file))};
 const pose=groundOfficerPose(visible,control.body),grip=pose.joints.nearGrip;
 const chunks=officerGeometry(pack,pose,lod).map(c=>hidden(c.file)?hide(c,grip[0],grip[1]):c);
 return {pose,chunks,contactBottom:officerContactBottom(visible,pose),control:{held:control.held,open:control.open,released:control.released}};
}
