// Bounded remake executors, classified using GDD R6.0 family IDs and
// representative outcomes (chapters 46–48). Pulse count/area/placement are
// explicit engineering parameters, NOT recovered original wrapper arguments.
export type ExtraMagicKind='area'|'sweep'|'trap'|'strike'|'volley'|'burst'|'combo';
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
 71:p('area',4,2,'soldier'),101:p('area',5,3,'soldier'),
 // Batch 3. Geometry, pulse budgets and divided HP damage are remake policies.
 // F04 arrows, F06 rolling wheels, F07 tiger roar, F19 repeating crossbow, F23 crescent.
 4:p('volley',2,1,'lane'),15:p('volley',3,1,'lane'),30:p('volley',4,2,'lane'),
 45:p('volley',2,0,'lane'),72:p('volley',3,1,'lane'),87:p('volley',4,1,'lane'),
 6:p('volley',2,2,'lane'),20:p('volley',3,2,'lane'),35:p('volley',4,3,'lane'),
 7:p('volley',1,2,'lane'),16:p('volley',2,2,'lane'),23:p('volley',3,3,'lane'),
 46:p('volley',2,0,'general'),62:p('volley',3,0,'general'),85:p('volley',4,0,'general'),
 50:p('volley',1,1,'lane'),83:p('volley',2,2,'lane'),107:p('volley',3,3,'lane'),
 // F08 explosive thunder, F11 fire waves, F20 stone/sword eruptions.
 8:p('burst',3,1,'field'),24:p('burst',4,2,'field'),32:p('burst',5,2,'field'),
 11:p('burst',3,1,'field'),34:p('burst',4,2,'field'),36:p('burst',5,3,'field'),
 47:p('burst',2,1,'field'),55:p('burst',3,2,'field'),64:p('burst',4,2,'field'),
 // F09 lightning, F21 falling stone, F22 blade storm: soldier-focused domain.
 9:p('area',2,1,'soldier'),14:p('area',3,1,'soldier'),22:p('area',4,2,'soldier'),28:p('area',5,2,'soldier'),39:p('area',6,3,'soldier'),
 48:p('area',3,1,'soldier'),91:p('area',4,2,'soldier'),105:p('area',5,3,'soldier'),
 49:p('area',3,1,'soldier'),86:p('area',5,2,'soldier'),
 // F16/F17 targeted thunder; F18 distinct multi-stage combination.
 42:p('burst',1,0,'general'),43:p('burst',6,0,'general'),44:p('combo',3,2,'field')
});
export function extraProfile(sequence:number):EffectProfile|undefined{return EXTRA_MAGIC[sequence]}

export const BATCH3_MAGIC=Object.freeze([4,6,7,8,9,11,14,15,16,20,22,23,24,28,30,32,34,35,36,39,42,43,44,45,46,47,48,49,50,55,62,64,72,83,85,86,87,91,105,107]);
export const isBatch3Magic=(sequence:number)=>BATCH3_MAGIC.includes(sequence);
