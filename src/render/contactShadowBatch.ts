import type {Scene} from '@babylonjs/core/scene';
import {MeshBuilder} from '@babylonjs/core/Meshes/meshBuilder';
import type {Mesh} from '@babylonjs/core/Meshes/mesh';
import {DynamicTexture} from '@babylonjs/core/Materials/Textures/dynamicTexture';
import {StandardMaterial} from '@babylonjs/core/Materials/standardMaterial';
import {Material} from '@babylonjs/core/Materials/material';
import {Color3} from '@babylonjs/core/Maths/math.color';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import type {ShadowFootprint} from './contactShadowProfile.ts';

/** One shared ground mesh and one alpha texture for every soldier/general.
 * Only changed membership/transforms write the GPU buffer; no per-unit materials or meshes. */
export class ContactShadowBatch{
 private mesh:Mesh;
 private material:StandardMaterial;
 private texture:DynamicTexture;
 private matrices=new Float32Array(0);
 private previousCount=0;
 private count=0;private culled=0;
 private changed=false;
 private uploads=0;
 private failed=false;
 constructor(scene:Scene){
  this.texture=new DynamicTexture('contact-shadow-atlas',{width:64,height:64},scene,false);
  const c=this.texture.getContext() as unknown as CanvasRenderingContext2D;
  const g=c.createRadialGradient(32,32,1,32,32,31);
  g.addColorStop(0,'rgba(21,23,17,.52)');g.addColorStop(.35,'rgba(21,23,17,.39)');g.addColorStop(.7,'rgba(21,23,17,.14)');g.addColorStop(1,'rgba(21,23,17,0)');
  c.fillStyle=g;c.fillRect(0,0,64,64);this.texture.hasAlpha=true;this.texture.update();
  this.material=new StandardMaterial('contact-shadow-material',scene);
  const m=this.material;m.diffuseColor=Color3.Black();m.emissiveColor=Color3.Black();m.emissiveTexture=this.texture;m.opacityTexture=this.texture;
  m.disableLighting=true;m.specularColor=Color3.Black();m.backFaceCulling=false;m.disableDepthWrite=true;m.transparencyMode=Material.MATERIAL_ALPHABLEND;
  this.mesh=MeshBuilder.CreateGround('battle-contact-shadows',{width:1,height:1},scene);
  this.mesh.material=m;this.mesh.isPickable=false;this.mesh.thinInstanceEnablePicking=false;this.mesh.alwaysSelectAsActiveMesh=true;this.mesh.alphaIndex=-100;this.mesh.setEnabled(false);
 }
 begin(){this.count=0;this.culled=0;this.changed=false;this.uploads=0;}
 collect(p:ShadowFootprint|null,submit=true){
  if(this.failed||!p)return;if(!submit){this.culled++;return;}
  const i=this.count++*16;
  if(i+16>this.matrices.length){
   const a=new Float32Array(Math.max(16*32,this.matrices.length*2,i+16));a.set(this.matrices);this.matrices=a;this.changed=true;
  }
  const a=this.matrices;
  const x=Math.fround(p.x),z=Math.fround(p.z),w=Math.fround(p.width),d=Math.fround(p.depth),y=Math.fround(.028);
  if(a[i]!==w||a[i+5]!==1||a[i+10]!==d||a[i+12]!==x||a[i+13]!==y||a[i+14]!==z||a[i+15]!==1){
   a[i]=w;a[i+5]=1;a[i+10]=d;a[i+12]=x;a[i+13]=y;a[i+14]=z;a[i+15]=1;this.changed=true;
  }
 }
 private boundBuffer:Float32Array|null=null;
 end(){
  if(this.failed)return;
  try{
   if(!this.count){this.mesh.thinInstanceCount=0;this.mesh.setEnabled(false);this.previousCount=0;return;}
   const grew=this.boundBuffer!==this.matrices;
   if(grew){
    this.mesh.doNotSyncBoundingInfo=true;
    try{this.mesh.thinInstanceSetBuffer('matrix',this.matrices,16,false);this.boundBuffer=this.matrices;}finally{this.mesh.doNotSyncBoundingInfo=false;}
   }
   const changed=this.changed||this.count!==this.previousCount||grew;
   this.mesh.thinInstanceCount=this.count;
   if(changed){if(!grew)this.mesh.thinInstanceBufferUpdated('matrix');this.mesh.thinInstanceRefreshBoundingInfo(true);this.uploads++;}
   this.mesh.setEnabled(true);this.previousCount=this.count;
  }catch(e){this.failed=true;this.mesh.setEnabled(false);console.warn('Contact shadow unavailable',e);}
 }
 get diagnostics(){return {status:this.failed?'failed':'ready',actors:this.failed?0:this.count,culled:this.culled,drawBatches:!this.failed&&this.count>0?1:0,matrixUploads:this.uploads};}
 dispose(){this.mesh.dispose(false,false);this.material.dispose(false,false);this.texture.dispose();}
}
