export type CssPoint={x:number;y:number};
export type ScreenUnit=CssPoint&{id:string;kind:'general'|'soldier';depth:number};
/** Only used after the real mesh pick misses. Distances are CSS pixels, not
 * framebuffer pixels, so the tolerance is unaffected by quality scaling. */
export function nearestTouchUnit(point:CssPoint,units:readonly ScreenUnit[]){
 let best:ScreenUnit|null=null,score=Infinity;
 for(const u of units){
  if(!Number.isFinite(u.x+u.y+u.depth)||u.depth<0||u.depth>1)continue;
  const radius=u.kind==='general'?14:10,d=Math.hypot(u.x-point.x,u.y-point.y);
  if(d>radius)continue;
  const n=d/radius;
  if(n<score-1e-6||Math.abs(n-score)<=1e-6&&best&&u.depth<best.depth){best=u;score=n;}
 }
 return best?.id??null;
}
/** Existing pan() maps a CSS displacement to the inverse camera translation.
 * After zoom, use its NEW world/pixel scale to keep the same ground point
 * beneath the pinch midpoint, unless the camera itself reaches its bounds. */
export function zoomAnchorPan(point:CssPoint,width:number,height:number,before:number,after:number):CssPoint{
 if(![point.x,point.y,width,height,before,after].every(Number.isFinite)||width<=0||height<=0||before<=0||after<=0)return {x:0,y:0};
 const f=1-before/after;
 return {x:(point.x-width/2)*f,y:(point.y-height/2)*f};
}
