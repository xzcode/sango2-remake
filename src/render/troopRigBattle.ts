import {fistRigGeometry} from './fistRigGeometry.ts';
import {sampleKnifeControlPose,blendKnifeControlPose} from './knifeRigPose.ts';
import {knifeRigGeometry} from './knifeRigGeometry.ts';
import {sampleChainControlPose,blendChainControlPose} from './chainRigPose.ts';
import {chainRigGeometry} from './chainRigGeometry.ts';
import {sampleBowControlPose,blendBowControlPose} from './bowRigPose.ts';
import {bowRigGeometry} from './bowRigGeometry.ts';
import {rigSide,nativeRigSide,teamAtlas,type RigSide} from './rigTeamColor.ts';
import {inactiveEvictions} from './rigCache.ts';
import {rigDepthMaterial} from './rigDepth.ts';
import type {Scene} from '@babylonjs/core/scene';
import {Mesh} from '@babylonjs/core/Meshes/mesh';
import {VertexData} from '@babylonjs/core/Meshes/mesh.vertexData';
import {DynamicTexture} from '@babylonjs/core/Materials/Textures/dynamicTexture';
import {StandardMaterial} from '@babylonjs/core/Materials/standardMaterial';
import {Material} from '@babylonjs/core/Materials/material';
import {Color3} from '@babylonjs/core/Maths/math.color';
import {Camera} from '@babylonjs/core/Cameras/camera';
import {BillboardMatrices,ThinBatchWriter,type BatchEntry} from './thinBatchWriter.ts';
import {parseTroopRigPack,officerGeometry,groundOfficerPose,sampleOfficerPose,blendOfficerPose,TROOP_RIG_IDENTITIES,type TroopRigIdentity,type TroopRigPack,type OfficerClip} from './officerRigCore.ts';
import {troopRigIdentity,troopRigStyle,troopRigWorldHeight} from './troopRigProfile.ts';
import {officerClipFor} from './officerMotion.ts';
import {artHash} from './visualProfiles.ts';
import {TroopMotion,type TroopPoseSpec} from './troopMotion.ts';
import {TransitionPalette,transitionKey} from './transitionPalette.ts';
import {gradeRigAtlas,type RigGrade} from './rigLighting.ts';
import type {RenderEntity} from './contracts.ts';

type Tile={x:number;y:number;w:number;h:number};
type Resource={pack:TroopRigPack;atlas:HTMLCanvasElement;tiles:Map<string,Tile>};
const resources=new Map<TroopRigIdentity,Promise<Resource>>();
async function load(id:TroopRigIdentity):Promise<Resource>{
 const base='/__troop_rig_v20/'+id+'/',r=await fetch(base+'rig.json',{cache:'no-store'});
 if(!r.ok)throw Error('candidate pack missing');
 const raw=await r.text();if(raw.length>1500000)throw Error('manifest budget');
 const pack=parseTroopRigPack(JSON.parse(raw));if(pack.identity!==id)throw Error('wrong troop identity');
 const atlas=document.createElement('canvas');atlas.width=atlas.height=1024;
 const c=atlas.getContext('2d')!,tiles=new Map<string,Tile>();let x=3,y=3,row=0,bytes=0;
 // A 1024 atlas per variant: downsample only textures, not bone coordinates.
 for(const a of [...pack.attachments].sort((a,b)=>b.size[1]-a.size[1])){
  const response=await fetch(base+a.file);if(!response.ok)throw Error('missing attachment');
  const b=await response.blob();bytes+=b.size;if(b.size>2*1024*1024||bytes>16*1024*1024)throw Error('troop image budget');
  const im=await createImageBitmap(b);try{
   if(im.width!==a.size[0]||im.height!==a.size[1])throw Error('troop image dimensions');
   const w=Math.max(1,Math.round(im.width*.38)),h=Math.max(1,Math.round(im.height*.38));
   if(x+w+3>1024){x=3;y+=row+6;row=0;}if(y+h+3>1024)throw Error('troop atlas capacity');
   c.drawImage(im,x,y,w,h);tiles.set(a.file,{x,y,w,h});x+=w+6;row=Math.max(row,h);
  }finally{im.close();}
 }
 return {pack,atlas,tiles};
}
export async function loadTroopRigs(entities:readonly RenderEntity[]=[]){
 // Keep legacy preview availability stable, but do not allocate new production
 // candidates which cannot occur in this battle. A later battle rebuild can
 // request its own force identities.
 const ids=TROOP_RIG_IDENTITIES.filter(id=>(!id.startsWith('glaive')&&!id.startsWith('bow')&&!id.startsWith('chain')&&!id.startsWith('knife')&&!id.startsWith('fist')&&!id.startsWith('axe')&&!id.startsWith('hammer'))||entities.some(e=>troopRigIdentity(e)===id));
 const settled=await Promise.allSettled(ids.map(id=>{
  let p=resources.get(id);if(!p){p=load(id).catch(e=>{resources.delete(id);throw e;});resources.set(id,p);}return p;
 }));
 return {resources:settled.flatMap(r=>r.status==='fulfilled'?[r.value]:[]),availability:Object.fromEntries(ids.map((id,i)=>[id,settled[i].status==='fulfilled'?'candidate':'unavailable']))};
}
type Actor={motion:TroopMotion;x:number;z:number;last:number;id:TroopRigIdentity};
type Proxy={scales:[number,number,number];y:number;visible:boolean;pickable:boolean};
type Slot={mesh:Mesh;writer:ThinBatchWriter;entries:BatchEntry[];last:number;vertices:number};
type Layer={resource:Resource;texture:DynamicTexture;materials:Map<string,StandardMaterial>;grade:RigGrade;source:HTMLCanvasElement;alternate?:DynamicTexture;changed:number};

/** Candidate troop rigs use phase-shared *skeletal* meshes, not sprite frames.
 * A bounded LOD pose grid keeps hundreds of units from making unique meshes. */
export class TroopRigBattle{
 private layers=new Map<TroopRigIdentity,Layer>();private actors=new Map<string,Actor>();
 private proxies=new Map<Mesh,Proxy>();private slots=new Map<string,Slot>();private failed=new Set<TroopRigIdentity>();private seen=new Set<Mesh>();
 private matrices=new BillboardMatrices();private now=0;private lod=2;private count=0;private draws=0;private vertices=0;private uploads=0;private creates=0;private sortedInstances=0;private updatedInstances=0;private evictions=0;private peakSlots=0;private lastGC=0;private culled=0;private readonly palette=new TransitionPalette();private counts=Object.fromEntries(TROOP_RIG_IDENTITIES.map(id=>[id,0])) as Record<TroopRigIdentity,number>;
 constructor(private scene:Scene,items:Resource[]){
  for(const resource of items){
   const id=resource.pack.identity,texture=new DynamicTexture('troop-'+id+'-atlas',{width:1024,height:1024},scene,false);
   const ctx=texture.getContext() as unknown as CanvasRenderingContext2D;ctx.drawImage(resource.atlas,0,0);const grade=gradeRigAtlas(ctx,id);texture.hasAlpha=true;texture.update();
   this.layers.set(id,{resource,texture,materials:new Map(),grade,source:ctx.canvas,changed:0});
  }
 }
 eligible(e:RenderEntity){const id=troopRigIdentity(e);return id!==null&&this.layers.has(id)&&!this.failed.has(id);}
 begin(now:number){this.now=now;this.seen.clear();this.count=this.draws=this.vertices=this.uploads=this.creates=this.sortedInstances=this.updatedInstances=this.culled=0;for(const id of TROOP_RIG_IDENTITIES)this.counts[id]=0;this.matrices.begin(this.scene.activeCamera);
  const c=this.scene.activeCamera,pixels=c?.mode===Camera.ORTHOGRAPHIC_CAMERA?this.scene.getEngine().getRenderHeight()/Math.max(1,(c.orthoTop??14)-(c.orthoBottom??-14)):100;
  this.lod=pixels>=42?1:2;this.palette.begin(this.lod===1);for(const s of this.slots.values())s.entries.length=0;
 }
 private material(layer:Layer,clip:OfficerClip,side:RigSide){
  const native=nativeRigSide((layer.resource.pack.identity.startsWith('sabre')||layer.resource.pack.identity.startsWith('knife')||layer.resource.pack.identity.startsWith('axe'))?1:2);
  let atlas=layer.texture;
  if(side!==native){
   if(!layer.alternate){const alt=teamAtlas(layer.source,layer.resource.tiles,side);layer.changed=alt.changed;
    layer.alternate=new DynamicTexture('troop-'+layer.resource.pack.identity+'-side-'+side+'-atlas',{width:1024,height:1024},this.scene,false);
    layer.alternate.getContext().drawImage(alt.canvas,0,0);layer.alternate.hasAlpha=true;layer.alternate.update();}
   atlas=layer.alternate;
  }

  const action=clip==='down'?'down':clip==='hit'?'hit':'normal',key=side+':'+action;
  let m=layer.materials.get(key);if(!m){m=new StandardMaterial('troop-'+layer.resource.pack.identity+'-'+(side===native?action:'side-'+side+'-'+action),this.scene);m.diffuseTexture=atlas;m.emissiveTexture=atlas;m.diffuseColor=Color3.Black();m.emissiveColor=Color3.Black();m.specularColor=Color3.Black();m.disableLighting=true;m.backFaceCulling=false;m.useAlphaFromDiffuseTexture=true;m.disableDepthWrite=true;m.transparencyMode=Material.MATERIAL_ALPHABLEND;m.alpha=clip==='down'?.68:clip==='hit'?.84:1;rigDepthMaterial(m,m.alpha===1);layer.materials.set(key,m);}return m;
 }
 private restore(m:Mesh){const o=this.proxies.get(m);if(!o)return;if(!m.isDisposed()){m.scaling.set(...o.scales);m.position.y=o.y;m.isVisible=o.visible;m.isPickable=o.pickable&&m.isEnabled();}this.proxies.delete(m);}
 detach(id:string,meshes:Mesh[]){this.actors.delete(id);for(const m of meshes)this.restore(m);}
 private slot(id:TroopRigIdentity,spec:TroopPoseSpec,facing:1|-1,side:RigSide){
  const chosen=this.palette.choose(id,spec,facing),{clip,bin,bins,from}=chosen,key=transitionKey(id,chosen,facing,this.lod)+':side'+side;
  let slot=this.slots.get(key);if(slot)return slot;
  const layer=this.layers.get(id)!,pack=layer.resource.pack,t=bin/bins,style=troopRigStyle(id);
  let chunks;
  if(id.startsWith('fist')){
   const target=sampleOfficerPose(clip,t,'fist'),pose=from?blendOfficerPose(sampleOfficerPose(from.clip,from.bin/from.bins,'fist'),target,from.mix/from.levels):target;
   chunks=fistRigGeometry(pack,pose,this.lod).chunks;
  }else if(id.startsWith('knife')){
   const target=sampleKnifeControlPose(clip,t),control=from?blendKnifeControlPose(sampleKnifeControlPose(from.clip,from.bin/from.bins),target,from.mix/from.levels):target;
   chunks=knifeRigGeometry(pack,control,this.lod).chunks;
  }else if(id.startsWith('chain')){
   const target=sampleChainControlPose(clip,t),control=from?blendChainControlPose(sampleChainControlPose(from.clip,from.bin/from.bins),target,from.mix/from.levels):target;
   chunks=chainRigGeometry(pack,control,this.lod).chunks;
  }else if(id.startsWith('bow')){
   const target=sampleBowControlPose(clip,t),control=from?blendBowControlPose(sampleBowControlPose(from.clip,from.bin/from.bins),target,from.mix/from.levels):target;
   chunks=bowRigGeometry(pack,control,this.lod).chunks;
  }else{
   const target=sampleOfficerPose(clip,t,style);
   const pose=groundOfficerPose(pack,from?blendOfficerPose(sampleOfficerPose(from.clip,from.bin/from.bins,style),target,from.mix/from.levels):target);
   chunks=officerGeometry(pack,pose,this.lod);
  }
  const p:number[]=[],u:number[]=[],indices:number[]=[],normal:number[]=[],unit=troopRigWorldHeight(id)/1000;
  for(const c of chunks){const tile=layer.resource.tiles.get(c.file);if(!tile)throw Error('atlas tile absent');const base=p.length/3;
   for(let i=0;i<c.vertices.length;i+=4){p.push(c.vertices[i]*unit*facing,(1000-c.vertices[i+1])*unit,0);normal.push(0,0,-1);u.push((tile.x+.5+c.vertices[i+2]*(tile.w-1))/1024,1-(tile.y+.5+c.vertices[i+3]*(tile.h-1))/1024);}
   for(const j of c.indices)indices.push(base+j);
  }
  if(!p.length||p.some(n=>!Number.isFinite(n)))throw Error('invalid troop geometry');
  const mesh=new Mesh('troop-rig-slot:'+key,this.scene),data=new VertexData();data.positions=p;data.normals=normal;data.uvs=u;data.indices=indices;data.applyToMesh(mesh,false);mesh.material=this.material(layer,clip,side);
  mesh.isPickable=clip!=='down';mesh.thinInstanceEnablePicking=clip!=='down';mesh.alwaysSelectAsActiveMesh=true;mesh.setEnabled(false);
  slot={mesh,writer:new ThinBatchWriter(mesh),entries:[],last:this.now,vertices:p.length/3};this.slots.set(key,slot);this.creates++;return slot;
 }
 apply(e:RenderEntity,meshes:Mesh[],x:number,z:number,facing:1|-1,submit=true){
  const id=troopRigIdentity(e);if(!id||!this.eligible(e)){this.detach(e.id,meshes);return false;}
  if(!this.scene.getEngine().getCaps().instancedArrays)return false;
  try{
   const clip=officerClipFor(e),now=this.now;let a=this.actors.get(e.id);
   if(!a||a.id!==id){a={id,motion:new TroopMotion(clip,now,artHash(e.id)%4),x,z,last:now};this.actors.set(e.id,a);}
   const distance=Math.hypot(x-a.x,z-a.z);
   a.motion.update(clip,now,distance,troopRigWorldHeight(id),e.attackCue);
   a.x=x;a.z=z;a.last=now;
   const slot=submit?this.slot(id,a.motion.spec(this.lod===1),facing,rigSide(e)):null;if(slot)slot.last=now;else this.culled++;this.count++;this.counts[id]++;
   for(const m of meshes){if(!this.proxies.has(m))this.proxies.set(m,{scales:[m.scaling.x,m.scaling.y,m.scaling.z],y:m.position.y,visible:m.isVisible,pickable:m.isPickable});this.proxies.get(m)!.pickable=e.action!=='dead';m.scaling.setAll(1);m.position.y=.035;m.isVisible=false;m.isPickable=false;this.seen.add(m);slot?.entries.push({id:e.id,proxy:m});}
   return true;
  }catch(error){this.failed.add(id);this.detach(e.id,meshes);console.warn('Troop rig fallback',error);return false;}
 }
 end(){
  for(const m of this.proxies.keys())if(!this.seen.has(m))this.restore(m);
  for(const [id,a] of this.actors)if(this.now-a.last>1400)this.actors.delete(id);
  for(const [key,s] of this.slots){
   if(!s.entries.length){s.writer.clear();continue;}
   const id=key.split(':')[0] as TroopRigIdentity;if(this.failed.has(id)){s.writer.clear();continue;}
   try{const r=s.writer.write(s.entries,this.matrices,this.scene.activeCamera,0);this.uploads+=r.upload;this.sortedInstances+=r.sorted;this.updatedInstances+=r.updated;this.draws++;this.vertices+=s.vertices;}
   catch(error){this.failed.add(id);s.writer.clear();console.warn('Troop rig batch fallback',error);}
  }
  // Keep recent shared geometry hot; evict oldest inactive slots under pressure.
  this.peakSlots=Math.max(this.peakSlots,this.slots.size);
  const limit=this.lod===2?160:256;
  if(this.slots.size>limit||this.now-this.lastGC>=500){this.lastGC=this.now;
   for(const [key,s] of inactiveEvictions([...this.slots],([,s])=>({last:s.last,active:s.entries.length>0}),this.now,8000,limit)){s.mesh.dispose(false,false);this.slots.delete(key);this.evictions++;}
  }
  // On a failed batch, restore every affected proxy immediately.
  if(this.failed.size)for(const s of this.slots.values())if(s.entries.some(e=>{const a=this.actors.get(e.id);return a&&this.failed.has(a.id);})) {s.writer.clear();for(const e of s.entries)this.restore(e.proxy);}
 }
 get diagnostics(){return {status:'candidate',actors:this.count,culled:this.culled,submittedActors:this.count-this.culled,drawBatches:this.draws,activeVertices:this.vertices,matrixUploads:this.uploads,sortedInstances:this.sortedInstances,updatedInstances:this.updatedInstances,meshCreates:this.creates,blendedActors:this.palette.diagnostics.actors,transitionBatches:this.palette.diagnostics.batches,transitionFallbacks:0,transitionCoalesced:this.palette.diagnostics.coalesced,transitionBudgetOverflow:this.palette.diagnostics.budgetOverflow,grades:[...this.layers.values()].map(l=>l.grade),cachedSlots:this.slots.size,peakSlots:this.peakSlots,evictions:this.evictions,atlasCount:[...this.layers.values()].reduce((n,l)=>n+1+Number(!!l.alternate),0),teamPalettes:[...this.layers.values()].map(l=>({id:l.resource.pack.identity,alternate:!!l.alternate,changed:l.changed})),failed:[...this.failed],variants:Object.fromEntries([...this.layers.keys()].map(id=>[id,this.counts[id]]))};}
 dispose(){for(const m of this.proxies.keys())this.restore(m);for(const s of this.slots.values())s.mesh.dispose(false,false);this.slots.clear();this.actors.clear();for(const l of this.layers.values()){for(const m of l.materials.values())m.dispose(false,false);l.texture.dispose();l.alternate?.dispose();}this.layers.clear();}
}
