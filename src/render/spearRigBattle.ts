import {rigSide,teamAtlas,type RigSide} from './rigTeamColor.ts';
import {inactiveEvictions} from './rigCache.ts';
import {rigDepthMaterial} from './rigDepth.ts';
import {Scene} from '@babylonjs/core/scene';
import {Mesh} from '@babylonjs/core/Meshes/mesh';
import {VertexData} from '@babylonjs/core/Meshes/mesh.vertexData';
import {VertexBuffer} from '@babylonjs/core/Buffers/buffer';
import {DynamicTexture} from '@babylonjs/core/Materials/Textures/dynamicTexture';
import {StandardMaterial} from '@babylonjs/core/Materials/standardMaterial';
import {Material} from '@babylonjs/core/Materials/material';
import {Color3} from '@babylonjs/core/Maths/math.color';
import {Camera} from '@babylonjs/core/Cameras/camera';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import {gradeRigAtlas,type RigGrade} from './rigLighting.ts';
import {BillboardMatrices,ThinBatchWriter} from './thinBatchWriter.ts';
import type {Geometry} from '@babylonjs/core/Meshes/geometry';
import type {RenderEntity} from './contracts.ts';
import {artHash} from './visualProfiles.ts';
import {createRigCore,type RigCore} from './spearRigCore.js';

type Clip='idle'|'walk'|'run'|'attack'|'hit'|'down';
type RigData={origin:[number,number];floor:number;joints:{pelvis:[number,number]};parts:{file:string}[];shoe:{texture:string;farTexture:string}};
type Tile={x:number;y:number;w:number;h:number};
type RigResource={data:RigData;core:RigCore;atlas:HTMLCanvasElement;tiles:Map<string,Tile>};
const path='/__spear_rig_v15/';
const knownFiles=new Set(['chest','clothBack','clothFront','farFore_v12','farHand_v12','farPad','farUpper_v12','foot','footFar','frontShin','frontThigh','head','nearFore_v12','nearHand_v12','nearPad','nearUpper_v12','pelvis','rearShin','rearThigh','skirtFar','skirtNear','spear_rigid','spear_tassel','waist'].map(n=>'parts/'+n+'.png'));
let resource:Promise<RigResource>|null=null;
async function load():Promise<RigResource>{
 const response=await fetch(path+'rig.json',{cache:'no-store'});
 if(!response.ok)throw Error('private rig missing');
 const raw=await response.text();if(raw.length>500000)throw Error('rig too large');
 const data=JSON.parse(raw) as RigData;
 const names=[...new Set([...data.parts.map(p=>p.file),data.shoe.texture,data.shoe.farTexture])];
 if(names.length!==knownFiles.size||names.some(n=>!knownFiles.has(n))||!Number.isFinite(data.floor)||!data.origin.every(Number.isFinite)||!data.joints.pelvis.every(Number.isFinite))throw Error('invalid rig');
 const files=await Promise.all(names.map(async name=>{
   const res=await fetch(path+name);if(!res.ok)throw Error('missing rig attachment '+name);
   const b=await res.blob();if(b.size>2*1024*1024)throw Error('attachment too large');
   const image=await createImageBitmap(b);if(image.width>2048||image.height>2048){image.close();throw Error('attachment dimensions')};
   return {name,image};
 }));
 try{
  const dimensions:Record<string,[number,number]>={};for(const f of files)dimensions[f.name]=[f.image.width,f.image.height];
  const atlas=document.createElement('canvas');atlas.width=2048;atlas.height=2048;
  const ctx=atlas.getContext('2d')!,tiles=new Map<string,Tile>();
  // Retain authored attachment coordinates; atlas only downsamples textures.
  let x=3,y=3,row=0;
  for(const f of files.sort((a,b)=>b.image.height-a.image.height)){
    const w=Math.max(1,Math.round(f.image.width*.72)),h=Math.max(1,Math.round(f.image.height*.72));
    if(x+w+3>atlas.width){x=3;y+=row+6;row=0}
    if(y+h+3>atlas.height)throw Error('rig atlas capacity');
    ctx.drawImage(f.image,x,y,w,h);tiles.set(f.name,{x,y,w,h});x+=w+6;row=Math.max(row,h);
  }
  return {data,atlas,tiles,core:createRigCore(data,dimensions)};
 }finally{for(const f of files)f.image.close()}
}
export function loadSpearRig(){return resource??=load()}
const durations:Record<Clip,number>={idle:1800,walk:1320,run:780,attack:260,hit:180,down:560};
const cycle=(a:Clip)=>a==='idle'||a==='walk'||a==='run';
const phase=(a:Clip,now:number,since:number,cohort:number)=>cycle(a)?((now/durations[a]+cohort/4)%1+1)%1:Math.max(0,Math.min(1,(now-since)/durations[a]));
type ActorState={action:Clip;since:number;previous:Clip;previousSince:number;cohort:number;changed:boolean;attackCue?:string};
type Slot={template:Mesh;stamp:number;used:number;order:string;entries:{id:string;proxy:Mesh}[];matrix:Float32Array|null;writer:ThinBatchWriter};
type Original={geometry:Geometry;material:Mesh['material'];scales:[number,number,number];y:number;active:boolean;visible:boolean;pickable:boolean};
const clipFor=(e:RenderEntity):Clip=>e.action==='move'?(e.locomotion==='run'?'run':'walk'):e.action==='attack'?'attack':e.action==='pain'?'hit':e.action==='dead'?'down':'idle';

/** Opt-in experimental renderer. Same authored IK/mesh solver; one mutable mesh
 * per phase cohort, not a sprite sheet or pre-rendered pose atlas. */
export class SpearRigBattle {
 private slots=new Map<string,Slot>();
 private states=new Map<string,ActorState>();
 private original=new Map<Mesh,Original>();
 private material:StandardMaterial;
 private grade:RigGrade;
 private atlas:DynamicTexture;private alternate:DynamicTexture|null=null;private teamChanged=0;
 private stamp=0;private lastGC=0;private count=0;private updates=0;private failed=false;
 private activeSlots=new Set<string>();private evictions=0;private peakSlots=0;private culled=0;
 private batched:boolean;
 private lod:1|2=1;private sortedInstances=0;private updatedInstances=0;
 private matrices=new BillboardMatrices();
 private matrixUploads=0;private boundsRefreshes=0;
 private submitted=0;
 private vertices=0;
 private actionMaterials=new Map<string,StandardMaterial>();
 constructor(private scene:Scene,private rig:RigResource,enableBatch=true){
  this.batched=enableBatch&&!!scene.getEngine().getCaps().instancedArrays;
  this.atlas=new DynamicTexture('spear-v15-shared-atlas',{width:rig.atlas.width,height:rig.atlas.height},scene,false);
  const c=this.atlas.getContext() as unknown as CanvasRenderingContext2D;c.drawImage(rig.atlas,0,0);this.grade=gradeRigAtlas(c,'spear-1');this.atlas.hasAlpha=true;this.atlas.update();
  this.material=this.makeMaterial('spear-v15-skeletal',1);
 }
 private makeMaterial(name:string,alpha:number,atlas=this.atlas){
  const m=new StandardMaterial(name,this.scene);m.diffuseTexture=atlas;m.emissiveTexture=atlas;m.diffuseColor=Color3.Black();m.emissiveColor=Color3.Black();m.specularColor=Color3.Black();m.disableLighting=true;m.backFaceCulling=false;m.useAlphaFromDiffuseTexture=true;m.transparencyMode=Material.MATERIAL_ALPHABLEND;m.disableDepthWrite=true;m.alpha=alpha;rigDepthMaterial(m,alpha===1);return m;
 }
 begin(now:number){
  const camera=this.scene.activeCamera;
  const pixels=camera?.mode===Camera.ORTHOGRAPHIC_CAMERA?this.scene.getEngine().getRenderHeight()/Math.max(1,(camera.orthoTop??14)-(camera.orthoBottom??-14)):100;
  this.lod=this.batched&&pixels<42?2:1;
  const interval=this.lod===2?50:25;this.stamp=Math.floor(now/interval)*interval;
  this.count=0;this.culled=0;this.updates=0;this.submitted=0;this.vertices=0;this.activeSlots.clear();
  this.matrices.begin(camera??null);this.matrixUploads=0;this.boundsRefreshes=0;this.sortedInstances=0;this.updatedInstances=0;
  for(const slot of this.slots.values())slot.entries.length=0;
 }
 get diagnostics(){return {grade:this.grade,atlasCount:1+Number(!!this.alternate),teamChanged:this.teamChanged,status:this.failed?'failed':'ready',actors:this.count,culled:this.culled,submittedActors:this.count-this.culled,slots:this.activeSlots.size,cachedSlots:this.slots.size,peakSlots:this.peakSlots,evictions:this.evictions,updates:this.updates,batched:this.batched,lod:this.lod,drawBatches:this.submitted,activeVertices:this.vertices,matrixComputes:this.matrices.computed,matrixUploads:this.matrixUploads,sortedInstances:this.sortedInstances,updatedInstances:this.updatedInstances,boundsRefreshes:this.boundsRefreshes}}
 private restore(mesh:Mesh){const old=this.original.get(mesh);if(!old)return;if(!mesh.isDisposed()){old.geometry.applyToMesh(mesh);mesh._createGlobalSubMesh(true);mesh.material=old.material;mesh.scaling.set(...old.scales);mesh.position.y=old.y;mesh.alwaysSelectAsActiveMesh=old.active;mesh.isVisible=old.visible;mesh.isPickable=old.pickable&&mesh.isEnabled();}this.original.delete(mesh)}
 private stop(){this.failed=true;for(const slot of this.slots.values())slot.template.setEnabled(false);for(const mesh of this.original.keys())this.restore(mesh)}
 detach(id:string,meshes:Mesh[]){this.states.delete(id);for(const mesh of meshes)this.restore(mesh)}
 private materialFor(action:Clip,side:RigSide){
   if(side===0&&action!=='hit'&&action!=='down')return this.material;
   let atlas=this.atlas;
   if(side===1){
    if(!this.alternate){
     const alt=teamAtlas((this.atlas.getContext() as unknown as CanvasRenderingContext2D).canvas,this.rig.tiles,1);this.teamChanged=alt.changed;
     this.alternate=new DynamicTexture('spear-v15-side-1-atlas',{width:this.rig.atlas.width,height:this.rig.atlas.height},this.scene,false);
     this.alternate.getContext().drawImage(alt.canvas,0,0);this.alternate.hasAlpha=true;this.alternate.update();
    }
    atlas=this.alternate;
   }
   const state=action==='hit'||action==='down'?action:'normal',key=side+':'+state;
   let m=this.actionMaterials.get(key);if(!m){m=this.makeMaterial('spear-v15-skeletal-'+(side===0?state:'side-1-'+state),action==='down'?.68:action==='hit'?.84:1,atlas);this.actionMaterials.set(key,m)}
   return m;
 }
 // Source meshes render only their active thin instances. Keep original per-unit
 // meshes as hidden transform/identity proxies, so gameplay and selection IDs stay intact.
 private flush(){
  if(!this.batched||this.failed)return;
  for(const slot of this.slots.values()){
   const {template,entries}=slot;
   if(!entries.length){slot.writer.clear();continue}
   const result=slot.writer.write(entries,this.matrices,this.scene.activeCamera,slot.stamp);
   this.matrixUploads+=result.upload;this.sortedInstances+=result.sorted;this.updatedInstances+=result.updated;this.boundsRefreshes+=result.bounds;
   this.submitted++;this.vertices+=template.getTotalVertices();
  }
 }
 end(now:number){
   try{this.flush()}catch(error){console.warn('Spear rig batching fallback',error);this.stop()}
   this.peakSlots=Math.max(this.peakSlots,this.slots.size);
   const limit=this.batched?128:256;
   if(now-this.lastGC<500&&this.slots.size<=limit)return;this.lastGC=now;
   for(const [key,slot] of inactiveEvictions([...this.slots],([key,slot])=>({last:slot.used,active:this.activeSlots.has(key)}),now,1500,limit)){slot.template.dispose(false,false);this.slots.delete(key);this.evictions++;}
   for(const mesh of this.original.keys())if(mesh.isDisposed())this.original.delete(mesh);
 }
 eligible(e:RenderEntity){return !this.failed&&e.kind==='soldier'&&e.forceMask===2&&(e.side===0||e.side===1)&&e.troopClass===1&&e.visible!==false}
 apply(e:RenderEntity,meshes:Mesh[],facing:1|-1,now:number,submit=true):boolean{
  // Only the friendly, ordinary spear variant has the correct palette/attachments.
  if(!this.eligible(e)){this.detach(e.id,meshes);return false}
  try{
   let a=this.states.get(e.id);const target=clipFor(e),cohort=artHash(e.id)%4,epoch=Math.floor(now/50)*50;
   if(!a){a={action:target,since:epoch,previous:target,previousSince:epoch,cohort,changed:false,attackCue:e.attackCue};this.states.set(e.id,a)}
   if(a.action!==target||target==='attack'&&e.attackCue!==undefined&&e.attackCue!==a.attackCue){a.previous=a.action;a.previousSince=a.since;a.action=target;a.since=epoch;a.changed=true}
   if(e.attackCue!==undefined)a.attackCue=e.attackCue;
   if(!submit&&this.batched){
    this.count++;this.culled++;
    for(const mesh of meshes){
     if(!this.original.has(mesh)){if(!mesh.geometry)throw Error('missing fallback geometry');this.original.set(mesh,{geometry:mesh.geometry,material:mesh.material,scales:[mesh.scaling.x,mesh.scaling.y,mesh.scaling.z],y:mesh.position.y,active:mesh.alwaysSelectAsActiveMesh,visible:mesh.isVisible,pickable:mesh.isPickable});}
     mesh.isVisible=false;mesh.alwaysSelectAsActiveMesh=false;mesh.isPickable=false;
    }
    return true;
   }
   const sampleTime=this.stamp,p=phase(target,sampleTime,a.since,cohort);
   const fade=target==='down'?60:target==='attack'||target==='hit'?50:120;
   const u=Math.max(0,Math.min(1,(sampleTime-a.since)/fade)),mix=a.changed&&u<1&&a.previous!=='down';
   const terminal=this.batched&&!cycle(target)&&p>=1&&!mix;
   const side=rigSide(e);
   const key=[target,side,terminal?0:cohort,facing,cycle(target)?0:terminal?'end':a.since,mix?a.previous:'',mix?a.previousSince:0,mix?a.since:0,this.lod].join(':');
   const poseStamp=terminal?-1:this.stamp;
   let slot=this.slots.get(key);
   if(!slot||slot.stamp!==poseStamp){
     let pose=this.rig.core.sampleClip(target,p,target==='run'?1:0);
     if(mix){
      const prevPhase=phase(a.previous,a.since,a.previousSince,cohort);
      pose=this.rig.core.mixPose(this.rig.core.sampleClip(a.previous,prevPhase,a.previous==='run'?1:0),pose,u);
     }
     const chunks=this.rig.core.geometry(pose,p,this.lod);
     const positions:number[]=[],uvs:number[]=[],indices:number[]=[],normals:number[]=[];
     const {data,tiles,atlas}=this.rig;const pivot=data.origin[0]+data.joints.pelvis[0];const scale=.00092;
     for(const chunk of chunks){
      const t=tiles.get(chunk.file);if(!t)throw Error('missing atlas tile');const v=chunk.vertices,base=positions.length/3;
      for(let i=0;i<v.length;i+=4){
       positions.push((v[i]-pivot)*scale*facing,(data.floor-v[i+1])*scale,0);normals.push(0,0,-1);
       uvs.push((t.x+.5+v[i+2]*(t.w-1))/atlas.width,1-(t.y+.5+v[i+3]*(t.h-1))/atlas.height);
      }
      for(const j of chunk.indices)indices.push(base+j);
     }
     if(!positions.length||positions.some(v=>!Number.isFinite(v)))throw Error('invalid bone mesh');
     const order=chunks.map(x=>x.file).join('|');
     if(!slot){const template=new Mesh('spear-rig-slot:'+key,this.scene);template.setEnabled(false);template.isPickable=false;const v=new VertexData();v.positions=positions;v.uvs=uvs;v.indices=indices;v.normals=normals;v.applyToMesh(template,true);if(this.batched){template.material=this.materialFor(target,side);template.thinInstanceEnablePicking=target!=='down';template.isPickable=target!=='down';template.alwaysSelectAsActiveMesh=true;}
       slot={template,stamp:poseStamp,used:now,order,entries:[],matrix:null,writer:new ThinBatchWriter(template)};this.slots.set(key,slot)}
     else {slot.template.updateVerticesData(VertexBuffer.PositionKind,positions,!this.batched,false);if(order!==slot.order){slot.template.updateVerticesData(VertexBuffer.UVKind,uvs);slot.template.setIndices(indices);slot.order=order}slot.stamp=poseStamp}
     this.updates++;
   }
   slot.used=now;this.activeSlots.add(key);this.count++;
   for(const mesh of meshes){
    if(!this.original.has(mesh)){if(!mesh.geometry)throw Error('missing fallback geometry');this.original.set(mesh,{geometry:mesh.geometry,material:mesh.material,scales:[mesh.scaling.x,mesh.scaling.y,mesh.scaling.z],y:mesh.position.y,active:mesh.alwaysSelectAsActiveMesh,visible:mesh.isVisible,pickable:mesh.isPickable});}
    mesh.scaling.setAll(1);mesh.position.y=.04;
    if(this.batched){
     mesh.isVisible=false;mesh.alwaysSelectAsActiveMesh=false;mesh.isPickable=false;slot.entries.push({id:e.id,proxy:mesh});
    }else{
     const geometry=slot.template.geometry!;if(mesh.geometry!==geometry){geometry.applyToMesh(mesh);mesh._createGlobalSubMesh(true);}
     mesh.material=this.materialFor(target,side);mesh.alwaysSelectAsActiveMesh=true;
    }
   }
   return true;
  }catch(error){console.warn('Spear rig fallback',error);this.stop();return false}
 }
 dispose(){for(const mesh of this.original.keys())this.restore(mesh);this.states.clear();for(const slot of this.slots.values())slot.template.dispose(false,false);this.slots.clear();for(const m of this.actionMaterials.values())m.dispose(false,false);this.actionMaterials.clear();this.material.dispose(false,false);this.atlas.dispose();this.alternate?.dispose()}
}
