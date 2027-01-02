import {auditLimbArt,type LimbArtEvidence} from './limbArtAudit.ts';
/** Experimental, renderer-neutral articulated officer rig. No authored code is loaded from assets.
 * Coordinates are normalized art pixels (Y down, 1000 = reference body height).
 * Only a diagnostic candidate until the attachments and poses pass visual review. */
export type Point=readonly [number,number];
export const OFFICER_CLIPS=['idle','walk','run','attack','hit','down'] as const;
export type OfficerClip=typeof OFFICER_CLIPS[number];
export type OfficerWeaponStyle='spear'|'glaive'|'glaive-infantry'|'sabre'|'sabre-shield'|'spear-shield'|'bow'|'chain'|'knife'|'fist'|'axe-infantry'|'hammer-infantry';
const singleHanded=(style:OfficerWeaponStyle)=>style==='knife'||style==='sabre'||style==='sabre-shield'||style==='spear-shield'||style==='axe-infantry';
export const officerWeaponStyle=(identity:string):OfficerWeaponStyle=>identity==='199'?'glaive':'spear';
const sabreStyle=(style:OfficerWeaponStyle)=>style==='knife'||style==='sabre'||style==='sabre-shield';
const shieldStyle=(style:OfficerWeaponStyle)=>style==='sabre-shield'||style==='spear-shield';
const gripHalf=(style:OfficerWeaponStyle)=>style==='chain'?55:style==='hammer-infantry'?80:116;
const tasselAnchor=(style:OfficerWeaponStyle):Point=>style==='hammer-infantry'?[-133,18]:style==='axe-infantry'?[-109,24]:style==='glaive-infantry'?[241,20]:[style==='glaive'?-480:410,0];
export type BoneName='torso'|'head'|'plume'|'cape'|'pelvis'|'skirtNear'|'skirtFar'|'nearThigh'|'farThigh'|'nearShin'|'farShin'|'nearFoot'|'farFoot'|'nearUpper'|'farUpper'|'nearFore'|'farFore'|'nearPad'|'farPad'|'weapon'|'nearHand'|'farHand'|'tassel';
export type Bone={origin:Point;angle:number};
export type Attachment={name:string;file:string;bone:BoneName;origin:Point;size:Point;flex?:'cape'|'plume'|'skirt'|'tassel';order:number;outline?:Point[]};
export type OfficerRigPack={format:'sango2-officer-rig-candidate';version:1;identity:string;status:'candidate';attachments:Attachment[];limbArt?:LimbArtEvidence};
export const TROOP_RIG_IDENTITIES=['sabre-1','sabre-2','spear-2','glaive-1','glaive-2','bow-1','bow-2','chain-1','chain-2','knife-1','knife-2','fist-1','fist-2','axe-1','axe-2','hammer-1','hammer-2'] as const;
export type TroopRigIdentity=typeof TROOP_RIG_IDENTITIES[number];
export type TroopRigPack={format:'sango2-troop-rig-candidate';version:1;identity:TroopRigIdentity;status:'candidate';attachments:Attachment[];limbArt?:LimbArtEvidence};
type AttachmentPack={attachments:Attachment[];limbArt?:LimbArtEvidence};
export type RigTriangles={file:string;vertices:number[];indices:number[]};
export type OfficerPose={bones:Record<BoneName,Bone>;joints:Record<string,Point>;gripError:readonly [number,number];footError:readonly [number,number];clip:OfficerClip;phase:number;released:boolean;weaponStyle?:OfficerWeaponStyle};
const add=(a:Point,b:Point):Point=>[a[0]+b[0],a[1]+b[1]],sub=(a:Point,b:Point):Point=>[a[0]-b[0],a[1]-b[1]];
const mul=(a:Point,s:number):Point=>[a[0]*s,a[1]*s],length=(a:Point)=>Math.hypot(...a),angle=(a:Point)=>Math.atan2(a[1],a[0]);
const rot=(a:Point,r:number):Point=>[a[0]*Math.cos(r)-a[1]*Math.sin(r),a[0]*Math.sin(r)+a[1]*Math.cos(r)];
const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x)),smooth=(x:number)=>{const t=clamp(x,0,1);return t*t*(3-2*t)};
const rad=(a:number)=>a*Math.PI/180,TAU=Math.PI*2;
const sideNames=['near','far'] as const;
const legLengths=[270,250] as const,armLengths=[155,145] as const;
export const OFFICER_RIG_DIMENSIONS=Object.freeze({height:1000,floor:1000,ankle:933,torso:285,head:155,thigh:270,shin:250,upper:155,fore:145,gripHalf:116,worldHeight:1.22125});
const knownBones=new Set<BoneName>(['torso','head','plume','cape','pelvis','skirtNear','skirtFar','nearThigh','farThigh','nearShin','farShin','nearFoot','farFoot','nearUpper','farUpper','nearFore','farFore','nearPad','farPad','weapon','nearHand','farHand','tassel']);
const point=(x:unknown):x is Point=>Array.isArray(x)&&x.length===2&&x.every(v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=4096);
function validateAttachments(r:AttachmentPack,troop:boolean,unarmed=false){
 if(!Array.isArray(r.attachments)||r.attachments.length<15||r.attachments.length>64)throw Error('invalid candidate rig attachments');
 const names=new Set<string>(),files=new Set<string>(),bones=new Set<BoneName>();
 for(const a of r.attachments){
  if(!a||typeof a.name!=='string'||!/^[a-zA-Z0-9_-]{1,40}$/.test(a.name)||names.has(a.name)||typeof a.file!=='string'||!/^parts\/[a-zA-Z0-9_-]{1,40}\.png$/.test(a.file)||files.has(a.file)||!knownBones.has(a.bone)||!point(a.origin)||!point(a.size)||a.size.some(n=>n<1||n>2048)||!Number.isInteger(a.order)||Math.abs(a.order)>1000||a.flex!==undefined&&!['cape','plume','skirt','tassel'].includes(a.flex))throw Error('invalid officer attachment');
  if(a.outline!==undefined&&(!Array.isArray(a.outline)||a.outline.length<4||a.outline.length>2048||a.outline.some(p=>!point(p)||p[0]<0||p[1]<0||p[0]>a.size[0]||p[1]>a.size[1])))throw Error('invalid attachment silhouette');
  names.add(a.name);files.add(a.file);bones.add(a.bone);
 }
 const required:BoneName[]=['torso','head','skirtNear','skirtFar','nearThigh','farThigh','nearShin','farShin','nearFoot','farFoot','nearUpper','farUpper','nearFore','farFore','nearHand','farHand'];
 if(!unarmed)required.push('weapon');
 if(!troop)required.push('plume','cape','tassel');
 for(const b of required)if(!bones.has(b))throw Error('missing rig bone '+b);
 if(r.limbArt!==undefined){const audit=auditLimbArt(r.attachments,r.limbArt);if(audit.status!=='independent-candidate')throw Error('invalid independent limb art: '+audit.issues.join('; '));}
}
export function parseOfficerRigPack(raw:unknown):OfficerRigPack{
 const r=raw as OfficerRigPack|null;if(!r||r.format!=='sango2-officer-rig-candidate'||r.version!==1||r.status!=='candidate'||typeof r.identity!=='string'||!/^\d{1,6}$/.test(r.identity))throw Error('invalid candidate rig manifest');
 validateAttachments(r,false);return r;
}
export function parseTroopRigPack(raw:unknown):TroopRigPack{
 const r=raw as TroopRigPack|null;if(!r||r.format!=='sango2-troop-rig-candidate'||r.version!==1||r.status!=='candidate'||!TROOP_RIG_IDENTITIES.includes(r.identity))throw Error('invalid troop rig manifest');
 validateAttachments(r,true,r.identity.startsWith('fist'));
 if((r.identity==='sabre-2'||r.identity==='spear-2')&&!r.attachments.some(a=>a.name==='shield'&&a.bone==='farFore'))throw Error('missing shield attachment');
 if(r.identity.startsWith('glaive')){
  if(!r.attachments.some(a=>a.name==='tassel'&&a.bone==='tassel'))throw Error('missing glaive tassel');
  if(r.attachments.some(a=>a.name==='shield'))throw Error('two-handed glaive cannot use a shield');
  if(r.identity==='glaive-2'&&!r.attachments.some(a=>a.name==='reinforcement'&&a.bone==='torso'))throw Error('missing heavy reinforcement');
 }
 if(r.identity.startsWith('bow')){
  for(const [name,bone] of [['quiver','torso'],['bowstring','weapon'],['arrow','weapon']] as const)
   if(!r.attachments.some(a=>a.name===name&&a.bone===bone))throw Error('missing bow '+name);
  if(r.attachments.some(a=>a.name==='shield'))throw Error('bow requires both hands');
  if(r.identity==='bow-2'&&!r.attachments.some(a=>a.name==='reinforcement'&&a.bone==='farFore'))throw Error('missing reinforced bow guard');
 }
 if(r.identity.startsWith('chain')){
  for(const name of ['chainlink','hammerhead'])if(!r.attachments.some(a=>a.name===name&&a.bone==='weapon'))throw Error('missing chain '+name);
  if(r.attachments.some(a=>a.name==='shield'))throw Error('chain candidate needs both hands');
  if(r.identity==='chain-2'&&!r.attachments.some(a=>a.name==='reinforcement'&&a.bone==='nearUpper'))throw Error('missing chain shoulder reinforcement');
 }
 if(r.identity.startsWith('knife')){
  for(const [name,bone] of [['knife-pouch','pelvis'],['open-hand','nearHand']] as const)
   if(!r.attachments.some(a=>a.name===name&&a.bone===bone))throw Error('missing knife '+name);
  if(r.attachments.some(a=>a.name==='shield'))throw Error('knife candidate has a free hand');
  if(r.identity==='knife-2'&&!r.attachments.some(a=>a.name==='reinforcement'&&a.bone==='torso'))throw Error('missing knife reinforcement');
 }
 if(r.identity.startsWith('fist')){
  for(const a of r.attachments)if(a.bone==='weapon'||a.bone==='tassel'||a.name==='shield')throw Error('unarmed candidate cannot carry weapon art');
  for(const side of ['near','far'])if(!r.attachments.some(a=>a.name===side+'-open-hand'&&a.bone===side+'Hand'))throw Error('missing relaxed hand');
  if(r.identity==='fist-2')for(const side of ['near','far'])if(!r.attachments.some(a=>a.name===side+'-bracer'&&a.bone===side+'Fore'))throw Error('missing padded bracer');
 }
 if(r.identity.startsWith('axe')){
  if(!r.attachments.some(a=>a.name==='tassel'&&a.bone==='tassel'))throw Error('missing axe cloth tie');
  if(r.attachments.some(a=>a.name==='shield'))throw Error('axe candidate is not a shield carrier');
  if(r.identity==='axe-2'&&!r.attachments.some(a=>a.name==='reinforcement'&&a.bone==='torso'))throw Error('missing leather reinforcement');
 }
 if(r.identity.startsWith('hammer')){
  for(const [name,bone] of [['hammerhead','weapon'],['tassel','tassel']] as const)
   if(!r.attachments.some(a=>a.name===name&&a.bone===bone))throw Error('missing rigid hammer '+name);
  if(r.attachments.some(a=>a.name==='chainlink'||a.name==='shield'))throw Error('rigid hammer cannot carry chain or shield');
  if(r.identity==='hammer-2')for(const side of ['near','far'])if(!r.attachments.some(a=>a.name===side+'-reinforcement'&&a.bone===side+'Fore'))throw Error('missing hammer forearm armor');
 }
 return r;
}
/** Analytic two-bone IK, with constant lengths even when target is out of reach. */
export function solveOfficerIK(root:Point,target:Point,a:number,b:number,bend:1|-1){
 const delta=sub(target,root),raw=length(delta),d=clamp(raw,Math.abs(a-b)+.001,a+b-.001),u=raw>1e-8?mul(delta,1/raw):[1,0] as Point;
 const p=(a*a+d*d-b*b)/(2*d),h=Math.sqrt(Math.max(0,a*a-p*p)),normal:Point=[-u[1],u[0]];
 const joint=add(root,add(mul(u,p),mul(normal,bend*h))),end=add(root,mul(u,d));
 return {root,joint,end,error:length(sub(end,target))};
}
const sole:Point[]=[[-35,35],[-30,55],[-15,62],[65,67],[105,62],[125,45]];
const ankleHeight=(pitch:number)=>1000-Math.max(...sole.map(p=>rot(p,pitch)[1]));
function walkFoot(phase:number,run:boolean):{x:number;y:number;pitch:number}{
 const p=((phase%1)+1)%1,stance=run?.42:.62,range=run?590:390,lift=run?198:115;
 if(p<stance){const u=p/stance,pitch=rad(-13*(1-smooth(u/.2))+24*smooth((u-.72)/.28));return {x:range*(.5-u),y:ankleHeight(pitch),pitch};}
 const u=(p-stance)/(1-stance),s=smooth(u);
 const pitch=rad(24*(1-smooth(u/.38))-13*smooth((u-.64)/.36));return {x:range*(s-.5),y:ankleHeight(pitch)-lift*Math.sin(Math.PI*u),pitch};
}
function singleWeapon(desired:Point,theta:number,shoulder:Point){
 const offset=rot([-15,0],theta),base=sub(shoulder,offset),d=sub(desired,base),l=length(d),max=armLengths[0]+armLengths[1]-5;
 return {center:l>max?add(base,mul(d,max/l)):desired,offsets:[offset,[0,0] as Point]};
}
function projectedWeapon(desired:Point,theta:number,shoulders:readonly Point[],half:number=OFFICER_RIG_DIMENSIONS.gripHalf){
 const offsets:Point[]=[rot([-half-15,0],theta),rot([half-15,0],theta)];
 // Project the common rigid weapon centre into the intersection of both arms' reach disks.
 let center=desired;
 for(let i=0;i<32;i++)for(let j=0;j<2;j++){const base=sub(shoulders[j],offsets[j]),d=sub(center,base),l=length(d),max=armLengths[0]+armLengths[1]-5;if(l>max)center=add(base,mul(d,max/l));}
 return {center,offsets};
}
export function sampleOfficerPose(clip:OfficerClip,phase:number,style:OfficerWeaponStyle='spear'):OfficerPose{
 const t=clamp(Number.isFinite(phase)?phase:0,0,1),cycle=clip==='walk'||clip==='run',run=clip==='run',chain=style==='chain',unarmed=style==='fist',lightFall=unarmed||style==='knife'||chain,axe=style==='axe-infantry',hammer=style==='hammer-infantry',heavy=style==='glaive-infantry'||chain||axe||hammer;
 const wave=Math.sin(t*TAU),wind=clip==='attack'?Math.sin(Math.PI*smooth(t/.42))*(1-smooth((t-.30)/.18)):0;
 const thrust=clip==='attack'?smooth((t-.23)/.22)*(1-smooth((t-.62)/.38)):0;
 const hit=clip==='hit'?Math.sin(Math.PI*t):0;
 const fall=clip==='down'?smooth((t-.08)/.92):0;
 const release=clip==='down'?smooth((t-.38)/.38):0;
 const forward=cycle?(run?42:18):thrust*(unarmed?60:hammer?49:heavy?67:105)-wind*46-hit*35;
 const rootX=forward+(cycle?wave*8:0),lean=rad((cycle?(run?14:5):0)+thrust*(unarmed?10:hammer?12:17)-wind*8-hit*12);
 let rootY=(hammer?482:unarmed?480:heavy?472:455)+(cycle?(run?11:5)*Math.cos(t*TAU*2):2.5*(1-Math.cos(t*TAU)))+thrust*21+hit*11;
 const feet=sideNames.map((_,i)=>{
  if(cycle){const f=walkFoot(t+i*.5,run);return {x:f.x+(i===0?-24:24),y:f.y,pitch:f.pitch};}
  const side=i===0?-1:1;
  // A disarmed/unarmed body settles with legs extended, rather than rotating
  // the standing crouch into a suspended, knee-supported corpse.
  if(lightFall&&clip==='down')return {x:side*145*(1-fall)+(i===0?-55:24)*fall,y:ankleHeight(0)+(985-ankleHeight(0))*fall,pitch:rad(-88)*fall};
  return {x:side*(145-fall*68)+(i===1?thrust*(unarmed?48:hammer?54:axe?76:145):0),y:ankleHeight(0)-(i===1?Math.sin(Math.PI*thrust)*22:0),pitch:0};
 });
 // Lower hips only as required by measured limb reach; never stretch the thigh or shin.
 for(let i=0;i<2;i++){const hx=rootX+(i===0?-38:38),dx=feet[i].x-hx,max=legLengths[0]+legLengths[1]-4;rootY=Math.max(rootY,feet[i].y-Math.sqrt(Math.max(0,max*max-dx*dx)));}
 const pelvis:Point=[rootX,rootY],torsoAngle=-Math.PI/2+lean,neck=add(pelvis,rot([285,0],torsoAngle)),headAngle=-Math.PI/2+lean*.28+(lightFall?rad(22)*fall:0);
 const joints:Record<string,Point>={pelvis,neck,head: add(neck,rot([155,0],headAngle))};
 const bones={} as Record<BoneName,Bone>;
 const set=(name:BoneName,origin:Point,a:number)=>{bones[name]={origin,angle:a};};
 set('pelvis',pelvis,Math.PI/2+lean*.25);set('torso',pelvis,torsoAngle);
 const capeAnchor:Point=[260,-55],capeHinge=add(pelvis,rot(capeAnchor,torsoAngle)),capeAngle=torsoAngle-rad(run?3:cycle?11:clip==='attack'?8:23);
 set('cape',sub(capeHinge,rot(capeAnchor,capeAngle)),capeAngle);set('head',neck,headAngle);set('plume',neck,headAngle);
 const footErrors:number[]=[];
 for(let i=0;i<2;i++){const s=sideNames[i],hip=add(pelvis,[i===0?-38:38,0]),f=feet[i],ik=solveOfficerIK(hip,[f.x,f.y],...legLengths,-1);joints[s+'Hip']=hip;joints[s+'Knee']=ik.joint;joints[s+'Ankle']=ik.end;set((s+'Thigh') as BoneName,hip,angle(sub(ik.joint,hip)));set((s+'Shin') as BoneName,ik.joint,angle(sub(ik.end,ik.joint)));set((s+'Foot') as BoneName,ik.end,f.pitch);footErrors.push(ik.error);}
 set('skirtNear',pelvis,Math.PI/2+lean*.2+(bones.nearThigh.angle-Math.PI/2)*.24);
 set('skirtFar',pelvis,Math.PI/2+lean*.2+(bones.farThigh.angle-Math.PI/2)*.22);
 const shoulders:Point[]=[add(neck,rot([-94,45],lean)),add(neck,rot([78,49],lean))];
 // Glaive uses an overhead wind-up and downward sweep, not spear thrust.
 const raising=clip==='attack'?smooth(t/.24)*(1-smooth((t-.24)/.20)):0;
 const cutting=clip==='attack'?smooth((t-.24)/.20)*(1-smooth((t-.60)/.40)):0;
 const theta=rad(hammer?-12-68*raising+40*cutting-hit*11+wave*(cycle?1.9:.45):axe?54-112*raising-32*cutting+wave*(cycle?7:1)-hit*18:chain?8-55*raising+27*cutting-hit*10+wave*(cycle?3:.8):heavy?-15-54*raising+39*cutting-hit*10+wave*(cycle?1.5:.45):style==='glaive'?-27-61*raising+55*cutting-hit*10+wave*(cycle?2.3:.6):sabreStyle(style)?12-94*raising+25*cutting-hit*18+wave*(cycle?3:.7):-19+wind*(-12)+thrust*14+hit*(-12)+(cycle?wave*2.6:wave*.65));
 const desired=add(pelvis,hammer?[50-48*raising+69*cutting,-35-118*raising+20*cutting]:axe?[58-75*raising+150*cutting,75-188*raising-85*cutting]:chain?[75+75*cutting-35*raising,-63-128*raising-30*cutting]:heavy?[46-55*raising+105*cutting,-42-108*raising-48*cutting]:style==='glaive'?[60-70*raising+150*cutting,-70-140*raising-35*cutting]:sabreStyle(style)?[80-24*raising+170*cutting,70-200*raising-60*cutting]:[62+thrust*202-wind*100+(cycle?(run?28:8):0),-44-thrust*64-wind*24]);
 const held=unarmed?{center:pelvis,offsets:[[0,0],[0,0]] as Point[]}:singleHanded(style)?singleWeapon(desired,theta,shoulders[0]):projectedWeapon(desired,theta,shoulders,gripHalf(style));
 set('weapon',held.center,theta);const gripErrors:number[]=[];
 for(let i=0;i<2;i++){
  const s=sideNames[i],sh=shoulders[i];
  // Stylized game silhouettes: independent fists in front of the torso.
  // Deliberately bounded so limbs never stretch or leave the body.
  const guard=add(neck,i===0?[63+150*thrust-38*wind,110-57*thrust+8*wave-35*hit]:[145-28*thrust+46*wind,54+34*thrust-9*wave-24*hit]);
  const handDirection=rad(i===0?(-26+26*thrust+12*wind):(-42+16*thrust));
  const heldWrist=unarmed?sub(guard,rot([15,0],handDirection)):singleHanded(style)&&i===1?add(pelvis,shieldStyle(style)?[145+20*thrust,-127+12*wave]:axe?[169-27*cutting-47*wave*(cycle?1:.1),6-48*raising]:[42-90*wave-30*cutting,-75+36*wave]):add(held.center,held.offsets[i]);
  const relaxed=add(pelvis,lightFall?(i===0?[-65,30]:[22,5]):[i===0?-112:155,i===0?-15:-90]),w=add(mul(heldWrist,1-release),mul(relaxed,release)),ik=solveOfficerIK(sh,w,...armLengths,1);
  const upper=angle(sub(ik.joint,sh)),fore=angle(sub(ik.end,ik.joint)),handAngle=unarmed?handDirection+(fore-handDirection)*release:singleHanded(style)&&i===1?fore:theta+(fore-theta)*release,grip=add(ik.end,rot([15,0],handAngle));
  joints[s+'Shoulder']=sh;joints[s+'Elbow']=ik.joint;joints[s+'Wrist']=ik.end;joints[s+'Grip']=grip;
  set((s+'Upper') as BoneName,sh,upper);set((s+'Fore') as BoneName,ik.joint,fore);set((s+'Pad') as BoneName,sh,upper*.35+Math.PI/2*.65);set((s+'Hand') as BoneName,grip,handAngle);
  gripErrors.push(unarmed||release>0||singleHanded(style)&&i===1?0:length(sub(grip,singleHanded(style)?held.center:add(held.center,rot([i===0?-gripHalf(style):gripHalf(style),0],theta)))));
 }
 set('tassel',add(held.center,rot(tasselAnchor(style),theta)),Math.PI/2+rad(cycle?wave*10:wave*3)+thrust*.33);
 // Diagnostic knockdown: a rigid skeleton fall, not a warped full character image.
 // Art-specific ground-contact and weapon-release choreography are future approval gates.
 if(fall>0){const a=rad(88)*fall,pivot=pelvis;for(const b of Object.values(bones)){b.origin=add(pivot,rot(sub(b.origin,pivot),a));b.angle+=a;}for(const [k,p] of Object.entries(joints))joints[k]=add(pivot,rot(sub(p,pivot),a));
  const bottom=Math.max(...Object.values(joints).map(p=>p[1]),bones.nearFoot.origin[1]+57,bones.farFoot.origin[1]+57);const dy=(1000-bottom)*fall;for(const b of Object.values(bones))b.origin=add(b.origin,[0,dy]);for(const [k,p] of Object.entries(joints))joints[k]=add(p,[0,dy]);
  // Fabric hangs independently rather than standing vertically with the falling body.
  const c=bones.cape,hinge=add(c.origin,rot(capeAnchor,c.angle)),settle=smooth((t-.38)/.55);c.angle-=a*settle;c.origin=sub(hinge,rot(capeAnchor,c.angle));
  // The spear releases from the hands and settles on the ground as a rigid prop.
  if(release>0){const w=bones.weapon,land=release;w.origin=add(mul(w.origin,1-land),mul([170,949],land));w.angle+=(0-w.angle)*land;
   const tassel=bones.tassel;tassel.origin=add(w.origin,rot(tasselAnchor(style),w.angle));tassel.angle=Math.PI/2*(1-land)+rad(166)*land;}
 }
 return {bones,joints,gripError:[gripErrors[0],gripErrors[1]],footError:[footErrors[0],footErrors[1]],clip,phase:t,released:release>0,weaponStyle:style};
}
/** Transform a real local attachment point through the solved bone and cloth skin. */
function attachmentPoint(a:Attachment,pose:OfficerPose,x:number,y:number):Point{
 const b=pose.bones[a.bone];let p:Point=[a.origin[0]+x,a.origin[1]+y];
 if(a.flex){
  const intensity=a.flex==='cape'?6:a.flex==='plume'?4:a.flex==='tassel'?9:3;
  const anchor:Point=a.flex==='cape'?[260,-55]:a.flex==='plume'?[160,0]:[0,0];
  const weight=clamp(length(sub(p,anchor))/(a.flex==='cape'?500:a.flex==='plume'?210:220),0,1);
  const amount=rad(intensity)*Math.sin(pose.phase*TAU+weight*1.7)*weight*weight*(pose.clip==='run'?1.7:1);
  p=add(anchor,rot(sub(p,anchor),amount));
 }
 let world=add(b.origin,rot(p,b.angle));
 if(pose.clip==='down'&&a.flex){
  const settle=smooth((pose.phase-.4)/.6);
  if(a.flex==='cape'){const hinge=add(b.origin,rot([260,-55],b.angle));world=[world[0],hinge[1]+(world[1]-hinge[1])*(1-.62*settle)];}
  if(a.flex==='tassel'&&pose.released)world=[world[0],Math.min(999,world[1])];
 }
 return world;
}
/** Use measured alpha outlines for contact correction on the actual asset, not the
 * corners of transparent rectangles. The released weapon is grounded separately. */
export function groundOfficerPose(pack:AttachmentPack,pose:OfficerPose):OfficerPose{
 const p:OfficerPose={...pose,bones:Object.fromEntries(Object.entries(pose.bones).map(([k,b])=>[k,{origin:[...b.origin] as Point,angle:b.angle}])) as Record<BoneName,Bone>,joints:{...pose.joints}};
 if(p.clip!=='down'){
  // The authored boots differ slightly across characters. Respect their
  // actual alpha outline rather than allowing a planted foot below the floor.
  let bottom=-Infinity;for(const a of pack.attachments){if(a.bone!=='nearFoot'&&a.bone!=='farFoot')continue;
   for(const [x,y] of a.outline??[])bottom=Math.max(bottom,attachmentPoint(a,p,x,y)[1]);
  }
  const dy=Math.min(0,1000-bottom);
  if(Number.isFinite(dy)&&dy<0){for(const b of Object.values(p.bones))b.origin=add(b.origin,[0,dy]);for(const [k,q] of Object.entries(p.joints))p.joints[k]=add(q,[0,dy]);}
  return p;
 }
 const weapon=new Set<BoneName>(['weapon','tassel']);
 const lowest=(group:boolean)=>{
  let bottom=-Infinity;
  for(const a of pack.attachments){if((p.released&&weapon.has(a.bone))!==group)continue;
   const points=a.outline??[[0,0],[a.size[0],0],[0,a.size[1]],[a.size[0],a.size[1]]];
   for(const [x,y] of points)bottom=Math.max(bottom,attachmentPoint(a,p,x,y)[1]);
  }return bottom;
 };
 const bodyBottom=lowest(false),settle=smooth((p.phase-.5)/.5),bodyDy=Math.min(0,1000-bodyBottom)+Math.max(0,1000-bodyBottom)*settle;
 if(Number.isFinite(bodyDy)){for(const [k,b] of Object.entries(p.bones))if(!p.released||!weapon.has(k as BoneName))b.origin=add(b.origin,[0,bodyDy]);for(const [k,q] of Object.entries(p.joints))p.joints[k]=add(q,[0,bodyDy]);}
 if(p.released){const w=lowest(true),dy=Math.min(0,1000-w)+Math.max(0,1000-w)*settle;if(Number.isFinite(dy))for(const k of weapon)p.bones[k].origin=add(p.bones[k].origin,[0,dy]);}
 return p;
}
export function officerContactBottom(pack:AttachmentPack,p:OfficerPose){
 return Math.max(...pack.attachments.flatMap(a=>(a.outline??[[0,0],[a.size[0],0],[0,a.size[1]],[a.size[0],a.size[1]]]).map(([x,y])=>attachmentPoint(a,p,x,y)[1])));
}
/** Mesh coordinates are dynamically solved from attachments, with local UVs.
 * Rigid armour/weapon remain rigid; fabric uses subdivided continuous bends. */
export function officerGeometry(pack:AttachmentPack,pose:OfficerPose,lod=1):RigTriangles[]{
 const result:RigTriangles[]=[];
 const attachments=[...pack.attachments].sort((a,b)=>a.order-b.order);
 // Near/far legs are separate layers. Preserve their identity and anatomically consistent depth.
 for(const a of attachments){
  const [w,h]=a.size,nx=a.flex?Math.max(2,Math.ceil(w/(lod===1?64:120))):1,ny=a.flex?Math.max(2,Math.ceil(h/(lod===1?64:120))):1,vertices:number[]=[],indices:number[]=[];
  for(let y=0;y<=ny;y++)for(let x=0;x<=nx;x++){const u=x/nx,v=y/ny,world=attachmentPoint(a,pose,u*w,v*h);vertices.push(world[0],world[1],u,v);}
  for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){const k=y*(nx+1)+x;indices.push(k,k+1,k+nx+1,k+1,k+nx+2,k+nx+1);}
  result.push({file:a.file,vertices,indices});
 }
 return result;
}

/** Blend solved control targets, then re-solve limbs. No texture/frame blending
 * and no interpolation of bone lengths. Released weapon/death poses are handled
 * by their own clip, not by a held-weapon transition. */
export function blendOfficerPose(a:OfficerPose,b:OfficerPose,t:number):OfficerPose{
 if(t<=0)return a;if(t>=1||a.released||b.released)return b;
 const u=smooth(t),lerp=(x:number,y:number)=>x+(y-x)*u,vec=(x:Point,y:Point):Point=>[lerp(x[0],y[0]),lerp(x[1],y[1])];
 const arc=(x:number,y:number)=>x+Math.atan2(Math.sin(y-x),Math.cos(y-x))*u;
 const bones={} as Record<BoneName,Bone>,joints:Record<string,Point>={};
 const set=(k:BoneName,origin:Point,angle:number)=>{bones[k]={origin,angle};};
 const pelvis=vec(a.joints.pelvis,b.joints.pelvis),ta=arc(a.bones.torso.angle,b.bones.torso.angle);
 const neck=add(pelvis,rot([OFFICER_RIG_DIMENSIONS.torso,0],ta));
 const ha=arc(a.bones.head.angle,b.bones.head.angle);
 joints.pelvis=pelvis;joints.neck=neck;joints.head=add(neck,rot([OFFICER_RIG_DIMENSIONS.head,0],ha));
 set('torso',pelvis,ta);set('head',neck,ha);set('plume',neck,ha);
 set('pelvis',pelvis,arc(a.bones.pelvis.angle,b.bones.pelvis.angle));
 const capeAnchor:Point=[260,-55],ca=arc(a.bones.cape.angle,b.bones.cape.angle);
 set('cape',sub(add(pelvis,rot(capeAnchor,ta)),rot(capeAnchor,ca)),ca);
 const footErrors:number[]=[],gripErrors:number[]=[];
 for(const s of sideNames){
  const hip=add(pelvis,vec(sub(a.joints[s+'Hip'],a.joints.pelvis),sub(b.joints[s+'Hip'],b.joints.pelvis)));
  const target=vec(a.joints[s+'Ankle'],b.joints[s+'Ankle']),ik=solveOfficerIK(hip,target,...legLengths,-1);
  joints[s+'Hip']=hip;joints[s+'Knee']=ik.joint;joints[s+'Ankle']=ik.end;
  set((s+'Thigh') as BoneName,hip,angle(sub(ik.joint,hip)));set((s+'Shin') as BoneName,ik.joint,angle(sub(ik.end,ik.joint)));
  set((s+'Foot') as BoneName,ik.end,arc(a.bones[(s+'Foot') as BoneName].angle,b.bones[(s+'Foot') as BoneName].angle));footErrors.push(ik.error);
 }
 set('skirtNear',pelvis,arc(a.bones.skirtNear.angle,b.bones.skirtNear.angle));
 set('skirtFar',pelvis,arc(a.bones.skirtFar.angle,b.bones.skirtFar.angle));
 const shoulders=sideNames.map(s=>add(neck,vec(sub(a.joints[s+'Shoulder'],a.joints.neck),sub(b.joints[s+'Shoulder'],b.joints.neck))));
 const style=b.weaponStyle??'spear',theta=arc(a.bones.weapon.angle,b.bones.weapon.angle),desired=vec(a.bones.weapon.origin,b.bones.weapon.origin),held=style==='fist'?{center:pelvis,offsets:[[0,0],[0,0]] as Point[]}:singleHanded(style)?singleWeapon(desired,theta,shoulders[0]):projectedWeapon(desired,theta,shoulders,gripHalf(style));
 set('weapon',held.center,theta);
 for(let i=0;i<2;i++){
  const s=sideNames[i],sh=shoulders[i],target=style==='fist'?vec(a.joints[s+'Wrist'],b.joints[s+'Wrist']):singleHanded(style)&&i===1?vec(a.joints.farWrist,b.joints.farWrist):add(held.center,held.offsets[i]),ik=solveOfficerIK(sh,target,...armLengths,1);
  const handAngle=style==='fist'?arc(a.bones[(s+'Hand') as BoneName].angle,b.bones[(s+'Hand') as BoneName].angle):singleHanded(style)&&i===1?angle(sub(ik.end,ik.joint)):theta,grip=add(ik.end,rot([15,0],handAngle));
  joints[s+'Shoulder']=sh;joints[s+'Elbow']=ik.joint;joints[s+'Wrist']=ik.end;joints[s+'Grip']=grip;
  set((s+'Upper') as BoneName,sh,angle(sub(ik.joint,sh)));set((s+'Fore') as BoneName,ik.joint,angle(sub(ik.end,ik.joint)));
  set((s+'Pad') as BoneName,sh,arc(a.bones[(s+'Pad') as BoneName].angle,b.bones[(s+'Pad') as BoneName].angle));set((s+'Hand') as BoneName,grip,handAngle);
  gripErrors.push(style==='fist'||singleHanded(style)&&i===1?0:length(sub(grip,singleHanded(style)?held.center:add(held.center,rot([i===0?-gripHalf(style):gripHalf(style),0],theta)))));
 }
 set('tassel',add(held.center,rot(tasselAnchor(style),theta)),arc(a.bones.tassel.angle,b.bones.tassel.angle));
 return {bones,joints,gripError:[gripErrors[0],gripErrors[1]],footError:[footErrors[0],footErrors[1]],clip:b.clip,phase:b.clip==='down'?b.phase:lerp(a.phase,b.phase),released:false,weaponStyle:style};
}
