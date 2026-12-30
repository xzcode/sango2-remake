/** Candidate art grading at atlas creation, never a per-frame pixel pass.
 * Preserve alpha and hue, gently align the median of opaque material pixels.
 * Different armour/faction colours remain recognizably distinct. */
export type RigGradeProfile='spear-1'|'spear-2'|'sabre-1'|'sabre-2'|'glaive-1'|'glaive-2'|'bow-1'|'bow-2'|'chain-1'|'chain-2'|'knife-1'|'knife-2'|'fist-1'|'fist-2'|'axe-1'|'axe-2'|'hammer-1'|'hammer-2'|'310'|'199';
export type RigGrade={before:number;after:number;gamma:number;pixels:number;profile:RigGradeProfile};
const targets:Record<RigGradeProfile,number>={'spear-1':104,'spear-2':104,'sabre-1':96,'sabre-2':96,'glaive-1':100,'glaive-2':102,'bow-1':100,'bow-2':102,'chain-1':99,'chain-2':102,'knife-1':99,'knife-2':101,'fist-1':103,'fist-2':104,'axe-1':103,'axe-2':105,'hammer-1':104,'hammer-2':106,'310':108,'199':100};
const luma=(r:number,g:number,b:number)=>.2126*r+.7152*g+.0722*b;
function histogram(p:Uint8ClampedArray){
 const bins=new Uint32Array(256);let n=0;
 for(let i=0;i<p.length;i+=4){if(p[i+3]<224)continue;bins[Math.round(luma(p[i],p[i+1],p[i+2]))]++;n++;}
 let total=0,median=0;
 for(let i=0;i<256;i++){total+=bins[i];if(total>=Math.ceil(n/2)){median=i;break;}}
 return {median,pixels:n};
}
export function gradeRigPixels(p:Uint8ClampedArray,profile:RigGradeProfile):RigGrade{
 const before=histogram(p);
 const m=before.median/255;
 const gamma=before.pixels&&m>.015&&m<.99?Math.max(.68,Math.min(1.3,Math.log(targets[profile]/255)/Math.log(m))):1;
 for(let i=0;i<p.length;i+=4){
  if(!p[i+3])continue;
  const l=luma(p[i],p[i+1],p[i+2]);if(l<1)continue;
  const gain=Math.pow(l/255,gamma)*255/l;
  // Luminance-only grade; avoid clipping hue by scaling all channels together.
  const max=Math.max(p[i],p[i+1],p[i+2]),scale=Math.min(gain,255/Math.max(1,max));
  p[i]*=scale;p[i+1]*=scale;p[i+2]*=scale;
 }
 return {before:before.median,after:histogram(p).median,gamma,pixels:before.pixels,profile};
}
export function gradeRigAtlas(ctx:CanvasRenderingContext2D,profile:RigGradeProfile){
 const {width,height}=ctx.canvas,image=ctx.getImageData(0,0,width,height),grade=gradeRigPixels(image.data,profile);
 ctx.putImageData(image,0,0);return grade;
}
