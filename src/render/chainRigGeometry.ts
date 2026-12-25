import {groundOfficerPose,officerGeometry,officerContactBottom,type Point,type Attachment,type RigTriangles,type TroopRigPack} from './officerRigCore.ts';
import {chainNodes,CHAIN_LINKS,type ChainControlPose} from './chainRigPose.ts';
const rot=(p:Point,r:number):Point=>[p[0]*Math.cos(r)-p[1]*Math.sin(r),p[0]*Math.sin(r)+p[1]*Math.cos(r)];
const add=(a:Point,b:Point):Point=>[a[0]+b[0],a[1]+b[1]];
function quad(a:Attachment,center:Point,angle:number,vertices:number[],indices:number[],edge=1){
 const base=vertices.length/4;
 for(const [u,v] of [[0,0],[1,0],[0,1],[1,1]]){
  const p=add(center,rot([a.origin[0]+u*a.size[0],(a.origin[1]+v*a.size[1])*edge],angle));vertices.push(p[0],p[1],u,v);
 }
 indices.push(base,base+1,base+2,base+1,base+3,base+2);
}
function bottom(a:Attachment,center:Point,angle:number,edge=1){
 const outline=a.outline??[[0,0],[a.size[0],0],[0,a.size[1]],[a.size[0],a.size[1]]];
 return Math.max(...outline.map(p=>center[1]+rot([a.origin[0]+p[0],(a.origin[1]+p[1])*edge],angle)[1]));
}
/** One dynamic chunk of repeated iron-ring UVs, one rigid head, one held
 * handle. Link count and topology stay fixed for all poses and shared LODs. */
export function chainRigGeometry(pack:TroopRigPack,control:ChainControlPose,lod=1){
 const solid={attachments:pack.attachments.filter(a=>a.name!=='chainlink'&&a.name!=='hammerhead')};
 const pose=groundOfficerPose(solid,control.body);
 const handle=pack.attachments.find(a=>a.name==='weapon')!,ring=pack.attachments.find(a=>a.name==='chainlink')!,head=pack.attachments.find(a=>a.name==='hammerhead')!;
 // Measured end of the actual handle sprite is the first link's anchor.
 const w=pose.bones.weapon;
 const anchor=add(w.origin,rot([handle.origin[0]+handle.size[0]-5,0],w.angle));
 const headAngle=control.headAngle,headLimit=999.5-bottom(head,[0,0],headAngle);
 const points=chainNodes(anchor,control.angles,headLimit);
 const rv:number[]=[],ri:number[]=[],hv:number[]=[],hi:number[]=[];
 let contact=officerContactBottom(solid,pose);
 for(let i=0;i<CHAIN_LINKS;i++){
  const a=points[i],b=points[i+1],center:Point=[(a[0]+b[0])/2,(a[1]+b[1])/2],angle=Math.atan2(b[1]-a[1],b[0]-a[0]),edge=i%2?.56:1;
  quad(ring,center,angle,rv,ri,edge);contact=Math.max(contact,bottom(ring,center,angle,edge));
 }
 const tip=points.at(-1)!;quad(head,tip,headAngle,hv,hi);contact=Math.max(contact,bottom(head,tip,headAngle));
 const chunks=new Map(officerGeometry(solid,pose,lod).map(c=>[c.file,c]));
 chunks.set(ring.file,{file:ring.file,vertices:rv,indices:ri});chunks.set(head.file,{file:head.file,vertices:hv,indices:hi});
 return {pose,chunks:[...pack.attachments].sort((a,b)=>a.order-b.order).map(a=>chunks.get(a.file)!),contactBottom:contact,control:{points,headAngle,anchor}};
}
