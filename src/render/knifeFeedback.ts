/** Fictional short-range screen effect between existing domain event locations.
 * No collision, range, damage, trajectory physics or simulation decisions. */
export function knifeFeedbackPoint(start:{x:number;z:number},end:{x:number;z:number},phase:number){
 const t=Math.max(0,Math.min(1,Number.isFinite(phase)?phase:0));
 return {x:start.x+(end.x-start.x)*t,z:start.z+(end.z-start.z)*t,y:.7+.09*Math.sin(t*Math.PI)-.13*t};
}
