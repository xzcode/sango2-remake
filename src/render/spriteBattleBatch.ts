import type {Scene} from '@babylonjs/core/scene';
import type {Mesh} from '@babylonjs/core/Meshes/mesh';
import {MeshBuilder} from '@babylonjs/core/Meshes/meshBuilder';
import {StandardMaterial} from '@babylonjs/core/Materials/standardMaterial';
import {Color3} from '@babylonjs/core/Maths/math.color';
import {BillboardMatrices,ThinBatchWriter,type BatchEntry} from './thinBatchWriter.ts';
import type {RenderEntity} from './contracts.ts';
type Slot={mesh:Mesh;writer:ThinBatchWriter;entries:BatchEntry[];lastUsed:number};

/** Batch the existing sprite fallback, not the new skeletal art. Each unit
 * retains its own simulation state, billboard proxy and selection identity. */
export class SpriteBattleBatch{
 private slots=new Map<string,Slot>();
 private hidden=new Map<Mesh,boolean>();
 private matrices=new BillboardMatrices();
 private materials=new Map<string,StandardMaterial>();
 private seen=new Set<Mesh>();
 private failed=false;
 private actors=0;private draws=0;private uploads=0;private bounds=0;
 constructor(private scene:Scene){}
 begin(){
  this.seen.clear();this.actors=0;this.draws=0;this.uploads=0;this.bounds=0;
  this.matrices.begin(this.scene.activeCamera);
  for(const s of this.slots.values())s.entries.length=0;
 }
 get diagnostics(){return {status:this.failed?'failed':'ready',actors:this.actors,drawBatches:this.draws,matrixComputes:this.matrices.computed,matrixUploads:this.uploads,boundsRefreshes:this.bounds}}
 private materialFor(base:StandardMaterial,opacity:number){
  if(opacity===1)return base;
  const key=base.uniqueId+':'+opacity;
  let m=this.materials.get(key);
  if(!m){
   m=new StandardMaterial('sprite-batch-opacity:'+key,this.scene);
   m.diffuseTexture=base.diffuseTexture;m.opacityTexture=base.opacityTexture;m.emissiveTexture=base.emissiveTexture;
   m.diffuseColor=base.diffuseColor.clone();m.emissiveColor=base.emissiveColor.clone();m.specularColor=Color3.Black();
   m.disableLighting=base.disableLighting;m.backFaceCulling=base.backFaceCulling;
   m.useAlphaFromDiffuseTexture=base.useAlphaFromDiffuseTexture;m.transparencyMode=base.transparencyMode;
   m.alpha=base.alpha*opacity;m.disableDepthWrite=base.disableDepthWrite;
   this.materials.set(key,m);
  }
  return m;
 }
 release(mesh:Mesh){
  const prior=this.hidden.get(mesh);if(prior===undefined)return;
  if(!mesh.isDisposed())mesh.isVisible=prior;
  this.hidden.delete(mesh);
 }
 collect(e:RenderEntity,mesh:Mesh,now:number){
  if(this.failed||e.kind!=='soldier'||e.visible===false||!mesh.isEnabled()||!(mesh.material instanceof StandardMaterial)||mesh.getTotalVertices()!==4||(!this.hidden.has(mesh)&&!mesh.isVisible))return;
  const opacity=mesh.visibility,key=[mesh.material.uniqueId,opacity,e.action==='dead'?0:1].join(':');
  let slot=this.slots.get(key);
  if(!slot){
   const template=MeshBuilder.CreatePlane('battle-sprite-batch:'+key,{size:1},this.scene);
   template.material=this.materialFor(mesh.material,opacity);template.setEnabled(false);
   template.thinInstanceEnablePicking=e.action!=='dead';template.isPickable=e.action!=='dead';
   template.alwaysSelectAsActiveMesh=true;
   slot={mesh:template,writer:new ThinBatchWriter(template),entries:[],lastUsed:now};this.slots.set(key,slot);
  }
  slot.entries.push({id:e.id,proxy:mesh});slot.lastUsed=now;
  if(!this.hidden.has(mesh))this.hidden.set(mesh,mesh.isVisible);
  this.seen.add(mesh);mesh.isVisible=false;this.actors++;
 }
 private stop(){this.failed=true;for(const s of this.slots.values())s.writer.clear();for(const m of this.hidden.keys())this.release(m)}
 end(now:number){
  if(this.failed)return;
  try{
   for(const m of this.hidden.keys())if(!this.seen.has(m))this.release(m);
   for(const [key,s] of this.slots){
    if(!s.entries.length){s.writer.clear();if(now-s.lastUsed>2000){s.mesh.dispose(false,false);this.slots.delete(key)}continue}
    const x=s.writer.write(s.entries,this.matrices,this.scene.activeCamera,0);this.uploads+=x.upload;this.bounds+=x.bounds;this.draws++;
   }
  }catch(error){console.warn('Sprite batch fallback',error);this.stop()}
 }
 dispose(){
  for(const m of this.hidden.keys())this.release(m);
  for(const s of this.slots.values())s.mesh.dispose(false,false);this.slots.clear();
  for(const m of this.materials.values())m.dispose(false,false);this.materials.clear();
 }
}
