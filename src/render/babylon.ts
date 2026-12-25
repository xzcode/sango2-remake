import {soldierInView,type OrthoView} from './battleVisibility.ts';
import {FrameDiagnostics} from './frameDiagnostics.ts';
import {makeSideSiege,paintSiegeGround} from './sideSiege.ts';
import {nearestTouchUnit,zoomAnchorPan,type ScreenUnit} from './battlePicking.ts';
import {BattleQualityController,candidateEnabled,readBattleQuality,QUALITY_STORAGE_KEY,type BattleQuality} from './battleQuality.ts';
import {drawAsset,drawLayerAsset,hasAsset} from './assetPack.ts';
import {cameraPreset,orthoHalfHeight,isBattleScene,isBattleView,SIDE_FIELD,sideFieldKey,sideLegacySprite,sideBackdropFit,type BattleView} from './battleView.ts';
import {SOURCE_MAP,SOURCE_MAP_GROUND,SOURCE_MAP_TEXTURE,sourceMapUV} from './sourceMap.ts';
import {modelKey,modelAsset,modelRevision,type ModelResource} from './modelPack.ts';
import type {SpearRigBattle} from './spearRigBattle.ts';
import type {OfficerRigBattle} from './officerRigBattle.ts';
import type {TroopRigBattle} from './troopRigBattle.ts';
import {SpriteBattleBatch} from './spriteBattleBatch.ts';
import {CombatFeedback} from './combatFeedback.ts';
import {CombatFxBatch} from './combatFxBatch.ts';
import {ContactShadowBatch} from './contactShadowBatch.ts';
import {contactShadowProfile} from './contactShadowProfile.ts';
import {makeFieldDetails} from './fieldDetails.ts';
import type {LoadedModel,ModelActor} from './glbRuntime.ts';
import {TouchGesture} from '../presentation/gestures.ts';
import {animationFrame,artHash,poseFor,skillArt,unitVisualKey,type UnitAction} from './visualProfiles.ts';
import {paintCharacter,paintSkill} from './characterArt.ts';
import {makeUnitPose} from './unitModels.ts';
import {paintEntity,paintTerrain,entityColor} from './art.ts';
import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Camera } from '@babylonjs/core/Cameras/camera';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Matrix,Vector3 } from '@babylonjs/core/Maths/math.vector';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { PointerEventTypes } from '@babylonjs/core/Events/pointerEvents';
import '@babylonjs/core/Culling/ray';
import type {RenderEntity,RenderEffect,RenderMode,RenderSnapshot,SceneRenderer} from './contracts.ts';

type Motion={x:number;z:number;tx:number;tz:number;meshes:Mesh[];scales:Vector3[];entity:RenderEntity;actionSince:number;phase:number;frameKey:string;facing:1|-1};
export class BabylonSceneRenderer implements SceneRenderer {
  private readonly engine:Engine;
  private scene:Scene|null=null;
  private sideLayers:{far:Mesh;mid:Mesh|null}|null=null;
  private camera:ArcRotateCamera|null=null;
  private mode:RenderMode='hybrid-2.5d';
  private battleCameraView:BattleView='side';
  private preset(){const p=cameraPreset(this.snapshot?.scene,this.mode,this.battleCameraView);return p.side&&this.snapshot?.terrain==='city'?{...p,targetY:p.targetY+.95}:p}
  setBattleCameraView(view:BattleView){
    if(this.disposed||!isBattleView(view)||view===this.battleCameraView)return;
    this.battleCameraView=view;
    if(!isBattleScene(this.snapshot?.scene)||this.mode==='full-3d')return;
    const selected=this.selectedId;this.clearTouch();this.viewKey='';this.drag=null;this.rebuild();this.selectEntity(selected);
  }
  private snapshot:RenderSnapshot|null=null;
  private key='';
  private viewKey='';
  private readonly labelLayer:HTMLDivElement;
  private labels=new Map<string,HTMLButtonElement>();
  private lastLabelTick=0;
  private identityMatrix=Matrix.Identity();
  private zoomFactor=1;
  private selectedId:string|null=null;
  private selectionRing:Mesh|null=null;
  private drag:{id:number;x:number;y:number}|null=null;
  private readonly wheel=(e:WheelEvent)=>{if(!this.camera||this.mode==='full-3d'&&e.target===this.canvas)return;e.preventDefault();this.zoomAt(Math.exp(-e.deltaY*.0018),e.clientX,e.clientY)};
  private readonly context=(e:MouseEvent)=>e.preventDefault();
  private readonly down=(e:PointerEvent)=>{if(e.button!==2||this.mode==='full-3d'||!this.camera)return;this.drag={id:e.pointerId,x:e.clientX,y:e.clientY};this.canvas.setPointerCapture(e.pointerId);e.preventDefault()};
  private readonly move=(e:PointerEvent)=>{if(!this.drag||this.drag.id!==e.pointerId||!this.camera)return;const d=this.drag;this.pan(e.clientX-d.x,e.clientY-d.y);d.x=e.clientX;d.y=e.clientY};
  private readonly up=(e:PointerEvent)=>{if(this.drag?.id===e.pointerId){this.drag=null;if(this.canvas.hasPointerCapture(e.pointerId))this.canvas.releasePointerCapture(e.pointerId)}};
  private touch=new TouchGesture();
  private touchIds=new Set<number>();
  private lastTouchEnd=-Infinity;
  private readonly touchDown=(e:PointerEvent)=>{
    if(e.pointerType!=='touch'||!this.camera||!(e.target===this.canvas||(e.target instanceof Element&&e.target.closest('.map-label'))))return;
    e.preventDefault();e.stopImmediatePropagation();
    const label=e.target instanceof HTMLElement?e.target.closest<HTMLElement>('.map-label')?.dataset.entityId??null:null;
    if(this.touch.down(e.pointerId,{x:e.clientX,y:e.clientY},label)){
      this.touchIds.add(e.pointerId);try{this.canvas.setPointerCapture(e.pointerId)}catch{}
    }
  };
  private readonly touchMove=(e:PointerEvent)=>{
    if(e.pointerType!=='touch'||!this.touchIds.has(e.pointerId))return;
    e.preventDefault();e.stopImmediatePropagation();
    const d=this.touch.move(e.pointerId,{x:e.clientX,y:e.clientY});
    if(d){this.pan(d.dx,d.dy);const mid=this.touch.midpoint;if(d.scale!==1&&mid)this.zoomAt(d.scale,mid.x,mid.y)}
  };
  private readonly touchUp=(e:PointerEvent)=>{
    if(e.pointerType!=='touch'||!this.touchIds.has(e.pointerId))return;
    e.preventDefault();e.stopImmediatePropagation();
    this.touchIds.delete(e.pointerId);
    const end=this.touch.up(e.pointerId,{x:e.clientX,y:e.clientY},e.type!=='pointerup');
    this.lastTouchEnd=performance.now();
    if(this.canvas.hasPointerCapture(e.pointerId))this.canvas.releasePointerCapture(e.pointerId);
    if(end?.tap&&this.scene&&this.snapshot){
      const rect=this.canvas.getBoundingClientRect();
      const point={x:(end.point.x-rect.left)*this.canvas.clientWidth/Math.max(1,rect.width),y:(end.point.y-rect.top)*this.canvas.clientHeight/Math.max(1,rect.height)};
      const exact=end.label??this.pickedEntity(this.scene.pick(point.x,point.y));
      const id=exact??this.touchTarget(point);
      if(typeof id==='string'&&this.snapshot.entities.some(x=>x.id===id&&x.visible!==false&&x.action!=='dead')){this.onSelect(id);this.selectEntity(id)}
    }
  };
  private touchTarget(point:{x:number;y:number}){
    if(!this.scene||!this.camera||this.snapshot?.scene!=='battle')return null;
    const rw=this.engine.getRenderWidth(),rh=this.engine.getRenderHeight(),w=this.canvas.clientWidth,h=this.canvas.clientHeight;
    if(!rw||!rh||!w||!h||point.x<0||point.y<0||point.x>w||point.y>h)return null;
    const units:ScreenUnit[]=[],transform=this.scene.getTransformMatrix(),viewport=this.camera.viewport.toGlobal(rw,rh);
    for(const m of this.motion.values()){
      const e=m.entity;if((e.kind!=='general'&&e.kind!=='soldier')||e.visible===false||e.action==='dead')continue;
      const p=Vector3.Project(new Vector3(m.x,e.kind==='general'?.65:.5,m.z),this.identityMatrix,transform,viewport);
      const x=p.x*w/rw,y=p.y*h/rh;if(x<0||x>w||y<0||y>h)continue;
      units.push({id:e.id,kind:e.kind,x,y,depth:p.z});
    }
    return nearestTouchUnit(point,units);
  }
  private zoomAt(factor:number,clientX:number,clientY:number){
    const c=this.camera,before=c?.orthoTop??0,rect=this.canvas.getBoundingClientRect();
    this.zoom(factor);
    if(!c||c.mode!==Camera.ORTHOGRAPHIC_CAMERA||!rect.width||!rect.height)return;
    const point={x:(clientX-rect.left)*this.canvas.clientWidth/rect.width,y:(clientY-rect.top)*this.canvas.clientHeight/rect.height};
    const d=zoomAnchorPan(point,this.canvas.clientWidth,this.canvas.clientHeight,before,c.orthoTop??0);
    this.pan(d.x,d.y);
  }
  private clearTouch(){
    const ids=[...this.touchIds];this.touchIds.clear();this.touch.clear();
    for(const id of ids)if(this.canvas.hasPointerCapture(id))try{this.canvas.releasePointerCapture(id)}catch{}
  }
  private pan(dx:number,dy:number){
    const c=this.camera;if(!c||!Number.isFinite(dx+dy))return;
    const scale=(c.mode===Camera.ORTHOGRAPHIC_CAMERA?(c.orthoTop??16)*2:2*c.radius*Math.tan(c.fov/2))/Math.max(1,this.canvas.clientHeight);
    const vertical=dy*scale/Math.max(.45,Math.cos(c.beta)),horizontal=dx*scale;
    const target=c.target.clone();
    target.x=Math.max(-24,Math.min(24,target.x+Math.sin(c.alpha)*horizontal-Math.cos(c.alpha)*vertical));
    target.z=Math.max(-17,Math.min(17,target.z-Math.cos(c.alpha)*horizontal-Math.sin(c.alpha)*vertical));
    c.setTarget(target);
  }
  private readonly combatFeedback=new CombatFeedback();
  private combatFx:CombatFxBatch|null=null;
  private readonly combatFxPreview=candidateEnabled(new URLSearchParams(location.search),'battleFx');
  private clearCombatFx(){this.combatFx?.dispose();this.combatFx=null;delete this.canvas.dataset.combatFxStats;}
  private spearRig:SpearRigBattle|null=null;
  private officerRig:OfficerRigBattle|null=null;
  private officerEpoch=0;
  private readonly officerPreview=candidateEnabled(new URLSearchParams(location.search),'officerRig');
  private readonly enemyOfficerPreview=candidateEnabled(new URLSearchParams(location.search),'enemyRig');
  private clearOfficerRig(){this.officerEpoch++;this.officerRig?.dispose();this.officerRig=null;delete this.canvas.dataset.officerRig;delete this.canvas.dataset.officerRigStats;delete this.canvas.dataset.officerRigAvailability;}
  private queueOfficerRig(scene:Scene){
    // The candidate is authored for the side-view camera only. Other view modes
    // deliberately retain the previous renderer, as does a missing private pack.
    if((!this.officerPreview&&!this.enemyOfficerPreview)||!this.preset().side||!this.snapshot?.scene.startsWith('battle'))return;
    const epoch=this.officerEpoch;this.canvas.dataset.officerRig='loading';
    const ids:('310'|'199')[]=[];if(this.officerPreview)ids.push('310');if(this.enemyOfficerPreview)ids.push('199');
    void import('./officerRigBattle.ts').then(async m=>{
      const results=await Promise.allSettled(ids.map(id=>m.loadOfficerRig(id)));if(this.disposed||this.scene!==scene||this.officerEpoch!==epoch)return;
      const resources=results.flatMap(r=>r.status==='fulfilled'?[r.value]:[]);
      this.canvas.dataset.officerRigAvailability=JSON.stringify(Object.fromEntries(ids.map((id,i)=>[id,results[i].status==='fulfilled'?'candidate':'unavailable'])));
      if(resources.length){this.officerRig=new m.OfficerRigBattle(scene,resources);this.canvas.dataset.officerRig='candidate';}else this.canvas.dataset.officerRig='unavailable';
    }).catch(()=>{if(this.scene===scene&&epoch===this.officerEpoch)this.canvas.dataset.officerRig='unavailable';});
  }
  private troopRig:TroopRigBattle|null=null;
  private troopEpoch=0;
  private readonly troopPreview=candidateEnabled(new URLSearchParams(location.search),'troopRig');
  private clearTroopRig(){this.troopEpoch++;this.troopRig?.dispose();this.troopRig=null;delete this.canvas.dataset.troopRig;delete this.canvas.dataset.troopRigStats;delete this.canvas.dataset.troopRigAvailability;}
  private queueTroopRig(scene:Scene){
    if(!this.troopPreview||!this.preset().side||!this.engine.getCaps().instancedArrays)return;
    const epoch=this.troopEpoch;this.canvas.dataset.troopRig='loading';
    void import('./troopRigBattle.ts').then(async m=>{const r=await m.loadTroopRigs(this.snapshot?.entities??[]);if(this.disposed||this.scene!==scene||this.troopEpoch!==epoch)return;
      this.canvas.dataset.troopRigAvailability=JSON.stringify(r.availability);
      if(r.resources.length){this.troopRig=new m.TroopRigBattle(scene,r.resources);this.canvas.dataset.troopRig='candidate';}else this.canvas.dataset.troopRig='unavailable';
    }).catch(()=>{if(this.scene===scene&&this.troopEpoch===epoch)this.canvas.dataset.troopRig='unavailable';});
  }
  private spriteBatch:SpriteBattleBatch|null=null;
  private contactShadows:ContactShadowBatch|null=null;
  private readonly fieldDetailsEnabled=new URLSearchParams(location.search).get('fieldDetails')!=='0';
  private clearContactShadows(){this.contactShadows?.dispose();this.contactShadows=null;delete this.canvas.dataset.contactShadowStats;}
  private readonly spriteBatchPreview=candidateEnabled(new URLSearchParams(location.search),'spriteBatch');
  private clearSpriteBatch(){this.spriteBatch?.dispose();this.spriteBatch=null;delete this.canvas.dataset.spriteBatchStats;}
  private spearEpoch=0;
  private readonly spearPreview=candidateEnabled(new URLSearchParams(location.search),'spearRig');
  private readonly spearBatch=new URLSearchParams(location.search).get('spearBatch')!=='0';
  private pickedEntity(info?:{pickedMesh?:{metadata?:{entityId?:string;spearRigEntityIds?:string[]}}|null;thinInstanceIndex?:number}|null){
   const data=info?.pickedMesh?.metadata,index=info?.thinInstanceIndex??-1;
   return index>=0?data?.spearRigEntityIds?.[index]:data?.entityId;
  }
  private clearSpearRig(){this.spearEpoch++;this.spearRig?.dispose();this.spearRig=null;delete this.canvas.dataset.spearRig;delete this.canvas.dataset.spearRigStats;}
  private queueSpearRig(scene:Scene){
    if(!this.spearPreview||this.mode==='full-3d'||!this.snapshot?.scene.startsWith('battle'))return;
    const epoch=this.spearEpoch;this.canvas.dataset.spearRig='loading';
    void import('./spearRigBattle.ts').then(async m=>{const r=await m.loadSpearRig();if(this.disposed||this.scene!==scene||this.spearEpoch!==epoch)return;this.spearRig=new m.SpearRigBattle(scene,r,this.spearBatch);this.canvas.dataset.spearRig='ready';}).catch(e=>{if(this.scene===scene&&epoch===this.spearEpoch){console.warn('Spear rig unavailable',e);this.canvas.dataset.spearRig='unavailable'}});
  }
  private motion=new Map<string,Motion>();
  private retiredActors=0;
  private spriteFrames=new Map<string,StandardMaterial>();
  private modelFrames=new Map<string,Mesh>();
  private skillMaterials=new Map<string,StandardMaterial>();
  private unitMaterial:StandardMaterial|null=null;
  private planeTemplate:Mesh|null=null;
  private effectMeshes=new Map<string,Mesh>();
  private externalActors=new Map<string,ModelActor>();
  private externalModels=new Map<string,Promise<LoadedModel>>();
  private externalPending=new Set<string>();
  private externalEpoch=0;
  private externalFailures=new Set<string>();
  private externalSoldiers=0;
  private externalBudget=64;
  private async runtime(){return import('./glbRuntime.ts')}
  async validateModel(resource:ModelResource){
    if(this.disposed)throw Error('WebGL 已关闭');
    const runtime=await this.runtime();await runtime.validateGLB(this.engine,resource);
  }
  private resetExternal(){
    this.externalEpoch++;
    for(const actor of this.externalActors.values())actor.dispose();
    this.externalActors.clear();this.externalModels.clear();this.externalPending.clear();this.externalFailures.clear();this.externalSoldiers=0;
    // The scene owns containers' GPU assets. Its disposal also releases them.
  }
  private removeExternal(id:string){
    const actor=this.externalActors.get(id);if(actor){if(this.motion.get(id)?.entity.kind==='soldier')this.externalSoldiers--;actor.dispose();this.externalActors.delete(id)}
  }
  private externalState(actor:ModelActor,e:RenderEntity,m?:Motion){
    actor.root.position.x=m?.x??e.x;actor.root.position.z=m?.z??e.z;
    actor.setState(e,m?.facing??e.facing??(e.side===0?1:-1));
  }
  private queueExternal(scene:Scene,e:RenderEntity,fallback:Mesh[]){
    if(this.mode!=='full-3d'||this.externalPending.has(e.id)||this.externalActors.has(e.id)||this.externalFailures.has(e.id))return;
    const key=modelKey(e),resource=key?modelAsset(key):undefined;
    if(!resource||e.visible===false)return;
    const soldiers=e.kind==='soldier';
    if(soldiers&&this.externalSoldiers>=this.externalBudget)return;
    if(soldiers)this.externalSoldiers++;
    this.externalPending.add(e.id);
    const epoch=this.externalEpoch,revision=modelRevision(),valid=()=>!this.disposed&&this.scene===scene&&!scene.isDisposed&&this.externalEpoch===epoch&&modelRevision()===revision;
    const promise=(async()=>{
      const runtime=await this.runtime();
      if(!valid())throw Error('场景已切换');
      const cache=resource.entry.key;
      let pending=this.externalModels.get(cache);
      if(!pending){
        pending=runtime.loadGLB(scene,resource).then(loaded=>{
          if(!valid()){loaded.container.dispose();throw Error('场景已切换')}
          // AssetContainer already registers its own scene disposal observer.
          return loaded;
        });
        this.externalModels.set(cache,pending);
      }
      const loaded=await pending;
      if(!valid())return false;
      const current=this.snapshot?.entities.find(x=>x.id===e.id);
      if(!current||current.visible===false||modelKey(current)!==key||fallback.some(m=>m.isDisposed()))return false;
      const actor=runtime.instantiateGLB(scene,loaded,current);
      if(!valid()){actor.dispose();return false}
      this.externalActors.set(e.id,actor);
      this.externalState(actor,current,this.motion.get(e.id));
      for(const mesh of fallback){mesh.setEnabled(false);mesh.isPickable=false}
      return true;
    })();
    void promise.then(ok=>{
      if(!valid())return;
      this.externalPending.delete(e.id);
      if(!ok&&soldiers)this.externalSoldiers--;
    }).catch(()=>{
      if(!valid())return;
      this.externalPending.delete(e.id);this.externalFailures.add(e.id);
      if(soldiers)this.externalSoldiers--;
    });
  }
  private readonly quality=new BattleQualityController(readBattleQuality(new URLSearchParams(location.search),(()=>{try{return localStorage.getItem(QUALITY_STORAGE_KEY)}catch{return null}})()));
  private readonly touchDevice=()=>window.matchMedia('(pointer: coarse)').matches||navigator.maxTouchPoints>0;
  private qualityStamp=0;
  private readonly cullSoldiers=new URLSearchParams(location.search).get('battleCull')!=='0';
  private readonly perfEnabled=new URLSearchParams(location.search).get('battlePerf')==='1';
  private readonly perf=new FrameDiagnostics();private perfLast=0;private perfPublish=0;
  setBattleQuality(value:BattleQuality){
    this.quality.configure(value,isBattleScene(this.snapshot?.scene),this.touchDevice());
    this.resize();this.publishQuality();
  }
  getBattleQuality(){return this.quality.diagnostics.mode;}
  private publishQuality(){
    this.canvas.dataset.battleQuality=JSON.stringify({...this.quality.diagnostics,width:this.engine.getRenderWidth(),height:this.engine.getRenderHeight(),cssWidth:this.canvas.clientWidth,cssHeight:this.canvas.clientHeight});
  }
  private updateQuality(now:number,ready:boolean){
    if(document.hidden||!ready){this.qualityStamp=0;return;}
    if(this.qualityStamp&&this.quality.observe(now-this.qualityStamp)){this.resize();this.publishQuality();}
    else if(!this.qualityStamp||Math.floor(now/1000)!==Math.floor(this.qualityStamp/1000))this.publishQuality();
    this.qualityStamp=now;
  }
  private disposed=false;
  private readonly observer:ResizeObserver;
  constructor(private readonly canvas:HTMLCanvasElement,private readonly onSelect:(id:string)=>void){
    this.engine=new Engine(canvas,true,{preserveDrawingBuffer:false,stencil:true});
    this.labelLayer=document.createElement('div');this.labelLayer.className='map-label-layer';
    if(canvas.parentElement){if(getComputedStyle(canvas.parentElement).position==='static')canvas.parentElement.style.position='relative';canvas.parentElement.append(this.labelLayer)}
    this.observer=new ResizeObserver(()=>this.resize());
    this.observer.observe(canvas.parentElement??canvas);
    const host=canvas.parentElement??canvas;host.addEventListener('wheel',this.wheel,{passive:false});host.addEventListener('contextmenu',this.context);
    host.addEventListener('pointerdown',this.touchDown,{capture:true,passive:false});host.addEventListener('pointermove',this.touchMove,{capture:true,passive:false});host.addEventListener('pointerup',this.touchUp,{capture:true,passive:false});host.addEventListener('pointercancel',this.touchUp,{capture:true,passive:false});host.addEventListener('lostpointercapture',this.touchUp,true);
    host.addEventListener('pointerdown',this.down);host.addEventListener('pointermove',this.move);host.addEventListener('pointerup',this.up);host.addEventListener('pointercancel',this.up);
    this.engine.runRenderLoop(()=>{if(this.scene){
      const measure=this.perfEnabled&&isBattleScene(this.snapshot?.scene)&&!document.hidden,t0=measure?performance.now():0;
      this.updateSideBackdrop();this.animateArmies();this.updateSelection();this.animateEffects();const t1=measure?performance.now():0;
      this.scene.render();const t2=measure?performance.now():0;
      this.updateLabels();this.canvas.dataset.models=String(this.externalActors.size);this.canvas.dataset.modelPending=String(this.externalPending.size);this.canvas.dataset.modelFailures=String(this.externalFailures.size);const ready=this.scene.isReady();if(ready)this.canvas.dataset.ready='true';const end=performance.now();this.updateQuality(end,ready);
      if(measure&&ready){if(this.perfLast)this.perf.add({intervalMs:t0-this.perfLast,updateMs:t1-t0,renderMs:t2-t1,postMs:end-t2});this.perfLast=t0;
        if(end-this.perfPublish>=500){this.perfPublish=end;this.canvas.dataset.battlePerf=JSON.stringify({...this.perf.summary,meshes:this.scene.meshes.length,textures:this.scene.textures.length,materials:this.scene.materials.length});}
      }else this.perfLast=0;
    }});
  }
  setMode(mode:RenderMode){
    if(this.disposed||mode===this.mode)return;
    this.clearTouch();this.mode=mode;this.viewKey='';this.zoomFactor=1;this.drag=null;this.rebuild();
  }
  private retireMotion(id:string,m:Motion){
    this.officerRig?.detach(id);this.troopRig?.detach(id,m.meshes);this.spearRig?.detach(id,m.meshes);
    this.removeExternal(id);
    for(const mesh of m.meshes){this.spriteBatch?.release(mesh);mesh.dispose(false,false);}
    this.motion.delete(id);this.retiredActors++;
  }
  private feedbackPixelsPerUnit(){
    const c=this.camera,h=this.canvas.clientHeight;
    return c?.mode===Camera.ORTHOGRAPHIC_CAMERA&&this.preset().side&&h>0?h/Math.max(1,(c.orthoTop??14)-(c.orthoBottom??-14)):Infinity;
  }
  setSnapshot(snapshot:RenderSnapshot){
    if(this.disposed)return;
    const next=JSON.stringify([snapshot.worldId,snapshot.scene,snapshot.sceneId,snapshot.terrain,snapshot.mapProjection,snapshot.scene==='battle'?[]:snapshot.entities.map(e=>e.kind==='army'?{...e,x:0,z:0}:e),snapshot.routes]);
    const cues=this.combatFeedback.accept(snapshot);
    this.snapshot=snapshot;
    this.quality.configure(this.quality.diagnostics.mode,isBattleScene(snapshot.scene),this.touchDevice());
    if(next===this.key&&this.scene){
      for(const e of snapshot.entities){
        let m=this.motion.get(e.id);
        if(snapshot.scene==='battle'&&e.visible===false){if(m)this.retireMotion(e.id,m);continue;}
        if(!m&&snapshot.scene==='battle'&&e.visible!==false){this.addMotionEntity(this.scene,e,this.mode==='full-3d',true);m=this.motion.get(e.id)}
        if(m){m.tx=e.x;m.tz=e.z;if(snapshot.scene==='battle')this.updateAction(m,e)}
      }
      if(snapshot.scene==='battle'){
        const present=new Set(snapshot.entities.map(e=>e.id));
        for(const [id,m] of this.motion)if(!present.has(id))this.retireMotion(id,m);
        this.syncEffects(snapshot.effects??[]);this.combatFx?.push(cues,performance.now(),this.feedbackPixelsPerUnit());
      }
      return;
    }
    this.key=next;this.quality.resetSamples();this.qualityStamp=0;this.rebuild();
  }
  private updateAction(m:Motion,e:RenderEntity){
    if(m.entity.action!==e.action||m.entity.visible!==e.visible||e.action==='attack'&&e.attackCue!==undefined&&m.entity.attackCue!==e.attackCue){m.actionSince=performance.now();m.frameKey=''}
    const dx=e.x-m.entity.x;
    if(e.action==='move'&&Math.abs(dx)>.001)m.facing=dx>0?1:-1;
    else if(e.facing&&(e.action==='attack'||e.kind==='general'&&(this.officerPreview&&e.officer?.key==='310'||this.enemyOfficerPreview&&e.officer?.key==='199')))m.facing=e.facing;
    m.entity=e;
    const external=this.externalActors.get(e.id);if(external){this.externalState(external,e,m);return}
    for(const mesh of m.meshes){
      mesh.setEnabled(e.visible!==false);mesh.isPickable=e.action!=='dead'&&e.visible!==false;
      mesh.visibility=e.action==='dead'?.68:e.action==='pain'?.84:1;
    }
  }
  private spriteFrame(e:RenderEntity,action:UnitAction,frame:number,facing:1|-1){
    if(!this.scene)throw Error('no presentation scene');
    const key=unitVisualKey(e)+':'+action+':'+frame+':'+facing;
    let mat=this.spriteFrames.get(key);
    if(!mat){
      const texture=new DynamicTexture('unit-frame:'+key,{width:256,height:256},this.scene,false);
      texture.hasAlpha=true;paintCharacter(texture.getContext() as unknown as CanvasRenderingContext2D,e,poseFor(action,frame,facing),!this.contactShadows);texture.update();
      mat=new StandardMaterial('unit-sprite:'+key,this.scene);mat.diffuseTexture=texture;mat.opacityTexture=texture;mat.emissiveTexture=texture;mat.diffuseColor=Color3.Black();mat.emissiveColor=Color3.White();mat.disableLighting=true;mat.backFaceCulling=false;
      this.spriteFrames.set(key,mat);
    }
    return mat;
  }
  private modelFrame(e:RenderEntity,action:UnitAction,frame:number){
    if(!this.scene)throw Error('no presentation scene');
    const key=unitVisualKey(e)+':'+action+':'+frame;
    let mesh=this.modelFrames.get(key);
    if(!mesh){mesh=makeUnitPose(this.scene,e,poseFor(action,frame,1));this.modelFrames.set(key,mesh)}
    return mesh;
  }
  private updatePose(m:Motion,now:number,submit=true){
    const e=m.entity;const external=this.externalActors.get(e.id);if(external){this.externalState(external,e,m);return}
    if(e.kind==='army'||e.kind==='city')return;
    if(this.officerRig?.apply(e,m.meshes,m.x,m.z,m.facing,now)){m.frameKey='';return;}
    if(this.troopRig?.eligible(e))for(const mesh of m.meshes)this.spriteBatch?.release(mesh);
    if(this.troopRig?.apply(e,m.meshes,m.x,m.z,m.facing,submit)){m.frameKey='';return;}
    if(this.spearRig){if(this.spearRig.eligible(e))for(const mesh of m.meshes)this.spriteBatch?.release(mesh);if(this.spearRig.apply(e,m.meshes,m.facing,now,submit)){m.frameKey='';return}}
    if(e.visible===false)return;
    const action=e.action??'idle',frame=animationFrame(action,now-m.actionSince,m.phase),full=this.mode==='full-3d';
    const key=unitVisualKey(e)+':'+action+':'+frame+':'+m.facing;
    if(key===m.frameKey)return;
    m.frameKey=key;
    for(const mesh of m.meshes){
      if(full){
        const pose=this.modelFrame(e,action,frame);pose.geometry?.applyToMesh(mesh);
        mesh.rotation.y=m.facing===1?0:Math.PI;
        mesh.rotation.z=action==='dead'?(m.facing===1?-1:1)*Math.PI*.45:0;
        mesh.position.y=action==='dead'?.13:0;
      }else mesh.material=this.spriteFrame(e,action,frame,m.facing);
    }
  }
  private animateArmies(){
    const fraction=Math.min(1,this.engine.getDeltaTime()/85),now=performance.now();
    this.officerRig?.begin();this.troopRig?.begin(now);this.spearRig?.begin(now);this.spriteBatch?.begin();this.contactShadows?.begin();
    const c=this.camera,view:OrthoView|null=this.snapshot?.scene==='battle'&&this.preset().side&&c?.mode===Camera.ORTHOGRAPHIC_CAMERA&&this.cullSoldiers?{left:c.orthoLeft??-Infinity,right:c.orthoRight??Infinity,bottom:c.orthoBottom??-Infinity,top:c.orthoTop??Infinity,matrix:c.getViewMatrix().m}:null;
    for(const m of this.motion.values()){
      const dx=(m.tx-m.x)*fraction,dz=(m.tz-m.z)*fraction;
      if(Math.abs(dx)+Math.abs(dz)>=0.00001){
        m.x+=dx;m.z+=dz;
        for(const mesh of m.meshes){mesh.position.x+=dx;mesh.position.z+=dz}
      }
      const submit=m.entity.kind!=='soldier'||m.entity.id===this.selectedId||soldierInView(view,m.x,m.z);
      this.updatePose(m,now,submit);
      this.contactShadows?.collect(contactShadowProfile(m.entity,m.x,m.z),submit);
      if(this.spriteBatch&&!this.spearRig?.eligible(m.entity)&&!this.troopRig?.eligible(m.entity))for(const mesh of m.meshes)this.spriteBatch.collect(m.entity,mesh,now);
    }
    this.canvas.dataset.battleActors=JSON.stringify({proxies:this.motion.size,retired:this.retiredActors});
    this.contactShadows?.end();if(this.contactShadows)this.canvas.dataset.contactShadowStats=JSON.stringify(this.contactShadows.diagnostics);
    this.spriteBatch?.end(now);if(this.spriteBatch)this.canvas.dataset.spriteBatchStats=JSON.stringify(this.spriteBatch.diagnostics);
    if(this.spearRig){this.spearRig.end(now);this.canvas.dataset.spearRigStats=JSON.stringify(this.spearRig.diagnostics)}
    if(this.officerRig)this.canvas.dataset.officerRigStats=JSON.stringify(this.officerRig.diagnostics);
    if(this.troopRig){this.troopRig.end();this.canvas.dataset.troopRigStats=JSON.stringify(this.troopRig.diagnostics);}
  }
  reloadAssets(){if(!this.disposed&&this.snapshot)this.rebuild()}
  resize(){
    if(this.disposed)return;
    const scale=this.quality.scale;if(this.engine.getHardwareScalingLevel()!==scale)this.engine.setHardwareScalingLevel(scale);
    this.engine.resize();this.publishQuality();
    if(this.camera&&this.camera.mode===Camera.ORTHOGRAPHIC_CAMERA){
      const aspect=Math.max(0.01,this.engine.getRenderWidth()/Math.max(1,this.engine.getRenderHeight()));
      const h=orthoHalfHeight(this.snapshot?.scene,this.mode,this.battleCameraView,aspect,this.zoomFactor);
      this.camera.orthoTop=h;this.camera.orthoBottom=-h;this.camera.orthoLeft=-h*aspect;this.camera.orthoRight=h*aspect;
    }
  }
  zoom(factor:number){
    if(!this.camera||!Number.isFinite(factor)||factor<=0)return;
    if(this.mode==='full-3d')this.camera.radius=Math.max(15,Math.min(70,this.camera.radius/factor));
    else {this.zoomFactor=Math.max(.65,Math.min(3.6,this.zoomFactor*factor));this.resize()}
  }
  resetView(){
    if(!this.camera)return;this.zoomFactor=1;this.camera.alpha=-Math.PI/2;const preset=this.preset();
    this.camera.beta=preset.beta;this.camera.radius=preset.radius;this.camera.setTarget(new Vector3(0,preset.targetY,0));this.resize();
  }
  selectEntity(id:string|null){this.selectedId=id;this.updateSelection();this.updateLabels(true)}
  private updateSelection(){
    if(!this.scene||!this.snapshot)return;
    const e=this.snapshot.entities.find(e=>e.id===this.selectedId&&e.visible!==false&&e.action!=='dead');
    if(!e){this.selectionRing?.setEnabled(false);return}
    if(!this.selectionRing){const m=MeshBuilder.CreateTorus('selection',{diameter:1.5,thickness:.045,tessellation:40},this.scene);const mat=this.material(this.scene,'selection-gold',new Color3(.92,.74,.3));mat.emissiveColor=new Color3(.55,.4,.08);m.material=mat;m.isPickable=false;this.selectionRing=m}
    const m=this.motion.get(e.id),r=this.selectionRing;r.setEnabled(true);r.position.set(m?.x??e.x,.09,m?.z??e.z);
    r.scaling.setAll(e.kind==='city'?1.12:e.kind==='general'?1:.64);
  }
  private updateLabels(force=false){
    if(!this.scene||!this.camera||!this.snapshot)return;
    const now=performance.now();if(!force&&now-this.lastLabelTick<90)return;this.lastLabelTick=now;
    const w=this.canvas.clientWidth,h=this.canvas.clientHeight,rw=this.engine.getRenderWidth(),rh=this.engine.getRenderHeight();
    if(!w||!h||!rw||!rh)return;
    this.labelLayer.style.width=w+'px';this.labelLayer.style.height=h+'px';
    const list=this.snapshot.entities.filter(e=>e.visible!==false&&e.action!=='dead'&&e.kind!=='soldier');
    const ids=new Set(list.map(e=>e.id));for(const [id,b] of this.labels)if(!ids.has(id)){b.remove();this.labels.delete(id)}
    const visible=list.sort((a,b)=>Number(b.id===this.selectedId)-Number(a.id===this.selectedId)||Number(b.kind==='army')-Number(a.kind==='army')||Number(a.auxiliary??false)-Number(b.auxiliary??false)||a.side-b.side||a.id.localeCompare(b.id));
    const occupied:{l:number;r:number;t:number;b:number}[]=[];
    for(const e of visible){
      let b=this.labels.get(e.id);
      if(!b){b=document.createElement('button');b.type='button';b.className='map-label';b.dataset.entityId=e.id;b.onclick=(event)=>{if(event.detail!==0&&performance.now()-this.lastTouchEnd<400)return;this.onSelect(e.id);this.selectEntity(e.id)};this.labels.set(e.id,b);this.labelLayer.append(b)}
      if(b.textContent!==e.name)b.textContent=e.name;
      b.title=e.name+(e.factionName?' · '+e.factionName:'');b.style.setProperty('--faction',entityColor(e));b.classList.toggle('aux',!!e.auxiliary);b.classList.toggle('selected',e.id===this.selectedId);
      const m=this.motion.get(e.id),x=m?.x??e.x,z=m?.z??e.z;
      const pos=Vector3.Project(new Vector3(x,e.kind==='general'?(this.preset().side?1.65:1.5):e.kind==='army'?1.2:.12,z),this.identityMatrix,this.scene.getTransformMatrix(),this.camera.viewport.toGlobal(rw,rh));
      const sx=pos.x*w/rw,sy=pos.y*h/rh+(e.kind==='city'?10:e.kind==='army'?1:-14);
      if(!Number.isFinite(sx)||!Number.isFinite(sy)||pos.z<0||pos.z>1||sx<5||sx>w-5||sy<0||sy>h-20){b.hidden=true;continue}
      if(e.auxiliary&&e.id!==this.selectedId&&this.zoomFactor<1.3&&this.mode!=='full-3d'){b.hidden=true;continue}
      b.hidden=false;b.style.left=sx+'px';b.style.top=sy+'px';
      const bw=b.offsetWidth,bh=b.offsetHeight;
      const rect={l:sx-bw/2-2,r:sx+bw/2+2,t:sy-2,b:sy+bh+2};
      if(e.id!==this.selectedId&&(rect.l<0||rect.r>w||occupied.some(q=>rect.l<q.r&&rect.r>q.l&&rect.t<q.b&&rect.b>q.t))){b.hidden=true;continue}
      occupied.push(rect);
    }
  }
  private animateEffects(){
    const now=performance.now();this.combatFx?.update(now);if(this.combatFx)this.canvas.dataset.combatFxStats=JSON.stringify(this.combatFx.diagnostics);
    const t=now/1000;
    for(const m of this.effectMeshes.values()){
      if(m.metadata?.pulse){const scale=1+.09*Math.sin(t*5+(m.metadata.phase??0));m.scaling.set(scale,scale,1)}
      if(m.metadata?.spin)m.rotation.z=t*1.7;
    }
  }
  dispose(){
    if(this.disposed)return;this.disposed=true;this.observer.disconnect();
    const host=this.canvas.parentElement??this.canvas;host.removeEventListener('wheel',this.wheel);host.removeEventListener('contextmenu',this.context);host.removeEventListener('pointerdown',this.down);host.removeEventListener('pointermove',this.move);host.removeEventListener('pointerup',this.up);host.removeEventListener('pointercancel',this.up);
    host.removeEventListener('pointerdown',this.touchDown,true);host.removeEventListener('pointermove',this.touchMove,true);host.removeEventListener('pointerup',this.touchUp,true);host.removeEventListener('pointercancel',this.touchUp,true);host.removeEventListener('lostpointercapture',this.touchUp,true);this.clearTouch();
    this.labelLayer.remove();this.labels.clear();this.engine.stopRenderLoop();this.clearCombatFx();this.clearContactShadows();this.clearSpriteBatch();this.clearSpearRig();this.clearOfficerRig();this.clearTroopRig();this.resetExternal();this.scene?.dispose();this.engine.dispose();
    this.canvas.dataset.ready='false';this.retiredActors=0;delete this.canvas.dataset.battleActors;this.perf.reset();this.perfLast=this.perfPublish=0;delete this.canvas.dataset.battlePerf;
  }
  /** Independent world-space backdrop planes; no units, UI or source art baked into them. */
  private makeSideBackdrop(scene:Scene){
    const terrain=this.snapshot?.terrain,requestedFar=sideFieldKey(terrain,'far'),farKey=terrain==='city'&&!hasAsset(requestedFar)&&hasAsset(sideFieldKey('field','far'))?sideFieldKey('field','far'):requestedFar,midKey=sideFieldKey(terrain,'mid');
    const create=(name:string,key:string,height:number,z:number,alpha:boolean)=>{
      const texture=new DynamicTexture(name+'-texture',{width:2048,height:512},scene,false);
      const ctx=texture.getContext() as unknown as CanvasRenderingContext2D;
      if(!drawLayerAsset(ctx,key,2048,512)){
        // Deliberately neutral fallback, not a claimed landscape asset.
        const g=ctx.createLinearGradient(0,0,0,512);g.addColorStop(0,'#a8b3b0');g.addColorStop(.74,'#a8b3b0');g.addColorStop(1,'#b8b39a');ctx.fillStyle=g;ctx.fillRect(0,0,2048,512);
      }
      texture.hasAlpha=alpha;texture.update();
      const m=new StandardMaterial(name+'-material',scene);m.diffuseColor=Color3.Black();m.emissiveColor=Color3.Black();m.emissiveTexture=texture;m.disableLighting=true;m.backFaceCulling=false;
      if(alpha){m.opacityTexture=texture;m.useAlphaFromDiffuseTexture=false;}
      const plane=MeshBuilder.CreatePlane(name,{width:SIDE_FIELD.backdropWidth,height},scene);plane.position.set(0,height/2,z);plane.material=m;plane.isPickable=false;return plane;
    };
    const far=create('field-far',farKey,SIDE_FIELD.farHeight,SIDE_FIELD.rear+.08,false);
    const mid=hasAsset(midKey)?create('field-mid',midKey,SIDE_FIELD.midHeight,SIDE_FIELD.rear-.12,true):null;
    this.sideLayers={far,mid};
    if(mid&&(hasAsset(sideFieldKey(terrain,'ground.tile'))||hasAsset(sideFieldKey(terrain,'ground')))){
      // A narrow, transparent rear-ground haze blends the physical terrain into
      // the forest layer. It is decoration, non-pickable, and outside unit rows.
      const tex=new DynamicTexture('rear-field-haze',{width:256,height:128},scene,false);
      const ctx=tex.getContext() as unknown as CanvasRenderingContext2D;
      const g=ctx.createLinearGradient(0,0,0,128);g.addColorStop(0,'rgba(115,126,104,.66)');g.addColorStop(.3,'rgba(115,126,104,.32)');g.addColorStop(1,'rgba(115,126,104,0)');ctx.fillStyle=g;ctx.fillRect(0,0,256,128);
      tex.hasAlpha=true;tex.update();const mat=new StandardMaterial('rear-field-haze-material',scene);
      mat.diffuseColor=Color3.Black();mat.emissiveColor=Color3.Black();mat.emissiveTexture=tex;mat.opacityTexture=tex;mat.disableLighting=true;mat.backFaceCulling=false;mat.disableDepthWrite=true;
      const haze=MeshBuilder.CreateGround('rear-field-haze',{width:SIDE_FIELD.width,height:3},scene);haze.position.set(0,.018,SIDE_FIELD.rear-1.5);haze.material=mat;haze.isPickable=false;haze.alphaIndex=-190;
    }
    this.canvas.dataset.fieldLayers=JSON.stringify({far:hasAsset(farKey)?farKey===requestedFar?'authored':'shared-field-far':'neutral-fallback',mid:hasAsset(midKey)?'authored':'missing',ground:hasAsset(sideFieldKey(terrain,'ground.tile'))?'authored-tile':hasAsset(sideFieldKey(terrain,'ground'))?'authored':terrain==='city'?'procedural-tile':'legacy-fallback'});
  }
  private updateSideBackdrop(){
    const layers=this.sideLayers,c=this.camera;if(!layers||!c||!this.preset().side)return;
    for(const layer of ['far','mid'] as const){const mesh=layers[layer];if(!mesh)continue;
      const p=sideBackdropFit(c.orthoRight??22,c.orthoTop??14,c.target.x,c.target.y,c.target.z,c.beta,layer);
      if(mesh.position.x!==p.x||mesh.position.y!==p.y)mesh.position.set(p.x,p.y,mesh.position.z);
      if(mesh.scaling.x!==p.scale)mesh.scaling.set(p.scale,p.scale,1);
    }
  }
  private material(scene:Scene,name:string,color:Color3){
    const m=new StandardMaterial(name,scene);m.diffuseColor=color;m.specularColor=Color3.Black();return m;
  }
  private tag(mesh:Mesh,e:RenderEntity){mesh.metadata={entityId:e.id};mesh.isPickable=true;return mesh}
  private billboard(scene:Scene,e:RenderEntity,labelOnly=false){
    const city=e.kind==='city', army=e.kind==='army', general=e.kind==='general';
    const dense=city&&(this.snapshot?.entities.length??0)>10;
    const size=labelOnly?(dense?1.95:2.55):city?(dense?(e.auxiliary?1.48:2.0):4.6):army?2.1:general?3.15:1.8;
    const texture=new DynamicTexture('sprite:'+e.id,{width:256,height:256},scene,false);
    texture.hasAlpha=true;
    const ctx=texture.getContext() as unknown as CanvasRenderingContext2D;
    paintEntity(ctx,e,labelOnly,false);
    texture.update();
    const mat=new StandardMaterial('sprite-material:'+e.id,scene);
    mat.diffuseTexture=texture;mat.opacityTexture=texture;mat.emissiveTexture=texture;mat.diffuseColor=Color3.Black();mat.emissiveColor=Color3.White();mat.disableLighting=true;mat.backFaceCulling=false;
    const mesh=MeshBuilder.CreatePlane('sprite:'+e.id,{size},scene);
    mesh.billboardMode=Mesh.BILLBOARDMODE_ALL;mesh.material=mat;
    mesh.position.set(e.x,labelOnly?(dense?1.45:e.kind==='general'?2.1:1.6):city?(dense?.9:2.3):army?1.2:general?1.6:0.9,e.z);
    return this.tag(mesh,e);
  }
  private model(scene:Scene,e:RenderEntity){
    const scale=e.kind==='city'&&(this.snapshot?.entities.length??0)>10?.38:1;
    const team=this.material(scene,'team:'+e.id,Color3.FromHexString(entityColor(e)));
    const trim=this.material(scene,'trim:'+e.id,new Color3(.65,.54,.34));
    const block=(name:string,w:number,h:number,d:number,x:number,y:number,z:number,m:StandardMaterial)=>{
      const mesh=this.tag(MeshBuilder.CreateBox(name,{width:w*scale,height:h*scale,depth:d*scale},scene),e);
      mesh.position.set(e.x+x*scale,y*scale,e.z+z*scale);mesh.material=m;return mesh;
    };
    if(e.kind==='city'){
      if(e.auxiliary){block('waypoint',.85,.25,.85,0,.125,0,trim);block('waypoint-post',.18,.75,.18,0,.5,0,team)}
      else{
       const stone=this.material(scene,'stone:'+e.id,new Color3(.62,.58,.45)),tile=this.material(scene,'tile:'+e.id,new Color3(.18,.31,.28));
       block('city-foundation',3.25,.28,2.75,0,.14,0,stone);
       block('city-wall-north',3.1,.8,.23,0,.65,1.24,stone);block('city-wall-south',3.1,.8,.23,0,.65,-1.24,stone);
       for(const x of [-1.42,1.42])block('city-wall-side',.23,.8,2.45,x,.65,0,stone);
       block('keep',1.6,1.12,1.25,0,.86,0,trim);block('upper-keep',1.0,.65,.85,0,1.7,0,trim);
       for(const [y,w,h] of [[1.56,2.3,.52],[2.23,1.6,.43]]){
        const roof=this.tag(MeshBuilder.CreateCylinder('hip-roof',{diameterTop:w*.27*scale,diameterBottom:w*scale,height:h*scale,tessellation:4},scene),e);
        roof.rotation.y=Math.PI/4;roof.position.set(e.x,y*scale,e.z);roof.material=tile;
       }
       for(const x of [-1.25,1.25])for(const z of [-1,1])block('city-tower',.56,1.23,.56,x,.72,z,stone);
       block('city-flagpole',.07,1.7,.07,1.12,1.5,.2,trim);block('city-banner',.65,.42,.05,1.43,2.1,.2,team);
      }
    }else if(e.kind==='army'){
      block('army-base',1.0,.28,.7,0,.14,0,team);
      block('army-pole',.08,1.6,.08,0,.8,0,trim);
      block('army-flag',1,.55,.07,.5,1.25,0,team);
    }else{
      const general=e.kind==='general';const h=general?1.05:.7;
      const dark=this.material(scene,'armor:'+e.id,new Color3(.20,.24,.22));
      block('unit-body',.65,h*.72,.43,0,.65,0,team);block('armor-belt',.71,.14,.48,0,.4,0,trim);
      for(const x of [-.18,.18])block('leg',.26,.45,.29,x,.23,0,dark);
      for(const x of [-.4,.4])block('shoulder',.34,.27,.5,x,.95,0,trim);
      const head=this.tag(MeshBuilder.CreateSphere('unit-head',{diameter:.42,segments:8},scene),e);
      head.position.set(e.x,1.26,e.z);head.material=trim;
      const helm=this.tag(MeshBuilder.CreateCylinder('helmet',{diameterTop:.18,diameterBottom:.46,height:.22,tessellation:8},scene),e);helm.position.set(e.x,1.46,e.z);helm.material=dark;
      block('unit-weapon',.055,1.62,.055,.55,.85,0,trim);
      const spear=this.tag(MeshBuilder.CreateCylinder('spear-tip',{diameterTop:0,diameterBottom:.18,height:.33,tessellation:4},scene),e);spear.position.set(e.x+.55,1.82,e.z);spear.material=trim;

    }
  }
  private battleModel(scene:Scene,e:RenderEntity,full:boolean){
    let mesh:Mesh;
    if(full){
      const template=this.modelFrame(e,e.action??'idle',0);
      mesh=template.clone('unit:'+e.id,null,true);mesh.setEnabled(true);mesh.rotation.set(0,e.facing===-1?Math.PI:0,0);
      if(!this.unitMaterial){this.unitMaterial=this.material(scene,'unit-vertex-color',Color3.White());this.unitMaterial.emissiveColor=new Color3(.11,.11,.09)}
      mesh.material=this.unitMaterial;mesh.position.y=0;
    }else{
      if(!this.planeTemplate){this.planeTemplate=MeshBuilder.CreatePlane('unit-plane-template',{size:1},scene);this.planeTemplate.isPickable=false;this.planeTemplate.setEnabled(false)}
      mesh=this.planeTemplate.clone('unit:'+e.id,null,true);mesh.setEnabled(true);mesh.billboardMode=Mesh.BILLBOARDMODE_ALL;
      mesh.material=this.spriteFrame(e,e.action??'idle',0,e.facing??(e.side===0?1:-1));
      const prefix=e.kind==='general'&&e.officer?'unit.general.'+e.officer.key:e.kind==='soldier'?'unit.troop.'+(e.forceMask??1):'';
      const installed=prefix&&(['idle','move','attack','pain','dead'] as const).some(action=>hasAsset(prefix+'.'+action));
      const calibrated=this.preset().side&&!installed?sideLegacySprite(e.kind==='general'?'general':'soldier'):null;
      mesh.scaling.setAll(calibrated?.size??(e.kind==='general'?2.05:1.15));mesh.position.y=calibrated?.y??(e.kind==='general'?.82:.47);
    }
    mesh.position.x=e.x;mesh.position.z=e.z;this.tag(mesh,e);
  }
  private addMotionEntity(scene:Scene,e:RenderEntity,full:boolean,battle:boolean){
    const before=scene.meshes.length;
    if(battle)this.battleModel(scene,e,full);else if(full)this.model(scene,e);else this.billboard(scene,e);
    const meshes=scene.meshes.slice(before).filter((m):m is Mesh=>m instanceof Mesh&&m.metadata?.entityId===e.id);
    if(e.kind==='army'||battle){
      const motion:Motion={x:e.x,z:e.z,tx:e.x,tz:e.z,meshes,scales:meshes.map(m=>m.scaling.clone()),entity:e,actionSince:performance.now(),phase:artHash(e.id)%480,frameKey:'',facing:e.facing??(e.side===0?1:-1)};
      this.motion.set(e.id,motion);if(battle){this.updateAction(motion,e);this.updatePose(motion,performance.now())}
    }
    if(full)this.queueExternal(scene,e,meshes);
  }
  private syncEffects(effects:readonly RenderEffect[]){
    if(!this.scene)return;
    const active=new Set(effects.map(e=>e.id));
    for(const [id,m] of this.effectMeshes)if(!active.has(id)){m.dispose();this.effectMeshes.delete(id)}
    for(const e of effects){
      const profile=skillArt(e);
      let m=this.effectMeshes.get(e.id);
      if(!m){
        const key=profile.family+':'+profile.motif+':'+(e.facing??1);
        let mat=this.skillMaterials.get(key);
        if(!mat){
          const texture=new DynamicTexture('skill-frame:'+key,{width:256,height:256},this.scene,false);texture.hasAlpha=true;
          const c=texture.getContext() as unknown as CanvasRenderingContext2D;paintSkill(c,profile);
          if(e.facing===-1&&!profile.ground){const copy=document.createElement('canvas');copy.width=copy.height=256;copy.getContext('2d')!.drawImage(c.canvas,0,0);c.clearRect(0,0,256,256);c.save();c.translate(256,0);c.scale(-1,1);c.drawImage(copy,0,0);c.restore()}
          texture.update();mat=new StandardMaterial('skill-art:'+key,this.scene);
          mat.diffuseTexture=texture;mat.opacityTexture=texture;mat.emissiveTexture=texture;mat.diffuseColor=Color3.Black();mat.emissiveColor=Color3.White();mat.disableLighting=true;mat.backFaceCulling=false;mat.alpha=.95;
          this.skillMaterials.set(key,mat);
        }
        m=MeshBuilder.CreatePlane('skill:'+e.id,{size:profile.scale},this.scene);m.material=mat;m.isPickable=false;
        if(profile.ground)m.rotation.x=Math.PI/2;else m.billboardMode=Mesh.BILLBOARDMODE_ALL;
        m.metadata={pulse:true,spin:profile.spin,ground:profile.ground,phase:this.effectMeshes.size*.45,visualFamily:profile.family};this.effectMeshes.set(e.id,m);
      }
      m.position.set(e.x,profile.ground?.15:e.kind==='projectile'||e.kind==='volley'||e.kind==='sweep'?.65:.8,e.z);
    }
  }
  private rebuild(){
    if(this.disposed||!this.snapshot)return;
    this.canvas.dataset.ready='false';this.retiredActors=0;delete this.canvas.dataset.battleActors;this.perf.reset();this.perfLast=this.perfPublish=0;delete this.canvas.dataset.battlePerf;
    const identity=[this.snapshot.worldId,this.snapshot.scene,this.snapshot.sceneId??'',this.snapshot.terrain??'',this.mode,isBattleScene(this.snapshot.scene)?this.battleCameraView:'map'].join('/');
    const prior=this.viewKey===identity&&this.camera?{target:this.camera.target.clone(),alpha:this.camera.alpha,beta:this.camera.beta,radius:this.camera.radius}:null;
    if(!prior){this.clearTouch();this.zoomFactor=1;this.selectedId=null}
    this.viewKey=identity;this.lastLabelTick=0;this.camera?.detachControl();
    this.clearCombatFx();this.clearContactShadows();this.clearSpriteBatch();this.clearSpearRig();this.clearOfficerRig();this.clearTroopRig();this.resetExternal();this.scene?.dispose();this.motion.clear();this.spriteFrames.clear();this.modelFrames.clear();this.skillMaterials.clear();this.planeTemplate=null;this.unitMaterial=null;this.effectMeshes.clear();this.selectionRing=null;
    const s=this.scene=new Scene(this.engine);s.skipPointerMovePicking=true;this.sideLayers=null;
    if(this.spriteBatchPreview&&this.mode!=='full-3d'&&this.snapshot.scene.startsWith('battle')&&this.engine.getCaps().instancedArrays)this.spriteBatch=new SpriteBattleBatch(s);
    const preset=this.preset(),full=this.mode==='full-3d';
    s.clearColor=preset.side?new Color4(.66,.70,.69,1):new Color4(.075,.105,.092,1);
    this.canvas.dataset.mode=this.mode;this.canvas.dataset.scene=this.snapshot.scene;
    this.canvas.dataset.battleView=isBattleScene(this.snapshot.scene)?(full?'free-3d':this.battleCameraView):'map';
    const camera=this.camera=new ArcRotateCamera('presentation-camera',-Math.PI/2,preset.beta,preset.radius,new Vector3(0,preset.targetY,0),s);
    camera.minZ=.05;camera.maxZ=preset.side?350:180;
    camera.lowerRadiusLimit=15;camera.upperRadiusLimit=preset.side?150:70;
    if(!full)camera.mode=Camera.ORTHOGRAPHIC_CAMERA;
    if(full){camera.lowerBetaLimit=.35;camera.upperBetaLimit=1.35;camera.wheelPrecision=12;camera.panningSensibility=85;camera.attachControl(this.canvas,true)}
    if(prior){camera.setTarget(prior.target);camera.alpha=prior.alpha;camera.beta=prior.beta;camera.radius=prior.radius}
    const light=new HemisphericLight('ambient',new Vector3(.3,1,.4),s);light.intensity=.94;
    const strategy=this.snapshot.scene==='strategy',battle=this.snapshot.scene==='battle'||this.snapshot.scene==='battle-preview';
    // Legacy art keeps its existing dimensions. Only explicitly aligned source art uses the owner coordinate rectangle.
    const aligned=strategy&&this.snapshot.mapProjection===SOURCE_MAP.id&&hasAsset('terrain.strategy.aligned');
    const dimensions=aligned?SOURCE_MAP_GROUND:preset.side?{width:SIDE_FIELD.width,height:SIDE_FIELD.depth}:{width:46,height:30};
    const ground=MeshBuilder.CreateGround('ground',dimensions,s);ground.isPickable=false;
    if(preset.side){ground.position.z=SIDE_FIELD.rear-SIDE_FIELD.depth/2;this.makeSideBackdrop(s);
      if(this.fieldDetailsEnabled&&this.engine.getCaps().instancedArrays)this.contactShadows=new ContactShadowBatch(s);
      if(this.fieldDetailsEnabled&&this.snapshot.terrain!=='city'&&hasAsset(sideFieldKey(this.snapshot.terrain,'ground.tile')))makeFieldDetails(s);
    }
    else delete this.canvas.dataset.fieldLayers;
    const siegeTile=preset.side&&this.snapshot.terrain==='city'&&!hasAsset(sideFieldKey('city','ground.tile'))&&!hasAsset(sideFieldKey('city','ground'));
    const tiled=preset.side&&(hasAsset(sideFieldKey(this.snapshot.terrain,'ground.tile'))||siegeTile);
    const textureSize=aligned?SOURCE_MAP_TEXTURE:siegeTile?{width:512,height:512}:tiled?{width:1024,height:1024}:{width:1024,height:768};
    const terrain=new DynamicTexture('painted-terrain',textureSize,s,tiled,Texture.TRILINEAR_SAMPLINGMODE);
    if(tiled){terrain.wrapU=Texture.WRAP_ADDRESSMODE;terrain.wrapV=Texture.WRAP_ADDRESSMODE;terrain.uScale=dimensions.width/SIDE_FIELD.tileWorldSize;terrain.vScale=dimensions.height/SIDE_FIELD.tileWorldSize;terrain.anisotropicFilteringLevel=4;}
    const terrainContext=terrain.getContext() as unknown as CanvasRenderingContext2D;
    if(aligned){
      drawAsset(terrainContext,'terrain.strategy.aligned',textureSize.width,textureSize.height,0,1,true);
      // Compare the actual ground mesh UVs to the source coordinate transform. This is a diagnostic only.
      const position=ground.getVerticesData('position'),uv=ground.getVerticesData('uv');
      let maxError=0;
      if(position&&uv)for(let i=0;i<position.length/3;i++){
        const expected=sourceMapUV(position[i*3],position[i*3+2]);
        maxError=Math.max(maxError,Math.abs(expected.u-uv[i*2]),Math.abs(expected.v-uv[i*2+1]));
      }
      this.canvas.dataset.mapRegistrationError=String(position&&uv?maxError:Infinity);
      this.canvas.dataset.mapProjection=SOURCE_MAP.id;
    }else{
      delete this.canvas.dataset.mapRegistrationError;delete this.canvas.dataset.mapProjection;
      const authored=preset.side&&drawLayerAsset(terrainContext,sideFieldKey(this.snapshot.terrain,tiled?'ground.tile':'ground'),textureSize.width,textureSize.height);
      if(!authored){if(siegeTile)paintSiegeGround(terrainContext,textureSize.width,textureSize.height);else paintTerrain(terrainContext,textureSize.width,textureSize.height,strategy?'strategy':this.snapshot.terrain==='city'?'city':'field');}
    }
    this.canvas.dataset.mapTextureSize=textureSize.width+'x'+textureSize.height;
    terrain.update();
    const terrainMat=new StandardMaterial('terrain-art',s);terrainMat.diffuseTexture=terrain;terrainMat.diffuseColor=Color3.White();terrainMat.emissiveColor=Color3.Black();terrainMat.specularColor=Color3.Black();ground.material=terrainMat;
    delete this.canvas.dataset.siegeScene;
    if(battle&&this.snapshot.terrain==='city'&&preset.side){this.canvas.dataset.siegeScene=JSON.stringify(makeSideSiege(s));}
    else if(battle&&this.snapshot.terrain==='city'){
      const wallMat=this.material(s,'fort-wall',new Color3(.48,.44,.33)),roofMat=this.material(s,'fort-tile',new Color3(.22,.30,.27));
      const wall=MeshBuilder.CreateBox('distant-city-wall',{width:1.1,height:1.75,depth:26},s);wall.position.set(22.7,.875,0);wall.material=wallMat;wall.isPickable=false;
      for(let z=-12;z<=12;z+=3){const b=MeshBuilder.CreateBox('battlement',{width:1.35,height:.42,depth:1.1},s);b.position.set(22.7,1.88,z);b.material=wallMat;b.isPickable=false}
      for(const z of [-10,10]){const tower=MeshBuilder.CreateBox('watchtower',{width:2.1,height:2.6,depth:2},s);tower.position.set(22.7,1.3,z);tower.material=wallMat;tower.isPickable=false;const roof=MeshBuilder.CreateCylinder('watchtower-roof',{diameterTop:.65,diameterBottom:2.8,height:.7,tessellation:4},s);roof.rotation.y=Math.PI/4;roof.position.set(22.7,2.93,z);roof.material=roofMat;roof.isPickable=false}
    }
    const roadMaterial=this.material(s,'road-brass',new Color3(.71,.62,.39));
    const roadBed=this.material(s,'road-bed',new Color3(.24,.32,.27));
    const entities=this.snapshot.entities;
    for(const route of this.snapshot.routes){
      const from=entities.find(e=>e.id===route.from),to=entities.find(e=>e.id===route.to);
      if(!from||!to)continue;
      const pts=route.points&&route.points.length>1?route.points.map(p=>new Vector3(p.x,.055,p.z)):[new Vector3(from.x,.055,from.z),new Vector3(to.x,.055,to.z)];
      const bed=MeshBuilder.CreateTube('route-bed',{path:pts,radius:.085,tessellation:5},s);bed.material=roadBed;bed.isPickable=false;
      const path=MeshBuilder.CreateTube('route',{path:pts.map(p=>new Vector3(p.x,.105,p.z)),radius:.044,tessellation:5},s);path.material=roadMaterial;path.isPickable=false;
    }
    for(const e of entities)if(!battle||e.visible!==false)this.addMotionEntity(s,e,full,battle);
    if(battle)this.syncEffects(this.snapshot.effects??[]);
    if(preset.side&&this.snapshot.scene==='battle'&&this.combatFxPreview)this.combatFx=new CombatFxBatch(s);
    s.onPointerObservable.add(info=>{
      if(info.type!==PointerEventTypes.POINTERPICK||info.event.button!==0)return;
      const id=this.pickedEntity(info.pickInfo);
      if(typeof id==='string'&&this.snapshot?.entities.some(e=>e.id===id&&e.visible!==false&&e.action!=='dead'))this.onSelect(id);
    });
    this.resize();this.queueSpearRig(s);this.queueOfficerRig(s);this.queueTroopRig(s);
  }
}
