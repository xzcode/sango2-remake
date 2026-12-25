import {skillArt} from './visualProfiles.ts';
import type {CombatVisualCue} from './contracts.ts';
/** Shared impact motifs, not one texture per skill or per soldier. */
export type ImpactMotif='arcane'|'lightning'|'flame'|'earth'|'blade'|'frost';
export function skillImpactMotif(cue:CombatVisualCue):ImpactMotif{
 if(!cue.skill)return 'arcane';
 const p=skillArt({id:cue.id,kind:'burst',x:0,z:0,side:0,family:cue.skill.family,sequence:cue.skill.sequence});
 if(p.motif==='lightning')return 'lightning';
 if(['fire','wall','dragon','combo'].includes(p.motif))return 'flame';
 if(['quake','stone','spring','trap','charge'].includes(p.motif))return 'earth';
 if(['blade','arrow','wheel'].includes(p.motif))return 'blade';
 if(p.motif==='ice')return 'frost';
 return 'arcane';
}
export function paintSkillImpact(c:CanvasRenderingContext2D,m:ImpactMotif){
 const w=c.canvas.width,h=c.canvas.height;c.save();c.scale(w/128,h/128);c.clearRect(0,0,128,128);
 const palette:Record<ImpactMotif,[string,string]>={lightning:['#759dff','#f4ffff'],flame:['#e67235','#fff2ad'],earth:['#be985e','#fff0bd'],blade:['#a6cbe0','#fffdf1'],frost:['#71d8ec','#ebffff'],arcane:['#a2d8ad','#fff4bd']};
 const [outer,core]=palette[m];
 const halo=c.createRadialGradient(64,83,3,64,83,43);halo.addColorStop(0,outer+'a8');halo.addColorStop(.35,outer+'65');halo.addColorStop(1,outer+'00');c.fillStyle=halo;c.fillRect(0,0,128,128);
 c.lineJoin='round';c.lineCap='round';
 const line=(points:number[][],width:number,color:string)=>{c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.lineWidth=width;c.strokeStyle=color;c.stroke();};
 if(m==='lightning'){
  // Tall broken silhouette, bright core and branch forks.
  const main=[[76,0],[55,23],[72,38],[45,59],[66,71],[56,93]];
  c.shadowColor=outer;c.shadowBlur=12;line(main,15,outer+'7a');line(main,6,outer);c.shadowBlur=0;line(main,2.8,core);
  for(const q of [[[57,23],[37,30],[24,46]],[[71,38],[94,46],[105,60]],[[45,59],[28,69],[16,81]],[[66,71],[83,86],[92,100]]]){line(q,4,outer+'bc');line(q,1.4,core);}
 }else if(m==='flame'){
  for(let i=0;i<5;i++){const x=26+i*19,y=91-(i%2)*7,h=44+(i%3)*13;const g=c.createLinearGradient(0,y-h,0,y+13);g.addColorStop(0,outer+'18');g.addColorStop(.45,outer+'dc');g.addColorStop(1,core);c.fillStyle=g;c.beginPath();c.moveTo(x-10,y+6);c.bezierCurveTo(x-16,y-h*.2,x+13,y-h*.4,x+(i%2?11:-5),y-h);c.bezierCurveTo(x+2,y-h*.25,x+18,y-8,x+9,y+6);c.closePath();c.fill();}
 }else if(m==='earth'||m==='frost'){
  for(let i=0;i<6;i++){const x=23+i*16,y=101-(i%2)*6,tip=y-22-(i%3)*17;c.fillStyle=outer+'d9';c.strokeStyle=core+'c0';c.lineWidth=1.7;c.beginPath();c.moveTo(x-8,y);c.lineTo(x-5,tip+10);c.lineTo(x+1,tip);c.lineTo(x+9,y);c.closePath();c.fill();c.stroke();}
 }else if(m==='blade'){
  for(let i=0;i<3;i++){const a=.25+i*.24;c.save();c.translate(64,70);c.rotate(a);c.strokeStyle=outer;c.lineWidth=9;c.beginPath();c.arc(0,0,30+i*9,-2.5,1);c.stroke();c.strokeStyle=core;c.lineWidth=2.5;c.stroke();c.restore();}
 }else{
  c.strokeStyle=outer;c.lineWidth=6;c.beginPath();c.ellipse(64,84,39,16,0,0,Math.PI*2);c.stroke();c.strokeStyle=core;c.lineWidth=2;c.stroke();for(let i=0;i<8;i++){const a=i*Math.PI/4;line([[64+Math.cos(a)*11,80+Math.sin(a)*11],[64+Math.cos(a)*38,80+Math.sin(a)*38]],2.8,core+'db');}
 }
 c.restore();
}
