import type {Camera} from '@babylonjs/core/Cameras/camera';
import type {Mesh} from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';

export type BatchEntry={id:string;proxy:Mesh};
type CachedMatrix={key:string;matrix:Float32Array};
type EntryMatrix={entry:BatchEntry;cached:CachedMatrix};

/** Per-renderer cache. Only recompute a billboard transform if its local
 * transform or the camera view changed. Never mutate the gameplay entity. */
export class BillboardMatrices{
 private cache=new WeakMap<Mesh,CachedMatrix>();
 private cameraKey='';
 computed=0;
 begin(camera:Camera|null){
  this.computed=0;
  this.cameraKey=camera?Array.from(camera.getViewMatrix().m).join(','):'';
 }
 get(mesh:Mesh){
  const p=mesh.position,s=mesh.scaling,r=mesh.rotation,q=mesh.rotationQuaternion;
  const key=[this.cameraKey,p.x,p.y,p.z,s.x,s.y,s.z,r.x,r.y,r.z,q?.x,q?.y,q?.z,q?.w].join(';');
  const prior=this.cache.get(mesh);
  if(prior?.key===key)return prior;
  const matrix=new Float32Array(16);
  mesh.computeWorldMatrix(true).copyToArray(matrix);
  const next={key,matrix};
  this.cache.set(mesh,next);this.computed++;return next;
 }
}

/** Keeps the actual instance order, picking IDs and GPU buffer in lockstep.
 * Unchanged membership/transforms do not require another upload. Dynamic rig
 * geometry can still request a bounds refresh independently. */
export class ThinBatchWriter{
 private buffer:Float32Array|null=null;
 private previous:EntryMatrix[]=[];
 private geometryVersion:unknown=undefined;
 private active=false;
 constructor(readonly mesh:Mesh){}
 write(entries:BatchEntry[],matrices:BillboardMatrices,camera:Camera|null,version:unknown){
  const n=entries.length;
  if(!n){this.clear();return {upload:0,bounds:0}}
  const next=entries.map(entry=>({entry,cached:matrices.get(entry.proxy)}));
  const changed=!this.active||next.length!==this.previous.length||next.some((x,i)=>x.entry.id!==this.previous[i].entry.id||x.cached!==this.previous[i].cached);
  if(changed){
   const cp=camera?.globalPosition;
   const sorted=next.slice();
   if(cp){
    const distance=(m:Mesh)=>{const p=m.position;return (p.x-cp.x)**2+(p.y-cp.y)**2+(p.z-cp.z)**2};
    sorted.sort((a,b)=>distance(b.entry.proxy)-distance(a.entry.proxy)||a.entry.id.localeCompare(b.entry.id));
   }
   const grow=!this.buffer||this.buffer.length<n*16;
   if(grow)this.buffer=new Float32Array(Math.max(8,2**Math.ceil(Math.log2(n)))*16);
   const b=this.buffer!;
   for(let i=0;i<n;i++)b.set(sorted[i].cached.matrix,i*16);
   if(grow){
    this.mesh.doNotSyncBoundingInfo=true;
    try{this.mesh.thinInstanceSetBuffer('matrix',b,16,false)}finally{this.mesh.doNotSyncBoundingInfo=false}
   }
   this.mesh.thinInstanceCount=n;
   if(!grow)this.mesh.thinInstanceBufferUpdated('matrix');
   this.mesh.metadata={spearRigEntityIds:sorted.map(x=>x.entry.id)};
   this.previous=next;
  }
  const bounds=changed||version!==this.geometryVersion;
  if(bounds)this.mesh.thinInstanceRefreshBoundingInfo(true);
  this.geometryVersion=version;
  if(!this.active)this.mesh.setEnabled(true);
  this.active=true;
  return {upload:Number(changed),bounds:Number(bounds)};
 }
 clear(){
  if(!this.active)return;
  this.mesh.thinInstanceCount=0;
  this.mesh.setEnabled(false);
  this.mesh.metadata={spearRigEntityIds:[]};
  this.previous=[];this.active=false;
 }
}
