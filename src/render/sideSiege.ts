import type {Scene} from '@babylonjs/core/scene';
import {Mesh} from '@babylonjs/core/Meshes/mesh';
import {MeshBuilder} from '@babylonjs/core/Meshes/meshBuilder';
import {VertexData} from '@babylonjs/core/Meshes/mesh.vertexData';
import {StandardMaterial} from '@babylonjs/core/Materials/standardMaterial';
import {DynamicTexture} from '@babylonjs/core/Materials/Textures/dynamicTexture';
import {Color3} from '@babylonjs/core/Maths/math.color';

/** New procedural siege decoration, outside the simulated formation. No
 * buildings, collision or unit paths are added to the battle domain. */
export const SIEGE_REAR=10.95;
export function makeSideSiege(scene:Scene){
 const materials=new Map<string,StandardMaterial>(),pieces=new Map<string,Mesh[]>();
 const material=(name:string,color:string)=>{
  const m=new StandardMaterial('siege-'+name,scene);m.diffuseColor=Color3.FromHexString(color);m.specularColor=Color3.Black();m.emissiveColor=new Color3(.085,.077,.062);materials.set(name,m);return m;
 };
 const stone=material('stone','#d2c6aa'),coping=material('coping','#a39b83'),roof=material('roof','#465b55'),wood=material('timber','#90644d'),door=material('gate','#3b3329');
 roof.backFaceCulling=false;
 const texture=new DynamicTexture('siege-original-masonry',{width:512,height:256},scene,true);
 const ctx=texture.getContext() as unknown as CanvasRenderingContext2D;
 let seed=197;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 ctx.fillStyle='#6c6556';ctx.fillRect(0,0,512,256);
 for(let row=0;row<7;row++)for(let col=-1;col<9;col++){
  const x=col*64+(row%2)*32,y=row*37,l=130+Math.floor(rnd()*33);
  ctx.fillStyle='rgb('+[l+16,l+11,l].join(',')+')';ctx.fillRect(x+1,y+1,62,35);
  ctx.fillStyle='#ffffff18';ctx.fillRect(x+2,y+2,60,2);ctx.fillStyle='#1f1e1b26';ctx.fillRect(x+1,y+33,62,3);
  for(let n=0;n<18;n++){ctx.fillStyle=rnd()>.5?'#efdec515':'#201b181a';ctx.fillRect(x+2+rnd()*59,y+3+rnd()*29,1+rnd()*4,1+rnd()*2);}
 }
 texture.update();stone.diffuseTexture=texture;stone.diffuseColor=Color3.White();
 const track=(mesh:Mesh,mat:StandardMaterial)=>{
  mesh.material=mat;mesh.isPickable=false;const list=pieces.get(mat.name)??[];list.push(mesh);pieces.set(mat.name,list);return mesh;
 };
 function box(name:string,x:number,y:number,z:number,w:number,h:number,d:number,mat:StandardMaterial){
  const m=MeshBuilder.CreateBox(name,{width:w,height:h,depth:d},scene);m.position.set(x,y,z);return track(m,mat);
 }
 /** A sloped rectangular tiled roof, with front/back slopes and short gables. */
 function eaves(x:number,y:number,z:number,w:number,d:number,h:number){
  const m=new Mesh('siege-eaves',scene),positions:number[]=[],indices:number[]=[],uvs:number[]=[];
  // Low, gently upturned eaves instead of a rectangular cap.
  for(let i=0;i<5;i++){
   const t=(i-2)/2,x0=t*w/2,tip=Math.pow(Math.abs(t),4)*h*.22;
   for(let j=0;j<4;j++){
    const peak=j===1||j===2;positions.push(peak?x0*.82:x0,peak?h*(1-.13*Math.abs(t)):tip,(j===0?-1:j===1?-.12:j===2?.12:1)*d/2);
    uvs.push(i/4,j/3);
   }
  }
  for(let i=0;i<4;i++)for(let j=0;j<3;j++){const k=i*4+j;indices.push(k,k+4,k+5,k,k+5,k+1);}
  indices.push(0,1,2,0,2,3,16,18,17,16,19,18);
  const normals:number[]=[];VertexData.ComputeNormals(positions,indices,normals);const v=new VertexData();v.positions=positions;v.indices=indices;v.normals=normals;v.uvs=uvs;v.applyToMesh(m);
  m.position.set(x,y,z);track(m,roof);box('siege-roof-ridge',x,y+h+.025,z,w*.70,.09,.19,coping);
 }
 const z=SIEGE_REAR,gate=13,halfGate=1.7;
 // Segment the wall so masonry UVs do not stretch across the horizon.
 for(let x=-75;x<75;){
  let end=Math.min(75,x+4.8);
  if(x<gate-halfGate&&end>gate-halfGate)end=gate-halfGate;
  if(x>=gate-halfGate-1e-5&&x<gate+halfGate){x=gate+halfGate;continue;}
  const width=end-x;if(width<1e-4)break;
  const mid=(x+end)/2;
  box('siege-wall',mid,1.2,z,width,2.4,.68,stone);
  box('siege-wall-foot',mid,.13,z-.04,width,.26,.87,coping);
  box('siege-wall-cap',mid,2.4,z,width,.18,.88,coping);
  for(let t=x+.4;t<end-.2;t+=1.15)box('siege-crenel',t,2.7,z-.13,.52,.48,.45,stone);
  x=end;
 }
 // Main gate with recessed door, piers, lintel, timber gatehouse and roof.
 box('siege-gate-recess',gate,1.08,z+.18,3.4,2.16,.22,door);
 for(const x of [gate-2.04,gate+2.04])box('siege-gate-pier',x,1.48,z,.74,2.96,1.12,stone);
 box('siege-gate-lintel',gate,2.55,z,4.2,.55,.96,stone);
 for(let i=0;i<8;i++)box('siege-door-plank',gate-1.43+i*.41,1.02,z-.035,.035,1.96,.07,wood);
 box('siege-door-crossbeam',gate,1.12,z-.08,3.2,.11,.11,wood);
 box('siege-gate-platform',gate,2.92,z,5.08,.24,1.55,coping);
 box('siege-gatehouse',gate,3.46,z,4.15,.86,1.08,wood);
 for(let j=-2;j<=2;j++)box('siege-gatehouse-window',gate+j*.71,3.47,z-.56,.37,.49,.06,door);
 for(const x of [gate-2.05,gate+2.05])box('siege-post',x,3.46,z-.59,.12,.93,.15,wood);
 eaves(gate,3.94,z,5.75,1.91,.68);
 // Watchtowers, with projecting bases, restrained timber details and tiled roofs.
 for(const x of [-38,-12,39,66]){
  box('siege-tower-base',x,1.56,z,2.8,3.12,1.15,stone);
  box('siege-tower-platform',x,3.12,z,3.18,.22,1.56,coping);
  box('siege-tower-room',x,3.6,z,2.61,.77,1.15,wood);
  for(const dx of [-.72,0,.72])box('siege-tower-window',x+dx,3.62,z-.6,.36,.46,.06,door);
  eaves(x,4.03,z,3.68,1.8,.62);
 }
 let count=0,sourceParts=0;
 // Static decoration is batched by material; no 100+ individual draw calls.
 for(const [name,group] of pieces){sourceParts+=group.length;const merged=Mesh.MergeMeshes(group,true,true);if(!merged)throw Error('siege merge failed: '+name);merged.name=name+'-batch';merged.isPickable=false;merged.freezeWorldMatrix();count++;}
 return {style:'procedural-candidate',meshBatches:count,sourceParts,frontZ:z-.96,gateX:gate};
}
/** Seamless, muted dry earth for the siege approach when city art is missing. */
export function paintSiegeGround(ctx:CanvasRenderingContext2D,width:number,height:number){
 const data=ctx.createImageData(width,height),p=data.data;let seed=7381;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  const u=x/width*Math.PI*2,v=y/height*Math.PI*2;
  const shade=Math.sin(u+2*v)*1.8+Math.cos(3*u-v)*1.6+Math.sin(6*u+4*v)*.8+((seed/4294967296)-.5)*20;
  const i=(y*width+x)*4;p[i]=132+shade;p[i+1]=119+shade;p[i+2]=94+shade;p[i+3]=255;
 }
 ctx.putImageData(data,0,0);
}
