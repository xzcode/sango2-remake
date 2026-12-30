import type {BattleQuality} from './battleQuality.ts';
import type {BattleView} from './battleView.ts';
import type {ModelResource} from './modelPack.ts';
import type {OfficerArt} from './visualProfiles.ts';
import type {SceneHud} from '../sceneHud.ts';
/** Renderer-neutral presentation data. All coordinates are presentation units, not original game logic. */
export type RenderMode = 'classic-2d' | 'hybrid-2.5d' | 'full-3d';
export type SceneKind = 'strategy' | 'battle-preview' | 'battle';
export type VisualKind = 'city' | 'general' | 'soldier' | 'army';
export interface RenderEntity {
  readonly id:string;
  readonly kind:VisualKind;
  readonly name:string;
  readonly x:number;
  readonly z:number;
  readonly side:0|1|2;
  readonly factionKey?:string;
  readonly factionName?:string;
  readonly auxiliary?:boolean;
  readonly action?:'idle'|'move'|'attack'|'pain'|'dead';
  readonly visible?:boolean;
  readonly locomotion?:'walk'|'run';
  readonly troopClass?:0|1|2;
  readonly forceMask?:number;
  readonly officer?:OfficerArt;
  readonly facing?:1|-1;
  readonly attackCue?:string;
}
export interface RenderRoute {readonly from:string;readonly to:string;readonly points?:readonly {readonly x:number;readonly z:number}[]}
export interface RenderEffect {readonly id:string;readonly kind:'cast'|'heal'|'summon'|'projectile'|'freeze'|'area'|'sweep'|'trap'|'strike'|'volley'|'burst'|'combo'|'orbit'|'charge'|'hazard'|'duel';readonly x:number;readonly z:number;readonly side:0|1;readonly facing?:1|-1;readonly family?:number;readonly sequence?:number}
export type CombatVisualPoint=Readonly<{id:string;x:number;z:number;kind:'general'|'soldier'}>;
export type CombatVisualCue=Readonly<{id:string;tick:number;kind:'attack'|'hit'|'miss'|'skill-hit';actor?:CombatVisualPoint;target:CombatVisualPoint;weapon:'spear'|'blade'|'bow'|'chain'|'knife'|'fist'|'hammer'|'other';damage?:number;lethal?:boolean;skill?:Readonly<{sequence:number;family:number}>}>;
export interface RenderSnapshot {
  readonly worldId:string;
  readonly revision:number;
  readonly scene:SceneKind;
  readonly sceneId?:string;
  readonly terrain?:'city'|'field';
  readonly mapProjection?:'owner-1280x960';
  readonly battleOutcome?:'win'|'loss'|'draw';
  readonly combatTick?:number;
  readonly combatCues?:readonly CombatVisualCue[];
  readonly hud?:SceneHud;
  readonly effects?:readonly RenderEffect[];
  readonly entities:readonly RenderEntity[];
  readonly routes:readonly RenderRoute[];
}
export interface SceneRenderer {
  setMode(mode:RenderMode):void;
  setBattleQuality?(quality:BattleQuality):void;
  getBattleQuality?():BattleQuality;
  setBattleCameraView?(view:BattleView):void;
  setSnapshot(snapshot:RenderSnapshot):void;
  resize():void;
  zoom?(factor:number):void;
  resetView?():void;
  reloadAssets?():void;
  validateModel?(resource:ModelResource):Promise<void>;
  selectEntity?(id:string|null):void;
  dispose():void;
}
/** Resource keys are independent of renderer and gameplay identities. */
export interface VisualAsset {
  readonly key:string;
  readonly kind:VisualKind;
  readonly sprite?:{readonly uri:string;readonly frames:number};
  readonly model?:{readonly uri:string;readonly animationNames:readonly string[]};
  readonly provenance:'engineering-placeholder'|'original-authorized'|'original-created';
}
export const placeholderAssets:Readonly<Record<VisualKind,VisualAsset>>=Object.freeze({
  city:Object.freeze({key:'demo.city',kind:'city',provenance:'engineering-placeholder'}),
  general:Object.freeze({key:'demo.general',kind:'general',provenance:'engineering-placeholder'}),
  army:Object.freeze({key:'demo.army',kind:'army',provenance:'engineering-placeholder'}),
  soldier:Object.freeze({key:'demo.soldier',kind:'soldier',provenance:'engineering-placeholder'}),
});
export const MODES:readonly RenderMode[]=['classic-2d','hybrid-2.5d','full-3d'];
export const isRenderMode=(value:unknown):value is RenderMode=>MODES.includes(value as RenderMode);
