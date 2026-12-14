// Bounded remake executors, classified using GDD R6.0 family IDs and
// representative outcomes (chapters 46–48). Pulse count/area/placement are
// explicit engineering parameters, NOT recovered original wrapper arguments.
export type ExtraMagicKind='area'|'sweep'|'trap'|'strike'|'volley'|'burst'|'combo'|'orbit'|'charge'|'hazard'|'duel';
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
 42:p('burst',1,0,'general'),43:p('burst',6,0,'general'),44:p('combo',3,2,'field'),
 // Final batch: distinct movement, rotation, strikes and persistent fields.
 // F25 radial fire, F26 rotating lamps, F27 taiji rings.
 53:p('orbit',4,2,'field'),67:p('orbit',6,2,'field'),
 54:p('orbit',4,1,'field'),77:p('orbit',5,2,'field'),89:p('orbit',6,2,'field'),103:p('orbit',8,3,'field'),
 56:p('orbit',3,2,'field'),78:p('orbit',5,3,'field'),
 // F29 ground spears, F30 ice spikes, F31 chariots, F32 sacred swords.
 61:p('burst',3,1,'field'),73:p('burst',4,2,'field'),93:p('burst',6,2,'field'),
 63:p('burst',3,1,'field'),76:p('burst',4,2,'field'),97:p('burst',6,2,'field'),
 65:p('charge',1,2,'lane'),82:p('charge',4,2,'lane'),
 66:p('volley',2,1,'lane'),84:p('volley',3,1,'lane'),98:p('volley',5,2,'lane'),
 // F33 rolling stones, F34 dragon cannon, F35 fire oxen.
 68:p('charge',2,1,'lane'),79:p('charge',3,2,'lane'),94:p('charge',4,3,'lane'),
 69:p('volley',2,2,'lane'),74:p('volley',3,2,'lane'),90:p('volley',4,3,'lane'),
 70:p('charge',2,2,'lane'),92:p('charge',3,3,'lane'),108:p('charge',4,4,'lane'),
 // F37 timed array; F38 heavy slashes; F39 rotating blades; F40 clone strikes.
 80:p('hazard',4,2,'field'),88:p('burst',3,2,'general'),109:p('burst',5,3,'general'),
 95:p('orbit',6,2,'field'),96:p('duel',5,0,'general'),
 // F41 flame walls, F42 converging fire pillars, F43 frenzy, F44 finale.
 99:p('hazard',4,0,'lane'),106:p('hazard',6,0,'lane'),102:p('burst',4,2,'general'),
 104:p('duel',8,0,'general'),110:p('combo',3,3,'field')
});
export function extraProfile(sequence:number):EffectProfile|undefined{return EXTRA_MAGIC[sequence]}

export const BATCH3_MAGIC=Object.freeze([4,6,7,8,9,11,14,15,16,20,22,23,24,28,30,32,34,35,36,39,42,43,44,45,46,47,48,49,50,55,62,64,72,83,85,86,87,91,105,107]);
export const isBatch3Magic=(sequence:number)=>BATCH3_MAGIC.includes(sequence);

export const BATCH4_MAGIC=Object.freeze([53,54,56,61,63,65,66,67,68,69,70,73,74,76,77,78,79,80,82,84,88,89,90,92,93,94,95,96,97,98,99,102,103,104,106,108,109,110]);
export const isBatch4Magic=(sequence:number)=>BATCH4_MAGIC.includes(sequence);
