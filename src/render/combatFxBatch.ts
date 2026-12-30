import {knifeFeedbackPoint} from './knifeFeedback.ts';
import {arrowFeedbackPoint} from './arrowFeedback.ts';
import {clusterFeedback,distantFeedbackCell,feedbackCell} from './feedbackClustering.ts';
import {feedbackPriority,feedbackSlot,FEEDBACK_LIMIT} from './feedbackBudget.ts';
import type {Scene} from '@babylonjs/core/scene';
import {Mesh} from '@babylonjs/core/Meshes/mesh';
import {MeshBuilder} from '@babylonjs/core/Meshes/meshBuilder';
import {DynamicTexture} from '@babylonjs/core/Materials/Textures/dynamicTexture';
import {StandardMaterial} from '@babylonjs/core/Materials/standardMaterial';
import {Material} from '@babylonjs/core/Materials/material';
import {Color3} from '@babylonjs/core/Maths/math.color';
import {paintSkillImpact,skillImpactMotif,type ImpactMotif} from './skillImpactArt.ts';
import {FxClock} from './fxClock.ts';
import type {CombatVisualCue} from './contracts.ts';

type Kind='blade'|'spear'|'arrow'|'knife'|'hit'|'skill';
type Visual=Exclude<Kind,'skill'>|`skill-${ImpactMotif}`;
type Particle={mesh:Mesh;kind:Kind;visual:Visual;born:number;duration:number;x:number;y:number;z:number;endX:number;endZ:number;size:number;facing:1|-1;clock:FxClock;priority:number;cell:string|null;distant:boolean};
export const COMBAT_FX_LIMIT=FEEDBACK_LIMIT;
const duration:Record<Kind,number>={blade:180,spear:165,arrow:420,knife:180,hit:240,skill:320};
/** Bounded, short-lived visual cues. This does not simulate damage or collision. */
export class CombatFxBatch{
 private materials=new Map<Visual,StandardMaterial>();private textures:DynamicTexture[]=[];
 private particles:Particle[]=[];private spawned=0;private dropped=0;private totalMisses=0;private completed=0;private timeouts=0;private evicted=0;private criticalDropped=0;private criticalSpawned=0;private coalesced=0;private activeCoalesced=0;
 private presented:Record<Kind,number>={blade:0,spear:0,arrow:0,knife:0,hit:0,skill:0};
 private counts:Record<Kind,number>={blade:0,spear:0,arrow:0,knife:0,hit:0,skill:0};
 constructor(private scene:Scene){}
 private motifs:Partial<Record<ImpactMotif,number>>={};
 private material(kind:Visual){
  let m=this.materials.get(kind);if(m)return m;
  const tex=new DynamicTexture('combat-feedback-'+kind,{width:128,height:128},this.scene,false);
  const c=tex.getContext() as unknown as CanvasRenderingContext2D;c.clearRect(0,0,128,128);
  c.lineCap='round';c.lineJoin='round';
  if(kind.startsWith('skill-')){paintSkillImpact(c,kind.slice(6) as ImpactMotif);}
  else if(kind==='blade'){
   const g=c.createLinearGradient(12,8,112,105);g.addColorStop(0,'rgba(242,222,164,0)');g.addColorStop(.4,'rgba(255,244,209,.88)');g.addColorStop(1,'rgba(227,180,97,0)');
   c.strokeStyle=g;c.lineWidth=13;c.beginPath();c.moveTo(36,12);c.quadraticCurveTo(115,26,102,87);c.quadraticCurveTo(87,116,36,109);c.stroke();
   c.strokeStyle='rgba(255,250,229,.76)';c.lineWidth=2.5;c.beginPath();c.moveTo(52,20);c.quadraticCurveTo(112,47,98,84);c.stroke();
  }else if(kind==='knife'){
   c.fillStyle='#806451';c.fillRect(18,60,33,8);c.fillStyle='#b8a383';c.fillRect(45,56,7,16);
   c.fillStyle='#d6d7d3';c.beginPath();c.moveTo(50,54);c.lineTo(76,55);c.lineTo(115,64);c.lineTo(76,73);c.lineTo(50,74);c.closePath();c.fill();
   c.strokeStyle='#f5ede0';c.lineWidth=2;c.beginPath();c.moveTo(53,63);c.lineTo(112,64);c.stroke();
  }else if(kind==='arrow'){
   c.strokeStyle='#d8c399';c.lineWidth=5;c.beginPath();c.moveTo(12,64);c.lineTo(110,64);c.stroke();
   c.fillStyle='#e2ddc8';c.beginPath();c.moveTo(122,64);c.lineTo(106,57);c.lineTo(106,71);c.closePath();c.fill();
   c.fillStyle='#b9ae92';c.beginPath();c.moveTo(7,55);c.lineTo(30,61);c.lineTo(30,67);c.lineTo(7,73);c.lineTo(13,64);c.closePath();c.fill();
  }else if(kind==='spear'){
   const g=c.createLinearGradient(5,64,123,64);g.addColorStop(0,'rgba(198,222,231,0)');g.addColorStop(.55,'rgba(223,242,248,.75)');g.addColorStop(1,'rgba(245,248,230,0)');
   c.fillStyle=g;c.beginPath();c.moveTo(5,64);c.lineTo(91,53);c.lineTo(122,64);c.lineTo(91,75);c.closePath();c.fill();
  }else{
   const skill=false,g=c.createRadialGradient(64,64,0,64,64,52);g.addColorStop(0,skill?'rgba(235,242,214,.9)':'rgba(255,250,220,.92)');g.addColorStop(.18,skill?'rgba(153,221,199,.65)':'rgba(255,203,110,.72)');g.addColorStop(1,'rgba(255,210,128,0)');
   c.fillStyle=g;c.fillRect(0,0,128,128);
   for(let i=0;i<7;i++){const a=i*Math.PI*2/7+.17,r=22+(i%3)*8;const h=c.createLinearGradient(64+Math.cos(a)*8,64+Math.sin(a)*8,64+Math.cos(a)*r,64+Math.sin(a)*r);h.addColorStop(0,'rgba(255,246,204,.85)');h.addColorStop(1,'rgba(255,213,121,0)');c.strokeStyle=h;c.lineWidth=2.8;c.beginPath();c.moveTo(64+Math.cos(a)*8,64+Math.sin(a)*8);c.lineTo(64+Math.cos(a)*r,64+Math.sin(a)*r);c.stroke();}
  }
  tex.hasAlpha=true;tex.update();this.textures.push(tex);
  m=new StandardMaterial('combat-feedback-'+kind,this.scene);m.diffuseTexture=tex;m.emissiveTexture=tex;m.diffuseColor=Color3.Black();m.emissiveColor=Color3.Black();m.disableLighting=true;m.specularColor=Color3.Black();m.useAlphaFromDiffuseTexture=true;m.backFaceCulling=false;m.disableDepthWrite=true;m.transparencyMode=Material.MATERIAL_ALPHABLEND;
  this.materials.set(kind,m);return m;
 }
 push(cues:readonly CombatVisualCue[],now:number,pixelsPerUnit=Infinity){
  const cell=distantFeedbackCell(pixelsPerUnit),group=clusterFeedback(cues,cell);
  this.coalesced+=group.coalesced;
  for(const cue of group.cues){
   if(cue.kind==='miss'){this.totalMisses++;continue;}
   const actor=cue.actor,t=cue.target;
   if(cue.kind==='attack'&&(!actor||cue.weapon==='other'||cue.weapon==='chain'||cue.weapon==='fist'||cue.weapon==='hammer'))continue;
   const kind:Kind=cue.kind==='attack'?(cue.weapon==='knife'?'knife':cue.weapon==='bow'?'arrow':cue.weapon==='blade'?'blade':'spear'):cue.kind==='skill-hit'?'skill':'hit';
   const motif=kind==='skill'?skillImpactMotif(cue):null,visual:Visual=motif?'skill-'+motif as Visual:kind as Visual;
   const isAttack=cue.kind==='attack',facing:1|-1=actor&&actor.x>t.x?-1:1;
   const priority=feedbackPriority(cue),key=feedbackCell(cue,cell),distant=key!==null;
   // A nearby already-present effect can represent additional ordinary cues.
   // Do not refresh its age, otherwise a dense melee could keep it forever.
   if(key!==null&&this.particles.some(p=>p.mesh.isEnabled()&&p.cell===key&&p.priority>=priority&&p.priority<3)){this.activeCoalesced++;continue;}
   const index=feedbackSlot(this.particles.map(p=>({active:p.mesh.isEnabled(),priority:p.priority,presented:p.clock.draws>0,born:p.born})),priority);
   if(index<0){this.dropped++;if(priority>=3)this.criticalDropped++;continue;}
   let particle=this.particles[index];
   if(!particle){
    const mesh=MeshBuilder.CreatePlane('combat-feedback-particle',{size:1},this.scene);mesh.isPickable=false;mesh.billboardMode=Mesh.BILLBOARDMODE_ALL;mesh.alphaIndex=100;mesh.setEnabled(false);
    particle={mesh,kind,visual,born:now,duration:duration[kind],x:0,y:0,z:0,endX:0,endZ:0,size:1,facing,clock:new FxClock(),priority,cell:key,distant};
    const p=particle;mesh.onAfterRenderObservable.add(()=>{if(!p.clock.draws)this.presented[p.kind]++;p.clock.draw(performance.now());});this.particles.push(particle);
   }else if(particle.mesh.isEnabled())this.evicted++;
   if(priority>=3)this.criticalSpawned++;
   const projectile=kind==='arrow'||kind==='knife';
   const x=kind==='knife'?actor!.x:kind==='arrow'?actor!.x+facing*.28:isAttack?(actor!.x*.34+t.x*.66):t.x,z=projectile?actor!.z:isAttack?(actor!.z*.34+t.z*.66):t.z;
   Object.assign(particle,{kind,visual,priority,cell:key,distant,born:now,duration:kind==='skill'?460:duration[kind],x,endX:t.x,endZ:t.z,y:kind==='skill'?1.35:t.kind==='general'?.73:.56,z,size:kind==='knife'?.38:kind==='arrow'?.76:isAttack?(actor!.kind==='general'?1.3:.86):kind==='skill'?2.3:t.kind==='general'?1.12:.86,facing});
   particle.clock.reset(now);particle.mesh.material=this.material(visual);if(motif)this.motifs[motif]=(this.motifs[motif]??0)+1;particle.mesh.position.set(x,particle.y,z-.22);particle.mesh.scaling.set(particle.size*facing,particle.size,1);particle.mesh.visibility=1;particle.mesh.setEnabled(true);this.spawned++;this.counts[kind]++;
  }
 }
 update(now:number){
  for(const p of this.particles){if(!p.mesh.isEnabled())continue;const clock=p.clock.advance(now,p.duration,p.distant?2:4,p.distant?80:40);if(clock.done){p.mesh.setEnabled(false);if(clock.timedOut)this.timeouts++;else this.completed++;continue;}
   const u=clock.progress,s=p.size*(.9+.45*u);
   if(p.kind==='arrow'||p.kind==='knife'){
    const point=p.kind==='knife'?knifeFeedbackPoint:arrowFeedbackPoint;
    const pos=point({x:p.x,z:p.z},{x:p.endX,z:p.endZ},u);
    p.mesh.position.set(pos.x,pos.y,pos.z-.22);p.mesh.scaling.set(p.size*p.facing,p.size,1);
    p.mesh.visibility=Math.min(1,(1-u)*5);
    continue;
   }
   p.mesh.visibility=Math.min(1,(1-u)*1.45);p.mesh.scaling.set(s*p.facing,s,1);
   p.mesh.position.y=p.y+.12*u;
  }
 }
 get diagnostics(){return {pool:this.particles.length,active:this.particles.filter(p=>p.mesh.isEnabled()).length,spawned:this.spawned,dropped:this.dropped,coalesced:this.coalesced,activeCoalesced:this.activeCoalesced,criticalDropped:this.criticalDropped,criticalSpawned:this.criticalSpawned,misses:this.totalMisses,kinds:{...this.counts},presented:{...this.presented},completed:this.completed,timeouts:this.timeouts,evicted:this.evicted,skillMotifs:{...this.motifs},textures:this.textures.length};}
 dispose(){for(const p of this.particles)p.mesh.dispose(false,false);for(const m of this.materials.values())m.dispose(false,false);for(const t of this.textures)t.dispose();this.particles=[];this.materials.clear();this.textures=[];}
}
