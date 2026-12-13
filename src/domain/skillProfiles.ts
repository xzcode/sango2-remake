// Bounded remake executors, classified using GDD R6.0 family IDs and
// representative outcomes (chapters 46–48). Pulse count/area/placement are
// explicit engineering parameters, NOT recovered original wrapper arguments.
export type ExtraMagicKind='area'|'sweep'|'trap'|'strike';
export type EffectProfile=Readonly<{kind:ExtraMagicKind;pulses:number;radius:number;target:'soldier'|'general'|'lane'|'field'}>;
const p=(kind:ExtraMagicKind,pulses:number,radius:number,target:EffectProfile['target']):EffectProfile=>Object.freeze({kind,pulses,radius,target});
export const EXTRA_MAGIC:Readonly<Record<number,EffectProfile>>=Object.freeze({
 // F03 underground springs: localized soldier-focused eruptions.
 3:p('area',3,1,'soldier'),18:p('area',4,1,'soldier'),26:p('area',5,2,'soldier'),
 // F10 flame dragon: moving wave, soldier collision and source ATTACK to the general.
 10:p('sweep',1,1,'lane'),21:p('sweep',1,2,'lane'),29:p('sweep',1,2,'lane'),33:p('sweep',1,3,'lane'),41:p('sweep',1,4,'lane'),
 // F12 interceptor: eight persistent positions, three contact events each.
 12:p('trap',8,0,'field'),27:p('trap',8,0,'field'),40:p('trap',8,0,'field'),
 // F14 dragon callback: bounded localized strike at current enemy general.
 25:p('strike',1,2,'general'),
 // F15 quake, F24 whirlwinds, F36 gates: soldier-focused pulsed area effects.
 38:p('area',4,3,'soldier'),
 51:p('area',3,2,'soldier'),75:p('area',4,2,'soldier'),100:p('area',5,3,'soldier'),
 71:p('area',4,2,'soldier'),101:p('area',5,3,'soldier')
});
export function extraProfile(sequence:number):EffectProfile|undefined{return EXTRA_MAGIC[sequence]}
