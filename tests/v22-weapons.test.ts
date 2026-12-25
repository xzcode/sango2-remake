import test from 'node:test';
import assert from 'node:assert/strict';
import {OFFICER_CLIPS,OFFICER_RIG_DIMENSIONS,sampleOfficerPose,blendOfficerPose,parseTroopRigPack,type Point} from '../src/render/officerRigCore.ts';
import {troopRigIdentity,troopRigStyle,troopRigWorldHeight} from '../src/render/troopRigProfile.ts';
import {sampleBowControlPose} from '../src/render/bowRigPose.ts';
const distance=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-5,JSON.stringify([a,b]));
test('glaive infantry explicitly matches the original mask 4 in both factions and tiers',()=>{
 const e={id:'g',kind:'soldier',name:'g',x:0,z:0,side:0,forceMask:4,troopClass:1,visible:true} as const;
 assert.equal(troopRigIdentity(e),'glaive-1');assert.equal(troopRigIdentity({...e,side:1,troopClass:2}),'glaive-2');
 assert.equal(troopRigIdentity({...e,forceMask:8}),'bow-1');assert.equal(troopRigIdentity({...e,forceMask:16}),null);assert.equal(troopRigIdentity({...e,visible:false}),null);
 assert.equal(troopRigStyle('glaive-2'),'glaive-infantry');assert.ok(troopRigWorldHeight('glaive-2')>troopRigWorldHeight('glaive-1'));
});
test('heavy infantry uses its own overhead sweep with constant limb lengths and two rigid grips',()=>{
 for(const c of OFFICER_CLIPS)for(let i=0;i<=100;i++){
  const p=sampleOfficerPose(c,i/100,'glaive-infantry');
  for(const s of ['near','far']){
   near(distance(p.joints[s+'Shoulder'],p.joints[s+'Elbow']),OFFICER_RIG_DIMENSIONS.upper);
   near(distance(p.joints[s+'Elbow'],p.joints[s+'Wrist']),OFFICER_RIG_DIMENSIONS.fore);
   near(distance(p.joints[s+'Hip'],p.joints[s+'Knee']),OFFICER_RIG_DIMENSIONS.thigh);
   near(distance(p.joints[s+'Knee'],p.joints[s+'Ankle']),OFFICER_RIG_DIMENSIONS.shin);
  }
  if(!p.released){near(distance(p.joints.nearGrip,p.joints.farGrip),232);assert.ok(Math.max(...p.gripError)<1e-4);}
 }
 const a=sampleOfficerPose('attack',.24,'glaive-infantry'),b=sampleOfficerPose('attack',.46,'glaive-infantry');
 assert.ok(a.bones.weapon.angle<-.95);assert.ok(b.bones.weapon.angle>.25);
 assert.ok(a.bones.weapon.angle!==sampleOfficerPose('attack',.24,'glaive').bones.weapon.angle);
 const p=blendOfficerPose(sampleOfficerPose('idle',0,'glaive-infantry'),a,.5);near(distance(p.joints.nearGrip,p.joints.farGrip),232);
});
test('bow prototype supports distinct holding and moving nock targets; arrow detaches after release',()=>{
 let held=0;
 for(const c of OFFICER_CLIPS)for(let i=0;i<=100;i++){
  const p=sampleBowControlPose(c,i/100);
  for(const s of ['near','far']){
   near(distance(p.body.joints[s+'Shoulder'],p.body.joints[s+'Elbow']),OFFICER_RIG_DIMENSIONS.upper);
   near(distance(p.body.joints[s+'Elbow'],p.body.joints[s+'Wrist']),OFFICER_RIG_DIMENSIONS.fore);
  }
  if(!p.released)near(distance(p.body.joints.farGrip,p.grip),0);
  if(p.drawing){near(distance(p.body.joints.nearGrip,p.nock),0);held++;}
  assert.ok(Number.isFinite(p.upperTip[0]+p.lowerTip[1]+p.nock[0]));
 }
 assert.ok(held>30);
 const a=sampleBowControlPose('attack',.2),b=sampleBowControlPose('attack',.56),c=sampleBowControlPose('attack',.72);
 assert.ok(b.arrowAttached&&b.draw>.95&&distance(b.grip,b.nock)>distance(a.grip,a.nock)+130);
 assert.equal(c.arrowAttached,false);assert.equal(c.drawing,false);assert.ok(c.draw<.1);
 assert.equal(sampleBowControlPose('idle',.5).arrowAttached,false);
});

import {blendBowControlPose} from '../src/render/bowRigPose.ts';
import {bowRigGeometry} from '../src/render/bowRigGeometry.ts';
import {arrowFeedbackPoint} from '../src/render/arrowFeedback.ts';
import {clusterFeedback} from '../src/render/feedbackClustering.ts';
import type {Attachment,TroopRigPack} from '../src/render/officerRigCore.ts';
import type {CombatVisualCue} from '../src/render/contracts.ts';
test('bow art has independent string, held arrow and quiver; release has stable degenerate arrow topology',()=>{
 const parts:Attachment[]=['head','torso','skirtNear','skirtFar','nearThigh','farThigh','nearShin','farShin','nearFoot','farFoot','nearUpper','farUpper','nearFore','farFore','nearHand','farHand','weapon'].map((name,order)=>({name,file:'parts/'+name+'.png',bone:name as Attachment['bone'],origin:[0,-5],size:name==='weapon'?[80,470]:[50,10],order}));
 const extras:Attachment[]=[{name:'quiver',bone:'torso',origin:[0,-80],size:[250,80],order:0,file:'parts/quiver.png'},{name:'bowstring',bone:'weapon',origin:[0,0],size:[12,12],order:40,file:'parts/bowstring.png'},{name:'arrow',bone:'weapon',origin:[0,-11],size:[330,22],order:41,file:'parts/arrow.png'}];
 const pack:TroopRigPack={format:'sango2-troop-rig-candidate',version:1,identity:'bow-1',status:'candidate',attachments:[...parts,...extras]};
 assert.throws(()=>parseTroopRigPack({...pack,attachments:pack.attachments.filter(a=>a.name!=='bowstring')}));
 assert.throws(()=>parseTroopRigPack({...pack,identity:'bow-2'}));parseTroopRigPack(pack);
 const full=bowRigGeometry(pack,sampleBowControlPose('attack',.55)),released=bowRigGeometry(pack,sampleBowControlPose('attack',.8));
 const get=(g:typeof full,name:string)=>g.chunks.find(c=>c.file==='parts/'+name+'.png')!;
 const a=get(full,'arrow'),b=get(released,'arrow');
 assert.equal(a.vertices.length,b.vertices.length);assert.notEqual(a.vertices[0],a.vertices[4]);assert.equal(b.vertices[0],b.vertices[4]);assert.equal(b.vertices[1],b.vertices[5]);
 const string=get(full,'bowstring');assert.equal(string.vertices.length,32);assert.equal(string.indices.length,12);
 for(const c of full.chunks)assert.ok(c.vertices.every(Number.isFinite));
 const blend=blendBowControlPose(sampleBowControlPose('idle',0),sampleBowControlPose('attack',.55),.5);
 near(distance(blend.body.joints.farGrip,blend.grip),0);
});
test('arrow visual follows recorded endpoints, not damage simulation or permanent glow',()=>{
 const a={x:-5,z:2},b={x:3,z:-1};
 assert.deepEqual(arrowFeedbackPoint(a,b,0),{...a,y:.68});
 const p=arrowFeedbackPoint(a,b,.5);assert.equal(p.x,-1);assert.equal(p.z,.5);assert.ok(p.y>.9);
 near(arrowFeedbackPoint(a,b,1).x,b.x);
 const c:CombatVisualCue={id:'a',tick:1,kind:'attack',weapon:'bow',actor:{id:'x',kind:'soldier',x:0,z:0},target:{id:'y',kind:'soldier',x:0,z:0}};
 const h:CombatVisualCue={...c,id:'h',kind:'hit'};assert.equal(clusterFeedback([c,h],1.8).cues.length,2);
});
