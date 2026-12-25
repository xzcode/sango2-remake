import type {RenderEntity} from './contracts.ts';
export type RigSide=0|1;
export function rigSide(e:Pick<RenderEntity,'side'>):RigSide{return e.side===1?1:0;}
export function nativeRigSide(mask:number):RigSide{return mask===1?1:0;}
type Tile={x:number;y:number;w:number;h:number};
/** Original candidate textures are untouched. The opposite-side variant
 * colors selected cloth regions once, at atlas creation; not whole-body tint.
 * Head/skin, weapon, shoe, exposed metal and alpha are preserved. */
const CLOTH=new Set(['clothBack','clothFront','skirtNear','skirtFar','nearUpper_v12','farUpper_v12','spear_tassel','near-skirt','far-skirt','near-upper','far-upper','near-thigh','far-thigh','shield','plume','tassel','knife-belt','sash']);
export function teamClothFile(file:string){return CLOTH.has(file.replace(/^parts\//,'').replace(/\.png$/,''));}
export function recolorTeamCloth(data:Uint8ClampedArray,side:RigSide){
 let changed=0;
 for(let i=0;i<data.length;i+=4){
  if(data[i+3]<16)continue;
  const r=data[i],g=data[i+1],b=data[i+2],hi=Math.max(r,g,b),lo=Math.min(r,g,b),l=.2126*r+.7152*g+.0722*b;
  // Protect shiny nearly neutral armor and very dark outline pixels.
  if(hi-lo<10||l<22||l>210)continue;
  const strength=Math.min(.74,.40+(hi-lo)/160);
  const offsets=side===0?[-18,5,27]:[27,-5,-16];
  for(let j=0;j<3;j++){const target=Math.max(0,Math.min(255,l+offsets[j]));data[i+j]=data[i+j]*(1-strength)+target*strength;}
  changed++;
 }
 return changed;
}
export function teamAtlas(source:HTMLCanvasElement,tiles:ReadonlyMap<string,Tile>,side:RigSide){
 const canvas=document.createElement('canvas');canvas.width=source.width;canvas.height=source.height;
 const ctx=canvas.getContext('2d',{willReadFrequently:true})!;ctx.drawImage(source,0,0);
 let changed=0;
 for(const [file,t] of tiles){if(!teamClothFile(file))continue;
  const p=ctx.getImageData(t.x,t.y,t.w,t.h);changed+=recolorTeamCloth(p.data,side);ctx.putImageData(p,t.x,t.y);
 }
 return {canvas,changed};
}
