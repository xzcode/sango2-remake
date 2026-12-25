import type {SkillImpact} from './skills.ts';
import type {BattleState,Unit} from './battle.ts';
export type CombatCueKind='attack'|'hit'|'miss'|'skill-hit';
export type CombatPoint=Readonly<{id:string;x:number;y:number;side:0|1;kind:Unit['kind']}>;
export type CombatCue=Readonly<{id:string;tick:number;kind:CombatCueKind;actor?:CombatPoint;target:CombatPoint;damage?:number;lethal?:boolean;skill?:SkillImpact}>;
const traces=new WeakMap<BattleState,readonly CombatCue[]>();
const point=(u:Unit):CombatPoint=>({id:u.id,x:u.x,y:u.y,side:u.side,kind:u.kind});
/** Transient presentation trace only. Never enters save data, RNG or battle rules.
 * Keep the most recent four ticks, not an entire history on accelerated steps. */
export class CombatTrace{
 private events:CombatCue[]=[];
 private ordinal=0;
 private tick=0;
 begin(tick:number){this.tick=tick;this.ordinal=0;this.events=this.events.filter(e=>e.tick>=tick-3);}
 emit(b:BattleState,kind:CombatCueKind,target:Unit,actor?:Unit,damage?:number,lethal?:boolean,skill?:SkillImpact){
  if(this.events.length>=4096)return;
  this.events.push({id:b.id+'/cue/'+this.tick+'/'+this.ordinal++,tick:this.tick,kind,target:point(target),...(actor?{actor:point(actor)}:{}),...(damage!==undefined?{damage}:{}),...(lethal!==undefined?{lethal}:{}),...(skill?{skill}:{})});
 }
 finish(b:BattleState){traces.set(b,this.events.slice());}
}
export function battleCombatCues(b:BattleState):readonly CombatCue[]{return traces.get(b)??[];}
