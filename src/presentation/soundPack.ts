import {safeLocalPath,indexPackFiles,selectedPackFiles,type LocalPackFile} from './localPackStore.ts';
import type {MusicTheme,SoundCue} from './cues.ts';
export const SOUND_MANIFEST='sango2-sound-pack.json';
export const MUSIC_KEYS=['menu','strategy','battle'] as const satisfies readonly MusicTheme[];
export const CUE_KEYS=['click','confirm','march','battle','cast','heal','summon','clash','impact','win','loss','draw'] as const satisfies readonly SoundCue[];
export type SoundKey=`music.${MusicTheme}`|`cue.${SoundCue}`;
const keys=new Set<string>([...MUSIC_KEYS.map(k=>'music.'+k),...CUE_KEYS.map(k=>'cue.'+k)]);
const MAX_BYTES=48*1024*1024,MAX_FILE=16*1024*1024,MAX_SAMPLES=24*1024*1024;
export type SoundManifest={format:'sango2-sound-pack';version:1;name:string;assets:{key:SoundKey;file:string}[]};
export function parseSoundManifest(value:unknown):SoundManifest{
 if(!value||typeof value!=='object')throw Error('音频清单无效');
 const m=value as Partial<SoundManifest>;
 if(m.format!=='sango2-sound-pack'||m.version!==1||typeof m.name!=='string'||!m.name.trim()||m.name.length>80||!Array.isArray(m.assets)||!m.assets.length||m.assets.length>keys.size)throw Error('音频包格式或条目数量无效');
 const seen=new Set<string>();
 const assets=m.assets.map(a=>{
  if(!a||typeof a!=='object'||typeof a.key!=='string'||!keys.has(a.key)||seen.has(a.key)||!safeLocalPath(a.file)||!/\.(wav|ogg|mp3)$/i.test(a.file))throw Error('无效或重复音频键/路径');
  seen.add(a.key);return {key:a.key,file:a.file};
 });
 return {format:'sango2-sound-pack',version:1,name:m.name.trim(),assets};
}
export function soundMime(b:Uint8Array):string|null{
 const chars=(start:number,end:number)=>String.fromCharCode(...b.slice(start,end));
 if(b.length>=12&&chars(0,4)==='RIFF'&&chars(8,12)==='WAVE')return 'audio/wav';
 if(b.length>=4&&chars(0,4)==='OggS')return 'audio/ogg';
 if(b.length>=3&&chars(0,3)==='ID3'||b.length>=2&&b[0]===255&&(b[1]&224)===224&&(b[1]&24)!==8&&(b[1]&6)!==0)return 'audio/mpeg';
 return null;
}
type Pack={name:string;assets:Map<SoundKey,AudioBuffer>;files:LocalPackFile[]};
let active:Pack|null=null,revision=0,request=0;
export const soundRevision=()=>revision;
export const soundPackInfo=()=>active?{name:active.name,count:active.assets.size}:null;
export const soundKeys=()=>[...active?.assets.keys()??[]].sort();
export const soundPackFiles=():readonly LocalPackFile[]=>active?.files.map(f=>({...f}))??[];
export const soundAsset=(key:SoundKey):AudioBuffer|undefined=>active?.assets.get(key);
export function clearSoundPack(){request++;active=null;revision++}
export function importSoundPack(files:readonly File[]){return loadSoundPack(selectedPackFiles(files))}
export async function loadSoundPack(files:readonly LocalPackFile[]){
 const sequence=++request,byPath=indexPackFiles(files,128),manifest=byPath.get(SOUND_MANIFEST);
 if(!manifest||manifest.size>256*1024)throw Error('缺少或无效音频清单 '+SOUND_MANIFEST);
 const m=parseSoundManifest(JSON.parse(await manifest.text()));
 const C=globalThis.OfflineAudioContext??(globalThis as unknown as {webkitOfflineAudioContext?:typeof OfflineAudioContext}).webkitOfflineAudioContext;
 if(!C)throw Error('当前浏览器不支持本地音频解码');
 // Decode to a bounded sample rate without starting any audible context.
 const context=new C(1,1,32000);
 const decoded=new Map<string,AudioBuffer>(),assets=new Map<SoundKey,AudioBuffer>();
 let bytes=0,samples=0;
 for(const entry of m.assets){
  if(sequence!==request)throw Error('音频包导入已取消');
  let buffer=decoded.get(entry.file);
  if(!buffer){
   const file=byPath.get(entry.file);
   if(!file||!file.size||file.size>MAX_FILE)throw Error('文件缺失或超过单文件大小限制：'+entry.file);
   bytes+=file.size;if(bytes>MAX_BYTES)throw Error('音频包超过总大小限制');
   const mime=soundMime(new Uint8Array(await file.slice(0,16).arrayBuffer()));if(!mime)throw Error('仅支持 WAV/Ogg/MP3 音频');
   buffer=await context.decodeAudioData(await file.arrayBuffer());
   samples+=buffer.length*buffer.numberOfChannels;
   if(!Number.isFinite(buffer.duration)||buffer.duration<=0||buffer.duration>180||buffer.numberOfChannels<1||buffer.numberOfChannels>2||samples>MAX_SAMPLES)throw Error('音频时长、声道或解码采样预算超限');
   decoded.set(entry.file,buffer);
  }
  if(entry.key.startsWith('cue.')&&buffer.duration>12)throw Error('音效不得超过12秒：'+entry.key);
  assets.set(entry.key,buffer);
 }
 if(sequence!==request)throw Error('音频包导入已取消');
 const stored=[{path:SOUND_MANIFEST,blob:new Blob([JSON.stringify(m)],{type:'application/json'})},...[...decoded.keys()].map(path=>({path,blob:byPath.get(path)!}))];
 active={name:m.name,assets,files:stored};revision++;
 return {name:m.name,count:assets.size};
}
