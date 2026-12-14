import type {RenderSnapshot} from '../render/contracts.ts';
export type SoundCue='click'|'confirm'|'march'|'battle'|'cast'|'heal'|'summon'|'clash'|'impact'|'win'|'loss'|'draw';
export type MusicTheme='menu'|'strategy'|'battle';
export type AudioPreferences={enabled:boolean;music:number;effects:number;master:number};
export const AUDIO_KEY='sango2-remake.audio.v1';
export const DEFAULT_AUDIO:Readonly<AudioPreferences>=Object.freeze({enabled:false,music:.45,effects:.65,master:.7});
export function audioPreferences(value:unknown):AudioPreferences{
 const v=value&&typeof value==='object'?value as Partial<AudioPreferences>:{};
 const level=(n:unknown,fallback:number)=>typeof n==='number'&&Number.isFinite(n)?Math.max(0,Math.min(1,n)):fallback;
 return {enabled:typeof v.enabled==='boolean'?v.enabled:DEFAULT_AUDIO.enabled,music:level(v.music,DEFAULT_AUDIO.music),effects:level(v.effects,DEFAULT_AUDIO.effects),master:level(v.master,DEFAULT_AUDIO.master)};
}
export const musicTheme=(snapshot:RenderSnapshot|null,live:boolean):MusicTheme=>!live?'menu':snapshot?.scene==='battle'?'battle':'strategy';
const identity=(s:RenderSnapshot)=>[s.worldId,s.scene,s.sceneId??''].join('/');
/** Snapshot edges only. No gameplay writes, no per-actor sound storms, no replay on mode switch. */
export function snapshotCues(previous:RenderSnapshot|null,next:RenderSnapshot):SoundCue[]{
 if(!previous||previous.worldId!==next.worldId||next.revision<previous.revision)return [];
 if(identity(previous)!==identity(next))return next.scene==='battle'&&previous.scene==='strategy'?['battle']:[];
 if(previous.revision===next.revision)return [];
 const cues:SoundCue[]=[];
 const push=(cue:SoundCue)=>{if(!cues.includes(cue))cues.push(cue)};
 if(next.scene==='battle'){
  if(next.battleOutcome&&!previous.battleOutcome)push(next.battleOutcome);
  const oldEffects=new Set((previous.effects??[]).map(e=>e.id));
  for(const e of next.effects??[])if(!oldEffects.has(e.id)){
   if(e.kind==='cast')push('cast');
   else if(e.kind==='heal')push('heal');
   else if(e.kind==='summon')push('summon');
   else push('impact');
  }
  const old=previous.hud?.sides,now=next.hud?.sides;
  if(old&&now&&now.some((s,i)=>s.hp<old[i].hp||s.troops<old[i].troops))push('impact');
  const actions=new Map(previous.entities.map(e=>[e.id,e.action]));
  if(next.entities.some(e=>e.action==='attack'&&actions.get(e.id)!=='attack'))push('clash');
 }else if(next.scene==='strategy'){
  if(next.hud?.ending&&!previous.hud?.ending)push(next.hud.ending==='victory'?'win':'loss');
  const before=new Map(previous.entities.map(e=>[e.id,e]));
  if(next.entities.some(e=>e.kind==='army'&&e.side===0&&!before.has(e.id)))push('march');
  if(next.entities.some(e=>e.kind==='city'&&before.has(e.id)&&before.get(e.id)!.side!==0&&e.side===0))push('confirm');
 }
 return cues.slice(0,3);
}
export type MusicStep={note:number|null;bass:number|null;duration:number;accent:boolean};
/** Original short pentatonic motifs; no recorded or third-party musical content. */
const THEMES:Readonly<Record<MusicTheme,{notes:readonly (number|null)[];bass:readonly number[];step:number}>>=Object.freeze({
 menu:{notes:[62,null,65,67,69,null,67,65,62,60,62,null,65,69,67,null],bass:[38,45,43,45],step:.52},
 strategy:{notes:[60,62,64,null,67,69,67,64,62,null,64,67,69,67,62,null],bass:[36,43,45,43],step:.47},
 battle:{notes:[57,57,60,62,64,null,62,60,57,60,64,67,64,62,60,55],bass:[33,36,38,36],step:.29},
});
export function musicStep(theme:MusicTheme,index:number):MusicStep{
 const t=THEMES[theme],i=((Math.trunc(index)%16)+16)%16;
 return {note:t.notes[i],bass:i%4===0?t.bass[Math.floor(i/4)]:null,duration:t.step,accent:theme==='battle'&&i%4===0};
}
export const frequency=(note:number)=>440*Math.pow(2,(note-69)/12);
