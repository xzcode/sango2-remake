import type {Scene} from '@babylonjs/core/scene';
import {MeshBuilder} from '@babylonjs/core/Meshes/meshBuilder';
import {DynamicTexture} from '@babylonjs/core/Materials/Textures/dynamicTexture';
import {StandardMaterial} from '@babylonjs/core/Materials/standardMaterial';
import {Material} from '@babylonjs/core/Materials/material';
import {Color3} from '@babylonjs/core/Maths/math.color';
/** A subtle, deterministic ground wear/detail overlay. No new collision objects.
 * This is procedural environmental decoration, not claimed as final authored artwork. */
export function makeFieldDetails(scene:Scene){
 const texture=new DynamicTexture('field-detail-overlay',{width:2048,height:1024},scene,true);
 const c=texture.getContext() as unknown as CanvasRenderingContext2D;let seed=875391;
 const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 // Soft low-frequency variation disrupts the identical repeated ground tile.
 const patch=(x:number,y:number,rx:number,ry:number,color:string,alpha:number)=>{
  c.save();c.translate(x,y);c.rotate((random()-.5)*.55);c.scale(rx,ry);
  const g=c.createRadialGradient(0,0,0,0,0,1);g.addColorStop(0,color+alpha.toString(16).padStart(2,'0'));g.addColorStop(.5,color+Math.round(alpha*.52).toString(16).padStart(2,'0'));g.addColorStop(1,color+'00');
  c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();
 };
 for(let i=0;i<56;i++){const x=150+random()*1748,y=90+random()*844;patch(x,y,50+random()*180,20+random()*95,i%3===0?'#7a8560':'#c4aa79',i%3===0?28:35);}
 // Slightly worn earth ribbons, irregularly broken up, with no literal grids/roads.
 for(let i=0;i<27;i++){const x=150+i*65+random()*37,y=490+Math.sin(i*.29)*42+(random()-.5)*105;patch(x,y,90+random()*50,29+random()*36,'#c0ab88',28);}
 // Only at outer margins: a few small, hand-shaped stones and muted grass clumps.
 // They are painted into one texture; no dense props, obstruction, or per-tuft draw calls.
 for(let i=0;i<155;i++){
  const x=80+random()*1888,y=i%2===0?80+random()*90:865+random()*80;
  const r=1.5+random()*5;
  c.save();c.translate(x,y);c.rotate(random()*6.28);
  if(i%3===0){c.fillStyle='rgba(43,46,35,.20)';c.beginPath();c.ellipse(1,1,r*1.4,r*.8,0,0,Math.PI*2);c.fill();c.fillStyle=i%2?'#8d8773ba':'#a9a28cb0';c.beginPath();c.moveTo(-r,0);c.lineTo(-r*.65,-r*.75);c.lineTo(r*.25,-r*.65);c.lineTo(r,.2*r);c.lineTo(r*.42,r*.55);c.closePath();c.fill();}
  else{c.strokeStyle=i%2?'#92916b85':'#6b785a92';c.lineWidth=1.25;c.lineCap='round';for(let j=0;j<4;j++){c.beginPath();c.moveTo(0,0);c.quadraticCurveTo((j-1.5)*r*.5,-r,(j-1.5)*r,-r*(1+random()));c.stroke();}}
  c.restore();
 }
 texture.hasAlpha=true;texture.update();
 const m=new StandardMaterial('field-detail-material',scene);m.diffuseColor=Color3.Black();m.emissiveColor=Color3.Black();m.emissiveTexture=texture;m.opacityTexture=texture;m.disableLighting=true;m.disableDepthWrite=true;m.backFaceCulling=false;m.transparencyMode=Material.MATERIAL_ALPHABLEND;
 const mesh=MeshBuilder.CreateGround('field-detail-overlay',{width:58,height:24},scene);mesh.position.y=.012;mesh.material=m;mesh.isPickable=false;mesh.alphaIndex=-200;
 return mesh;
}
