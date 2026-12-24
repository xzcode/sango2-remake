import type {RenderMode,SceneKind} from './contracts.ts';
export const BATTLE_VIEWS=['side','oblique','top'] as const;
export type BattleView=typeof BATTLE_VIEWS[number];
export const isBattleView=(value:unknown):value is BattleView=>BATTLE_VIEWS.includes(value as BattleView);
export const isBattleScene=(scene?:SceneKind)=>scene==='battle'||scene==='battle-preview';
/** The camera is presentation only; combat coordinates and formation are unchanged. */
export function cameraPreset(scene:SceneKind|undefined,mode:RenderMode,view:BattleView){
 const battle=isBattleScene(scene),side=battle&&mode!=='full-3d'&&view==='side';
 return {side,beta:mode==='full-3d'?1:battle?(side?1.08:view==='top'?.001:.67):mode==='classic-2d'?.001:.67,
  targetY:side?1.05:0,radius:side?112:mode==='full-3d'?(scene==='battle'?46:45):32};
}
export function orthoHalfHeight(scene:SceneKind|undefined,mode:RenderMode,view:BattleView,aspect:number,zoom:number){
 const a=Math.max(.01,aspect),z=Math.max(.65,Math.min(3.6,zoom));
 return (cameraPreset(scene,mode,view).side?Math.max(6.4,22/a):Math.max(14,(scene==='battle'?22:23)/a))/z;
}
/** Keep the battlefield's presentation scale separate from collision or gameplay. */
export const SIDE_FIELD={width:180,depth:156,rear:16,farHeight:54,midHeight:12} as const;
export const sideFieldKey=(terrain:'city'|'field'|undefined,layer:'far'|'mid'|'ground')=>'terrain.'+(terrain==='city'?'city':'field')+'.side.'+layer;
