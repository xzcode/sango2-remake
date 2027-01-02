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
 assert.equal(troopRigIdentity({...e,forceMask:8}),'bow-1');assert.equal(troopRigIdentity({...e,forceMask:16}),'chain-1');assert.equal(troopRigIdentity({...e,forceMask:32}),'knife-1');assert.equal(troopRigIdentity({...e,forceMask:64}),'fist-1');assert.equal(troopRigIdentity({...e,forceMask:128}),'axe-1');assert.equal(troopRigIdentity({...e,forceMask:256}),'hammer-1');assert.equal(troopRigIdentity({...e,forceMask:512}),null);assert.equal(troopRigIdentity({...e,visible:false}),null);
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

import {sampleChainControlPose,blendChainControlPose,chainNodes,CHAIN_LINKS,CHAIN_STEP} from '../src/render/chainRigPose.ts';
import {chainRigGeometry} from '../src/render/chainRigGeometry.ts';
test('chain infantry retains two grip targets and constant visual link spacing',()=>{
 const e={id:'chain',kind:'soldier',name:'chain',x:0,z:0,side:0,forceMask:16,troopClass:1,visible:true} as const;
 assert.equal(troopRigIdentity(e),'chain-1');assert.equal(troopRigIdentity({...e,side:1,troopClass:2}),'chain-2');
 for(const c of OFFICER_CLIPS)for(let i=0;i<=100;i++){
  const p=sampleChainControlPose(c,i/100);
  for(const s of ['near','far']){
   near(distance(p.body.joints[s+'Shoulder'],p.body.joints[s+'Elbow']),OFFICER_RIG_DIMENSIONS.upper);
   near(distance(p.body.joints[s+'Elbow'],p.body.joints[s+'Wrist']),OFFICER_RIG_DIMENSIONS.fore);
  }
  if(!p.body.released){near(distance(p.body.joints.nearGrip,p.body.joints.farGrip),110);assert.ok(Math.max(...p.body.gripError)<1e-4);}
  const nodes=chainNodes([100,450],p.angles,850);assert.equal(nodes.length,CHAIN_LINKS+1);
  for(let j=1;j<nodes.length;j++)near(distance(nodes[j-1],nodes[j]),CHAIN_STEP);
 }
 const a=sampleChainControlPose('attack',.35),b=sampleChainControlPose('attack',.67);
 const arc=Array.from({length:101},(_,i)=>sampleChainControlPose('attack',i/100).angles.at(-1)!);assert.ok(Math.max(...arc)-Math.min(...arc)>1.4);
 const blend=blendChainControlPose(sampleChainControlPose('idle',0),a,.5);near(distance(blend.body.joints.nearGrip,blend.body.joints.farGrip),110);
});
test('chain pack requires separate ring and head, with stable repeated ring topology',()=>{
 const names=['head','torso','skirtNear','skirtFar','nearThigh','farThigh','nearShin','farShin','nearFoot','farFoot','nearUpper','farUpper','nearFore','farFore','nearHand','farHand','weapon'];
 const parts:Attachment[]=names.map((name,order)=>({name,file:'parts/'+name+'.png',bone:name as Attachment['bone'],origin:name==='weapon'?[-132,-25]:[0,-5],size:name==='weapon'?[263,50]:[50,10],order}));
 parts.push({name:'chainlink',bone:'weapon',origin:[-22,-15],size:[44,30],order:41,file:'parts/chainlink.png'},{name:'hammerhead',bone:'weapon',origin:[-22,-74],size:[188,149],order:42,file:'parts/hammerhead.png'});
 const pack:TroopRigPack={format:'sango2-troop-rig-candidate',version:1,identity:'chain-1',status:'candidate',attachments:parts};
 assert.throws(()=>parseTroopRigPack({...pack,attachments:parts.filter(a=>a.name!=='chainlink')}));assert.throws(()=>parseTroopRigPack({...pack,identity:'chain-2'}));parseTroopRigPack(pack);
 const a=chainRigGeometry(pack,sampleChainControlPose('attack',.35)),b=chainRigGeometry(pack,sampleChainControlPose('attack',.6)),d=chainRigGeometry(pack,sampleChainControlPose('down',1));
 const ring=(g:typeof a)=>g.chunks.find(c=>c.file==='parts/chainlink.png')!;
 assert.equal(ring(a).vertices.length,CHAIN_LINKS*16);assert.equal(ring(a).indices.length,CHAIN_LINKS*6);
 assert.equal(ring(a).vertices.length,ring(b).vertices.length);assert.notDeepEqual(ring(a).vertices,ring(b).vertices);
 assert.ok(d.contactBottom<=1000.1);assert.ok(d.pose.released);
});

import {sampleKnifeControlPose,blendKnifeControlPose} from '../src/render/knifeRigPose.ts';
import {knifeRigGeometry} from '../src/render/knifeRigGeometry.ts';
import {knifeFeedbackPoint} from '../src/render/knifeFeedback.ts';
test('knife infantry holds one visual attachment and opens its hand after release',()=>{
 const e={id:'knife',kind:'soldier',name:'knife',x:0,z:0,side:0,forceMask:32,troopClass:1,visible:true} as const;
 assert.equal(troopRigIdentity(e),'knife-1');assert.equal(troopRigIdentity({...e,side:1,troopClass:2}),'knife-2');
 for(const c of OFFICER_CLIPS)for(let i=0;i<=100;i++){
  const p=sampleKnifeControlPose(c,i/100);
  for(const s of ['near','far']){
   near(distance(p.body.joints[s+'Shoulder'],p.body.joints[s+'Elbow']),OFFICER_RIG_DIMENSIONS.upper);
   near(distance(p.body.joints[s+'Elbow'],p.body.joints[s+'Wrist']),OFFICER_RIG_DIMENSIONS.fore);
  }
  if(p.held)near(distance(p.body.bones.weapon.origin,p.body.joints.nearGrip),0);
  assert.equal(p.held,!p.open);
 }
 assert.ok(sampleKnifeControlPose('attack',.3).held);
 assert.ok(sampleKnifeControlPose('attack',.6).open);
 assert.ok(sampleKnifeControlPose('attack',.95).held);
 const p=blendKnifeControlPose(sampleKnifeControlPose('idle',0),sampleKnifeControlPose('attack',.35),.5);
 near(distance(p.body.bones.weapon.origin,p.body.joints.nearGrip),0);
});
test('knife pack swaps hand silhouettes without changing topology; flight stays between recorded endpoints',()=>{
 const names=['head','torso','skirtNear','skirtFar','nearThigh','farThigh','nearShin','farShin','nearFoot','farFoot','nearUpper','farUpper','nearFore','farFore','nearHand','farHand','weapon'];
 const parts:Attachment[]=names.map((name,order)=>({name,file:'parts/'+(name==='nearHand'?'near-hand':name)+'.png',bone:name as Attachment['bone'],origin:[0,-5],size:[50,10],order}));
 parts.push({name:'knife-pouch',bone:'pelvis',origin:[0,-5],size:[50,30],order:22,file:'parts/knife-pouch.png'},{name:'open-hand',bone:'nearHand',origin:[0,-10],size:[80,20],order:43,file:'parts/open-hand.png'});
 const pack:TroopRigPack={format:'sango2-troop-rig-candidate',version:1,identity:'knife-1',status:'candidate',attachments:parts};
 assert.throws(()=>parseTroopRigPack({...pack,attachments:parts.filter(a=>a.name!=='open-hand')}));assert.throws(()=>parseTroopRigPack({...pack,identity:'knife-2'}));parseTroopRigPack(pack);
 const a=knifeRigGeometry(pack,sampleKnifeControlPose('attack',.35)),b=knifeRigGeometry(pack,sampleKnifeControlPose('attack',.6));
 const get=(g:typeof a,name:string)=>g.chunks.find(c=>c.file==='parts/'+name+'.png')!;
 assert.equal(a.chunks.length,b.chunks.length);
 assert.equal(get(a,'weapon').vertices.length,get(b,'weapon').vertices.length);
 assert.notEqual(get(a,'weapon').vertices[0],get(a,'weapon').vertices[4]);
 assert.equal(get(b,'weapon').vertices[0],get(b,'weapon').vertices[4]);
 assert.equal(get(a,'open-hand').vertices[0],get(a,'open-hand').vertices[4]);
 assert.notEqual(get(b,'open-hand').vertices[0],get(b,'open-hand').vertices[4]);
 const start={x:2,z:1},end={x:2.56,z:1};
 assert.equal(knifeFeedbackPoint(start,end,0).x,start.x);assert.equal(knifeFeedbackPoint(start,end,1).x,end.x);
 assert.ok(knifeFeedbackPoint(start,end,.5).x<end.x);
});

import {fistRigGeometry} from '../src/render/fistRigGeometry.ts';
test('unarmed infantry has independent arm targets without a weapon attachment',()=>{
 const e={id:'fist',kind:'soldier',name:'fist',x:0,z:0,side:0,forceMask:64,troopClass:1,visible:true} as const;
 assert.equal(troopRigIdentity(e),'fist-1');assert.equal(troopRigIdentity({...e,side:1,troopClass:2}),'fist-2');
 for(const clip of OFFICER_CLIPS)for(let i=0;i<=100;i++){
  const p=sampleOfficerPose(clip,i/100,'fist');
  for(const s of ['near','far']){
   near(distance(p.joints[s+'Shoulder'],p.joints[s+'Elbow']),OFFICER_RIG_DIMENSIONS.upper);
   near(distance(p.joints[s+'Elbow'],p.joints[s+'Wrist']),OFFICER_RIG_DIMENSIONS.fore);
   near(distance(p.joints[s+'Hip'],p.joints[s+'Knee']),OFFICER_RIG_DIMENSIONS.thigh);
   near(distance(p.joints[s+'Knee'],p.joints[s+'Ankle']),OFFICER_RIG_DIMENSIONS.shin);
  }
 }
 const a=sampleOfficerPose('idle',0,'fist'),b=sampleOfficerPose('attack',.45,'fist'),mid=blendOfficerPose(a,b,.5);
 assert.notDeepEqual(a.joints.nearGrip,b.joints.nearGrip);
 assert.ok(distance(a.joints.nearGrip,b.joints.nearGrip)>40);
 near(distance(mid.joints.nearShoulder,mid.joints.nearElbow),OFFICER_RIG_DIMENSIONS.upper);
 near(distance(mid.joints.farElbow,mid.joints.farWrist),OFFICER_RIG_DIMENSIONS.fore);
 assert.equal(mid.weaponStyle,'fist');
});
test('unarmed pack rejects weapon art and switches to relaxed hands on down pose',()=>{
 const names=['head','torso','skirtNear','skirtFar','nearThigh','farThigh','nearShin','farShin','nearFoot','farFoot','nearUpper','farUpper','nearFore','farFore','nearHand','farHand'];
 const parts:Attachment[]=names.map((name,order)=>({name:name==='nearHand'?'near-hand':name==='farHand'?'far-hand':name,file:'parts/'+name+'.png',bone:name as Attachment['bone'],origin:[0,-5],size:[50,10],order}));
 for(const side of ['near','far'] as const)parts.push({name:side+'-open-hand',bone:side==='near'?'nearHand':'farHand',file:'parts/'+side+'-open-hand.png',origin:[0,-10],size:[70,30],order:40});
 const pack:TroopRigPack={format:'sango2-troop-rig-candidate',version:1,identity:'fist-1',status:'candidate',attachments:parts};
 parseTroopRigPack(pack);assert.throws(()=>parseTroopRigPack({...pack,identity:'fist-2'}));
 assert.throws(()=>parseTroopRigPack({...pack,attachments:[...parts,{name:'weapon',bone:'weapon',file:'parts/weapon.png',origin:[0,0],size:[50,10],order:45}]}));
 const a=fistRigGeometry(pack,sampleOfficerPose('idle',0,'fist')),b=fistRigGeometry(pack,sampleOfficerPose('down',1,'fist'));
 assert.equal(a.relaxed,false);assert.equal(b.relaxed,true);assert.equal(a.chunks.length,b.chunks.length);assert.ok(b.contactBottom<=1000.1);
 const hand=(g:typeof a)=>g.chunks.find(c=>c.file==='parts/near-open-hand.png')!;
 assert.equal(hand(a).vertices[0],hand(a).vertices[4]);assert.notDeepEqual(hand(b).vertices,hand(a).vertices);
});

test('axe infantry uses independent art identity and a low-held one-hand animation track',()=>{
 const e={id:'axe',kind:'soldier',name:'axe',x:0,z:0,side:0,forceMask:128,troopClass:1,visible:true} as const;
 assert.equal(troopRigIdentity(e),'axe-1');assert.equal(troopRigIdentity({...e,side:1,troopClass:2}),'axe-2');
 for(const c of OFFICER_CLIPS)for(let i=0;i<=100;i++){
  const p=sampleOfficerPose(c,i/100,'axe-infantry');
  for(const s of ['near','far']){
   near(distance(p.joints[s+'Shoulder'],p.joints[s+'Elbow']),OFFICER_RIG_DIMENSIONS.upper);
   near(distance(p.joints[s+'Elbow'],p.joints[s+'Wrist']),OFFICER_RIG_DIMENSIONS.fore);
   near(distance(p.joints[s+'Hip'],p.joints[s+'Knee']),OFFICER_RIG_DIMENSIONS.thigh);
   near(distance(p.joints[s+'Knee'],p.joints[s+'Ankle']),OFFICER_RIG_DIMENSIONS.shin);
  }
  if(!p.released)near(distance(p.bones.weapon.origin,p.joints.nearGrip),0);
 }
 const idle=sampleOfficerPose('idle',0,'axe-infantry'),lift=sampleOfficerPose('attack',.24,'axe-infantry');
 assert.ok(idle.bones.weapon.angle>.8);assert.ok(lift.bones.weapon.angle<-.8);
 const mix=blendOfficerPose(idle,lift,.5);near(distance(mix.bones.weapon.origin,mix.joints.nearGrip),0);
 assert.equal(mix.weaponStyle,'axe-infantry');
});
test('axe manifest requires independent tie and two-tier reinforcement',()=>{
 const names=['head','torso','skirtNear','skirtFar','nearThigh','farThigh','nearShin','farShin','nearFoot','farFoot','nearUpper','farUpper','nearFore','farFore','nearHand','farHand','weapon'];
 const parts:Attachment[]=names.map((name,order)=>({name,file:'parts/'+name+'.png',bone:name as Attachment['bone'],origin:[0,-5],size:[50,10],order}));
 parts.push({name:'tassel',bone:'tassel',file:'parts/tassel.png',origin:[0,-8],size:[90,30],order:42,flex:'tassel'});
 const pack:TroopRigPack={format:'sango2-troop-rig-candidate',version:1,identity:'axe-1',status:'candidate',attachments:parts};
 parseTroopRigPack(pack);assert.throws(()=>parseTroopRigPack({...pack,identity:'axe-2'}));
 assert.throws(()=>parseTroopRigPack({...pack,attachments:parts.filter(a=>a.name!=='tassel')}));
 parseTroopRigPack({...pack,identity:'axe-2',attachments:[...parts,{name:'reinforcement',bone:'torso',file:'parts/reinforcement.png',origin:[0,0],size:[50,10],order:32}]});
});

test('rigid hammer infantry has two fixed grips and an independent compact heavy animation',()=>{
 const e={id:'hammer',kind:'soldier',name:'hammer',x:0,z:0,side:0,forceMask:256,troopClass:1,visible:true} as const;
 assert.equal(troopRigIdentity(e),'hammer-1');assert.equal(troopRigIdentity({...e,side:1,troopClass:2}),'hammer-2');
 for(const c of OFFICER_CLIPS)for(let i=0;i<=100;i++){
  const p=sampleOfficerPose(c,i/100,'hammer-infantry');
  for(const s of ['near','far']){
   near(distance(p.joints[s+'Shoulder'],p.joints[s+'Elbow']),OFFICER_RIG_DIMENSIONS.upper);
   near(distance(p.joints[s+'Elbow'],p.joints[s+'Wrist']),OFFICER_RIG_DIMENSIONS.fore);
   near(distance(p.joints[s+'Hip'],p.joints[s+'Knee']),OFFICER_RIG_DIMENSIONS.thigh);
   near(distance(p.joints[s+'Knee'],p.joints[s+'Ankle']),OFFICER_RIG_DIMENSIONS.shin);
  }
  if(!p.released){near(distance(p.joints.nearGrip,p.joints.farGrip),160);assert.ok(Math.max(...p.gripError)<1e-4);}
 }
 const idle=sampleOfficerPose('idle',0,'hammer-infantry'),lift=sampleOfficerPose('attack',.24,'hammer-infantry'),impact=sampleOfficerPose('attack',.44,'hammer-infantry');
 assert.ok(lift.bones.weapon.angle<-1);assert.ok(impact.bones.weapon.angle>.2);
 assert.notEqual(lift.bones.weapon.angle,sampleOfficerPose('attack',.24,'chain').bones.weapon.angle);
 const blend=blendOfficerPose(idle,lift,.5);near(distance(blend.joints.nearGrip,blend.joints.farGrip),160);
});
test('rigid hammer pack keeps head and handle on one bone and requires two reinforced guards at tier two',()=>{
 const names=['head','torso','skirtNear','skirtFar','nearThigh','farThigh','nearShin','farShin','nearFoot','farFoot','nearUpper','farUpper','nearFore','farFore','nearHand','farHand','weapon'];
 const parts:Attachment[]=names.map((name,order)=>({name,file:'parts/'+name+'.png',bone:name as Attachment['bone'],origin:[0,-5],size:[50,10],order}));
 parts.push({name:'hammerhead',bone:'weapon',file:'parts/hammerhead.png',origin:[220,-60],size:[120,120],order:41},{name:'tassel',bone:'tassel',file:'parts/tassel.png',origin:[0,-5],size:[85,20],order:42,flex:'tassel'});
 const pack:TroopRigPack={format:'sango2-troop-rig-candidate',version:1,identity:'hammer-1',status:'candidate',attachments:parts};
 parseTroopRigPack(pack);assert.throws(()=>parseTroopRigPack({...pack,identity:'hammer-2'}));
 assert.throws(()=>parseTroopRigPack({...pack,attachments:parts.filter(a=>a.name!=='hammerhead')}));
 assert.throws(()=>parseTroopRigPack({...pack,attachments:[...parts,{name:'chainlink',bone:'weapon',file:'parts/chainlink.png',origin:[0,0],size:[10,10],order:46}]}));
 const extras:Attachment[]=[{name:'near-reinforcement',bone:'nearFore',file:'parts/near-reinforcement.png',origin:[0,0],size:[50,10],order:36},{name:'far-reinforcement',bone:'farFore',file:'parts/far-reinforcement.png',origin:[0,0],size:[50,10],order:23}];
 parseTroopRigPack({...pack,identity:'hammer-2',attachments:[...parts,...extras]});
});

test('unarmed knockdown extends the legs, relaxes wrists and tilts the head without stretching bones',()=>{
 const start=sampleOfficerPose('down',0,'fist'),end=sampleOfficerPose('down',1,'fist');
 assert.equal(end.released,true);
 for(const side of ['near','far']){
  const hip=end.joints[side+'Hip'],knee=end.joints[side+'Knee'],ankle=end.joints[side+'Ankle'];
  const distance=(a:readonly number[],b:readonly number[])=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  assert.ok(Math.abs(distance(hip,knee)-270)<1e-6);
  assert.ok(Math.abs(distance(knee,ankle)-250)<1e-6);
  assert.ok(distance(hip,ankle)>500);
  const shoulder=end.joints[side+'Shoulder'],elbow=end.joints[side+'Elbow'],wrist=end.joints[side+'Wrist'];
  assert.ok(Math.abs(distance(shoulder,elbow)-155)<1e-6);
  assert.ok(Math.abs(distance(elbow,wrist)-145)<1e-6);
 }
 assert.ok(Math.abs(end.bones.nearFoot.angle)<1e-6);
 assert.ok(Math.abs(end.bones.farFoot.angle)<1e-6);
 assert.ok(end.bones.head.angle>end.bones.torso.angle);
 assert.equal(start.released,false);
});

test('knife infantry settles its light knockdown without bending bone lengths or dropping a held blade early',()=>{
 const start=sampleKnifeControlPose('down',0),end=sampleKnifeControlPose('down',1);
 assert.ok(start.held);assert.ok(end.released&&end.open);
 for(const side of ['near','far']){
  const j=end.body.joints;
  near(distance(j[side+'Hip'],j[side+'Knee']),OFFICER_RIG_DIMENSIONS.thigh);
  near(distance(j[side+'Knee'],j[side+'Ankle']),OFFICER_RIG_DIMENSIONS.shin);
  assert.ok(distance(j[side+'Hip'],j[side+'Ankle'])>500);
 }
 near(end.body.bones.nearFoot.angle,0);
 near(end.body.bones.farFoot.angle,0);
 assert.ok(end.body.bones.head.angle>end.body.bones.torso.angle);
});
test('invisible alternate knife hand cannot determine ground contact',()=>{
 const parts:Attachment[]=[
  {name:'torso',file:'parts/torso.png',bone:'torso',origin:[0,-40],size:[180,80],order:1},
  {name:'near-hand',file:'parts/near-hand.png',bone:'nearHand',origin:[0,-10],size:[60,40],order:2},
  {name:'open-hand',file:'parts/open-hand.png',bone:'nearHand',origin:[0,-10],size:[60,40],order:3},
  {name:'weapon',file:'parts/weapon.png',bone:'weapon',origin:[0,-10],size:[100,20],order:4}
 ];
 const pack:TroopRigPack={format:'sango2-troop-rig-candidate',version:1,identity:'knife-1',status:'candidate',attachments:parts};
 const control=sampleKnifeControlPose('down',1),a=knifeRigGeometry(pack,control);
 const changed={...pack,attachments:parts.map(x=>x.name==='near-hand'?{...x,origin:[-800,-800] as const,size:[1800,1800] as const}:x)};
 const b=knifeRigGeometry(changed,control);
 assert.deepEqual(a.pose.joints,b.pose.joints);
 near(a.contactBottom,b.contactBottom);
});

test('chain infantry keeps a distinct forward carrying silhouette and settles the released body',()=>{
 for(const clip of ['walk','run'] as const)for(let i=0;i<=100;i++){
  const p=sampleChainControlPose(clip,i/100);
  const nodes=chainNodes([0,400],p.angles,950);
  assert.ok(nodes.at(-1)![0]>100);
  for(let j=1;j<nodes.length;j++)near(distance(nodes[j-1],nodes[j]),CHAIN_STEP);
 }
 const end=sampleChainControlPose('down',1).body;
 assert.ok(end.released);
 for(const side of ['near','far']){
  const j=end.joints;
  near(distance(j[side+'Hip'],j[side+'Knee']),OFFICER_RIG_DIMENSIONS.thigh);
  near(distance(j[side+'Knee'],j[side+'Ankle']),OFFICER_RIG_DIMENSIONS.shin);
  assert.ok(distance(j[side+'Hip'],j[side+'Ankle'])>500);
 }
 near(end.bones.nearFoot.angle,0);near(end.bones.farFoot.angle,0);
 assert.ok(end.bones.head.angle>end.bones.torso.angle);
});
