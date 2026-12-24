// v15 original-created skeletal pose solvers, adapted to renderer-neutral triangle emission.
// No pre-rendered frames, no DOM controls, no executable content loaded from asset data.
export function createRigCore(R, dimensions){
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)), smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x)},rad=x=>x*Math.PI/180;
const add=(a,b)=>[a[0]+b[0],a[1]+b[1]],sub=(a,b)=>[a[0]-b[0],a[1]-b[1]],mul=(a,s)=>[a[0]*s,a[1]*s],rot=(p,a)=>[p[0]*Math.cos(a)-p[1]*Math.sin(a),p[0]*Math.sin(a)+p[1]*Math.cos(a)],len=p=>Math.hypot(...p),ang=p=>Math.atan2(p[1],p[0]),cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
const O=R.origin,J=R.joints,shoe=R.shoe,sides=['rear','front'];
const imgs=Object.fromEntries(Object.entries(dimensions).map(([file,d])=>[file,{file,width:d[0],height:d[1]}]));
let emitted=[],detail=1;
const trans=(from,to,a)=>({from,to,a});const map=(T,p)=>add(T.to,rot(sub(p,T.from),T.a));
function ik(a,b,c,target,sgn=null){let l1=len(sub(b,a)),l2=len(sub(c,b)),d0=len(target),d=clamp(d0,Math.abs(l1-l2)+.05,l1+l2-.05),u=mul(target,1/Math.max(d0,1e-8)),n=[-u[1],u[0]],sign=sgn??(cross(sub(c,a),sub(b,a))>0?1:-1);let k=(l1*l1+d*d-l2*l2)/(2*d);return {elbow:add(mul(u,k),mul(n,sign*Math.sqrt(Math.max(0,l1*l1-k*k)))),end:mul(u,d),err:d0-d};}
const flexPoint=(q,flex)=>{let weight=smooth((q[0]-shoe.toe[0]+30)/62);return add(mul(q,1-weight),mul(add(shoe.toe,rot(sub(q,shoe.toe),flex)),weight))};
const WALK={stride:880,stance:0.59,front:257,heelPitch:16,toePitch:42,swingLift:116};
const RUN={stride:1160,stance:0.37,front:235,heelPitch:7,toePitch:50,swingLift:205};
let gaitMode='run', blend=1;
function gait(){let g={};for(const k of Object.keys(WALK))g[k]=WALK[k]+(RUN[k]-WALK[k])*blend;return g;}
function footShape(phase){const {stance,front,heelPitch,toePitch,swingLift}=gait(),D=gait().stride;let p=((phase%1)+1)%1;
 let x=front-D*p,pitch=0,flex=0,lift=0,contact='flat',pivot=shoe.ball;
 if(p<stance){const u=p/stance;
   const heelEnd=.18-.04*blend,toeStart=.70-.12*blend; if(u<heelEnd){pitch=rad(-heelPitch)*(1-smooth(u/heelEnd));pivot=shoe.heel;contact='heel'}
   else if(u>toeStart){let v=smooth((u-toeStart)/(1-toeStart));pitch=rad(toePitch)*v;flex=-pitch*(.98-.14*blend);pivot=shoe.ball;contact='toe'}
 }else{let u=(p-stance)/(1-stance); // accelerate recovery, then prepare next landing
   let e=smooth(u);x+=D*e;
   // Higher and earlier knee recovery; flight has no imposed foot-to-ground snap.
   lift=swingLift*Math.pow(Math.sin(Math.PI*u),1.05+.05*blend)*(1+.18*blend*Math.sin(2*Math.PI*u));
   pitch=rad(toePitch*(1-smooth(u/(.55-.07*blend)))-heelPitch*smooth((u-(.48+.16*blend))/(.52-.16*blend)));
   flex=-rad(toePitch)*(.98-.14*blend)*(1-smooth(u/(.36+.04*blend)));
   pivot=add(mul(shoe.ball,1-smooth(u)),mul(shoe.heel,smooth(u)));contact='swing';
 }
 const offset=sub(pivot,rot(flexPoint(pivot,flex),pitch));let bottom=-Infinity;for(let q of shoe.sole)bottom=Math.max(bottom,rot(flexPoint(q,flex),pitch)[1]);
 return {x:x+offset[0],y:-bottom-lift,pitch,flex,lift,contact,phase:p,pivot,baseX:x};}

const quint=x=>{x=clamp(x,0,1);return x*x*x*(x*(x*6-15)+10)};
// A dedicated thrust pose track. Every output is a continuously solved bone pose.
let AKEY=R.hit.keys,clipForPlant="hit";
// Shape-preserving monotone Hermite interpolation: continuous velocities rather than stopping at each key.
function slope(i,j){if(i===0||i===AKEY.length-1)return 0;const a=AKEY[i-1],b=AKEY[i],c=AKEY[i+1],h0=b[0]-a[0],h1=c[0]-b[0],d0=(b[j]-a[j])/h0,d1=(c[j]-b[j])/h1;if(d0*d1<=0)return 0;const w1=2*h1+h0,w2=h1+2*h0;return (w1+w2)/(w1/d0+w2/d1)}
function track(t){t=clamp(t,0,1);let i=0;while(i<AKEY.length-2&&t>AKEY[i+1][0])i++;const a=AKEY[i],b=AKEY[i+1],h=b[0]-a[0],f=(t-a[0])/h,f2=f*f,f3=f2*f;return a.map((v,j)=>j===0?t:(2*f3-3*f2+1)*v+(f3-2*f2+f)*h*slope(i,j)+(-2*f3+3*f2)*b[j]+(f3-f2)*h*slope(i+1,j))}
function pinnedFoot(x,pitch,lift,side){pitch=rad(pitch);const flex=pitch>0?-pitch*.88:0;const pivot=pitch>0?shoe.ball:pitch<0?shoe.heel:shoe.ball;const offset=sub(pivot,rot(flexPoint(pivot,flex),pitch));let bottom=-Infinity;for(const q of shoe.sole)bottom=Math.max(bottom,rot(flexPoint(q,flex),pitch)[1]);return {x:x+offset[0],y:R.floor-O[1]-(side==='rear'?5:0)-bottom-lift,pitch,flex,lift,contact:lift>1?'swing':pitch>0.01?'toe':pitch<-.01?'heel':'flat',pivot};}
const sourceMid=mul(add(J.nearGrip,J.farGrip),.5),sourceDir=mul(sub(J.farGrip,J.nearGrip),1/len(sub(J.farGrip,J.nearGrip))),sourceAngle=ang(sourceDir),attackGrips={near:sub(sourceMid,mul(sourceDir,R.attack.gripSeparation/2)),far:add(sourceMid,mul(sourceDir,R.attack.gripSeparation/2))};
function plantedPose(t,edit={},rest=false){const k=track(t),T={},B={},feet={},A=J.pelvis;let [,px,drop,pa,wa,ca,ha,rx,fx,lift,rpitch,fpitch,weaponAngle,forward,down]=k;
 const pelvis=rad(pa+(edit.pelvis||0)),waist=rad(wa+(edit.waist||0)),chest=rad(ca+(edit.chest||0)),head=rad(ha+(edit.head||0));let P=[px,A[1]];
 feet.rear=pinnedFoot(rx,rpitch,0,'rear');feet.front=pinnedFoot(fx,fpitch,lift,'front');
 // Preserve both measured leg lengths; use a near-straight rear leg on impact, with planted forefoot.
 const lim=sides.map(s=>{const [h,k,a]=J[s],d=rot(sub(h,A),pelvis),f=feet[s],L=(len(sub(k,h))+len(sub(a,k)))*.995,dx=f.x-P[0]-d[0];return f.y-Math.sqrt(Math.max(0,L*L-dx*dx))-d[1]});
 P[1]=Math.max(...lim)+drop;
 const Tp=trans(A,P,pelvis),wp=map(Tp,J.waist),Tw=trans(J.waist,wp,waist),cp=map(Tw,J.chest),Tc=trans(J.chest,cp,chest),neck=map(Tc,J.neck),Th=trans(J.neck,neck,head);Object.assign(T,{pelvis:Tp,waist:Tw,chest:Tc,head:Th});Object.assign(B,{pelvis:P,waist:wp,chest:cp,neck,head:map(Th,J.head)});
 for(const s of sides){const [h,kn,a]=J[s],hp=map(Tp,h),f=feet[s],target=[f.x,f.y],sol=ik(h,kn,a,sub(target,hp),-1),knee=add(hp,sol.elbow),ank=add(hp,sol.end);T[s+'Thigh']=trans(h,hp,ang(sub(knee,hp))-ang(sub(kn,h))+rad(edit[s+'Thigh']||0));T[s+'Shin']=trans(kn,knee,ang(sub(ank,knee))-ang(sub(a,kn))+rad(edit[s+'Shin']||0));B[s]=[hp,knee,ank];f.ankle=ank;f.error=sol.err;f.pitch+=rad(edit[s+'Foot']||0);f.flex+=rad(edit[s+'Toe']||0);}
 // Attack attachment: one rigid spear, fixed (different from march) two-handed grip spacing.
 const theta=rad(weaponAngle+(edit.spear||0))-sourceAngle;
 const shoulders={},offsets={},reach={};
 // Shoulder girdle is not a single rigid beam attached to the chest. The shoulder blade and
 // clavicle move independently; damp projected shoulder roll while preserving the torso's lean.
 const midSh=mul(add(J.nearShoulder,J.farShoulder),.5),midNow=map(Tc,midSh);
 const thrust=clipForPlant==='attack'?smooth((t-.24)/.24)*(1-smooth((t-.59)/.25)):0;
 for(const side of ['near','far']){const sh=J[side+'Shoulder'],el=J[side+'Elbow'],wr=J[side+'Wrist'];const shoulder=add(midNow,rot(sub(sh,midSh),chest*(1-.66*thrust)));shoulder[0]+=(side==='near'?-12:10)*thrust;shoulder[1]+=(side==='near'?8:-3)*thrust;shoulders[side]=shoulder;offsets[side]=add(rot(sub(attackGrips[side],sourceMid),theta),rot(R.attack.handWristOffsets[side],theta));reach[side]=(len(sub(el,sh))+len(sub(wr,el)))*.985;}
 const desired=sub(add(shoulders.far,[forward,down]),offsets.far);
 solveHeldArms(T,B,shoulders,theta,desired,chest,thrust,edit,true);
 T.skirtNear=trans(A,P,pelvis+.22*T.rearThigh.a);T.skirtFar=trans(A,P,pelvis+.24*T.frontThigh.a);T.clothFront=trans(A,P,pelvis+.10*T.rearThigh.a+rad(9*Math.sin(Math.PI*t)*Math.sin(2*Math.PI*t)));T.clothBack=trans(A,P,pelvis+rad(11*Math.sin(Math.PI*t)*Math.sin(2*Math.PI*t)));return {T,B,feet,rest:false};}


function solveHeldArms(T,B,shoulders,theta,desired,chest,thrust=0,edit={},optimize=true){
 const offsets={},reach={};for(const side of ['near','far']){offsets[side]=add(rot(sub(attackGrips[side],sourceMid),theta),rot(R.attack.handWristOffsets[side],theta));reach[side]=(len(sub(J[side+'Elbow'],J[side+'Shoulder']))+len(sub(J[side+'Wrist'],J[side+'Elbow'])))*.985;}
 const arms=['near','far'];
 function project(v){let q=[...v];for(let i=0;i<20;i++)for(const side of arms){const base=sub(shoulders[side],offsets[side]),d=len(sub(q,base));if(d>reach[side])q=add(base,mul(sub(q,base),reach[side]/d));}return q;}
 function cost(q){let loss=.0015*len(sub(q,desired))**2;for(const side of arms){const sh=J[side+'Shoulder'],el=J[side+'Elbow'],wr=J[side+'Wrist'],target=sub(add(q,offsets[side]),shoulders[side]),sol=ik(sh,el,wr,target,1),hand=mul(rot(R.attack.handWristOffsets[side],theta),-1),fore=sub(sol.end,sol.elbow);let bend=Math.abs(Math.atan2(cross(fore,hand),fore[0]*hand[0]+fore[1]*hand[1]))*180/Math.PI;let armAngle=Math.acos(clamp((len(sub(el,sh))**2+len(sub(wr,el))**2-len(sol.end)**2)/(2*len(sub(el,sh))*len(sub(wr,el))),-1,1))*180/Math.PI;
 loss+=.025*Math.max(0,bend-25)**2+.08*Math.max(0,bend-42)**2+.035*Math.max(0,48-armAngle)**2;
 if(side==='far')loss+=thrust*.004*Math.max(0,145-armAngle)**2;
 }return loss;}
 let center=project(desired),best=cost(center);
 // A bounded two-dimensional constrained search selects a common rigid weapon translation.
 // Continuous inputs, identical grip anchors, and a distance regularizer avoid hand drift.
 if(optimize)for(const step of [70,35,17,8,4,2]){for(let pass=0;pass<3;pass++){let win=center,winCost=best;for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]]){const q=project(add(center,[dx*step,dy*step])),c=cost(q);if(c<winCost-1e-8){win=q;winCost=c}}if(win===center)break;center=win;best=winCost;}}

 T.spear=trans(sourceMid,center,theta);B.weapon=[map(T.spear,[213,591]),map(T.spear,[1497,225])];
 for(const side of ['near','far']){const sh=J[side+'Shoulder'],el=J[side+'Elbow'],wr=J[side+'Wrist'],shoulder=shoulders[side],grip=map(T.spear,attackGrips[side]),wrist=add(grip,rot(R.attack.handWristOffsets[side],theta)),sol=ik(sh,el,wr,sub(wrist,shoulder),1),elbow=add(shoulder,sol.elbow),aw=add(shoulder,sol.end),ua=ang(sub(elbow,shoulder))-ang(sub(el,sh)),fa=ang(sub(aw,elbow))-ang(sub(wr,el));T[side+'Upper']=trans(sh,shoulder,ua);T[side+'Fore']=trans(el,elbow,fa);T[side+'Hand']=trans(J[side+'Grip'],grip,theta);T[side+'Pad']=trans(sh,shoulder,ua*.42+chest*.58+rad(edit[side+'Pad']||0));B[side]=[shoulder,elbow,aw,grip];B[side+'GripError']=len(sub(wrist,aw));}

 return {T,B};}

function gaitPose(t,edit={},rest=false){let S=Math.sin(2*Math.PI*t),C2=Math.cos(4*Math.PI*t),ph=t%1;const T={},B={},feet={};const A=J.pelvis;
 const q=ph%0.5,runLean=blend;
 const pelvis=rad((5-.2*runLean)*S+5*runLean)+rad(edit.pelvis||0),waist=rad(-3.4*S-2+11*runLean)+rad(edit.waist||0),chest=rad(-4.4*S-3+1.8*Math.sin(4*Math.PI*t)+13*runLean)+rad(edit.chest||0);let P=[A[0]+8*S+20+17*runLean,A[1]];
 for(const side of sides){let f=footShape(ph+(side==='rear'?.5:0));f.x+=A[0]+(side==='rear'?-30:4);f.y+=R.floor-O[1]-(side==='rear'?5:0);feet[side]=f}
 // Reach constraints preserve measured limb lengths. Raise pelvis as stance leg passes under the body.
 let limits=[];for(const s of sides){let [h,k,a]=J[s],o=rot(sub(h,A),pelvis),f=feet[s],L=(len(sub(k,h))+len(sub(a,k)))*.997,dx=f.x-P[0]-o[0];limits.push(f.y-Math.sqrt(Math.max(0,L*L-dx*dx))-o[1])}
 const lower=Math.max(...limits);const envelope=lower+1.6*Math.log(limits.reduce((sum,v)=>sum+Math.exp((v-lower)/1.6),0))+0.65;
 // A continuous stance compression / airborne rise profile, rather than the walk reach envelope alone.
 const g=gait(),u=q<g.stance?q/g.stance:clamp((q-g.stance)/Math.max(.001,.5-g.stance),0,1);
 const baseY=R.floor-O[1]-77-396;
 const desired=baseY+(q<g.stance?26*Math.sin(Math.PI*u)-13*u:-13*(1-u)-32*Math.sin(Math.PI*u));
 P[1]=envelope+(Math.max(envelope,desired)-envelope)*runLean; // smooth reach envelope; no extra squat.
 if(rest){P=A.slice()}
 const Tp=trans(A,P,rest?0:pelvis),wa=map(Tp,J.waist),Tw=trans(J.waist,wa,rest?0:waist),ch=map(Tw,J.chest),Tc=trans(J.chest,ch,rest?0:chest),neck=map(Tc,J.neck),Th=trans(J.neck,neck,rest?0:rad(.7*S+5*runLean)+rad(edit.head||0));
 Object.assign(T,{pelvis:Tp,waist:Tw,chest:Tc,head:Th});Object.assign(B,{pelvis:P,waist:wa,chest:ch,neck,head:map(Th,J.head)});
 for(const s of sides){let [h,k,a]=J[s],hp=map(Tp,h),f=feet[s],target=[f.x,f.y];let sol=ik(h,k,a,sub(target,hp),-1),kn=add(hp,sol.elbow),an=add(hp,sol.end);if(rest){hp=h.slice();kn=k.slice();an=a.slice()}
  const da=ang(sub(kn,hp))-ang(sub(k,h)),db=ang(sub(an,kn))-ang(sub(a,k));
  T[s+'Thigh']=trans(h,hp,da+rad(edit[s+'Thigh']||0));T[s+'Shin']=trans(k,kn,db+rad(edit[s+'Shin']||0));
  B[s]=[hp,kn,an]; f.ankle=an;f.error=sol.err;f.pitch+=rad(edit[s+'Foot']||0);f.flex+=rad(edit[s+'Toe']||0); }
 
 const mid=sourceMid,spearAngle=rest?0:chest*(.66-.30*runLean)+rad(2.1*Math.sin(2*Math.PI*(t-.15))+5*runLean)+rad(edit.spear||0);let spearCenter=map(Tc,mid);
 if(!rest){spearCenter[0]+=12*Math.sin(2*Math.PI*(t-.12))+14*runLean;spearCenter[1]+=6*Math.sin(4*Math.PI*t)+8*runLean}
 const shoulders={};for(const side of ['near','far']){let shoulder=map(Tc,J[side+'Shoulder']);shoulder[0]+=(side==='near'?1:-1)*14*S;shoulder[1]+=(side==='near'?1:-1)*5*S;shoulders[side]=shoulder;}
 solveHeldArms(T,B,shoulders,spearAngle,spearCenter,chest,0,edit,true);
 // independently articulated skirt plates with restrained follow-through; hanging fabric has weighted distal flex.
 T.skirtNear=trans(A,P,rest?0:pelvis+.16*T.rearThigh.a+rad(1.8*Math.sin(2*Math.PI*(t-.1))));
 T.skirtFar=trans(A,P,rest?0:pelvis+.17*T.frontThigh.a+rad(1.6*Math.sin(2*Math.PI*(t+.34))));
 T.clothFront=trans(A,P,rest?0:pelvis+.10*T.rearThigh.a+rad((4.5+3*runLean)*Math.sin(2*Math.PI*(t-.15))+7*runLean));
 T.clothBack=trans(A,P,rest?0:pelvis+rad((4.2+3*runLean)*Math.sin(2*Math.PI*(t-.20))+9*runLean));
 return {T,B,feet,rest};}

const dirs=(a,b)=>ang(sub(b,a))*180/Math.PI;
const interpAngle=(a,b,u)=>a+(((b-a+540)%360)-180)*u;
const vdir=(a,l)=>[Math.cos(rad(a))*l,Math.sin(rad(a))*l];
let releasePose=null;
function released(){if(!releasePose){AKEY=R.hit.keys;clipForPlant="hit";releasePose=plantedPose(R.down.recoilAt,{},false);}return releasePose;}
function startFall(){const q=released(),b=q.B,t=q.T;return [R.down.releaseAt,t.pelvis.a*180/Math.PI,t.waist.a*180/Math.PI,t.chest.a*180/Math.PI,t.head.a*180/Math.PI,dirs(b.rear[0],b.rear[1]),dirs(b.rear[1],b.rear[2]),dirs(b.front[0],b.front[1]),dirs(b.front[1],b.front[2]),dirs(b.near[0],b.near[1]),dirs(b.near[1],b.near[2]),dirs(b.far[0],b.far[1]),dirs(b.far[1],b.far[2]),q.feet.rear.pitch*180/Math.PI,q.feet.front.pitch*180/Math.PI,b.pelvis[0],b.pelvis[1]];}
function sampleFall(t){const save=AKEY;AKEY=[startFall(),...R.down.keys];let q=track(t);AKEY=save;return q;}
function shiftBody(p,dx,dy){const d=[dx,dy];for(let [k,T] of Object.entries(p.T))if(k!=='spear')T.to=add(T.to,d);for(let [k,v] of Object.entries(p.B)){if(k==='weapon'||!Array.isArray(v))continue;p.B[k]=Array.isArray(v[0])?v.map(z=>add(z,d)):add(v,d)}for(let s of sides)p.feet[s].ankle=add(p.feet[s].ankle,d);}
function lowestBody(p){let m=-1e9;for(const part of R.parts){if(part.name==='spear'||part.name==='spearTassel'||part.name==='clothBack'||part.name==='clothFront')continue;const T=p.T[part.driver];if(!T)continue;for(const q of part.outline){let a=map(T,q);if(part.name==='waist'){let w=smooth((q[1]-422)/100);a=add(mul(a,1-w),mul(map(p.T.pelvis,q),w));}m=Math.max(m,a[1]);}}for(const s of sides){const f=p.feet[s];for(const q of shoe.sole)m=Math.max(m,add(f.ankle,rot(flexPoint(q,f.flex),f.pitch))[1]);}return m;}
function fallenPose(t,edit={}){if(t<=R.down.releaseAt){const q=plantedPose(t/R.down.releaseAt*R.down.recoilAt,edit,false);q.released=false;return q;}
 const start=released(),K=sampleFall(t);let [,pa,wa,ca,ha,rt,rs,ft,fs,nu,nf,fu,ff,rp,fp,px,py]=K;
 const A=J.pelvis, P=[0,0],T={},B={},feet={};const a=rad(pa+(edit.pelvis||0)),w=rad(wa+(edit.waist||0)),c=rad(ca+(edit.chest||0)),h=rad(ha+(edit.head||0));
 const Tp=trans(A,P,a),wp=map(Tp,J.waist),Tw=trans(J.waist,wp,w),cp=map(Tw,J.chest),Tc=trans(J.chest,cp,c),neck=map(Tc,J.neck),Th=trans(J.neck,neck,h);Object.assign(T,{pelvis:Tp,waist:Tw,chest:Tc,head:Th});Object.assign(B,{pelvis:P,waist:wp,chest:cp,neck,head:map(Th,J.head)});
 for(const s of sides){const [hj,kj,aj]=J[s],th=s==='rear'?rt:ft,sh=s==='rear'?rs:fs,pitch=rad((s==='rear'?rp:fp)+(edit[s+'Foot']||0)),hp=map(Tp,hj),kn=add(hp,vdir(th,len(sub(kj,hj)))),ank=add(kn,vdir(sh,len(sub(aj,kj))));T[s+'Thigh']=trans(hj,hp,rad(th)-ang(sub(kj,hj))+rad(edit[s+'Thigh']||0));T[s+'Shin']=trans(kj,kn,rad(sh)-ang(sub(aj,kj))+rad(edit[s+'Shin']||0));B[s]=[hp,kn,ank];feet[s]={ankle:ank,pitch,flex:rad(edit[s+'Toe']||0),error:0,contact:'fall',lift:0};}
 const relax=smooth((t-R.down.releaseAt)/.2);const mid=mul(add(J.nearShoulder,J.farShoulder),.5),midNow=map(Tc,mid);
 for(const side of ['near','far']){const sh=J[side+'Shoulder'],el=J[side+'Elbow'],wr=J[side+'Wrist'],gr=J[side+'Grip'];let u=side==='near'?nu:fu,f=side==='near'?nf:ff;const initShoulderOffset=sub(start.B[side][0],start.B.chest),initialLocal=rot(initShoulderOffset,-start.T.chest.a);const local=sub(sh,J.chest);const shoulder=add(cp,rot(add(mul(initialLocal,1-relax),mul(local,relax)),c)),elbow=add(shoulder,vdir(u,len(sub(el,sh)))),wrist=add(elbow,vdir(f,len(sub(wr,el))));const ua=rad(u)-ang(sub(el,sh)),fa=rad(f)-ang(sub(wr,el));let handOffset=R.attack.handWristOffsets[side];const natural=rad(f)-ang(mul(handOffset,-1)),angle=rad(interpAngle(start.T[side+'Hand'].a*180/Math.PI,natural*180/Math.PI,relax));const grip=sub(wrist,rot(handOffset,angle));T[side+'Upper']=trans(sh,shoulder,ua);T[side+'Fore']=trans(el,elbow,fa);T[side+'Hand']=trans(gr,grip,angle);T[side+'Pad']=trans(sh,shoulder,.42*ua+.58*c+rad(edit[side+'Pad']||0));B[side]=[shoulder,elbow,wrist,grip];}
 const settle=smooth((t-.48)/.32);T.skirtNear=trans(A,P,(a+.22*T.rearThigh.a)*(1-settle)+rad(-124)*settle);T.skirtFar=trans(A,P,(a+.24*T.frontThigh.a)*(1-settle)+rad(-42)*settle);T.clothFront=trans(A,P,a+.1*T.rearThigh.a+rad(12*Math.sin(Math.PI*relax)-22*settle));T.clothBack=trans(A,P,a-rad(9*Math.sin(Math.PI*relax)+90*settle));
 const p={T,B,feet,rest:false,released:true};
 // During the loss of balance, keep the rear sole's contact fixed. After the hip lands,
 // blend to a grounded body silhouette rather than clipping through the floor.
 const ground=R.floor-O[1],rfoot=feet.rear,soleMax=Math.max(...shoe.sole.map(q=>rot(q,rfoot.pitch)[1]));let anchorX=start.feet.rear.ankle[0]-rfoot.ankle[0],anchorY=ground-5-soleMax-rfoot.ankle[1];
 const blend=smooth((t-.45)/.24),targetX=anchorX*(1-blend)+px*blend,targetY=anchorY*(1-blend)+py*blend;shiftBody(p,targetX,targetY);
 // Preserve exact release pose's root/foot position in the first infinitesimal step.
 const bottom=lowestBody(p),grounded=smooth((t-.59)/.17);const corr=Math.min(0,ground-bottom)+Math.max(0,ground-bottom)*grounded;shiftBody(p,0,corr);
 // The weapon remains rigid but is no longer constrained to the hands after release.
 const q0=start.T.spear, releaseAngle=q0.a, landAngle=-sourceAngle;let wt=smooth((t-R.down.releaseAt)/.47),theta=rad(interpAngle(releaseAngle*180/Math.PI,landAngle*180/Math.PI,wt)) +rad(edit.spear||0);const dest=[800,ground-12];let center=add(mul(q0.to,1-wt),mul(dest,wt));T.spear=trans(sourceMid,center,theta);
 const spear=R.parts.find(z=>z.name==='spear');let tipBottom=Math.max(...spear.outline.map(z=>map(T.spear,z)[1]));const land=smooth((t-.57)/.19);if(tipBottom>ground-1)T.spear.to[1]-=tipBottom-(ground-1);else T.spear.to[1]+=(ground-1-tipBottom)*land;
 B.weapon=[map(T.spear,[213,591]),map(T.spear,[1497,225])];p.lowest=lowestBody(p);p.fallT=t;return p;}


function mesh(im,fn,step=22){step*=detail;const nx=Math.ceil(im.width/step),ny=Math.ceil(im.height/step),xs=Array.from({length:nx+1},(_,i)=>i*im.width/nx),ys=Array.from({length:ny+1},(_,i)=>i*im.height/ny),a=[],ix=[];for(let y of ys)for(let x of xs){let q=fn(x,y);a.push(q[0],q[1],x/im.width,y/im.height)}for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){let k=y*(nx+1)+x;ix.push(k,k+1,k+nx+1,k+1,k+nx+2,k+nx+1)}emitted.push({file:im.file,vertices:a,indices:ix})}
function part(p,T){let im=imgs[p.file];if(!im)return;mesh(im,(x,y)=>add(O,map(T,add(p.origin,[x,y]))),Math.max(im.width,im.height))}
function drawFoot(s,p){let f=p.feet[s],im=imgs[s==='rear'?shoe.farTexture:shoe.texture],a=add(f.ankle,O);mesh(im,(x,y)=>add(a,rot(flexPoint([x-shoe.ankle[0],y-shoe.ankle[1]],f.flex),f.pitch)),16)}
const order=['clothBack','rearFoot','rearShin','rearThigh','frontFoot','frontShin','frontThigh','farUpper','farFore','pelvis','skirtFar','skirtNear','waist','chest','head','farPad','nearUpper','nearFore','nearPad','clothFront','spear','spearTassel','farHand','nearHand'];const lookup=Object.fromEntries(R.parts.map(p=>[p.name,p]));

const moving=a=>a==='walk'||a==='run';const D=a=>R.clips[a];const lerp=(a,b,u)=>a+(b-a)*u,vec=(a,b,u)=>[lerp(a[0],b[0],u),lerp(a[1],b[1],u)],ar=(a,b,u)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*u;
function sampleClip(a,t,mix=a==='run'?1:0,edit={}){let p;if(moving(a)){blend=clamp(mix,0,1);p=gaitPose(t,edit,false);p.clothWave=rad(4.5*Math.sin(2*Math.PI*(t-.25)));}
 else if(a==='idle'){
  // Rebind the quiet idle to the common high resolution body/weapon rig. Preserve the combat-ready stance.
  const k=[...R.attack.keys[0]],wave=Math.sin(2*Math.PI*t),breath=(1-Math.cos(2*Math.PI*t))/2;
  k[2]+=2.4*breath;k[4]+=1.0*wave;k[5]+=1.2*breath;k[6]-=.5*wave;k[12]+=.7*wave;k[13]+=2*wave;k[14]+=2*breath;
  AKEY=[[0,...k.slice(1)],[1,...k.slice(1)]];clipForPlant='idle';p=plantedPose(0,edit);p.clothWave=rad(1.3*wave);
 }else{AKEY=a==='attack'?R.attack.keys:R.hit.keys;clipForPlant=a==='attack'?'attack':'hit';p=a==='down'?fallenPose(t,edit):plantedPose(t,edit);p.clothWave=rad(4.5*Math.sin(2*Math.PI*t)*Math.sin(Math.PI*t));}
 p.clip=a;p.phase=t;return p;
}
function mixPose(a,b,u,edit={}){if(u<=0)return a;if(u>=1)return b;const q=smooth(u),T={},B={},feet={},A=J.pelvis;
 const ap=a.T,bp=b.T,pa=ar(ap.pelvis.a,bp.pelvis.a,q),wa=ar(ap.waist.a,bp.waist.a,q),ca=ar(ap.chest.a,bp.chest.a,q),ha=ar(ap.head.a,bp.head.a,q);let P=vec(a.B.pelvis,b.B.pelvis,q);
 // Blend actual foot targets with a staggered lift rather than dragging both planted feet.
 const delta=sides.map(s=>Math.abs(a.feet[s].ankle[0]-b.feet[s].ankle[0]));const first=delta[0]>delta[1]?'rear':'front';
 for(const s of sides){const f=a.feet[s],g=b.feet[s];const step=smooth(clamp((u-(s===first?0:.24))/(s===first?.76:.76),0,1)),pitch=ar(f.pitch,g.pitch,step),flex=ar(f.flex,g.flex,step);let target=vec(f.ankle,g.ankle,step),bottom=Math.max(...shoe.sole.map(x=>rot(flexPoint(x,flex),pitch)[1]));let extra=Math.min(42,Math.abs(f.ankle[0]-g.ankle[0])*.18)*Math.sin(Math.PI*step);const floor=R.floor-O[1]-(s==='rear'?5:0);target[1]=Math.min(target[1],floor-bottom)-extra;feet[s]={ankle:target,pitch,flex,lift:Math.max(0,floor-bottom-target[1]),contact:extra>1?'swing':'blend',error:0};}
 // Maintain reach and preserve original measured leg lengths. Never scale a bone to reach.
 for(const s of sides){let [h,k,ank]=J[s],off=rot(sub(h,A),pa),max=(len(sub(k,h))+len(sub(ank,k)))*.997;let dx=feet[s].ankle[0]-P[0]-off[0];if(Math.abs(dx)>max-2)feet[s].ankle[0]=P[0]+off[0]+Math.sign(dx)*(max-2);dx=feet[s].ankle[0]-P[0]-off[0];let lim=feet[s].ankle[1]-off[1]-Math.sqrt(Math.max(0,max*max-dx*dx));P[1]=Math.max(P[1],lim);}
 const Tp=trans(A,P,pa),wp=map(Tp,J.waist),Tw=trans(J.waist,wp,wa),cp=map(Tw,J.chest),Tc=trans(J.chest,cp,ca),neck=map(Tc,J.neck),Th=trans(J.neck,neck,ha);Object.assign(T,{pelvis:Tp,waist:Tw,chest:Tc,head:Th});Object.assign(B,{pelvis:P,waist:wp,chest:cp,neck,head:map(Th,J.head)});
 for(const s of sides){const [h,k,ank]=J[s],hp=map(Tp,h),f=feet[s],sol=ik(h,k,ank,sub(f.ankle,hp),-1),kn=add(hp,sol.elbow),end=add(hp,sol.end);T[s+'Thigh']=trans(h,hp,ang(sub(kn,hp))-ang(sub(k,h)));T[s+'Shin']=trans(k,kn,ang(sub(end,kn))-ang(sub(ank,k)));B[s]=[hp,kn,end];f.ankle=end;f.error=sol.err;}
 // Interpolate shoulder positions and weapon transform, then re-solve both arms against shared grip anchors.
 const shoulders={};for(const s of ['near','far'])shoulders[s]=vec(a.B[s][0],b.B[s][0],q);
 solveHeldArms(T,B,shoulders,ar(ap.spear.a,bp.spear.a,q),vec(ap.spear.to,bp.spear.to,q),ca,0,edit,false);
 for(const k of ['skirtNear','skirtFar','clothFront','clothBack'])T[k]=trans(A,P,ar(ap[k].a,bp[k].a,q));
 return {T,B,feet,clip:b.clip,phase:b.phase,clothWave:lerp(a.clothWave||0,b.clothWave||0,q),transition:true};
}

function geometry(p,t,lod=1){
 emitted=[];detail=lod===2?2:1;
 const layers=p.released?['spearTassel','spear',...order.filter(x=>x!=='spear'&&x!=='spearTassel')]:order;for(const k of layers){if(k==='rearFoot'||k==='frontFoot'){drawFoot(k.replace('Foot',''),p);continue}const item=lookup[k];if(!item||!p.T[item.driver])continue;
 if(k==='waist'){const im=imgs[item.file];mesh(im,(x,y)=>{let q=add(item.origin,[x,y]),v=smooth((q[1]-422)/100),a=map(p.T.waist,q),b=map(p.T.pelvis,q);return add(O,add(mul(a,1-v),mul(b,v)))},24)}else if(k==='spearTassel'&&p.released){const im=imgs[item.file],T=p.T.spear,hinge=[1190,327],settle=smooth((t-.48)/.27);mesh(im,(x,y)=>{const q=add(item.origin,[x,y]),v=map(T,q),h=map(T,hinge);const dx=v[0]-h[0],dy=v[1]-h[1],a=[h[0]+dx-dy*.9*settle,h[1]+dy*(1-.90*settle)];if(a[1]>R.floor-O[1]-1)a[1]=R.floor-O[1]-1;return add(O,a)},12)}else if(k==='clothFront'||k==='clothBack'){let im=imgs[item.file],T=p.T[item.driver];mesh(im,(x,y)=>{let q=add(item.origin,[x,y]),w=smooth((q[1]-510)/230),d=(p.clothWave??rad(4.5*Math.sin(2*Math.PI*t)*Math.sin(Math.PI*t)))*w;let local=add(T.from,rot(sub(q,T.from),d));let world=map(T,local);if(p.released&&world[1]>R.floor-O[1]-1){const excess=world[1]-(R.floor-O[1]-1);world[0]-=excess*.35;world[1]=R.floor-O[1]-1;}return add(O,world)},28)}else part(item,p.T[item.driver]);}

 return emitted;
}
return {sampleClip,mixPose,geometry};
}
