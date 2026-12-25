import {groundOfficerPose,officerGeometry,officerContactBottom,type OfficerPose,type TroopRigPack} from './officerRigCore.ts';
/** Closed and relaxed hands are distinct cutouts. Use zero-area geometry for
 * the inactive attachment, preserving cached mesh topology and UV identity. */
export function fistRigGeometry(pack:TroopRigPack,p:OfficerPose,lod=1){
 const relaxed=p.clip==='down'&&p.phase>=.52;
 const hidden=new Set(relaxed?['near-hand','far-hand']:['near-open-hand','far-open-hand']);
 const visible={attachments:pack.attachments.filter(a=>!hidden.has(a.name))};
 const pose=groundOfficerPose(visible,p);
 const names=new Map(pack.attachments.map(a=>[a.file,a]));
 const chunks=officerGeometry(pack,pose,lod).map(c=>{
  const a=names.get(c.file)!;if(!hidden.has(a.name))return c;
  const [x,y]=pose.bones[a.bone].origin;
  return {...c,vertices:c.vertices.map((v,i)=>i%4===0?x:i%4===1?y:v)};
 });
 return {pose,chunks,contactBottom:officerContactBottom(visible,pose),relaxed};
}
