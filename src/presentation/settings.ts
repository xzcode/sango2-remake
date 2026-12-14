import {GameAudio,type AudioState} from './audio.ts';
import {clearAssetPack,importAssetPack,packInfo,PACK_MANIFEST} from '../render/assetPack.ts';
const LABELS:Record<AudioState,string>={off:'声音已关闭',waiting:'等待点击开启音频',playing:'音频已启用',suspended:'音频暂停',unavailable:'设备音频不可用'};
export function mountPresentationSettings(parent:HTMLElement,audio:GameAudio,changed:()=>void,pause:()=>void){
 const dialog=document.createElement('dialog');dialog.id='presentation-settings';dialog.className='presentation-settings';
 dialog.innerHTML='<div class="settings-heading"><div><small>表现层 · 本机设置</small><h2>游戏设置</h2></div><button id="settings-close" aria-label="关闭设置">关闭</button></div><section><h3>声音</h3><label class="sound-toggle"><input id="audio-enabled" type="checkbox"> 启用原创音乐与音效</label><p id="audio-status" role="status"></p><label for="audio-master">总音量 <output id="audio-master-value"></output></label><input id="audio-master" type="range" min="0" max="100" step="1"><label for="audio-music">背景音乐 <output id="audio-music-value"></output></label><input id="audio-music" type="range" min="0" max="100" step="1"><label for="audio-effects">战斗及界面音效 <output id="audio-effects-value"></output></label><input id="audio-effects" type="range" min="0" max="100" step="1"><button id="audio-test">试听音效</button></section><section><h3>本地美术包</h3><p class="muted">选择包含素材清单及授权或原创位图的目录。素材仅在本次页面会话内生效，不进入战役存档。</p><label for="art-pack-folder">素材目录</label><input type="file" id="art-pack-folder" webkitdirectory multiple><label for="art-pack-files">或多选同目录文件（平铺包）</label><input type="file" id="art-pack-files" multiple accept=".json,.png,.jpg,.jpeg,.webp"><p id="art-pack-status" role="status">使用内置原创程序素材</p><button id="art-pack-reset">恢复内置素材</button></section><p class="muted">音量偏好保存在本机；不会改变游戏规则或存档。</p>';
 parent.append(dialog);
 const el=<T extends HTMLElement=HTMLElement>(id:string)=>dialog.querySelector<T>('#'+id)!;
 const enabled=el<HTMLInputElement>('audio-enabled'),status=el('audio-status'),test=el<HTMLButtonElement>('audio-test'),folder=el<HTMLInputElement>('art-pack-folder');
 let currentState:AudioState='off',loading=0;
 const sync=()=>{
  enabled.checked=audio.preferences.enabled;
  for(const name of ['master','music','effects'] as const){const v=Math.round(audio.preferences[name]*100);el<HTMLInputElement>('audio-'+name).value=String(v);el('audio-'+name+'-value').textContent=v+'%'}
  status.textContent=LABELS[currentState];test.disabled=!audio.preferences.enabled;
 };
 audio.subscribe(state=>{currentState=state;sync()});sync();
 enabled.onchange=()=>{audio.setPreferences({enabled:enabled.checked});if(enabled.checked)void audio.unlock();sync()};
 for(const name of ['master','music','effects'] as const){const slider=el<HTMLInputElement>('audio-'+name);slider.oninput=()=>{audio.setPreferences({[name]:Number(slider.value)/100});el('audio-'+name+'-value').textContent=slider.value+'%'};slider.onchange=()=>{if(audio.preferences.enabled)void audio.unlock()}}
 test.onclick=async()=>{await audio.unlock();audio.play('confirm')};
 el('settings-close').onclick=()=>dialog.close();
 const load=async(input:HTMLInputElement)=>{
  const files=Array.from(input.files??[]);input.value='';if(!files.length)return;
  const seq=++loading;el('art-pack-status').textContent='核验本地素材…';
  try{const info=await importAssetPack(files);if(seq!==loading)return;el('art-pack-status').textContent=info.name+' · '+info.count+' 个素材键';changed()}
  catch(e){if(seq===loading)el('art-pack-status').textContent='导入失败，原素材保持：'+(e instanceof Error?e.message:'文件无效')}
 };
 folder.onchange=()=>void load(folder);const flat=el<HTMLInputElement>('art-pack-files');flat.onchange=()=>void load(flat);
 el('art-pack-reset').onclick=()=>{loading++;clearAssetPack();el('art-pack-status').textContent='使用内置原创程序素材';changed()};
 return {open(){pause();sync();const info=packInfo();if(info)el('art-pack-status').textContent=info.name+' · '+info.count+' 个素材键';if(!dialog.open)dialog.showModal()},close(){dialog.close()}};
}
