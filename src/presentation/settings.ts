import {isBattleQuality,QUALITY_STORAGE_KEY,type BattleQuality} from '../render/battleQuality.ts';
import {mountCharacterWorkshop} from './characterWorkshop.ts';
import type {ScenarioSource} from '../domain/campaign.ts';
import {clearModelPack,importModelPack,loadModelPack,modelPackInfo,modelPackFiles,modelKeys,MODEL_MANIFEST,type ModelValidator} from '../render/modelPack.ts';
import {GameAudio,type AudioState} from './audio.ts';
import {clearAssetPack,importAssetPack,loadAssetPack,packInfo,assetPackFiles,assetKeys,PACK_MANIFEST} from '../render/assetPack.ts';
import {clearSoundPack,importSoundPack,loadSoundPack,soundPackInfo,soundPackFiles,soundKeys,SOUND_MANIFEST,type SoundKey} from './soundPack.ts';
import {installPack,readInstalledPack,removeInstalledPack,type LocalPackFile,type PackKind} from './localPackStore.ts';
const LABELS:Record<AudioState,string>={off:'声音已关闭',waiting:'等待点击开启音频',playing:'音频已启用',suspended:'音频暂停',unavailable:'设备音频不可用'};
type Info={name:string;count:number};
type PackageAdapter={kind:PackKind;prefix:string;label:string;manifest:string;info:()=>Info|null;files:()=>readonly LocalPackFile[];keys:()=>string[];load:(files:readonly File[])=>Promise<Info>;restore:(files:readonly LocalPackFile[])=>Promise<Info>;clear:()=>void;changed:()=>void};
const SOUND_LABELS:Record<SoundKey,string>={
 'music.menu':'主菜单音乐','music.strategy':'战略音乐','music.battle':'战斗音乐',
 'cue.click':'点击','cue.confirm':'确认','cue.march':'出征','cue.battle':'进入战斗','cue.cast':'施法','cue.heal':'恢复','cue.summon':'补兵','cue.clash':'兵器碰撞','cue.impact':'命中','cue.win':'胜利','cue.loss':'失败','cue.draw':'平局'
};
function packageSection(prefix:string,title:string,help:string,accept:string,reset:string){
 return '<section class="media-pack-section"><div class="pack-heading"><h3>'+title+'</h3><span id="'+prefix+'-badge" class="pack-badge">内置</span></div><p class="muted">'+help+'</p><label for="'+prefix+'-folder">素材目录</label><input type="file" id="'+prefix+'-folder" webkitdirectory multiple><label for="'+prefix+'-files">或多选同目录文件（平铺包）</label><input type="file" id="'+prefix+'-files" multiple accept="'+accept+'"><p id="'+prefix+'-status" role="status">使用内置原创程序素材</p><p class="muted" id="'+prefix+'-installed">尚未安装到本机</p><details id="'+prefix+'-details" hidden><summary>已替换资源</summary><div id="'+prefix+'-keys" class="pack-keys"></div></details><div class="actions"><button id="'+prefix+'-install" disabled>安装到本机</button><button id="'+prefix+'-reset">'+reset+'</button></div></section>';
}
export function mountPresentationSettings(parent:HTMLElement,audio:GameAudio,changed:()=>void,pause:()=>void,validateModel:ModelValidator=async()=>{throw Error('WebGL 不可用')},getSources:()=>{scenarios:readonly ScenarioSource[];fingerprint:string|null}=()=>({scenarios:[],fingerprint:null}),quality?:{get:()=>BattleQuality;set:(value:BattleQuality)=>void}){
 const dialog=document.createElement('dialog');dialog.id='presentation-settings';dialog.className='presentation-settings';
 dialog.innerHTML='<div class="settings-heading"><div><small>表现层 · 本机设置</small><h2>游戏设置</h2></div><button id="settings-close" aria-label="关闭设置">关闭</button></div><section><h3>声音</h3><label class="sound-toggle"><input id="audio-enabled" type="checkbox"> 启用音乐与音效</label><p id="audio-status" role="status"></p><label for="audio-master">总音量 <output id="audio-master-value"></output></label><input id="audio-master" type="range" min="0" max="100" step="1"><label for="audio-music">背景音乐 <output id="audio-music-value"></output></label><input id="audio-music" type="range" min="0" max="100" step="1"><label for="audio-effects">战斗及界面音效 <output id="audio-effects-value"></output></label><input id="audio-effects" type="range" min="0" max="100" step="1"><button id="audio-test">试听确认音效</button></section>'
  +(quality?'<section><h3>战场画质</h3><label for="battle-quality">渲染清晰度</label><select id="battle-quality"><option value="auto">自动（触屏设备按负载调整）</option><option value="full">清晰（原尺寸）</option><option value="balanced">流畅（80%渲染分辨率）</option></select><p class="muted">只调整战场画布与骨骼细节级别，不改变兵力、指挥、战斗速度或存档。</p></section>':'')
  +packageSection('art-pack','本地美术包','选择含 '+PACK_MANIFEST+' 和授权或原创位图的目录。导入可立即预览，安装后下次打开自动恢复。','.json,.png,.jpg,.jpeg,.webp','恢复内置素材')
  +'<div id="character-workshop-host"></div>'
  +packageSection('model-pack','本地 3D 模型包','选择含 '+MODEL_MANIFEST+' 的自包含 GLB 2.0 模型目录，完整3D模式生效。外部士兵同屏上限64，超出使用内置模型。','.json,.glb','恢复内置模型')
  +packageSection('sound-pack','本地音频包','选择含 '+SOUND_MANIFEST+' 的目录。支持独立替换3个音乐主题和12类音效。','.json,.wav,.ogg,.mp3','恢复内置音频')
  +'<section id="sound-audition" hidden><h3>音频素材试听</h3><label for="sound-preview-key">选择已导入音频</label><select id="sound-preview-key"></select><div class="actions"><button id="sound-preview">试听</button><button id="sound-preview-stop">停止试听</button></div></section><p class="muted">安装只写入当前浏览器的本机存储（清理站点数据可能移除）。媒体不上传、不进入V11战役存档；恢复内置将移除本机安装。</p>';
 parent.append(dialog);
 const el=<T extends HTMLElement=HTMLElement>(id:string)=>dialog.querySelector<T>('#'+id)!;
 const enabled=el<HTMLInputElement>('audio-enabled'),status=el('audio-status'),test=el<HTMLButtonElement>('audio-test');
 const qualitySelect=quality?el<HTMLSelectElement>('battle-quality'):null;
 if(qualitySelect&&quality){qualitySelect.value=quality.get();qualitySelect.onchange=()=>{const value=qualitySelect.value;if(!isBattleQuality(value))return;quality.set(value);try{localStorage.setItem(QUALITY_STORAGE_KEY,value)}catch{}};}
 let currentState:AudioState='off';
 const sync=()=>{
  enabled.checked=audio.preferences.enabled;if(qualitySelect&&quality)qualitySelect.value=quality.get();
  for(const name of ['master','music','effects'] as const){const v=Math.round(audio.preferences[name]*100);el<HTMLInputElement>('audio-'+name).value=String(v);el('audio-'+name+'-value').textContent=v+'%'}
  status.textContent=LABELS[currentState];test.disabled=!audio.preferences.enabled;el<HTMLButtonElement>('sound-preview').disabled=!audio.preferences.enabled;
 };
 audio.subscribe(state=>{currentState=state;sync()});sync();
 enabled.onchange=()=>{audio.setPreferences({enabled:enabled.checked});if(enabled.checked)void audio.unlock();sync()};
 for(const name of ['master','music','effects'] as const){const slider=el<HTMLInputElement>('audio-'+name);slider.oninput=()=>{audio.setPreferences({[name]:Number(slider.value)/100});el('audio-'+name+'-value').textContent=slider.value+'%'};slider.onchange=()=>{if(audio.preferences.enabled)void audio.unlock()}}
 test.onclick=async()=>{await audio.unlock();audio.play('confirm')};
 el('settings-close').onclick=()=>dialog.close();dialog.addEventListener('close',()=>audio.stopPreview());
 const preview=el<HTMLSelectElement>('sound-preview-key');
 function refreshSound(){
  const before=preview.value;preview.replaceChildren();
  for(const k of soundKeys()){const option=document.createElement('option');option.value=k;option.textContent=SOUND_LABELS[k as SoundKey]+' · '+k;preview.append(option)}
  if(Array.from(preview.options).some(o=>o.value===before))preview.value=before;
  el('sound-audition').hidden=!preview.options.length;
 }
 el('sound-preview').onclick=async()=>{if(!preview.value)return;await audio.unlock();audio.preview(preview.value as SoundKey)};
 el('sound-preview-stop').onclick=()=>audio.stopPreview();
 const adapters:PackageAdapter[]=[
  {kind:'art',prefix:'art-pack',label:'美术包',manifest:PACK_MANIFEST,info:packInfo,files:assetPackFiles,keys:assetKeys,load:importAssetPack,restore:loadAssetPack,clear:clearAssetPack,changed},
  {kind:'model',prefix:'model-pack',label:'模型包',manifest:MODEL_MANIFEST,info:modelPackInfo,files:modelPackFiles,keys:modelKeys,load:files=>importModelPack(files,validateModel),restore:files=>loadModelPack(files,validateModel),clear:clearModelPack,changed},
  {kind:'sound',prefix:'sound-pack',label:'音频包',manifest:SOUND_MANIFEST,info:soundPackInfo,files:soundPackFiles,keys:soundKeys,load:importSoundPack,restore:loadSoundPack,clear:clearSoundPack,changed:()=>{audio.refreshPack();refreshSound()}}
 ];
 let workshop:ReturnType<typeof mountCharacterWorkshop>|null=null;
 function manager(a:PackageAdapter){
  const folder=el<HTMLInputElement>(a.prefix+'-folder'),flat=el<HTMLInputElement>(a.prefix+'-files');
  const install=el<HTMLButtonElement>(a.prefix+'-install'),reset=el<HTMLButtonElement>(a.prefix+'-reset'),output=el(a.prefix+'-status');
  let busy=false,installed:string|null=null,installedCurrent=false,storageError=false;
  function draw(){
   const info=a.info();folder.disabled=flat.disabled=reset.disabled=busy;
   install.disabled=busy||!info||installedCurrent;
   el(a.prefix+'-badge').textContent=info?(installedCurrent?'已安装':'会话预览'):'内置';
   el(a.prefix+'-installed').textContent=storageError?'本机安装状态不可确认（仍可会话预览）':installed?'本机已安装：'+installed:'尚未安装到本机';
   const keys=el(a.prefix+'-keys');keys.replaceChildren();
   const list=a.keys();el(a.prefix+'-details').hidden=!list.length;
   for(const k of list){const line=document.createElement('code');line.textContent=k;keys.append(line)}
   if(a.kind==='art')workshop?.refresh();
  }
  const start=(message:string)=>{if(busy)return false;busy=true;output.textContent=message;draw();return true};
  const done=()=>{busy=false;draw()};
  const show=(info:Info)=>output.textContent=info.name+' · '+info.count+' 个素材键';
  async function load(input:HTMLInputElement){
   const files=Array.from(input.files??[]);input.value='';if(!files.length||!start('核验本地素材…'))return;
   try{const info=await a.load(files);installedCurrent=false;show(info);a.changed()}
   catch(e){output.textContent='导入失败，原素材保持：'+(e instanceof Error?e.message:'文件无效')}
   finally{done()}
  }
  folder.onchange=()=>void load(folder);flat.onchange=()=>void load(flat);
  install.onclick=async()=>{
   const info=a.info();if(!info||!start('正在安装到本机…'))return;
   try{await installPack(a.kind,info.name,a.files());installed=info.name;installedCurrent=true;storageError=false;show(info)}
   catch(e){output.textContent='安装失败，会话预览保持：'+(e instanceof Error?e.message:'存储不可用')}
   finally{done()}
  };
  reset.onclick=async()=>{
   if(!start('正在恢复内置素材…'))return;
   try{await removeInstalledPack(a.kind);installed=null;storageError=false;installedCurrent=false;a.clear();a.changed();output.textContent='使用内置原创程序素材'}
   catch(e){storageError=true;output.textContent='移除本机安装失败，原素材保持：'+(e instanceof Error?e.message:'存储不可用')}
   finally{done()}
  };
  async function restore(){
   if(!start('检查本机安装…'))return;
   try{
    const record=await readInstalledPack(a.kind);
    if(!record){output.textContent='使用内置原创程序素材';return}
    installed=record.name;const info=await a.restore(record.files);installedCurrent=true;show(info);a.changed();
   }catch(e){storageError=true;output.textContent='本机素材恢复失败，使用内置资源：'+(e instanceof Error?e.message:'存储不可用')}
   finally{done()}
  }
  async function applyPrepared(make:()=>Promise<LocalPackFile[]>){
   if(!start('合并人工审核通过的素材…'))throw Error('美术包正在处理，请稍后重试');
   try{const info=await a.restore(await make());installedCurrent=false;show(info);a.changed()}
   catch(e){output.textContent='合并失败，原素材保持：'+(e instanceof Error?e.message:'无效素材');throw e}
   finally{done()}
  }
  draw();return {restore,draw,applyPrepared};
 }
 const managers=adapters.map(manager);
 workshop=mountCharacterWorkshop(el('character-workshop-host'),getSources,make=>managers[0].applyPrepared(make));
 refreshSound();
 return {restoreInstalled:()=>Promise.all(managers.map(m=>m.restore())),open(){pause();sync();workshop?.refresh();if(!dialog.open)dialog.showModal()},close(){dialog.close()}};
}
