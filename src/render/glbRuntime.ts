import '@babylonjs/loaders/glTF/2.0/glTFLoader';
import {GLTFLoaderAnimationStartMode} from '@babylonjs/loaders/glTF/glTFFileLoader.pure';
import {LoadAssetContainerAsync} from '@babylonjs/core/Loading/sceneLoader';
import {Scene} from '@babylonjs/core/scene';
import {TransformNode} from '@babylonjs/core/Meshes/transformNode';
import {Vector3} from '@babylonjs/core/Maths/math.vector';
import type {AbstractEngine} from '@babylonjs/core/Engines/abstractEngine';
import type {AssetContainer,InstantiatedEntries} from '@babylonjs/core/assetContainer';
import type {AnimationGroup} from '@babylonjs/core/Animations/animationGroup';
import type {RenderEntity} from './contracts.ts';
import type {UnitAction} from './visualProfiles.ts';
import type {ModelResource} from './modelPack.ts';

export type LoadedModel={resource:ModelResource;container:AssetContainer;center:Vector3;extent:Vector3};
export type ModelActor={root:TransformNode;entries:InstantiatedEntries;key:string;clips:Map<UnitAction,AnimationGroup>;action:UnitAction|null;setState:(e:RenderEntity,facing:1|-1)=>void;dispose:()=>void};
export async function loadGLB(scene:Scene,resource:ModelResource):Promise<LoadedModel>{
 const container=await LoadAssetContainerAsync(resource.bytes,scene,{pluginExtension:'.glb',name:resource.entry.file,pluginOptions:{gltf:{animationStartMode:GLTFLoaderAnimationStartMode.NONE,createInstances:false,validate:false}}});
 try{
  if(scene.isDisposed)throw Error('模型场景已经关闭');
  const real=container.meshes.filter(m=>m.getTotalVertices()>0);
  if(!real.length)throw Error('模型没有可绘制网格');
  let min=new Vector3(Infinity,Infinity,Infinity),max=new Vector3(-Infinity,-Infinity,-Infinity);
  for(const mesh of real){
   mesh.computeWorldMatrix(true);const box=mesh.getBoundingInfo().boundingBox;
   min=Vector3.Minimize(min,box.minimumWorld);max=Vector3.Maximize(max,box.maximumWorld);
  }
  const extent=max.subtract(min);
  if(![min.x,min.y,min.z,max.x,max.y,max.z].every(Number.isFinite)||extent.y<.00001||Math.max(extent.x,extent.y,extent.z)>1e6||Math.max(extent.x,extent.z)/extent.y>12)throw Error('模型包围盒或比例无效');
  let pixels=0;for(const t of container.textures){
   const size=t.getSize();pixels+=size.width*size.height;
   if(size.width>2048||size.height>2048||pixels>16*1024*1024)throw Error('模型纹理尺寸超限');
  }
  for(const clip of Object.values(resource.entry.clips)){
   const group=container.animationGroups.find(g=>g.name===clip);
   if(!group||!group.targetedAnimations.length||!Number.isFinite(group.from)||!Number.isFinite(group.to)||group.to<=group.from||group.to-group.from>36000)throw Error('动画片段不可播放：'+clip);
  }
  if(resource.info.skins&&!container.skeletons.length)throw Error('骨骼加载失败');
  for(const group of container.animationGroups)group.stop(true);
  return {resource,container,center:new Vector3((min.x+max.x)/2,min.y,(min.z+max.z)/2),extent};
 }catch(e){container.dispose();throw e}
}
export async function validateGLB(engine:AbstractEngine,resource:ModelResource){
 const scene=new Scene(engine,{virtual:true});
 try{const loaded=await loadGLB(scene,resource);
  // Validate clone/remap as well as the file decode, before making a pack active.
  let actor:ModelActor|undefined;
  try{
   actor=instantiateGLB(scene,loaded,{id:'validation',kind:'general',name:'validation',side:0,x:0,z:0});
   if(resource.info.skins&&actor.entries.skeletons.length!==loaded.container.skeletons.length)throw Error('骨骼实例化失败');
   if(actor.entries.animationGroups.some((g,i)=>g.targetedAnimations.some((a,j)=>a.target===loaded.container.animationGroups[i]?.targetedAnimations[j]?.target)))throw Error('动画目标未独立实例化');
   for(const action of Object.keys(resource.entry.clips) as UnitAction[])actor.setState({id:'validation',kind:'general',name:'validation',side:0,x:0,z:0,action},1);
  }finally{actor?.dispose();loaded.container.dispose()}
 }finally{scene.dispose()}
}
export function instantiateGLB(scene:Scene,loaded:LoadedModel,e:RenderEntity):ModelActor{
 const {container,resource,center,extent}=loaded;
 const entries=container.instantiateModelsToScene(n=>e.id+'::'+n,false,{doNotInstantiate:true});
 const root=new TransformNode('external:'+e.id,scene),pivot=new TransformNode('external-pivot:'+e.id,scene);
 pivot.parent=root;
 try{
  for(const node of entries.rootNodes)node.parent=pivot;
  const factor=resource.entry.height/extent.y;
  pivot.scaling.setAll(factor);pivot.position.copyFrom(center.scale(-factor));
  root.position.set(e.x,0,e.z);
  const meshes=root.getChildMeshes();
  for(const mesh of meshes){
   mesh.metadata={entityId:e.id,externalModel:resource.entry.key};
   mesh.isPickable=e.visible!==false&&e.action!=='dead';
  }
  const clips=new Map<UnitAction,AnimationGroup>();
  for(const [action,name] of Object.entries(resource.entry.clips)){
   const group=entries.animationGroups.find(g=>g.name===e.id+'::'+name);
   if(!group)throw Error('无法绑定模型动画：'+name);
   clips.set(action as UnitAction,group);
  }
  // Snapshot the authored bind transforms. An unmapped action must not
  // retain a transform from an unrelated one-shot animation.
  const bind=[...root.getDescendants(false)].filter((n):n is TransformNode=>n instanceof TransformNode&&n!==pivot).map(n=>({n,position:n.position.clone(),scaling:n.scaling.clone(),rotation:n.rotation.clone(),quaternion:n.rotationQuaternion?.clone()??null}));
  let visible:boolean|null=null,pickable:boolean|null=null,lastFacing:1|-1|null=null;
  const actor:ModelActor={root,entries,key:resource.entry.key,clips,action:null,setState(entity,facing){
   const shown=entity.visible!==false,canPick=shown&&entity.action!=='dead';
   if(visible!==shown){visible=shown;root.setEnabled(shown);if(!shown){for(const g of entries.animationGroups)g.stop(true);actor.action=null}}
   if(lastFacing!==facing){lastFacing=facing;root.rotation.y=(resource.entry.yaw*Math.PI/180)+(facing===-1?Math.PI:0)}
   if(pickable!==canPick){pickable=canPick;for(const mesh of meshes)mesh.isPickable=canPick}
   if(!shown)return;
   const next=entity.action??'idle';if(actor.action===next)return;
   actor.action=next;
   for(const g of entries.animationGroups)g.stop(true);
   for(const b of bind){b.n.position.copyFrom(b.position);b.n.scaling.copyFrom(b.scaling);b.n.rotation.copyFrom(b.rotation);b.n.rotationQuaternion=b.quaternion?.clone()??null}
   // Missing non-looping clips fall back to the bind pose; idle is allowed
   // for locomotion only. Death never loops an idle clip.
   const group=clips.get(next)??(next==='move'?clips.get('idle'):undefined);
   if(group)group.start(next==='idle'||next==='move',1,group.from,group.to);
   root.rotation.z=next==='dead'&&!clips.has('dead')?-Math.PI*.45:0;
   root.position.y=next==='dead'&&!clips.has('dead')?.13:0;
  },dispose(){for(const g of entries.animationGroups)g.stop(true);entries.dispose();root.dispose(false,false)}};
  actor.setState(e,e.facing??(e.side===0?1:-1));return actor;
 }catch(err){entries.dispose();root.dispose(false,false);throw err}
}
