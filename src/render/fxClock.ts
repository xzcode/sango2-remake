/** Advance visual age only after actual draws. Slow compilation/software WebGL
 * cannot consume the animation before its first visible render. */
export class FxClock{
 private elapsed=0;private frames=0;private consumed=0;private last=0;private lastDraw=0;
 reset(now:number){this.elapsed=this.frames=this.consumed=0;this.last=this.lastDraw=now;}
 draw(now:number){this.frames++;this.lastDraw=now;}
 advance(now:number,duration:number,minFrames=4,maxStep=40){
  const dt=Math.max(0,now-this.last);this.last=now;
  if(this.frames!==this.consumed){this.elapsed+=Math.min(maxStep,dt);this.consumed=this.frames;}
  const timedOut=now-this.lastDraw>2500;
  const finished=this.frames>=minFrames&&this.elapsed>=duration;
  return {progress:Math.min(1,this.elapsed/Math.max(1,duration)),done:timedOut||finished,timedOut,frames:this.frames};
 }
 get draws(){return this.frames;}
}
