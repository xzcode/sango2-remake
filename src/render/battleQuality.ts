/** Presentation-only quality. Scaling is Babylon's CSS-to-render-buffer divisor,
 * not a simulation time scale. Desktop auto retains the original full resolution. */
export const BATTLE_QUALITIES=['auto','full','balanced'] as const;
export type BattleQuality=typeof BATTLE_QUALITIES[number];
export const isBattleQuality=(v:unknown):v is BattleQuality=>BATTLE_QUALITIES.includes(v as BattleQuality);
export const QUALITY_STORAGE_KEY='sango2-remake.battle-quality';
const scales=[1,1.25,1.5] as const;
export function readBattleQuality(params:URLSearchParams,saved:unknown):BattleQuality{
 const requested=params.get('battleQuality');
 return isBattleQuality(requested)?requested:isBattleQuality(saved)?saved:'auto';
}
/** Private candidate packs remain opt-in; explicit per-layer 0 always wins. */
export function candidateEnabled(params:URLSearchParams,key:string){
 const value=params.get(key);return value===null?params.get('candidateBattle')==='1':value==='1';
}
export class BattleQualityController{
 private mode:BattleQuality;
 private battle=false;private touch=false;
 private step=0;private samples:number[]=[];private slow=0;private fast=0;
 private mean=0;private p90=0;
 constructor(mode:BattleQuality='auto'){this.mode=mode;}
 configure(mode:BattleQuality,battle:boolean,touch:boolean){
  if(mode===this.mode&&battle===this.battle&&touch===this.touch)return false;
  const old=this.scale;this.mode=mode;this.battle=battle;this.touch=touch;
  this.step=battle&&mode==='balanced'?1:0;this.resetSamples();
  return old!==this.scale;
 }
 resetSamples(){this.samples=[];this.slow=this.fast=0;this.mean=this.p90=0;}
 observe(ms:number):boolean{
  if(!this.battle||!Number.isFinite(ms)||ms<=0)return false;
  // A background-tab suspension is not a performance sample.
  if(ms>1000){this.resetSamples();return false;}
  this.samples.push(ms);if(this.samples.length<30)return false;
  this.mean=this.samples.reduce((a,b)=>a+b,0)/this.samples.length;
  const sorted=[...this.samples].sort((a,b)=>a-b);this.p90=sorted[Math.ceil(sorted.length*.9)-1];this.samples=[];
  if(this.mode!=='auto'||!this.touch)return false;
  const old=this.step;
  if(this.mean>42||this.p90>65){this.slow++;this.fast=0;}
  else if(this.mean<23&&this.p90<34){this.fast++;this.slow=0;}
  else this.slow=this.fast=0;
  if(this.slow>=2&&this.step<scales.length-1){this.step++;this.slow=this.fast=0;}
  if(this.fast>=4&&this.step>0){this.step--;this.slow=this.fast=0;}
  return old!==this.step;
 }
 get scale(){return this.battle?scales[this.step]:1;}
 get diagnostics(){return {mode:this.mode,active:this.battle,touch:this.touch,scale:this.scale,meanFrameMs:this.mean,p90FrameMs:this.p90};}
}
