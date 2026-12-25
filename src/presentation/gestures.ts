export type Point={x:number;y:number};
export type GestureDelta={dx:number;dy:number;scale:number};
export type GestureEnd={tap:boolean;point:Point;label:string|null};
/** Pointer IDs, threshold and pinch baseline are independent of the renderer. */
export class TouchGesture{
 private points=new Map<number,Point>();
 private start:Point|null=null;
 private moved=false;
 private label:string|null=null;
 private readonly threshold:number;
 constructor(threshold=6){this.threshold=threshold}
 get size(){return this.points.size}
 get midpoint():Point|null{const g=this.points.size===2?this.geometry():null;return g?{x:g.x,y:g.y}:null;}
 down(id:number,p:Point,label:string|null=null){
  if(this.points.has(id)||this.points.size>=2)return false;
  this.points.set(id,p);
  if(this.points.size===1){this.start=p;this.moved=false;this.label=label}
  else this.moved=true;
  return true;
 }
 private geometry(){
  const a=[...this.points.values()];
  if(!a.length)return null;if(a.length===1)return {...a[0],dist:0};
  return {x:(a[0].x+a[1].x)/2,y:(a[0].y+a[1].y)/2,dist:Math.hypot(a[1].x-a[0].x,a[1].y-a[0].y)};
 }
 move(id:number,p:Point):GestureDelta|null{
  if(!this.points.has(id))return null;
  const before=this.geometry()!;this.points.set(id,p);const after=this.geometry()!;
  if(!this.moved&&this.start){
   if(Math.hypot(p.x-this.start.x,p.y-this.start.y)<this.threshold)return null;
   this.moved=true;return {dx:p.x-this.start.x,dy:p.y-this.start.y,scale:1};
  }
  return {dx:after.x-before.x,dy:after.y-before.y,scale:before.dist>8&&after.dist>8?Math.max(.5,Math.min(2,after.dist/before.dist)):1};
 }
 up(id:number,p:Point,cancel=false):GestureEnd|null{
  if(!this.points.has(id))return null;
  if(cancel)this.moved=true;
  if(this.start&&Math.hypot(p.x-this.start.x,p.y-this.start.y)>=this.threshold)this.moved=true;
  this.points.delete(id);
  if(this.points.size)return null;
  const result={tap:!this.moved,point:p,label:this.label};this.clear();return result;
 }
 clear(){this.points.clear();this.start=null;this.label=null;this.moved=false}
}
