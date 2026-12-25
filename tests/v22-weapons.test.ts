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
 assert.equal(troopRigIdentity({...e,forceMask:8}),null);assert.equal(troopRigIdentity({...e,visible:false}),null);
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
