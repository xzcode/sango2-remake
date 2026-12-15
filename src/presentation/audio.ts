import {soundAsset,soundRevision,type SoundKey} from './soundPack.ts';
import {audioPreferences,DEFAULT_AUDIO,AUDIO_KEY,frequency,musicStep,musicTheme,snapshotCues,type AudioPreferences,type MusicTheme,type SoundCue} from './cues.ts';
import type {RenderSnapshot} from '../render/contracts.ts';

type Voice={node:AudioScheduledSourceNode;gain:GainNode;bus:'music'|'effects'};
export type AudioState='off'|'waiting'|'playing'|'suspended'|'unavailable';
/** WebAudio is lazy, unlocked by a real user gesture; never required for gameplay. */
export class GameAudio{
 private ctx:AudioContext|null=null;
 private master:GainNode|null=null;
 private music:GainNode|null=null;
 private effects:GainNode|null=null;
 private compressor:DynamicsCompressorNode|null=null;
 private noise:AudioBuffer|null=null;
 private voices=new Set<Voice>();
 private musicLoop:AudioBufferSourceNode|null=null;
 private musicLoopGain:GainNode|null=null;
 private musicLoopKey='';
 private previewNode:AudioBufferSourceNode|null=null;
 private previewGain:GainNode|null=null;
 private packRevision=soundRevision();
 private timer:number|null=null;
 private theme:MusicTheme='menu';
 private previous:RenderSnapshot|null=null;
 private index=0;private nextTime=0;private disposed=false;
 private cooldown=new Map<SoundCue,number>();
 private state:AudioState='off';
 private unlocking:Promise<void>|null=null;
 private listeners=new Set<(state:AudioState)=>void>();
 preferences:AudioPreferences={...DEFAULT_AUDIO};
 constructor(){
  try{this.preferences=audioPreferences(JSON.parse(localStorage.getItem(AUDIO_KEY)??'null'))}catch{}
  this.state=this.preferences.enabled?'waiting':'off';
  document.addEventListener('visibilitychange',this.visibility);
 }
 subscribe(listener:(state:AudioState)=>void){this.listeners.add(listener);listener(this.state);return ()=>this.listeners.delete(listener)}
 private report(state:AudioState){if(this.state===state)return;this.state=state;for(const f of this.listeners)f(state)}
 setPreferences(next:Partial<AudioPreferences>){
  if(this.disposed)return;
  this.preferences=audioPreferences({...this.preferences,...next});
  try{localStorage.setItem(AUDIO_KEY,JSON.stringify(this.preferences))}catch{}
  this.gains();
  if(!this.preferences.music)this.stopVoices('music');
  if(!this.preferences.music||!this.preferences.effects)this.stopPreview();
  if(!this.preferences.enabled){this.stopTimer();this.stopVoices();this.report('off');void this.ctx?.suspend().catch(()=>{})}
  else if(!this.ctx)this.report('waiting');
  else if(this.ctx.state==='running'&&!document.hidden){this.report('playing');this.startTimer()}
  else this.report('suspended');
 }
 private gains(){
  if(!this.ctx)return;const now=this.ctx.currentTime,p=this.preferences;
  for(const [node,value] of [[this.master,p.enabled?p.master:0],[this.music,p.music],[this.effects,p.effects]] as const){if(node){node.gain.cancelScheduledValues(now);node.gain.setTargetAtTime(value,now,.025)}}
 }
 async unlock():Promise<void>{
  if(this.disposed||!this.preferences.enabled||document.hidden)return;
  if(this.unlocking)return this.unlocking;
  const start=async()=>{
   try{
    if(!this.ctx){
     const C=window.AudioContext??(window as unknown as {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
     if(!C){this.report('unavailable');return}
     const ctx=this.ctx=new C();
     this.master=ctx.createGain();this.music=ctx.createGain();this.effects=ctx.createGain();
     this.compressor=ctx.createDynamicsCompressor();
     this.music.connect(this.master);this.effects.connect(this.master);this.master.connect(this.compressor);this.compressor.connect(ctx.destination);
     this.master.gain.value=this.preferences.master;this.music.gain.value=this.preferences.music;this.effects.gain.value=this.preferences.effects;
     const buf=this.noise=ctx.createBuffer(1,Math.floor(ctx.sampleRate*.26),ctx.sampleRate),d=buf.getChannelData(0);
     let seed=123456789;for(let i=0;i<d.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;d[i]=(seed/2147483648-1)*.65}
    }
    await this.ctx.resume();
    if(this.disposed||!this.preferences.enabled||document.hidden){await this.ctx.suspend();return}
    this.gains();this.report(this.ctx.state==='running'?'playing':'suspended');if(this.ctx.state==='running')this.startTimer();
   }catch{this.report('unavailable')}
  };
  this.unlocking=start();try{await this.unlocking}finally{this.unlocking=null}
 }
 private visibility=()=>{
  if(document.hidden){this.stopTimer();this.stopVoices();if(this.ctx)void this.ctx.suspend().catch(()=>{});if(this.preferences.enabled)this.report('suspended')}
  else if(this.preferences.enabled&&this.ctx)void this.unlock();
 };
 private stopTimer(){if(this.timer!==null){window.clearInterval(this.timer);this.timer=null}}
 private startTimer(){
  if(!this.ctx||this.timer!==null)return;
  this.nextTime=this.ctx.currentTime+.04;this.timer=window.setInterval(()=>this.scheduleMusic(),100);this.scheduleMusic();
 }
 /** Local audition only: one preview at a time, no campaign event or save write. */
 preview(key:SoundKey){
  const ctx=this.ctx,buffer=soundAsset(key);
  if(!ctx||ctx.state!=='running'||!buffer||!this.preferences.enabled||document.hidden)return false;
  const bus=key.startsWith('music.')?'music':'effects',dest=bus==='music'?this.music:this.effects;
  if(!dest||!this.preferences[bus])return false;
  this.stopPreview();this.stopVoices('music');
  const node=ctx.createBufferSource(),gain=ctx.createGain(),at=ctx.currentTime,duration=Math.min(buffer.duration,key.startsWith('music.')?8:12);
  node.buffer=buffer;node.connect(gain);gain.connect(dest);gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(.8,at+Math.min(.03,duration/3));gain.gain.setValueAtTime(.8,at+Math.max(duration-.06,duration/2));gain.gain.linearRampToValueAtTime(0,at+duration);
  this.previewNode=node;this.previewGain=gain;
  node.onended=()=>{if(this.previewNode===node)this.stopPreview()};
  node.start(at,0,duration);return true;
 }
 stopPreview(){
  const node=this.previewNode,gain=this.previewGain;this.previewNode=null;this.previewGain=null;
  if(node){node.onended=null;try{node.stop()}catch{}node.disconnect()}gain?.disconnect();
  if(node&&this.ctx)this.nextTime=this.ctx.currentTime+.035;
 }
 private stopLoop(){
  const node=this.musicLoop,gain=this.musicLoopGain;
  this.musicLoop=null;this.musicLoopGain=null;this.musicLoopKey='';
  if(node){try{node.stop()}catch{}node.disconnect()}gain?.disconnect();
 }
 private ensureLoop(buffer:AudioBuffer){
  const ctx=this.ctx,dest=this.music;if(!ctx||!dest)return;
  const key=this.theme+'@'+soundRevision();if(this.musicLoop&&this.musicLoopKey===key)return;
  this.stopLoop();const node=ctx.createBufferSource(),gain=ctx.createGain();node.buffer=buffer;node.loop=true;
  gain.gain.setValueAtTime(0,ctx.currentTime);gain.gain.linearRampToValueAtTime(.8,ctx.currentTime+.08);
  node.connect(gain);gain.connect(dest);node.start();this.musicLoop=node;this.musicLoopGain=gain;this.musicLoopKey=key;
 }
 /** A validated package is swapped atomically; stop old loops/voices, never replay snapshot edges. */
 refreshPack(){
  this.packRevision=soundRevision();this.stopVoices();this.index=0;
  if(this.ctx){this.nextTime=this.ctx.currentTime+.035;if(this.preferences.enabled&&this.ctx.state==='running'&&!document.hidden)this.scheduleMusic()}
 }
 private stopVoices(bus?:Voice['bus']){
  if(!bus)this.stopPreview();
  if(!bus||bus==='music')this.stopLoop();
  for(const v of [...this.voices])if(!bus||v.bus===bus){
   try{v.node.stop()}catch{}v.node.disconnect();v.gain.disconnect();this.voices.delete(v);
  }
 }
 private add(node:AudioScheduledSourceNode,bus:Voice['bus'],when:number,duration:number,volume:number){
  const ctx=this.ctx,dest=bus==='music'?this.music:this.effects;
  if(!ctx||!dest||this.voices.size>=36)return;
  const env=ctx.createGain();env.gain.setValueAtTime(0,when);env.gain.linearRampToValueAtTime(Math.max(.0001,volume),when+.012);
  env.gain.exponentialRampToValueAtTime(.0001,when+Math.max(.035,duration));node.connect(env);env.connect(dest);
  const v={node,gain:env,bus};this.voices.add(v);node.onended=()=>{this.voices.delete(v);node.disconnect();env.disconnect()};
  node.start(when);node.stop(when+Math.max(.05,duration)+.025);
 }
 private tone(hz:number,when:number,duration:number,volume:number,bus:Voice['bus'],type:OscillatorType='triangle',end=hz){
  if(!this.ctx)return;const o=this.ctx.createOscillator();o.type=type;o.frequency.setValueAtTime(hz,when);o.frequency.exponentialRampToValueAtTime(Math.max(20,end),when+duration);this.add(o,bus,when,duration,volume);
 }
 private percussion(when:number,duration=.13,volume=.12){
  if(!this.ctx||!this.noise)return;const n=this.ctx.createBufferSource();n.buffer=this.noise;this.add(n,'effects',when,Math.min(.25,duration),volume);
 }
 private scheduleMusic(){
  const ctx=this.ctx;if(!ctx||ctx.state!=='running'||!this.preferences.enabled||document.hidden)return;
  if(this.packRevision!==soundRevision()){
   this.packRevision=soundRevision();this.stopVoices();this.index=0;this.nextTime=ctx.currentTime+.035;
  }
  if(this.previewNode)return;
  if(!this.preferences.music){this.stopLoop();this.nextTime=ctx.currentTime+.035;return}
  const replacement=soundAsset(`music.${this.theme}`);
  if(replacement){this.ensureLoop(replacement);return}
  this.stopLoop();
  if(this.nextTime<ctx.currentTime-.2)this.nextTime=ctx.currentTime+.03;
  for(let count=0;count<4&&this.nextTime<ctx.currentTime+.22;count++){
   const step=musicStep(this.theme,this.index++),at=this.nextTime;
   if(this.preferences.music>0){
    if(step.note!==null){this.tone(frequency(step.note),at,step.duration*.84,.075,'music','triangle');this.tone(frequency(step.note+12),at,.12,.017,'music','sine')}
    if(step.bass!==null)this.tone(frequency(step.bass),at,step.duration*3.3,.047,'music','sine');
    if(step.accent)this.tone(92,at,.13,.065,'music','sine',43);
   }
   this.nextTime+=step.duration;
  }
 }
 update(snapshot:RenderSnapshot,live:boolean){
  const theme=musicTheme(snapshot,live);
  if(theme!==this.theme){this.theme=theme;this.index=0;this.stopVoices('music');if(this.ctx)this.nextTime=this.ctx.currentTime+.035}
  for(const cue of snapshotCues(this.previous,snapshot))if(live)this.play(cue);
  this.previous=snapshot;
 }
 /** Clear comparison baseline on explicit save restoration/import to avoid replaying old events. */
 resetBaseline(){this.previous=null}
 play(cue:SoundCue){
  const ctx=this.ctx;if(!ctx||ctx.state!=='running'||!this.preferences.enabled||!this.preferences.effects||document.hidden)return;
  const now=ctx.currentTime,interval=cue==='impact'||cue==='clash'?.15:.075;
  if(now-(this.cooldown.get(cue)??-Infinity)<interval)return;this.cooldown.set(cue,now);
  const replacement=soundAsset(`cue.${cue}`);
  if(replacement){
   if(!this.effects||this.voices.size>=36)return;
   const node=ctx.createBufferSource(),gain=ctx.createGain(),at=now+.012;
   node.buffer=replacement;
   const duration=replacement.duration,fade=Math.min(.02,duration/3),end=at+duration;
   gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(.8,at+fade);gain.gain.setValueAtTime(.8,Math.max(at+fade,end-fade));gain.gain.linearRampToValueAtTime(0,end);
   node.connect(gain);gain.connect(this.effects);
   const v:Voice={node,gain,bus:'effects'};this.voices.add(v);node.onended=()=>{this.voices.delete(v);node.disconnect();gain.disconnect()};
   node.start(at);node.stop(end+.01);return;
  }
  const tone=(n:number,d=.18,v=.11,offset=0,type:OscillatorType='triangle',end=n)=>this.tone(frequency(n),now+.012+offset,d,v,'effects',type,frequency(end));
  switch(cue){
   case 'click':tone(79,.07,.045);break;
   case 'confirm':tone(67,.18,.10);tone(74,.22,.09,.075);break;
   case 'march':tone(47,.18,.11,0,'sine',38);tone(47,.19,.09,.13,'sine',38);break;
   case 'battle':tone(45,.42,.13,0,'triangle');tone(52,.4,.09,.11);tone(57,.5,.10,.23);break;
   case 'cast':tone(62,.30,.10,0,'sine',81);tone(74,.36,.07,.06,'triangle',86);break;
   case 'heal':tone(69,.21,.08);tone(76,.27,.08,.10);tone(81,.34,.06,.18);break;
   case 'summon':tone(50,.24,.11);tone(57,.26,.08,.08);tone(62,.22,.07,.16);break;
   case 'clash':this.percussion(now+.01,.10,.055);tone(83,.07,.035,0,'triangle',64);break;
   case 'impact':this.percussion(now+.01,.15,.1);tone(48,.16,.11,0,'sine',29);break;
   case 'win':[60,64,67,72].forEach((n,i)=>tone(n,.34,.09,i*.12));break;
   case 'loss':[62,58,55,50].forEach((n,i)=>tone(n,.38,.07,i*.15));break;
   case 'draw':tone(57,.3,.08);tone(62,.35,.07,.16);break;
  }
 }
 dispose(){
  if(this.disposed)return;this.disposed=true;document.removeEventListener('visibilitychange',this.visibility);this.stopTimer();this.stopVoices();this.listeners.clear();void this.ctx?.close().catch(()=>{});
 }
}
