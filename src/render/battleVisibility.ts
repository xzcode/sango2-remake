/** Conservative CPU view rejection for side-view soldier rigs only.
 * The radius includes the entire held weapon and down pose. Do not cull by
 * the tiny body centre or by ground contact alone. Missing data fails open. */
export type OrthoView={left:number;right:number;bottom:number;top:number;matrix:ArrayLike<number>};
export const SOLDIER_VIEW_RADIUS=3.2;
export function soldierInView(view:OrthoView|null,x:number,z:number){
 if(!view)return true;
 const {matrix:m,left,right,bottom,top}=view;
 const y=.65,cx=m[0]*x+m[4]*y+m[8]*z+m[12],cy=m[1]*x+m[5]*y+m[9]*z+m[13];
 if(!Number.isFinite(cx+cy+left+right+bottom+top)||left>right||bottom>top)return true;
 const r=SOLDIER_VIEW_RADIUS;
 return cx+r>=left&&cx-r<=right&&cy+r>=bottom&&cy-r<=top;
}
