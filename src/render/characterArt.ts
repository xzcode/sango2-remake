import {drawAsset,hasAsset} from './assetPack.ts';
import type {RenderEntity} from './contracts.ts';
import {troopArt,officerArt,poseFor,type Pose,type OfficerArt,type SkillArt,type WeaponArt} from './visualProfiles.ts';
import {entityColor} from './art.ts';
type Pt=readonly [number,number];
const ink='#242c28',steel='#cddbd6',wood='#99794c';
function path(c:CanvasRenderingContext2D,p:readonly Pt[],fill:string,stroke=ink,width=3){c.beginPath();for(const [i,[x,y]] of p.entries())i?c.lineTo(x,y):c.moveTo(x,y);c.closePath();c.fillStyle=fill;c.fill();if(width){c.lineWidth=width;c.strokeStyle=stroke;c.lineJoin='round';c.stroke()}}
function line(c:CanvasRenderingContext2D,p:readonly Pt[],stroke:string,width=3){c.beginPath();for(const [i,[x,y]] of p.entries())i?c.lineTo(x,y):c.moveTo(x,y);c.strokeStyle=stroke;c.lineWidth=width;c.lineCap='round';c.lineJoin='round';c.stroke()}
function oval(c:CanvasRenderingContext2D,x:number,y:number,rx:number,ry:number,color:string,stroke?:string,width=2){c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fillStyle=color;c.fill();if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke()}}
function rect(c:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,fill:string){c.fillStyle=fill;c.fillRect(x,y,w,h)}
function arc(c:CanvasRenderingContext2D,x:number,y:number,r:number,a:number,b:number,color:string,width=3){c.beginPath();c.arc(x,y,r,a,b);c.strokeStyle=color;c.lineWidth=width;c.lineCap='round';c.stroke()}
function armor(c:CanvasRenderingContext2D,kind:string,color:string,accent:string){
 path(c,[[89,100],[155,99],[174,154],[150,182],[106,182],[77,155]],color);
 if(kind==='heavy'||kind==='lamellar'){
  for(let row=0;row<5;row++)for(let col=0;col<5;col++){
   const x=94+col*14,y=110+row*11;rect(c,x,y,12,9,row%2===0?'#9a9e87':'#838b77');line(c,[[x+2,y+1],[x+10,y+1]],accent,1.5);
  }
  path(c,[[79,103],[94,88],[112,103],[95,128],[71,125]],accent);
  path(c,[[145,104],[161,88],[183,105],[184,126],[162,130]],accent);
  if(kind==='heavy'){path(c,[[88,111],[111,102],[121,127],[101,144],[82,136]],'#a9ac9e');path(c,[[144,102],[165,110],[174,136],[151,144],[135,127]],'#a9ac9e')}
 }else if(kind==='woven'){
  for(let i=0;i<7;i++){line(c,[[86,111+i*9],[165,111+i*9]],accent,4);line(c,[[91+i*11,108],[91+i*11,169]],'#c8b17e',2)}
 }else{
  path(c,[[98,103],[124,122],[154,103],[144,160],[121,179],[100,157]],color);
  line(c,[[95,102],[125,127],[155,103]],accent,5);line(c,[[125,128],[125,168]],'#6a6852',3);
 }
 rect(c,89,155,79,9,'#4e4637');rect(c,122,154,13,11,accent);
}
function head(c:CanvasRenderingContext2D,style:string,skin:string,hair:string,accent:string,beard=0){
 oval(c,128,77,21,27,skin,ink,2.6);
 // Angular cheek, nose, eyebrows and hairline, large enough for game silhouettes.
 path(c,[[106,65],[111,50],[139,47],[151,61],[149,78],[143,65],[136,61],[118,63],[111,77]],hair,ink,1.8);
 line(c,[[117,78],[123,76]],'#44372c',2.5);line(c,[[135,76],[141,78]],'#44372c',2.5);
 line(c,[[129,80],[126,89],[131,90]],'#99704f',2);line(c,[[121,95],[135,95]],'#73513d',1.8);
 if(beard){path(c,[[111,89],[119,97],[137,97],[146,89],[145,104],[beard===3?128:135,beard===3?126:112],[119,111]],hair,ink,1.5);line(c,[[121,94],[128,92],[137,94]],skin,1.5)}
 if(style==='cap'){path(c,[[101,66],[105,43],[151,43],[156,65],[144,68],[112,68]],'#444c43');rect(c,109,44,39,5,accent)}
 else if(style==='helmet'||style==='crest'){
  path(c,[[100,69],[103,45],[128,33],[153,45],[156,69],[145,73],[111,73]],'#677b72');
  path(c,[[100,68],[127,61],[156,68],[149,77],[106,77]],accent);
  line(c,[[128,36],[128,62]],'#d3c29c',3);
  if(style==='crest')path(c,[[120,35],[125,8],[132,16],[144,35]],accent);
 }else if(style==='band'||style==='wrap'){
  path(c,[[104,61],[152,57],[154,69],[108,74]],accent);if(style==='wrap')path(c,[[147,65],[170,77],[159,96],[150,76]],accent);
 }else{oval(c,128,43,12,13,hair,ink,2);line(c,[[114,62],[140,60]],accent,5)}
}
function shield(c:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,fill:string,woven=false){
 oval(c,x,y,w,h,fill,ink,3);
 if(woven){for(let r=.2;r<.95;r+=.18){c.beginPath();c.ellipse(x,y,w*r,h*r,0,0,Math.PI*2);c.strokeStyle='#9e8253';c.lineWidth=2;c.stroke()}for(let i=0;i<8;i++){const a=i*Math.PI/4;line(c,[[x,y],[x+Math.cos(a)*w*.9,y+Math.sin(a)*h*.9]],'#ae935d',2)}}
 else {oval(c,x,y,w*.82,h*.82,'#879589',ink,1.5);oval(c,x,y,w*.25,h*.25,fill,ink,2)}
}
function weapon(c:CanvasRenderingContext2D,type:WeaponArt,accent:string,swing:number){
 c.save();c.translate(176,143);c.rotate(swing);c.translate(-176,-143);
 const shaft=(top=33,bottom=206)=>line(c,[[177,bottom],[177,top]],wood,5);
 switch(type){
 case 'sabre':line(c,[[176,159],[181,117]],accent,7);path(c,[[170,118],[176,79],[195,24],[203,37],[188,91],[180,121]],steel,ink,2.8);line(c,[[177,112],[190,64],[195,34]],'#fff8db',2);line(c,[[165,119],[191,126]],accent,5);break;
 case 'spear':shaft(35);path(c,[[168,41],[177,7],[186,41],[177,52]],steel,ink,2);rect(c,169,46,16,8,accent);break;
 case 'glaive':shaft(39,215);path(c,[[177,46],[174,18],[197,12],[212,21],[208,42],[193,61],[177,66]],steel,ink,3);line(c,[[196,16],[204,24],[200,40],[188,54]],'#fff6d8',2);break;
 case 'bow':c.beginPath();c.moveTo(164,70);c.quadraticCurveTo(224,120,166,185);c.strokeStyle=accent;c.lineWidth=7;c.stroke();line(c,[[164,70],[166,185]],'#d9d8c6',2);line(c,[[161,132],[215,132]],wood,3);path(c,[[207,126],[225,132],[207,138]],steel,ink,1);break;
 case 'crossbow':line(c,[[151,143],[216,143]],wood,9);line(c,[[192,103],[212,143],[192,183]],accent,7);line(c,[[192,103],[192,183]],'#d9d8c6',2);path(c,[[209,137],[230,143],[209,149]],steel,ink,1);break;
 case 'chain':line(c,[[177,170],[177,104]],wood,8);for(let i=0;i<5;i++)oval(c,178+i*5,102-i*9,5,7,'#87918c',ink,2);oval(c,205,48,17,17,'#84908c',ink,3);for(let i=0;i<7;i++){const a=i*Math.PI*2/7;path(c,[[205+Math.cos(a-.2)*14,48+Math.sin(a-.2)*14],[205+Math.cos(a)*23,48+Math.sin(a)*23],[205+Math.cos(a+.2)*14,48+Math.sin(a+.2)*14]],steel,ink,1)}break;
 case 'knife':path(c,[[171,144],[178,108],[203,71],[208,87],[185,118]],steel,ink,2);line(c,[[171,144],[179,122]],accent,5);path(c,[[190,150],[212,124],[214,139],[203,159]],steel,ink,2);break;
 case 'fist':oval(c,179,133,15,14,accent,ink,3);for(let i=0;i<3;i++)line(c,[[170+i*6,122],[170+i*6,133]],'#d5c3a4',2);oval(c,77,133,14,13,accent,ink,3);break;
 case 'axe':shaft(53,207);path(c,[[178,58],[203,45],[224,65],[222,83],[196,96],[178,82]],steel,ink,3);line(c,[[204,49],[219,65],[217,81]],'#fff8df',2);break;
 case 'hammer':shaft(59,208);path(c,[[151,41],[189,41],[209,58],[201,80],[161,80],[145,65]],'#acb5b1',ink,3);line(c,[[151,43],[158,61],[201,61]],'#e6e9d8',3);break;
 case 'rattan':shaft(74,201);path(c,[[167,81],[177,49],[187,81]],steel,ink,2);shield(c,85,144,30,38,'#d3b87a',true);break;
 case 'staff':shaft(36,213);rect(c,172,44,10,12,accent);rect(c,172,194,10,11,accent);break;
 case 'swords':line(c,[[171,158],[194,91]],accent,5);path(c,[[184,103],[203,34],[212,24],[209,46],[195,107]],steel,ink,2);path(c,[[81,135],[65,61],[59,49],[61,67],[71,142]],steel,ink,2);break;
 }
 c.restore();
}
export function paintCharacter(c:CanvasRenderingContext2D,e:RenderEntity,pose:Pose=poseFor(e.action??'idle',0,e.facing??1),bakedShadow=true){
 const key=e.kind==='general'&&e.officer?'unit.general.'+e.officer.key+'.'+pose.action:e.kind==='soldier'?'unit.troop.'+(e.forceMask??1)+'.'+pose.action:null;
 if(key&&drawAsset(c,key,256,256,pose.frame,pose.facing))return;
 c.clearRect(0,0,256,256);c.save();
 const general=e.kind==='general',troop=troopArt(e.forceMask),o=e.officer??officerArt(e.id,70,50),accent=general?o.accent:troop.accent,team=entityColor(e);
 if(bakedShadow)oval(c,128,213,58,13,'rgba(13,23,19,.36)');
 c.translate(128,197);if(pose.fall){c.rotate(pose.facing*Math.PI/2.5);c.translate(0,-26);c.scale(.84,.78)}else{c.rotate(pose.lean*pose.facing);c.translate(0,-pose.lift*180)}c.scale(pose.facing,1);c.translate(-128,-197);
 const stride=pose.stride*12,wide=general?1.06:troop.body;
 c.translate(128,135);c.scale(wide,1);c.translate(-128,-135);
 if(general){path(c,[[100,88],[150,88],[185,150],[194,190],[153,198],[125,177],[75,196],[67,154]],'#413e34');path(c,[[97,94],[126,111],[120,177],[76,191],[82,155]],team);path(c,[[143,94],[135,111],[145,176],[190,186],[174,150]],team)}
 path(c,[[94,164],[122,163],[120+stride,199],[100+stride,209],[87+stride,201]],'#343c35');
 path(c,[[133,163],[160,162],[170-stride,199],[162-stride,210],[139-stride,202]],'#38413b');
 line(c,[[91+stride,204],[119+stride,204]],accent,2);line(c,[[142-stride,205],[167-stride,205]],accent,2);
 path(c,[[82,112],[96,115],[107,148],[96,165],[79,144],[73,126]],'#7e887c');
 path(c,[[159,113],[177,115],[188,143],[177,164],[158,148]],'#7e887c');
 armor(c,general?(o.archetype==='strategist'?'cloth':'heavy'):troop.armor,team,accent);
 head(c,general?o.head:troop.head,general?o.skin:'#d1ae8a',general?o.hair:'#333a33',accent,general?o.beard:0);
 if(e.troopClass===2){rect(c,89,158,79,3,'#e7d3a0');if(!['bow','crossbow','rattan','swords','fist'].includes(troop.weapon))shield(c,79,144,20,28,accent)}
 weapon(c,general?(o.archetype==='strategist'?'staff':o.archetype==='warrior'?'glaive':'sabre'):troop.weapon,accent,pose.swing);
 if(pose.action==='pain'){c.globalAlpha=.24;oval(c,127,115,47,50,'#f7b5a0');c.globalAlpha=1}
 c.restore();
}
/** Original stylized archetype busts. Stable visual identity, not historical likeness. */
export function paintPortrait(c:CanvasRenderingContext2D,p:OfficerArt,team:string,w:number,h:number){
 if(drawAsset(c,'portrait.'+p.key,w,h))return;
 c.clearRect(0,0,w,h);c.save();c.scale(w/256,h/256);
 const bg=c.createLinearGradient(0,0,256,256);bg.addColorStop(0,'#53645a');bg.addColorStop(.5,'#35473f');bg.addColorStop(1,'#202d27');rect(c,0,0,256,256,'#34463b');c.fillStyle=bg;c.fillRect(0,0,256,256);
 const glow=c.createRadialGradient(128,83,10,128,100,132);glow.addColorStop(0,'#e2cda642');glow.addColorStop(1,'#121d1700');c.fillStyle=glow;c.fillRect(0,0,256,256);
 for(let i=0;i<4;i++)path(c,[[0,170-i*24],[32+i*17,103-i*9],[73+i*25,160-i*10],[117+i*31,94-i*5],[256,178-i*19],[256,256],[0,256]],['#6c77632b','#253d3533','#142b2a33','#0f201b44'][i],ink,0);
 c.save();c.translate(128,134);c.scale(1.78,1.78);c.translate(-128,-93);
 path(c,[[92,93],[166,93],[207,144],[220,220],[35,220],[47,146]],'#303f38');
 path(c,[[92,95],[124,123],[149,98],[179,151],[164,220],[81,220],[60,156]],team);
 if(p.archetype==='strategist'){path(c,[[88,98],[125,125],[161,98],[174,127],[127,183],[79,128]],'#b8ac8b');line(c,[[90,99],[128,132],[160,99]],p.accent,5)}
 else armor(c,'heavy',team,p.accent);
 head(c,p.head,p.skin,p.hair,p.accent,p.beard);
 c.restore();
 c.strokeStyle='#d1b77c';c.lineWidth=2;c.strokeRect(3,3,250,250);c.strokeStyle='#b9a27666';c.strokeRect(9,9,238,238);
 rect(c,0,231,256,25,'#1d2b23dc');c.font='600 10px sans-serif';c.fillStyle='#d6c6a2';c.textAlign='center';c.fillText(p.archetype==='strategist'?'谋略 · 典型造型':p.archetype==='warrior'?'武勇 · 典型造型':'统御 · 典型造型',128,247,238);c.restore();
}
export function portraitCanvas(p:OfficerArt,team:string,size=128){
 const canvas=document.createElement('canvas');canvas.width=size;canvas.height=size;canvas.className='officer-portrait';canvas.setAttribute('role','img');canvas.setAttribute('aria-label',hasAsset('portrait.'+p.key)?'本地素材包武将头像':'自主绘制的类型化武将头像');const c=canvas.getContext('2d');if(c)paintPortrait(c,p,team,size,size);return canvas;
}
function glow(c:CanvasRenderingContext2D,x:number,y:number,r:number,color:string){const g=c.createRadialGradient(x,y,1,x,y,r);g.addColorStop(0,color+'c9');g.addColorStop(.27,color+'65');g.addColorStop(1,color+'00');c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2)}
function bolt(c:CanvasRenderingContext2D,x:number,y:number,dx:number,dy:number,p:SkillArt){const pts:Pt[]=[[x,y],[x+dx*.22-13,y+dy*.25],[x+dx*.44+11,y+dy*.45],[x+dx*.6-8,y+dy*.65],[x+dx,y+dy]];line(c,pts,p.primary,13);line(c,pts,p.secondary,3.5)}
function flame(c:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,p:SkillArt){
 c.beginPath();c.moveTo(x-w,y);c.bezierCurveTo(x-w*1.3,y-h*.36,x-w*.25,y-h*.55,x-w*.1,y-h);c.bezierCurveTo(x+w*.06,y-h*.54,x+w*.52,y-h*.74,x+w*.95,y-h*.37);c.quadraticCurveTo(x+w*1.25,y-h*.1,x+w,y);c.closePath();const g=c.createLinearGradient(x,y-h,x,y);g.addColorStop(0,p.secondary);g.addColorStop(.38,p.primary);g.addColorStop(1,p.primary+'44');c.fillStyle=g;c.fill();
}
export function paintSkill(c:CanvasRenderingContext2D,p:SkillArt){
 if(drawAsset(c,'effect.'+p.family,256,256))return;
 c.clearRect(0,0,256,256);c.save();
 glow(c,128,139,115,p.primary);
 const n=p.count,center=128;
 switch(p.motif){
 case 'aura':case 'seal':case 'summon':case 'orbit':case 'quake':
  for(let j=0;j<3;j++)arc(c,128,128,48+j*24,0,Math.PI*2,p.primary+(j===0?'e0':'95'),j===1?5:2);
  for(let i=0;i<n;i++){const a=i*Math.PI*2/n;const x=center+Math.cos(a)*84,y=center+Math.sin(a)*84;c.save();c.translate(x,y);c.rotate(a);if(p.motif==='orbit')flame(c,0,10,12,32,p);else path(c,[[0,-14],[7,0],[0,14],[-7,0]],p.secondary,p.primary,2);c.restore();line(c,[[center+Math.cos(a)*37,center+Math.sin(a)*37],[x,y]],p.primary+'aa',2)}
  if(p.motif==='quake')for(let i=0;i<n;i++){const a=i*Math.PI*2/n;line(c,[[128,128],[128+Math.cos(a)*35,128+Math.sin(a)*35],[128+Math.cos(a+.13)*67,128+Math.sin(a+.13)*67],[128+Math.cos(a)*108,128+Math.sin(a)*108]],p.secondary,3)}
  break;
 case 'arrow':case 'blade':
  for(let i=0;i<n;i++){const a=(i-(n-1)/2)*.17;c.save();c.translate(128,128);c.rotate(a);c.translate(0,(i-(n-1)/2)*14);line(c,[[-98,0],[62,0]],p.primary+'75',13);line(c,[[-80,0],[80,0]],p.primary,4);path(c,[[62,-10],[104,0],[62,10]],p.secondary,p.primary,1.5);if(p.motif==='blade')path(c,[[-50,-9],[48,-14],[95,0],[48,13],[-50,9]],p.secondary,p.primary,2);c.restore()}
  break;
 case 'fire':case 'wall':case 'dragon':
  for(let i=0;i<n;i++){const x=28+200*i/Math.max(1,n-1);flame(c,x,210-Math.sin(i*.8)*18,16+((i%3)*5),65+(i%3)*35,p)}
  if(p.motif==='dragon'){path(c,[[98,94],[117,53],[149,46],[179,72],[205,70],[182,103],[154,112],[137,97],[117,117]],p.primary,p.secondary,3);path(c,[[123,59],[111,18],[143,50],[172,26],[166,66]],p.secondary,p.primary,2);oval(c,161,77,4,4,'#fffbe4')}
  break;
 case 'lightning':for(let i=0;i<n;i++){const x=32+192*i/Math.max(1,n-1);bolt(c,x,13,128-x,207,p)}break;
 case 'spring':case 'ice':case 'stone':
  for(let i=0;i<n;i++){const x=36+184*i/Math.max(1,n-1),y=198+(i%2)*9,high=62+(i%3)*33;
   path(c,[[x-16,y],[x-12,y-high*.53],[x,y-high],[x+14,y-high*.35],[x+18,y]],p.primary+'da',p.secondary,2);path(c,[[x,y-high],[x+14,y-high*.35],[x+18,y],[x,y-16]],p.secondary+'84',p.secondary,1)}
  break;
 case 'wheel':case 'tornado':case 'shock':
  for(let i=0;i<n;i++){const radius=25+i*10;arc(c,128,128,radius,i*.7,i*.7+Math.PI*1.35,p.primary,4+i%3);arc(c,128,128,radius,i*.7,i*.7+.65,p.secondary,2)}
  if(p.motif==='wheel')for(let i=0;i<n;i++){const a=i*Math.PI*2/n;line(c,[[128,128],[128+Math.cos(a)*82,128+Math.sin(a)*82]],p.secondary,5)}
  break;
 case 'trap':case 'charge':
  for(let i=0;i<n;i++){const x=44+i*168/Math.max(1,n-1);path(c,[[x-22,188],[x-22,100],[x,57],[x+21,100],[x+21,188]],p.primary,p.secondary,3);line(c,[[x-19,161],[x+19,118]],p.secondary,3)}
  break;
 case 'clone':for(let i=0;i<n;i++){const x=50+156*i/Math.max(1,n-1);oval(c,x,65,13,17,p.secondary+'9a');path(c,[[x-20,86],[x+20,86],[x+25,162],[x+11,188],[x-12,188],[x-25,161]],p.primary+'b7',p.secondary,2);line(c,[[x+24,165],[x+36,56]],p.secondary,5)}break;
 case 'combo':
  for(let i=0;i<8;i++){const a=i*Math.PI/4;line(c,[[128+Math.cos(a)*30,128+Math.sin(a)*30],[128+Math.cos(a)*101,128+Math.sin(a)*101]],p.secondary,4);flame(c,128+Math.cos(a)*65,128+Math.sin(a)*65+16,10,35,p)}
  arc(c,128,128,100,0,Math.PI*2,p.secondary,3);bolt(c,128,17,0,216,p);break;
 }
 c.restore();
}
