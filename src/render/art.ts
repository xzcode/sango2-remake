import {drawAsset} from './assetPack.ts';
import type {RenderEntity} from './contracts.ts';
export const TEAM_COLORS=['#4ea99a','#bc6a55','#afaa91'] as const;
const RIVAL_COLORS=['#b86b57','#bf9347','#8376aa','#5c8bb0','#ad7294','#7f9a55','#a96b39','#839ba1','#96775f','#bd7772','#7695c1','#8b9361'] as const;
export function entityColor(e:RenderEntity){
 if(e.side!==1||!e.factionKey)return TEAM_COLORS[e.side];
 let hash=2166136261;for(const ch of e.factionKey)hash=Math.imul(hash^ch.charCodeAt(0),16777619);
 return RIVAL_COLORS[(hash>>>0)%RIVAL_COLORS.length];
}
function shape(ctx:CanvasRenderingContext2D,points:readonly (readonly [number,number])[],fill:string,stroke='#202a25',width=3){
 ctx.beginPath();for(const [i,p] of points.entries())i?ctx.lineTo(...p):ctx.moveTo(...p);ctx.closePath();ctx.fillStyle=fill;ctx.fill();if(width){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.lineJoin='round';ctx.stroke()}
}
function line(ctx:CanvasRenderingContext2D,points:readonly (readonly [number,number])[],stroke:string,width:number){ctx.beginPath();for(const [i,p] of points.entries())i?ctx.lineTo(...p):ctx.moveTo(...p);ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke()}
function ellipse(ctx:CanvasRenderingContext2D,x:number,y:number,rx:number,ry:number,fill:string){ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill()}
function roof(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,color:string){
 shape(ctx,[[x-w*.57,y+h*.7],[x-w*.42,y+h*.1],[x,y-h*.48],[x+w*.42,y+h*.1],[x+w*.57,y+h*.7],[x+w*.42,y+h*.53],[x-w*.42,y+h*.53]],color,'#1d2824',3);
 line(ctx,[[x-w*.55,y+h*.7],[x,y+h*.48],[x+w*.55,y+h*.7]],'#d9b985',2);
 line(ctx,[[x,y-h*.43],[x,y+h*.48]],'#dbc193',2);
 for(let i=-3;i<=3;i++)line(ctx,[[x+i*w*.055,y-h*.17],[x+i*w*.14,y+h*.51]],'rgba(225,200,152,.18)',1.6);
}
function fort(ctx:CanvasRenderingContext2D,color:string){
 ellipse(ctx,128,183,96,20,'rgba(10,17,15,.50)');
 shape(ctx,[[26,135],[127,105],[230,135],[230,175],[127,204],[26,175]],'#756e54','#262c27',4);
 shape(ctx,[[26,135],[127,105],[230,135],[127,167]],'#b3a17a');
 shape(ctx,[[27,135],[127,167],[127,201],[27,173]],'#938369');
 shape(ctx,[[127,167],[230,135],[230,173],[127,201]],'#6d6652');
 for(const x of [37,61,85,109,150,176,202]){const y=x<128?138+(x-26)*.31:168-(x-128)*.31;ctx.fillStyle='#c5b38b';ctx.fillRect(x,y-10,13,12)}
 // Three-tier wooden keep with contrasting tiles, pillars, and entry.
 for(const [y,w,h] of [[121,102,34],[91,78,28],[65,52,25]]){
  ctx.fillStyle='#cfba8c';ctx.fillRect(128-w/2,y,w,h);
  for(let i=-2;i<=2;i++){ctx.fillStyle='#574c3b';ctx.fillRect(125+i*w*.19,y+4,6,h-4)}
  roof(ctx,128,y-2,w+23,29,'#4f6661');
 }
 ctx.fillStyle='#212923';ctx.fillRect(113,161,30,35);ctx.fillStyle='#d5b981';ctx.fillRect(119,164,5,31);
 // Faction flag.
 line(ctx,[[194,140],[194,64]],'#d5c28d',5);
 shape(ctx,[[196,66],[244,71],[235,87],[244,101],[196,95]],color,'#302b24',2.5);
 line(ctx,[[201,71],[201,95]],'#e2c998',2);
}
function unit(ctx:CanvasRenderingContext2D,e:RenderEntity,color:string){
 const general=e.kind==='general',wide=general?1.08:0.9;
 ctx.save();ctx.translate(128,140);ctx.scale(wide,wide);ctx.translate(-128,-140);
 ellipse(ctx,128,199,50,12,'rgba(8,14,13,.55)');
 // boots, lamellar robe, arms, shoulder armor
 shape(ctx,[[93,149],[126,149],[122,194],[93,198],[88,188]],'#343936');
 shape(ctx,[[132,149],[162,149],[169,188],[163,198],[136,194]],'#303633');
 shape(ctx,[[94,96],[163,96],[179,160],[150,180],[106,180],[79,160]],'#646b60');
 shape(ctx,[[94,102],[126,105],[126,173],[105,173],[88,155]],color);
 shape(ctx,[[129,105],[161,102],[169,155],[151,173],[129,173]],color);
 for(let y=117;y<168;y+=12)line(ctx,[[99,y],[158,y]],'#d6b983',1.6);
 shape(ctx,[[73,101],[95,90],[111,109],[91,134],[70,131]],'#af9971');
 shape(ctx,[[145,109],[162,91],[183,100],[187,130],[166,134]],'#af9971');
 shape(ctx,[[78,125],[94,121],[107,160],[91,170],[73,147]],'#77847b');
 shape(ctx,[[164,120],[181,126],[186,154],[173,168],[153,149]],'#77847b');
 ellipse(ctx,128,77,23,28,'#d0a77f');
 shape(ctx,[[100,69],[104,46],[128,34],[151,46],[156,69],[146,75],[110,75]],'#65776d');
 shape(ctx,[[101,69],[127,61],[155,69],[151,79],[106,79]],'#c6b084');
 ctx.fillStyle='#26302c';ctx.fillRect(116,79,7,3);ctx.fillRect(136,79,7,3);
 if(general){shape(ctx,[[122,35],[128,8],[139,35]],'#d5ad67');shape(ctx,[[119,101],[137,101],[137,173],[128,186],[119,173]],'#d8b983')}
 // Neutral equipment silhouettes differ between the two troop classes.
 if(e.troopClass===2){ellipse(ctx,76,141,25,34,'#4b5548');ellipse(ctx,76,141,19,27,'#b9a67d');ellipse(ctx,76,141,10,16,color);line(ctx,[[185,173],[185,36]],'#d5c69c',5);shape(ctx,[[177,39],[185,12],[193,39]],'#c5d3ce')}
 else{line(ctx,[[184,188],[184,28]],'#c4af81',6);shape(ctx,[[172,37],[184,4],[196,37],[184,47]],'#d7e0d6','#4d554d',2)}
 ctx.restore();
}
export function paintEntity(ctx:CanvasRenderingContext2D,e:RenderEntity,labelOnly=false,showLabel=true){
 ctx.clearRect(0,0,256,256);
 const color=entityColor(e);
 if(!labelOnly){
  const mapKey=e.kind==='city'?(e.auxiliary?'map.waypoint':'map.city'):e.kind==='army'?'map.army':null;
  if(mapKey&&drawAsset(ctx,mapKey,256,256))return;
  if(e.kind==='city'){
   if(e.auxiliary){
    ellipse(ctx,128,160,55,12,'rgba(12,20,17,.5)');
    shape(ctx,[[128,72],[179,118],[128,166],[77,118]],'#8c937b','#303d33',4);shape(ctx,[[128,85],[166,118],[128,152],[90,118]],'#c5bd96','#5a6250',2);
    ellipse(ctx,128,118,12,12,'#3c5146');
   }else fort(ctx,color);
  }else if(e.kind==='army'){
   ellipse(ctx,128,185,70,17,'rgba(10,17,14,.5)');
   shape(ctx,[[70,164],[128,142],[186,164],[128,189]],'#7c7660','#303832',3);
   line(ctx,[[86,170],[86,37]],'#e1c992',7);
   shape(ctx,[[91,43],[222,48],[199,87],[222,126],[91,112]],color,'#2f352b',4);
   line(ctx,[[100,50],[100,110]],'#e3c68d',3);line(ctx,[[111,103],[196,112]],'rgba(233,207,150,.65)',2);
   ctx.font='bold 39px serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#fae5bc';ctx.fillText('軍',153,80,70);
  }else unit(ctx,e,color);
 }
 if(showLabel&&(e.kind!=='soldier'||labelOnly)){
  const wide=e.kind==='city'||e.kind==='army';
  const y=labelOnly?155:206;
  ctx.fillStyle='rgba(21,30,26,.92)';ctx.fillRect(5,y,246,42);
  ctx.fillStyle=color;ctx.fillRect(5,y,5,42);
  ctx.strokeStyle='rgba(211,189,143,.60)';ctx.lineWidth=1.5;ctx.strokeRect(6,y+1,244,40);
  ctx.font='bold '+(wide?25:28)+'px "Microsoft YaHei",sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#fff1d6';ctx.fillText(e.name,132,y+21,228);
 }
}
function rng(seed:number){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}}
/** New decorative artwork. Map city positions and routes are authoritative, relief is not a reconstruction of ancient geography. */
export function paintTerrain(ctx:CanvasRenderingContext2D,width:number,height:number,kind:'strategy'|'field'|'city'){
 if(drawAsset(ctx,'terrain.'+kind,width,height,0,1,true))return;
 const random=rng(kind==='strategy'?3817:891);
 ctx.save();ctx.scale(width/1024,height/768);
 const base=ctx.createLinearGradient(0,0,1024,768);
 if(kind==='strategy'){base.addColorStop(0,'#4c6456');base.addColorStop(.45,'#596b54');base.addColorStop(1,'#303f37')}
 else if(kind==='city'){base.addColorStop(0,'#837760');base.addColorStop(.55,'#74674d');base.addColorStop(1,'#554b3d')}
 else{base.addColorStop(0,'#697951');base.addColorStop(.65,'#7e8055');base.addColorStop(1,'#525e42')}
 ctx.fillStyle=base;ctx.fillRect(0,0,1024,768);
 // Layered soft color washes and fine grain give the field a painted, non-grid surface.
 for(let i=0;i<90;i++){
  const x=random()*1024,y=random()*768,r=40+random()*130,g=ctx.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,random()>.5?'rgba(207,184,127,.11)':'rgba(21,40,36,.15)');g.addColorStop(1,'rgba(0,0,0,0)');
  ctx.fillStyle=g;ctx.fillRect(x-r,y-r,2*r,2*r);
 }
 for(let i=0;i<3000;i++){
  const x=random()*1024,y=random()*768;ctx.fillStyle=random()>.5?'rgba(239,218,168,.07)':'rgba(19,31,24,.09)';ctx.fillRect(x,y,1+random()*5,1+random()*2);
 }
 if(kind==='strategy'){
  // Sparse hand-drawn mountain bands, with fine contours kept beneath all paths.
  for(const [cx,cy,rx,ry] of [[140,120,120,65],[170,440,140,85],[420,150,145,70],[680,540,140,75],[890,250,115,75],[470,680,100,55]]){
   for(let i=0;i<9;i++){
    const x=cx+(random()-.5)*rx*1.6,y=cy+(random()-.5)*ry*1.2,w=30+random()*58,h=17+random()*33;
    shape(ctx,[[x-w,y+h*.55],[x-w*.35,y-h*.15],[x-w*.05,y-h],[x+w*.33,y-h*.1],[x+w,y+h*.55]],'#45594a','rgba(31,49,41,.35)',1.5);
    shape(ctx,[[x-w*.05,y-h],[x+w*.33,y-h*.1],[x+w,y+h*.55],[x,y+h*.28]],'#374d41','rgba(35,52,43,.25)',1);
    line(ctx,[[x-w*.42,y+h*.2],[x-w*.05,y-h],[x+w*.18,y-h*.2]],'rgba(166,176,139,.33)',1.5);
   }
  }
  for(let i=0;i<260;i++){
   const x=random()*1024,y=random()*768;
   if(random()<.53)continue;shape(ctx,[[x-5,y+4],[x,y-6],[x+5,y+4]],'rgba(32,60,46,.44)','rgba(0,0,0,0)',0);
  }
  ctx.strokeStyle='rgba(207,189,137,.45)';ctx.lineWidth=2;ctx.strokeRect(13,13,998,742);
  ctx.strokeStyle='rgba(21,37,31,.7)';ctx.lineWidth=1;ctx.strokeRect(20,20,984,728);
 }else{
  // Subtle ruts and tufts on the arena; grid cells remain invisible.
  for(let i=0;i<170;i++){const x=random()*1024,y=random()*768;line(ctx,[[x,y],[x+4,y-6],[x+7,y]],'rgba(37,54,31,.24)',1.2)}
  if(kind==='city')for(let x=0;x<1024;x+=47)for(let y=0;y<768;y+=34){ctx.strokeStyle='rgba(50,44,35,.14)';ctx.strokeRect(x+(y%68?20:0),y,45,32)}
 }
 const vignette=ctx.createRadialGradient(512,384,180,512,384,630);vignette.addColorStop(0,'rgba(10,20,15,0)');vignette.addColorStop(1,'rgba(11,20,17,.38)');ctx.fillStyle=vignette;ctx.fillRect(0,0,1024,768);ctx.restore();
}
