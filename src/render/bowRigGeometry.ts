import {groundOfficerPose,officerGeometry,officerContactBottom,type OfficerPose,type Attachment,type RigTriangles,type Point,type TroopRigPack} from './officerRigCore.ts';
import type {BowControlPose} from './bowRigPose.ts';
const rot=(p:Point,r:number):Point=>[p[0]*Math.cos(r)-p[1]*Math.sin(r),p[0]*Math.sin(r)+p[1]*Math.cos(r)];
const add=(a:Point,b:Point):Point=>[a[0]+b[0],a[1]+b[1]];
const sub=(a:Point,b:Point):Point=>[a[0]-b[0],a[1]-b[1]];
const line=(vertices:number[],indices:number[],a:Point,b:Point,width:number)=>{
 const dx=b[0]-a[0],dy=b[1]-a[1],l=Math.max(.001,Math.hypot(dx,dy)),x=-dy/l*width/2,y=dx/l*width/2,base=vertices.length/4;
 vertices.push(a[0]+x,a[1]+y,0,0,b[0]+x,b[1]+y,1,0,a[0]-x,a[1]-y,0,1,b[0]-x,b[1]-y,1,1);indices.push(base,base+1,base+2,base+1,base+3,base+2);
};
/** Stable mesh topology for bow, two string segments and held arrow.
 * String and arrow have independent UV tiles. After release the held arrow
 * is a degenerate quad, so there is no permanent line or arrow image. */
export function bowRigGeometry(pack:TroopRigPack,control:BowControlPose,lod=1){
 const dynamic=new Set(['bowstring','arrow']);
 const solid={attachments:pack.attachments.filter(a=>!dynamic.has(a.name))};
 const pose=groundOfficerPose(solid,control.body),origin=pose.bones.weapon.origin,axis=pose.bones.weapon.angle;
 const delta=sub(origin,control.body.bones.weapon.origin),top=add(control.upperTip,delta),bottom=add(control.lowerTip,delta),nock=add(control.nock,delta);
 const chunks=new Map(officerGeometry(solid,pose,lod).map(c=>[c.file,c]));
 const bow=pack.attachments.find(a=>a.name==='weapon')!,vertices:number[]=[],indices:number[]=[];
 const rows=lod===1?20:10,cols=2;
 for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
  const u=i/cols,v=j/rows,local:Point=[bow.origin[0]+u*bow.size[0],bow.origin[1]+v*bow.size[1]];
  const p=add(origin,rot([local[0],local[1]*(1-control.draw*23/235)],axis));vertices.push(p[0],p[1],u,v);
 }
 for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){const k=j*(cols+1)+i;indices.push(k,k+1,k+cols+1,k+1,k+cols+2,k+cols+1);}
 chunks.set(bow.file,{file:bow.file,vertices,indices});
 const string=pack.attachments.find(a=>a.name==='bowstring')!,sv:number[]=[],si:number[]=[];
 line(sv,si,top,nock,5.5);line(sv,si,nock,bottom,5.5);chunks.set(string.file,{file:string.file,vertices:sv,indices:si});
 const arrow=pack.attachments.find(a=>a.name==='arrow')!,av:number[]=[],ai=[0,1,2,1,3,2];
 for(const [u,v] of [[0,0],[1,0],[0,1],[1,1]]){
  const q=control.arrowAttached&&!pose.released?add(nock,rot([u*arrow.size[0],(v-.5)*arrow.size[1]],axis)):nock;
  av.push(q[0],q[1],u,v);
 }
 chunks.set(arrow.file,{file:arrow.file,vertices:av,indices:ai});
 return {pose,chunks:[...pack.attachments].sort((a,b)=>a.order-b.order).map(a=>chunks.get(a.file)!),contactBottom:officerContactBottom(solid,pose),control:{...control,grip:origin,upperTip:top,lowerTip:bottom,nock}};
}
