import type {RenderMode,SceneKind} from './contracts.ts';
export const BATTLE_VIEWS=['side','oblique','top'] as const;
export type BattleView=typeof BATTLE_VIEWS[number];
export const isBattleView=(value:unknown):value is BattleView=>BATTLE_VIEWS.includes(value as BattleView);
export const isBattleScene=(scene?:SceneKind)=>scene==='battle'||scene==='battle-preview';
/** The camera is presentation only; combat coordinates and formation are unchanged. */
export function cameraPreset(scene:SceneKind|undefined,mode:RenderMode,view:BattleView){
 const battle=isBattleScene(scene),side=battle&&mode!=='full-3d'&&view==='side';
 return {side,beta:mode==='full-3d'?1:battle?(side?1.08:view==='top'?.001:.67):mode==='classic-2d'?.001:.67,
  targetY:side?2.05:0,radius:side?112:mode==='full-3d'?(scene==='battle'?46:45):32};
}
export function orthoHalfHeight(scene:SceneKind|undefined,mode:RenderMode,view:BattleView,aspect:number,zoom:number){
 const a=Math.max(.01,aspect),z=Math.max(.65,Math.min(3.6,zoom));
 return (cameraPreset(scene,mode,view).side?Math.max(6.4,22/a):Math.max(14,(scene==='battle'?22:23)/a))/z;
}
/** Keep the battlefield's presentation scale separate from collision or gameplay. */
export const SIDE_FIELD={width:180,depth:156,rear:12.1,backdropWidth:64,farHeight:20,midHeight:5,tileWorldSize:6} as const;
export const RIG_CANDIDATE_BODY_HEIGHT=.977;
export const LEGACY_BODY_PIXELS=177;
export const LEGACY_FOOT_PIXEL=210;
/** Calibrate only known legacy procedural artwork, not arbitrary imported sprite silhouettes. */
export function sideLegacySprite(kind:'general'|'soldier'){
 const bodyHeight=RIG_CANDIDATE_BODY_HEIGHT*(kind==='general'?1.25:1);
 const size=bodyHeight*256/LEGACY_BODY_PIXELS;
 const y=(LEGACY_FOOT_PIXEL-128)*size/(256*Math.sin(1.08))+.025;
 return {size,y,bodyHeight};
}
export const sideFieldKey=(terrain:'city'|'field'|undefined,layer:'far'|'mid'|'ground'|'ground.tile')=>'terrain.'+(terrain==='city'?'city':'field')+'.side.'+layer;

/** Cover the full orthographic frustum without horizontally stretching a panorama.
 * Distant layers move at different fractions of the camera pan; scale both axes together. */
export function sideBackdropFit(halfWidth:number,halfHeight:number,targetX:number,targetY:number,targetZ:number,beta:number,layer:'far'|'mid'){
 const fraction=layer==='far'?.72:.45,baseH=layer==='far'?SIDE_FIELD.farHeight:SIDE_FIELD.midHeight;
 const x=targetX*fraction,shift=Math.abs(targetX-x),widthNeed=2*(halfWidth+shift+3);
 const topRatio=layer==='far'?.65:.72;
 const coverY=layer==='far'?Math.max(0,(halfHeight+1-(SIDE_FIELD.rear-targetZ)*Math.cos(beta)+targetY*Math.sin(beta))/Math.max(.2,Math.sin(beta))/topRatio):0;
 const scale=Math.max(1,widthNeed/SIDE_FIELD.backdropWidth,coverY/baseH);
 return {x,y:baseH*scale*(topRatio-.5),scale};
}
