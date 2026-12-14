import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Camera } from '@babylonjs/core/Cameras/camera';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { PointerEventTypes } from '@babylonjs/core/Events/pointerEvents';
import '@babylonjs/core/Culling/ray';
import type {RenderEntity,RenderEffect,RenderMode,RenderSnapshot,SceneRenderer} from './contracts.ts';

const TEAMS=['#77b6a5','#d78a71','#b6ad91'] as const;
const teamColor=(side:0|1|2)=>Color3.FromHexString(TEAMS[side]);
export class BabylonSceneRenderer implements SceneRenderer {
  private readonly engine:Engine;
  private scene:Scene|null=null;
  private camera:ArcRotateCamera|null=null;
  private mode:RenderMode='hybrid-2.5d';
  private snapshot:RenderSnapshot|null=null;
  private key='';
  private motion=new Map<string,{x:number;z:number;tx:number;tz:number;meshes:Mesh[];scales:Vector3[]}>();
  private troopTemplates=new Map<string,Mesh>();
  private effectMeshes=new Map<string,Mesh>();
  private disposed=false;
  private readonly observer:ResizeObserver;
  constructor(private readonly canvas:HTMLCanvasElement,private readonly onSelect:(id:string)=>void){
    this.engine=new Engine(canvas,true,{preserveDrawingBuffer:false,stencil:true});
    this.observer=new ResizeObserver(()=>this.resize());
    this.observer.observe(canvas.parentElement??canvas);
    this.engine.runRenderLoop(()=>{if(this.scene){this.animateArmies();this.scene.render();if(this.scene.isReady())this.canvas.dataset.ready='true'}});
  }
  setMode(mode:RenderMode){
    if(this.disposed||mode===this.mode)return;
    this.mode=mode;this.rebuild();
  }
  setSnapshot(snapshot:RenderSnapshot){
    if(this.disposed)return;
    const next=JSON.stringify([snapshot.worldId,snapshot.scene,snapshot.sceneId,snapshot.terrain,snapshot.scene==='battle'?[]:snapshot.entities.map(e=>e.kind==='army'?{...e,x:0,z:0}:e),snapshot.routes]);
    this.snapshot=snapshot;
    if(next===this.key&&this.scene){
      for(const e of snapshot.entities){
        let m=this.motion.get(e.id);
        if(!m&&snapshot.scene==='battle'){this.addMotionEntity(this.scene,e,this.mode==='full-3d',true);m=this.motion.get(e.id)}
        if(m){m.tx=e.x;m.tz=e.z;if(snapshot.scene==='battle')this.updateAction(m,e)}
      }
      if(snapshot.scene==='battle'){
        const present=new Set(snapshot.entities.map(e=>e.id));
        for(const [id,m] of this.motion)if(!present.has(id)){for(const mesh of m.meshes)mesh.setEnabled(false)}
        this.syncEffects(snapshot.effects??[]);
      }
      return;
    }
    this.key=next;this.rebuild();
  }
  private updateAction(m:{meshes:Mesh[];scales:Vector3[]},e:RenderEntity){
    for(const [i,mesh] of m.meshes.entries()){
      mesh.setEnabled(e.visible!==false);mesh.isPickable=e.action!=='dead'&&e.visible!==false;
      mesh.visibility=e.action==='dead'?.32:e.action==='pain'?.65:1;
      mesh.scaling.copyFrom(m.scales[i]);
      if(e.action==='attack')mesh.scaling.y*=1.13;
      if(e.action==='dead')mesh.scaling.y*=.34;
    }
  }
  private animateArmies(){
    const fraction=Math.min(1,this.engine.getDeltaTime()/85);
    for(const m of this.motion.values()){
      const dx=(m.tx-m.x)*fraction,dz=(m.tz-m.z)*fraction;
      if(Math.abs(dx)+Math.abs(dz)<0.00001)continue;
      m.x+=dx;m.z+=dz;
      for(const mesh of m.meshes){mesh.position.x+=dx;mesh.position.z+=dz}
    }
  }
  resize(){
    if(this.disposed)return;
    this.engine.resize();
    if(this.camera&&this.camera.mode===Camera.ORTHOGRAPHIC_CAMERA){
      const aspect=Math.max(0.01,this.engine.getRenderWidth()/Math.max(1,this.engine.getRenderHeight()));
      const h=Math.max(12,(this.snapshot?.scene==='battle'?22:19)/aspect);
      this.camera.orthoTop=h;this.camera.orthoBottom=-h;this.camera.orthoLeft=-h*aspect;this.camera.orthoRight=h*aspect;
    }
  }
  dispose(){
    if(this.disposed)return;this.disposed=true;this.observer.disconnect();
    this.engine.stopRenderLoop();this.scene?.dispose();this.engine.dispose();
    this.canvas.dataset.ready='false';
  }
  private material(scene:Scene,name:string,color:Color3){
    const m=new StandardMaterial(name,scene);m.diffuseColor=color;m.specularColor=Color3.Black();return m;
  }
  private tag(mesh:Mesh,e:RenderEntity){mesh.metadata={entityId:e.id};mesh.isPickable=true;return mesh}
  private billboard(scene:Scene,e:RenderEntity,labelOnly=false){
    const city=e.kind==='city', army=e.kind==='army', general=e.kind==='general';
    const dense=city&&(this.snapshot?.entities.length??0)>10;
    const size=labelOnly?(dense?1.65:3.3):city?(dense?1.75:4.6):army?2.2:general?3.2:1.8;
    const texture=new DynamicTexture('sprite:'+e.id,{width:256,height:256},scene,false);
    texture.hasAlpha=true;
    const ctx=texture.getContext() as unknown as CanvasRenderingContext2D;
    ctx.clearRect(0,0,256,256);
    const color=TEAMS[e.side];
    if(!labelOnly){
      ctx.fillStyle='rgba(12,19,15,0.70)';ctx.beginPath();ctx.ellipse(128,190,city?100:60,16,0,0,Math.PI*2);ctx.fill();
      ctx.fillStyle=color;
      if(city){
        ctx.fillRect(42,91,172,86);ctx.fillStyle='#d1bc88';ctx.fillRect(55,71,33,34);ctx.fillRect(168,71,33,34);
        ctx.fillStyle='#27362c';ctx.fillRect(111,129,34,48);
        ctx.fillStyle='#b79a65';ctx.beginPath();ctx.moveTo(29,92);ctx.lineTo(128,37);ctx.lineTo(227,92);ctx.closePath();ctx.fill();
      }else if(army){
        ctx.fillStyle='#e2d4a4';ctx.fillRect(73,44,9,148);
        ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(82,45);ctx.lineTo(217,63);ctx.lineTo(178,120);ctx.lineTo(82,111);ctx.closePath();ctx.fill();
        ctx.fillStyle='#e2d4a4';ctx.fillRect(116,144,79,36);
      }else{
        ctx.beginPath();ctx.arc(128,74,general?29:24,0,Math.PI*2);ctx.fill();
        ctx.fillStyle=general?'#cbb178':color;ctx.fillRect(91,103,74,72);
        ctx.fillStyle='#e6dbba';ctx.fillRect(161,79,8,97);
        ctx.beginPath();ctx.moveTo(150,80);ctx.lineTo(165,45);ctx.lineTo(180,80);ctx.closePath();ctx.fill();
      }
    }
    if(city||general||army||labelOnly){
      ctx.fillStyle='rgba(15,24,19,.86)';ctx.fillRect(8,203,240,40);
      ctx.font='bold 24px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#f0e5cb';ctx.fillText(e.name,128,223,228);
    }
    texture.update();
    const mat=new StandardMaterial('sprite-material:'+e.id,scene);
    mat.diffuseTexture=texture;mat.opacityTexture=texture;mat.emissiveTexture=texture;mat.emissiveColor=Color3.Black();mat.disableLighting=true;mat.backFaceCulling=false;
    const mesh=MeshBuilder.CreatePlane('sprite:'+e.id,{size},scene);
    mesh.billboardMode=Mesh.BILLBOARDMODE_ALL;mesh.material=mat;
    mesh.position.set(e.x,labelOnly?(dense?1.5:3.6):city?(dense?.9:2.3):army?1.2:general?1.6:0.9,e.z);
    return this.tag(mesh,e);
  }
  private model(scene:Scene,e:RenderEntity){
    const scale=e.kind==='city'&&(this.snapshot?.entities.length??0)>10?.38:1;
    const team=this.material(scene,'team:'+e.id,teamColor(e.side));
    const trim=this.material(scene,'trim:'+e.id,new Color3(.65,.54,.34));
    const block=(name:string,w:number,h:number,d:number,x:number,y:number,z:number,m:StandardMaterial)=>{
      const mesh=this.tag(MeshBuilder.CreateBox(name,{width:w*scale,height:h*scale,depth:d*scale},scene),e);
      mesh.position.set(e.x+x*scale,y*scale,e.z+z*scale);mesh.material=m;return mesh;
    };
    if(e.kind==='city'){
      block('city-body',2.8,1.5,2.3,0,.75,0,team);
      block('city-roof',3.2,.38,2.7,0,1.68,0,trim);
      for(const x of [-1.2,1.2])for(const z of [-1,1])block('city-tower',.65,2.0,.65,x,1,z,trim);
      this.billboard(scene,e,true);
    }else if(e.kind==='army'){
      block('army-base',1.0,.28,.7,0,.14,0,team);
      block('army-pole',.08,1.6,.08,0,.8,0,trim);
      block('army-flag',1,.55,.07,.5,1.25,0,team);this.billboard(scene,e,true);
    }else{
      const general=e.kind==='general';const h=general?1.4:1.0;
      block('unit-body',general?.74:.5,h,.48,0,h/2,0,team);
      const head=this.tag(MeshBuilder.CreateSphere('unit-head',{diameter:general?.55:.38,segments:8},scene),e);
      head.position.set(e.x,h+.23,e.z);head.material=trim;
      block('unit-weapon',.08,1.5,.08,.45,.85,0,trim);
      if(general)this.billboard(scene,e,true);
    }
  }
  private battleModel(scene:Scene,e:RenderEntity,full:boolean){
    if(e.kind==='general'){
      if(full)this.model(scene,e);else{const m=this.billboard(scene,e);m.scaling.setAll(.56);m.position.y=.9}
      return;
    }
    const key=e.side+':'+e.troopClass+':'+full,template=this.troopTemplates.get(key);
    let mesh:Mesh;
    if(template){mesh=template.clone('soldier:'+e.id,null,true);mesh.setEnabled(true);mesh.scaling.setAll(full?1:.42)}
    else if(full){
      mesh=MeshBuilder.CreateBox('soldier:'+e.id,{width:.28,height:.55,depth:.38},scene);
      mesh.material=this.material(scene,'soldier-team:'+key,teamColor(e.side));
      mesh.position.y=.275;this.troopTemplates.set(key,mesh);
    }else{
      mesh=this.billboard(scene,e);mesh.scaling.setAll(.42);mesh.position.y=.42;this.troopTemplates.set(key,mesh);
    }
    mesh.position.x=e.x;mesh.position.z=e.z;this.tag(mesh,e);
  }
  private addMotionEntity(scene:Scene,e:RenderEntity,full:boolean,battle:boolean){
    const before=scene.meshes.length;
    if(battle)this.battleModel(scene,e,full);else if(full)this.model(scene,e);else this.billboard(scene,e);
    if(e.kind==='army'||battle){
      const meshes=scene.meshes.slice(before).filter((m):m is Mesh=>m instanceof Mesh&&m.metadata?.entityId===e.id);
      const motion={x:e.x,z:e.z,tx:e.x,tz:e.z,meshes,scales:meshes.map(m=>m.scaling.clone())};
      this.motion.set(e.id,motion);if(battle)this.updateAction(motion,e);
    }
  }
  private syncEffects(effects:readonly RenderEffect[]){
    if(!this.scene)return;
    const active=new Set(effects.map(e=>e.id));
    for(const [id,m] of this.effectMeshes)if(!active.has(id)){m.material?.dispose();m.dispose();this.effectMeshes.delete(id)}
    for(const e of effects){
      let m=this.effectMeshes.get(e.id);
      if(!m){
        m=e.kind==='hazard'?MeshBuilder.CreateTorus('skill:'+e.id,{diameter:3.2,thickness:.15,tessellation:32},this.scene):e.kind==='charge'?MeshBuilder.CreateBox('skill:'+e.id,{width:1.05,height:.45,depth:.72},this.scene):e.kind==='duel'?MeshBuilder.CreateBox('skill:'+e.id,{width:.14,height:1.1,depth:.14},this.scene):e.kind==='trap'?MeshBuilder.CreateBox('skill:'+e.id,{width:.72,height:.26,depth:.72},this.scene):e.kind==='volley'?MeshBuilder.CreateBox('skill:'+e.id,{width:.85,height:.12,depth:.12},this.scene):e.kind==='projectile'||e.kind==='sweep'?MeshBuilder.CreateSphere('skill:'+e.id,{diameter:.36,segments:8},this.scene):MeshBuilder.CreateTorus('skill:'+e.id,{diameter:e.kind==='freeze'?2.8:e.kind==='summon'?2.1:e.kind==='area'||e.kind==='strike'||e.kind==='burst'||e.kind==='combo'||e.kind==='orbit'?2.4:1.5,thickness:.12,tessellation:24},this.scene);
        const color=e.kind==='heal'?new Color3(.35,1,.55):e.kind==='freeze'?new Color3(.4,.8,1):e.kind==='trap'?new Color3(.62,.42,.22):e.kind==='hazard'?new Color3(.95,.22,.08):e.kind==='charge'?new Color3(.85,.42,.1):e.kind==='duel'?new Color3(.7,.9,1):e.kind==='orbit'?new Color3(1,.42,.72):e.kind==='combo'?new Color3(.95,.3,1):e.kind==='burst'?new Color3(1,.45,.12):e.kind==='volley'?new Color3(1,.85,.42):e.kind==='sweep'||e.kind==='strike'?new Color3(1,.32,.12):e.kind==='area'?new Color3(.75,.48,1):e.kind==='projectile'?new Color3(1,.65,.18):new Color3(.98,.88,.45);
        const mat=new StandardMaterial('skill-material:'+e.id,this.scene);mat.emissiveColor=color;mat.disableLighting=true;mat.alpha=.8;m.material=mat;m.isPickable=false;this.effectMeshes.set(e.id,m);
      }
      m.position.set(e.x,e.kind==='projectile'||e.kind==='sweep'||e.kind==='volley'?.65:e.kind==='trap'?.13:e.kind==='charge'?.24:e.kind==='duel'?.55:.08,e.z);
    }
  }
  private rebuild(){
    if(this.disposed||!this.snapshot)return;
    this.canvas.dataset.ready='false';
    this.scene?.dispose();this.motion.clear();this.troopTemplates.clear();this.effectMeshes.clear();
    const s=this.scene=new Scene(this.engine);
    s.clearColor=new Color4(.07,.11,.085,1);
    const classic=this.mode==='classic-2d', full=this.mode==='full-3d';
    this.canvas.dataset.mode=this.mode;this.canvas.dataset.scene=this.snapshot.scene;
    const camera=this.camera=new ArcRotateCamera('presentation-camera',-Math.PI/2,classic?.001:full?1.0:.67,full?(this.snapshot.scene==='battle'?42:36):32,Vector3.Zero(),s);
    camera.minZ=.05;camera.maxZ=180;
    camera.lowerRadiusLimit=15;camera.upperRadiusLimit=55;
    if(!full)camera.mode=Camera.ORTHOGRAPHIC_CAMERA;
    if(full){camera.lowerBetaLimit=.35;camera.upperBetaLimit=1.35;camera.wheelPrecision=12;camera.attachControl(this.canvas,true)}
    const light=new HemisphericLight('ambient',new Vector3(.3,1,.4),s);light.intensity=.94;
    const strategy=this.snapshot.scene==='strategy',battle=this.snapshot.scene==='battle';
    const ground=MeshBuilder.CreateGround('ground',{width:44,height:28},s);ground.isPickable=false;
    ground.material=this.material(s,'terrain',battle?(this.snapshot.terrain==='city'?new Color3(.24,.21,.16):new Color3(.18,.25,.15)):new Color3(.105,.18,.135));
    if(battle&&this.snapshot.terrain==='city'){const wall=MeshBuilder.CreateBox('distant-city-wall',{width:1.5,height:2,depth:25},s);wall.position.set(22.6,1,0);wall.material=this.material(s,'wall',new Color3(.38,.34,.26));wall.isPickable=false}
    const gridColor=new Color3(.18,.27,.20);
    for(let x=-20;x<=20;x+=2){
      const line=MeshBuilder.CreateLines('grid-x',{points:[new Vector3(x,.012,-13),new Vector3(x,.012,13)]},s);line.color=gridColor;line.isPickable=false;
    }
    for(let z=-12;z<=12;z+=2){
      const line=MeshBuilder.CreateLines('grid-z',{points:[new Vector3(-21,.012,z),new Vector3(21,.012,z)]},s);line.color=gridColor;line.isPickable=false;
    }
    if(!classic&&strategy){
      const hillMat=this.material(s,'hill',new Color3(.18,.29,.21));
      for(const [x,z,h] of [[-15,7,2.5],[-11,8,3.2],[12,-7,2],[15,-5,3.5]]){
        const hill=MeshBuilder.CreateCylinder('terrain-relief',{diameterTop:0,diameterBottom:5,height:h,tessellation:7},s);
        hill.position.set(x,h/2,z);hill.material=hillMat;hill.isPickable=false;
      }
    }
    const entities=this.snapshot.entities;
    for(const route of this.snapshot.routes){
      const from=entities.find(e=>e.id===route.from),to=entities.find(e=>e.id===route.to);
      if(!from||!to)continue;
      const path=MeshBuilder.CreateTube('route',{path:route.points&&route.points.length>1?route.points.map(p=>new Vector3(p.x,.06,p.z)):[new Vector3(from.x,.06,from.z),new Vector3(to.x,.06,to.z)],radius:.12,tessellation:6},s);
      path.material=this.material(s,'road',new Color3(.68,.53,.29));path.isPickable=false;
    }
    for(const e of entities)this.addMotionEntity(s,e,full,battle);
    if(battle)this.syncEffects(this.snapshot.effects??[]);
    s.onPointerObservable.add(info=>{
      if(info.type!==PointerEventTypes.POINTERPICK)return;
      const id=info.pickInfo?.pickedMesh?.metadata?.entityId;
      if(typeof id==='string'&&this.snapshot?.entities.some(e=>e.id===id&&e.visible!==false&&e.action!=='dead'))this.onSelect(id);
    });
    this.resize();
  }
}
