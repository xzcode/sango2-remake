import {rigDepthMaterial} from './rigDepth.ts';
import type {Scene} from '@babylonjs/core/scene';
import {Mesh} from '@babylonjs/core/Meshes/mesh';
import {VertexData} from '@babylonjs/core/Meshes/mesh.vertexData';
import {VertexBuffer} from '@babylonjs/core/Buffers/buffer';
import {DynamicTexture} from '@babylonjs/core/Materials/Textures/dynamicTexture';
import {StandardMaterial} from '@babylonjs/core/Materials/standardMaterial';
import {Material} from '@babylonjs/core/Materials/material';
import {Color3} from '@babylonjs/core/Maths/math.color';
import {parseOfficerRigPack,officerGeometry,groundOfficerPose,OFFICER_RIG_DIMENSIONS,officerWeaponStyle,type OfficerRigPack,type OfficerPose} from './officerRigCore.ts';
import {gradeRigAtlas,type RigGrade} from './rigLighting.ts';
import {OfficerMotion,officerClipFor} from './officerMotion.ts';
import type {RenderEntity} from './contracts.ts';

type Tile={x:number;y:number;w:number;h:number};
type Resource={pack:OfficerRigPack;atlas:HTMLCanvasElement;tiles:Map<string,Tile>};
type Actor={mesh:Mesh;fallback:Mesh[];motion:OfficerMotion;lastX:number;lastZ:number;lastNow:number;lastKey:string;hasGeometry:boolean;pickable:boolean};
const pending=new Map<string,Promise<Resource>>();
async function load(identity:'310'|'199'):Promise<Resource>{
 const base='/__officer_rig_v20/'+identity+'/';
 const response=await fetch(base+'rig.json',{cache:'no-store'});
 if(!response.ok)throw Error('candidate rig unavailable');
 const raw=await response.text();if(raw.length>1500000)throw Error('candidate manifest too large');
 const pack=parseOfficerRigPack(JSON.parse(raw));if(pack.identity!==identity)throw Error('candidate identity mismatch');
 const atlas=document.createElement('canvas');atlas.width=atlas.height=2048;
 const c=atlas.getContext('2d')!,tiles=new Map<string,Tile>();
 let x=3,y=3,row=0,bytes=0,pixels=0;
 // Decode one attachment at a time, releasing the source bitmap immediately.
 for(const a of [...pack.attachments].sort((a,b)=>b.size[1]-a.size[1])){
  const r=await fetch(base+a.file);if(!r.ok)throw Error('missing candidate part '+a.file);
  const blob=await r.blob();bytes+=blob.size;if(blob.size>2*1024*1024||bytes>20*1024*1024)throw Error('candidate image budget');
  const im=await createImageBitmap(blob);
  try{
   if(im.width!==a.size[0]||im.height!==a.size[1])throw Error('candidate image dimension mismatch');
   pixels+=im.width*im.height;if(pixels>16000000)throw Error('candidate pixel budget');
   const w=Math.max(1,Math.round(im.width*.65)),h=Math.max(1,Math.round(im.height*.65));
   if(x+w+3>2048){x=3;y+=row+6;row=0;}if(y+h+3>2048)throw Error('candidate atlas capacity');
   c.drawImage(im,x,y,w,h);tiles.set(a.file,{x,y,w,h});x+=w+6;row=Math.max(row,h);
  }finally{im.close();}
 }
 return {pack,atlas,tiles};
}
export function loadOfficerRig(identity:'310'|'199'='310'){
 let resource=pending.get(identity);if(!resource){resource=load(identity).catch(e=>{pending.delete(identity);throw e;});pending.set(identity,resource);}return resource;
}

/** The opt-in candidate attaches to a real render entity. Shared atlas/material,
 * one mutable mesh per supported officer; never a second simulation. */
class OfficerRigLayer{
 private actors=new Map<string,Actor>();private failed=new Set<string>();
 private texture:DynamicTexture;private material:StandardMaterial;private faded:StandardMaterial;private grade:RigGrade;
 private updates=0;private vertices=0;
 constructor(private scene:Scene,private resource:Resource){
  this.texture=new DynamicTexture('officer-'+resource.pack.identity+'-shared-atlas',{width:2048,height:2048},scene,false);
  const ctx=this.texture.getContext() as unknown as CanvasRenderingContext2D;ctx.drawImage(resource.atlas,0,0);this.grade=gradeRigAtlas(ctx,resource.pack.identity==='199'?'199':'310');this.texture.hasAlpha=true;this.texture.update();
  this.material=new StandardMaterial('officer-'+resource.pack.identity+'-rig-material',scene);
  const m=this.material;m.diffuseTexture=this.texture;m.emissiveTexture=this.texture;m.diffuseColor=Color3.Black();m.emissiveColor=Color3.Black();
  m.disableLighting=true;m.specularColor=Color3.Black();m.backFaceCulling=false;m.useAlphaFromDiffuseTexture=true;m.disableDepthWrite=true;m.transparencyMode=Material.MATERIAL_ALPHABLEND;
  this.faded=m.clone(m.name+'-faded')!;rigDepthMaterial(this.faded,false);rigDepthMaterial(m,true);
 }
 eligible(e:RenderEntity){return e.kind==='general'&&e.officer?.key===this.resource.pack.identity&&!this.failed.has(e.id);}
 begin(){this.updates=0;this.vertices=0;}
 private make(e:RenderEntity,fallback:Mesh[],x:number,z:number,now:number){
  const mesh=new Mesh('officer-rig:'+e.id,this.scene);mesh.material=this.material;mesh.metadata={entityId:e.id};mesh.setEnabled(false);
  mesh.alwaysSelectAsActiveMesh=true;
  const a={mesh,fallback,motion:new OfficerMotion(officerWeaponStyle(this.resource.pack.identity)),lastX:x,lastZ:z,lastNow:now,lastKey:'',hasGeometry:false,pickable:e.action!=='dead'};
  this.actors.set(e.id,a);return a;
 }
 private geometry(a:Actor,pose:OfficerPose,facing:1|-1){
  const chunks=officerGeometry(this.resource.pack,pose,1),pos:number[]=[],uv:number[]=[],indices:number[]=[],normal:number[]=[];
  const unit=OFFICER_RIG_DIMENSIONS.worldHeight/1000;
  for(const chunk of chunks){const q=this.resource.tiles.get(chunk.file)!;if(!q)throw Error('missing atlas tile');const base=pos.length/3;
   for(let i=0;i<chunk.vertices.length;i+=4){const [x,y,u,v]=chunk.vertices.slice(i,i+4);pos.push(x*unit*facing,(1000-y)*unit,0);uv.push((q.x+.5+u*(q.w-1))/2048,1-(q.y+.5+v*(q.h-1))/2048);normal.push(0,0,-1);}
   for(const i of chunk.indices)indices.push(base+i);
  }
  if(!a.hasGeometry){const data=new VertexData();data.positions=pos;data.uvs=uv;data.indices=indices;data.normals=normal;data.applyToMesh(a.mesh,true);a.hasGeometry=true;}
  else a.mesh.updateVerticesData(VertexBuffer.PositionKind,pos,true,false);
  this.updates++;this.vertices+=pos.length/3;
 }
 apply(e:RenderEntity,fallback:Mesh[],x:number,z:number,facing:1|-1,now:number){
  if(!this.eligible(e)){this.detach(e.id);return false;}
  if(e.visible===false){this.detach(e.id,false);return false;}
  try{
   let a=this.actors.get(e.id);if(!a)a=this.make(e,fallback,x,z,now);
   // Animation progress uses the displayed position, not the destination. No walk
   // cycles run in place when interpolation is stationary.
   const distance=Math.hypot(x-a.lastX,z-a.lastZ);
   const pose=a.motion.update(officerClipFor(e),now,distance,facing,e.attackCue);
   a.lastX=x;a.lastZ=z;a.lastNow=now;
   const d=a.motion.diagnostics,key=[d.clip,d.phase,d.facing,d.blending?Math.floor(now/16):0].join(':');
   if(key!==a.lastKey||!a.hasGeometry){this.geometry(a,groundOfficerPose(this.resource.pack,pose),facing);a.lastKey=key;}
   a.mesh.position.set(x,.035,z);a.pickable=e.action!=='dead';a.mesh.isPickable=a.pickable;a.mesh.setEnabled(true);
   a.mesh.visibility=e.action==='dead'?.68:e.action==='pain'?.84:1;a.mesh.material=a.mesh.visibility===1?this.material:this.faded;
   for(const m of fallback){m.isVisible=false;m.isPickable=false;}
   return true;
  }catch(error){this.failed.add(e.id);this.detach(e.id,e.action!=='dead');console.warn('Officer rig fallback',error);return false;}
 }
 detach(id:string,pickable?:boolean){const a=this.actors.get(id);if(!a)return;a.mesh.dispose(false,false);for(const m of a.fallback){if(!m.isDisposed()){m.isVisible=true;m.isPickable=(pickable??a.pickable)&&m.isEnabled();}}this.actors.delete(id);}
 get diagnostics(){return {grade:this.grade,status:'candidate',actors:this.actors.size,failed:this.failed.size,meshUpdates:this.updates,updatedVertices:this.vertices,atlasCount:1,clips:[...this.actors].map(([id,a])=>({id,identity:this.resource.pack.identity,...a.motion.diagnostics}))};}
 dispose(){for(const id of this.actors.keys())this.detach(id);this.material.dispose(false,false);this.faded.dispose(false,false);this.texture.dispose();}
}


/** Each identity owns one atlas; a missing candidate never disables another. */
export class OfficerRigBattle{
 private readonly layers:OfficerRigLayer[];
 constructor(scene:Scene,resources:Resource|Resource[]){this.layers=(Array.isArray(resources)?resources:[resources]).map(r=>new OfficerRigLayer(scene,r));}
 begin(){for(const l of this.layers)l.begin();}
 apply(e:RenderEntity,fallback:Mesh[],x:number,z:number,facing:1|-1,now:number){
  let applied=false;for(const l of this.layers){if(l.eligible(e))applied=l.apply(e,fallback,x,z,facing,now)||applied;else l.detach(e.id);}return applied;
 }
 detach(id:string){for(const l of this.layers)l.detach(id);}
 get diagnostics(){const x=this.layers.map(l=>l.diagnostics);return {status:'candidate',actors:x.reduce((n,v)=>n+v.actors,0),failed:x.reduce((n,v)=>n+v.failed,0),meshUpdates:x.reduce((n,v)=>n+v.meshUpdates,0),updatedVertices:x.reduce((n,v)=>n+v.updatedVertices,0),atlasCount:this.layers.length,grades:x.map(v=>v.grade),clips:x.flatMap(v=>v.clips)};}
 dispose(){for(const l of this.layers)l.dispose();}
}
