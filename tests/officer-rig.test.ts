import test from 'node:test';
import assert from 'node:assert/strict';
import {OFFICER_CLIPS,OFFICER_RIG_DIMENSIONS,parseOfficerRigPack,solveOfficerIK,sampleOfficerPose,officerGeometry,groundOfficerPose,officerContactBottom,type BoneName,type OfficerRigPack,type Point} from '../src/render/officerRigCore.ts';
const dist=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const near=(actual:number,expected:number,tol=1e-6)=>assert.ok(Math.abs(actual-expected)<tol,`${actual} != ${expected}`);
const bones:BoneName[]=['cape','farThigh','farShin','farFoot','nearThigh','nearShin','nearFoot','farUpper','farFore','skirtFar','skirtNear','pelvis','torso','farPad','plume','head','nearUpper','nearFore','nearPad','weapon','tassel','farHand','nearHand'];
const pack:OfficerRigPack={format:'sango2-officer-rig-candidate',version:1,identity:'310',status:'candidate',attachments:bones.map((bone,order)=>({name:bone,file:'parts/'+bone+'.png',bone,origin:[-10,-8],size:[60,40],outline:[[5,4],[55,4],[5,36],[55,36]],order,...(bone==='cape'?{flex:'cape' as const}:{})}))};

test('officer pack is restricted to known attachments and safe local raster keys',()=>{
 assert.equal(parseOfficerRigPack(pack).attachments.length,23);
 assert.throws(()=>parseOfficerRigPack({...pack,attachments:pack.attachments.map((a,i)=>i===0?{...a,file:'../cape.png'}:a)}));
 assert.throws(()=>parseOfficerRigPack({...pack,attachments:pack.attachments.filter(a=>a.bone!=='nearHand')}));
 assert.throws(()=>parseOfficerRigPack({...pack,attachments:pack.attachments.map((a,i)=>i===0?{...a,outline:[[0,0],[1,1],[2,2],[61,0]]}:a)}));
});
test('two-bone IK preserves segment lengths even beyond reach',()=>{
 const p=solveOfficerIK([0,0],[500,80],155,145,1);
 near(dist(p.root,p.joint),155);near(dist(p.joint,p.end),145);assert.ok(p.error>0);
});
test('all officer clips retain bone lengths, finite geometry and common rigid grip while held',()=>{
 for(const clip of OFFICER_CLIPS)for(let i=0;i<=100;i++){
  const p=sampleOfficerPose(clip,i/100);
  for(const s of ['near','far']){
   near(dist(p.joints[s+'Hip'],p.joints[s+'Knee']),OFFICER_RIG_DIMENSIONS.thigh);
   near(dist(p.joints[s+'Knee'],p.joints[s+'Ankle']),OFFICER_RIG_DIMENSIONS.shin);
   near(dist(p.joints[s+'Shoulder'],p.joints[s+'Elbow']),OFFICER_RIG_DIMENSIONS.upper);
   near(dist(p.joints[s+'Elbow'],p.joints[s+'Wrist']),OFFICER_RIG_DIMENSIONS.fore);
  }
  if(!p.released){near(dist(p.joints.nearGrip,p.joints.farGrip),232,1e-4);assert.ok(Math.max(...p.gripError)<1e-4);}
  const g=officerGeometry(pack,p);assert.equal(g.length,23);assert.ok(g.every(x=>x.vertices.every(Number.isFinite)&&x.indices.every(i=>i>=0&&i<x.vertices.length/4)));
 }
 for(const c of ['idle','walk','run'] as const){const a=sampleOfficerPose(c,0),b=sampleOfficerPose(c,1);for(const k of Object.keys(a.joints))near(dist(a.joints[k],b.joints[k]),0,1e-5);}
});
test('released down pose is separately grounded against attachment outlines',()=>{
 const p=groundOfficerPose(pack,sampleOfficerPose('down',1));assert.equal(p.released,true);assert.ok(officerContactBottom(pack,p)<=1000.001);near(p.bones.weapon.angle,0);
});

import {blendOfficerPose} from '../src/render/officerRigCore.ts';
import {OfficerMotion,officerClipFor,officerStrideWorld} from '../src/render/officerMotion.ts';
test('officer transitions re-solve constant length limbs and shared rigid weapon grip',()=>{
 for(const from of ['idle','walk','run','attack','hit'] as const)for(const to of ['idle','walk','run','attack','hit','down'] as const){
  const a=sampleOfficerPose(from,.37),b=sampleOfficerPose(to,to==='down'?.07:.22);
  for(const u of [.1,.25,.5,.75,.9]){
   const p=blendOfficerPose(a,b,u);
   for(const s of ['near','far']){
    near(dist(p.joints[s+'Hip'],p.joints[s+'Knee']),OFFICER_RIG_DIMENSIONS.thigh);
    near(dist(p.joints[s+'Knee'],p.joints[s+'Ankle']),OFFICER_RIG_DIMENSIONS.shin);
    near(dist(p.joints[s+'Shoulder'],p.joints[s+'Elbow']),OFFICER_RIG_DIMENSIONS.upper);
    near(dist(p.joints[s+'Elbow'],p.joints[s+'Wrist']),OFFICER_RIG_DIMENSIONS.fore);
   }
   near(dist(p.joints.nearGrip,p.joints.farGrip),232,1e-4);assert.ok(Math.max(...p.gripError)<1e-4);
  }
 }
});
test('officer motion follows actual movement distance, retains gait phase and stops when stationary',()=>{
 const a=new OfficerMotion();a.update('idle',0,0,1);
 a.update('walk',20,officerStrideWorld('walk')/4,1);near(a.diagnostics.phase,.25);assert.ok(a.diagnostics.blending);
 a.update('walk',220,0,1);near(a.diagnostics.phase,.25);assert.equal(a.diagnostics.blending,false);
 a.update('run',240,officerStrideWorld('run')/4,-1);near(a.diagnostics.phase,.5);assert.equal(a.diagnostics.facing,-1);
 a.update('run',480,0,-1);near(a.diagnostics.phase,.5);assert.equal(a.diagnostics.blending,false);
 a.update('attack',500,0,-1);assert.ok(a.diagnostics.blending);a.update('attack',1500,0,-1);near(a.diagnostics.phase,1);assert.equal(a.diagnostics.blending,false);
 a.update('down',1520,0,-1);const p=a.update('down',2600,0,-1);assert.ok(p.released);assert.equal(a.diagnostics.blending,false);
 assert.equal(officerClipFor({action:'move',locomotion:'run'}),'run');assert.equal(officerClipFor({action:'pain'}),'hit');
});
