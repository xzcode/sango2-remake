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

import {officerWeaponStyle,type OfficerWeaponStyle} from '../src/render/officerRigCore.ts';
test('glaive slash has a distinct overhead wind-up, downstroke and recovery',()=>{
 assert.equal(officerWeaponStyle('310'),'spear');assert.equal(officerWeaponStyle('199'),'glaive');
 const wind=sampleOfficerPose('attack',.24,'glaive'),strike=sampleOfficerPose('attack',.48,'glaive');
 assert.ok(wind.bones.weapon.angle<-.95);assert.ok(strike.bones.weapon.angle>.25);
 assert.ok(strike.bones.weapon.angle-wind.bones.weapon.angle>1.8);
 assert.ok(Math.abs(sampleOfficerPose('attack',1,'glaive').bones.weapon.angle-sampleOfficerPose('attack',0,'glaive').bones.weapon.angle)<1e-7);
 assert.ok(Math.abs(sampleOfficerPose('attack',.48,'spear').bones.weapon.angle-strike.bones.weapon.angle)>.4);
});
test('glaive and single-hand sabre candidate trajectories preserve limb lengths and weapon attachment',()=>{
 for(const style of ['glaive','sabre'] as OfficerWeaponStyle[])for(const c of OFFICER_CLIPS)for(let i=0;i<=60;i++){
  const p=sampleOfficerPose(c,i/60,style);
  for(const s of ['near','far']){
   near(dist(p.joints[s+'Hip'],p.joints[s+'Knee']),OFFICER_RIG_DIMENSIONS.thigh);
   near(dist(p.joints[s+'Knee'],p.joints[s+'Ankle']),OFFICER_RIG_DIMENSIONS.shin);
   near(dist(p.joints[s+'Shoulder'],p.joints[s+'Elbow']),OFFICER_RIG_DIMENSIONS.upper);
   near(dist(p.joints[s+'Elbow'],p.joints[s+'Wrist']),OFFICER_RIG_DIMENSIONS.fore);
  }
  if(!p.released){assert.ok(Math.max(...p.gripError)<1e-4);if(style==='glaive')near(dist(p.joints.nearGrip,p.joints.farGrip),232,1e-4);else near(dist(p.joints.nearGrip,p.bones.weapon.origin),0,1e-4);}
  const a=sampleOfficerPose('idle',.2,style),b=sampleOfficerPose(c,Math.min(.2,i/60),style);
  assert.ok(Math.max(...blendOfficerPose(a,b,.5).gripError)<1e-4);
 }
 const a=sampleOfficerPose('attack',.48,'sabre');assert.ok(dist(a.joints.farGrip,a.bones.weapon.origin)>80);
});

import {parseTroopRigPack} from '../src/render/officerRigCore.ts';
import {troopRigIdentity,troopRigStyle,troopRigWorldHeight} from '../src/render/troopRigProfile.ts';
test('troop candidates are explicit force/class matches across both sides and require independent second-tier shield attachments',()=>{
 const base={id:'s',kind:'soldier',name:'soldier',x:0,z:0,side:1,visible:true,forceMask:1,troopClass:1} as const;
 assert.equal(troopRigIdentity(base),'sabre-1');assert.equal(troopRigIdentity({...base,troopClass:2}),'sabre-2');assert.equal(troopRigIdentity({...base,side:0,forceMask:2,troopClass:2}),'spear-2');
 assert.equal(troopRigIdentity({...base,side:0 as const}),'sabre-1');assert.equal(troopRigIdentity({...base,side:1 as const,forceMask:2,troopClass:2}),'spear-2');
 for(const e of [{...base,kind:'general' as const},{...base,visible:false},{...base,forceMask:2},{...base,troopClass:0 as const}])assert.equal(troopRigIdentity(e),null);
 const troop={...pack,format:'sango2-troop-rig-candidate',identity:'sabre-1',attachments:pack.attachments.filter(a=>!['cape','plume','tassel'].includes(a.bone))};
 assert.equal(parseTroopRigPack(troop).identity,'sabre-1');
 assert.throws(()=>parseTroopRigPack({...troop,identity:'sabre-2'}));
 const shield={...troop.attachments[0],name:'shield',file:'parts/shield.png',bone:'farFore'};
 assert.equal(parseTroopRigPack({...troop,identity:'spear-2',attachments:[...troop.attachments,shield]}).identity,'spear-2');
 assert.throws(()=>parseOfficerRigPack(troop));assert.equal(troopRigStyle('spear-2'),'spear-shield');assert.equal(troopRigStyle('sabre-2'),'sabre-shield');assert.ok(troopRigWorldHeight('spear-2')<OFFICER_RIG_DIMENSIONS.worldHeight);
});
test('shield carriers preserve one-handed weapon attachment and fixed bone lengths through each clip',()=>{
 for(const style of ['sabre-shield','spear-shield'] as const)for(const clip of OFFICER_CLIPS)for(let i=0;i<=60;i++){
  const p=sampleOfficerPose(clip,i/60,style);
  for(const s of ['near','far']){
   near(dist(p.joints[s+'Hip'],p.joints[s+'Knee']),OFFICER_RIG_DIMENSIONS.thigh);
   near(dist(p.joints[s+'Knee'],p.joints[s+'Ankle']),OFFICER_RIG_DIMENSIONS.shin);
   near(dist(p.joints[s+'Shoulder'],p.joints[s+'Elbow']),OFFICER_RIG_DIMENSIONS.upper);
   near(dist(p.joints[s+'Elbow'],p.joints[s+'Wrist']),OFFICER_RIG_DIMENSIONS.fore);
  }
  if(!p.released){near(dist(p.joints.nearGrip,p.bones.weapon.origin),0,1e-4);assert.ok(Math.max(...p.gripError)<1e-4);}
 }
});
