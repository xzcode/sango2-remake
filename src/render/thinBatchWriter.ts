import {Material} from '@babylonjs/core/Materials/material';
import {orderInstances} from './instanceOrdering.ts';
import type {Camera} from '@babylonjs/core/Cameras/camera';
import type {Mesh} from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';

export type BatchEntry={id:string;proxy:Mesh};
type CachedMatrix={cameraRevision:number;values:number[];matrix:Float32Array};
type EntryMatrix={entry:BatchEntry;cached:CachedMatrix};

/** Per-renderer cache. Only recompute a billboard transform if its local
 * transform or the camera view changed. Never mutate the gameplay entity. */
export class BillboardMatrices{
 private cache=new WeakMap<Mesh,CachedMatrix>();
 private view:number[]=[];private cameraRevision=0;
 computed=0;
 begin(camera:Camera|null){
  this.computed=0;
  const m=camera?.getViewMatrix().m;if(!m?this.view.length!==0:this.view.length!==16||this.view.some((v,i)=>v!==m[i])){this.view=m?Array.from(m):[];this.cameraRevision++;}
 }
 get(mesh:Mesh){
  const p=mesh.position,s=mesh.scaling,r=mesh.rotation,q=mesh.rotationQuaternion;
  const prior=this.cache.get(mesh),v=prior?.values;
  if(prior?.cameraRevision===this.cameraRevision&&v&&v[0]===p.x&&v[1]===p.y&&v[2]===p.z&&v[3]===s.x&&v[4]===s.y&&v[5]===s.z&&v[6]===r.x&&v[7]===r.y&&v[8]===r.z&&v[9]===(q?.x??0)&&v[10]===(q?.y??0)&&v[11]===(q?.z??0)&&v[12]===(q?.w??0)&&v[13]===Number(!!q))return prior;
  const matrix=new Float32Array(16);
  mesh.computeWorldMatrix(true).copyToArray(matrix);
  const next={cameraRevision:this.cameraRevision,values:[p.x,p.y,p.z,s.x,s.y,s.z,r.x,r.y,r.z,q?.x??0,q?.y??0,q?.z??0,q?.w??0,Number(!!q)],matrix};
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
 private active=false;private lastBlended=true;
 constructor(readonly mesh:Mesh){}
 write(entries:BatchEntry[],matrices:BillboardMatrices,camera:Camera|null,version:unknown){
  const n=entries.length;
  if(!n){this.clear();return {upload:0,bounds:0,sorted:0,updated:0}}
  const next=entries.map(entry=>({entry,cached:matrices.get(entry.proxy)}));
  const blended=!(this.mesh.material?.transparencyMode===Material.MATERIAL_ALPHATEST&&!this.mesh.material.disableDepthWrite);
  const changed=!this.active||blended!==this.lastBlended||next.length!==this.previous.length||next.some((x,i)=>x.entry.id!==this.previous[i].entry.id||x.cached!==this.previous[i].cached);
  if(changed){
   const cp=camera?.globalPosition;
   const sorted=orderInstances(next,blended&&!!cp,e=>{const p=e.entry.proxy.position;return (p.x-cp!.x)**2+(p.y-cp!.y)**2+(p.z-cp!.z)**2;},e=>e.entry.id);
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
   this.previous=next;this.lastBlended=blended;
  }
  const bounds=changed||version!==this.geometryVersion;
  if(bounds)this.mesh.thinInstanceRefreshBoundingInfo(true);
  this.geometryVersion=version;
  if(!this.active)this.mesh.setEnabled(true);
  this.active=true;
  return {upload:Number(changed),bounds:Number(bounds),sorted:changed&&blended&&camera&&n>1?n:0,updated:changed?n:0};
 }
 clear(){
  if(!this.active)return;
  this.mesh.thinInstanceCount=0;
  this.mesh.setEnabled(false);
  this.mesh.metadata={spearRigEntityIds:[]};
  this.previous=[];this.active=false;
 }
}
