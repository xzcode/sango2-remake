/** A stylized game presentation curve between recorded combat event locations.
 * It does not compute projectile collisions, range, damage or real ballistics. */
export type ArrowPoint={x:number;z:number};
export function arrowFeedbackPoint(start:ArrowPoint,end:ArrowPoint,phase:number){
 const t=Math.max(0,Math.min(1,Number.isFinite(phase)?phase:0));
 return {x:start.x+(end.x-start.x)*t,z:start.z+(end.z-start.z)*t,y:.68+.42*Math.sin(Math.PI*t)-.13*t};
}
