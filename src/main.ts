import {mountFrontDoor} from './presentation/vl1/frontDoor.ts';
import {assetRevision,drawCoverAsset,hasAsset} from './render/assetPack.ts';
import {GameAudio} from './presentation/audio.ts';
import {mountPresentationSettings} from './presentation/settings.ts';
import {mountCampaignPanel} from './campaignPanel.ts';
import {mountSceneHud,type SceneHud} from './sceneHud.ts';
import {fixture} from './data/fixture.ts';
import {applyFixtureHp,currentRoster,newWorld,type World} from './domain/world.ts';
import {saveWorld,restoreWorld} from './persistence/save.ts';
import {BabylonSceneRenderer} from './render/babylon.ts';
import {buildSnapshot} from './render/snapshot.ts';
import {isRenderMode,type RenderMode,type SceneKind,type RenderSnapshot,type SceneRenderer} from './render/contracts.ts';
import {isBattleView,isBattleScene} from './render/battleView.ts';
import {mountBattleQuickbar} from './presentation/battleQuickbar.ts';
import './style.css';
import './presentation/theme-a5.css';
import './presentation/vl1/frontDoor.css';
import './presentation/battle-v19.css';
const app=document.querySelector<HTMLElement>('#app')!;
app.innerHTML=`<header class="app-header"><div class="brand"><div class="brand-mark" aria-hidden="true">Ⅱ</div><div><div class="brand-kicker">SANGO II / REMAKE</div><h1>三国群英传Ⅱ</h1></div></div><div class="header-center"><span class="edition">历史战役重制</span><span id="header-scene">战役入口</span></div><div class="header-actions"><button id="quick-audio" title="启用或关闭声音" aria-pressed="false">声音关闭</button><button id="quick-settings" title="游戏表现设置">设置</button><button id="quick-menu" title="战役菜单 (Esc)">战役菜单</button><button id="quick-save" disabled title="保存当前槽 (Ctrl/⌘+S)">保存</button><button id="quick-load" disabled>读档</button></div></header><div class="layout"><section class="scene-column"><div id="scene-hud-host"></div><div class="viewport-frame"><div class="toolbar"><div class="scene-name"><span class="scene-indicator"></span><strong id="viewport-name">战略地图</strong></div><label for="render-mode" class="visually-hidden">显示模式</label><select id="render-mode"><option value="classic-2d">经典 2D</option><option value="hybrid-2.5d">2.5D 混合</option><option value="full-3d">3D 模型</option></select><div class="preview-select"><label for="scene-kind" class="visually-hidden">场景</label><select id="scene-kind"><option value="strategy">战略地图</option><option value="battle-preview">战场预览</option><option value="battle" disabled>正式战场</option></select></div><label for="battle-view" class="visually-hidden">战场视角</label><select id="battle-view" aria-label="战场视角" hidden><option value="side">经典侧视</option><option value="oblique">斜俯视</option><option value="top">垂直俯视</option></select><div class="camera-tools"><button id="zoom-out" title="缩小" aria-label="缩小地图">−</button><button id="zoom-in" title="放大" aria-label="放大地图">+</button><button id="reset-view" title="恢复视角">复位</button></div></div><div id="game"><canvas id="game-canvas" aria-label="游戏地图与战场" tabindex="0" data-ready="false"></canvas><div id="welcome-art" class="welcome-art"><canvas id="entry-hero-art" width="1600" height="900" aria-hidden="true" hidden></canvas><div class="entry-hero-frame" aria-hidden="true"></div><div class="entry-hero-content"><div class="entry-hero-kicker">历史战略 · 即时战术</div><div class="welcome-emblem">群英</div><small>SANGO II / REMAKE</small><h2>天下未定<br><span>谁主沉浮</span></h2><p>五期战役，群雄并起。<br>运筹城池军政，亲临即时战场。</p><div class="entry-hero-facts"><div><strong>05</strong><small>历史剧本</small></div><div><strong>48</strong><small>经济城池</small></div><div><strong>13</strong><small>兵种类型</small></div></div><span class="entry-hero-note">从右侧选择资料、剧本与势力，开启战役。</span></div><div id="entry-art-caption" class="entry-hero-caption">原创重制 · 当前为界面样板，正式标题美术待制作</div></div><div id="scene-legend" class="scene-legend" hidden><span><i class="friendly"></i>本方</span><span><i class="hostile"></i>其他势力（多色）</span><span><i class="neutral"></i>无主 / 地点</span></div><div id="map-help" class="map-help">滚轮缩放 · 右键拖动地图</div></div><p id="scene-note" class="muted"></p></div><div id="touch-controls" class="touch-controls" hidden><button id="touch-time">时间暂停 / 继续</button><button id="touch-panel">指挥面板</button></div><footer class="scene-footer"><div class="status" id="status" role="status">初始化</div><span>Space 暂停 / 继续 · Esc 战役菜单</span></footer></section><aside class="control-column"><div id="fixture-controls"><details class="fixture-tools"><summary>工程演示与诊断</summary><p id="identity"></p><div id="roster"></div><div class="actions"><button id="new">新建演示世界</button><button id="hp">模拟 HP 变更</button><button id="save">保存</button><button id="load">读取</button></div><p class="muted">人工夹具独立于历史战役。</p></details></div></aside></div>`;
const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
let frontDoor:ReturnType<typeof mountFrontDoor>|null=null;
const status=(s:string)=>{$('status').textContent=s;frontDoor?.setStatus(s)};
let entryArtCache='';
function refreshEntryArt(){
 const period=$<HTMLSelectElement>('scenario-select')?.value;
 const candidate=period?'ui.scenario.'+period:'';
 const key=candidate&&hasAsset(candidate)?candidate:hasAsset('ui.title')?'ui.title':'';
 const signature=assetRevision()+'/'+key;
 if(signature===entryArtCache)return;entryArtCache=signature;
 const canvas=$<HTMLCanvasElement>('entry-hero-art'),root=$('welcome-art'),ctx=canvas.getContext('2d');
 const drawn=!!(key&&ctx&&drawCoverAsset(ctx,key,canvas.width,canvas.height));
 canvas.hidden=!drawn;root.dataset.entryArt=drawn?key:'fallback';
 $('entry-art-caption').textContent=drawn?'本地背景素材 · 当前预览':'原创重制 · 当前为界面样板，正式标题美术待制作';
}

const audio=new GameAudio();
const hud=mountSceneHud($('scene-hud-host'));
const modeSelect=$<HTMLSelectElement>('render-mode'),sceneSelect=$<HTMLSelectElement>('scene-kind');
let mode:RenderMode='hybrid-2.5d';
try{const saved=localStorage.getItem('sango2-remake.render-mode');if(isRenderMode(saved))mode=saved}catch{}
modeSelect.value=mode;
let sceneKind:SceneKind='strategy';
function makeWorld():World{
 const r=newWorld(fixture,Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join(''));
 if(r.kind!=='applied')throw Error('fixture-init-failed');return r.value;
}
let world=makeWorld(),snapshot:RenderSnapshot;
let campaignPanel:ReturnType<typeof mountCampaignPanel>|null=null;
let historicalSnapshot:RenderSnapshot|null=null;
let renderer:SceneRenderer|null=null;
const battleView=$<HTMLSelectElement>('battle-view');
const battleQuickbar=mountBattleQuickbar(document.querySelector<HTMLElement>('.scene-column')!,app,document.querySelector<HTMLElement>('.control-column')!,()=>campaignPanel?.openControls());
try{
 renderer=new BabylonSceneRenderer($<HTMLCanvasElement>('game-canvas'),id=>{
  const e=snapshot?.entities.find(x=>x.id===id);if(e){campaignPanel?.selectEntity(id);renderer?.selectEntity?.(id);status('已查看 '+e.name)}
 });
 renderer.setMode(mode);
}catch(e){status('WebGL 初始化失败');console.error(e)}
const quick=()=>{
 $('quick-save').toggleAttribute('disabled',!historicalSnapshot);
 $('quick-load').toggleAttribute('disabled',!!$<HTMLButtonElement>('campaign-load')?.disabled);
};
const touchDevice=()=>window.matchMedia('(pointer: coarse)').matches||navigator.maxTouchPoints>0;
const mapHelp=()=>touchDevice()?'单指平移 · 双指缩放 · 点按选择':mode==='full-3d'?'滚轮缩放 · 左键旋转 · 右键平移':'滚轮缩放 · 右键拖动地图';
function refresh(){
 const live=!!historicalSnapshot;app.dataset.session=live?'campaign':'menu';
 snapshot=historicalSnapshot??buildSnapshot(world,fixture,sceneKind);app.dataset.scene=snapshot.scene;
 const battleLive=live&&snapshot.scene==='battle';battleQuickbar.setActive(battleLive);battleView.hidden=!isBattleScene(snapshot.scene);battleView.disabled=mode==='full-3d';
 $('welcome-art').hidden=live||sceneKind!=='strategy';if(!live)refreshEntryArt();
 $('scene-legend').hidden=!live||snapshot.scene==='battle';
 $('map-help').textContent=mapHelp();
 $('header-scene').textContent=live?(snapshot.scene==='battle'?'战术战场':'战略地图'):'战役入口';
 $('viewport-name').textContent=snapshot.scene==='strategy'?'九州形势':snapshot.scene==='battle'?'即时战场':'战场预览';
 if(live){
  $('scene-note').textContent=(renderer?'':'WebGL 不可用 · ')+(snapshot.scene==='battle'?'战斗状态实时同步 · 确认战果后返回战略地图':('60 城 / 地点 · 116 条历史路线 · '+(snapshot.mapProjection&&hasAsset('terrain.strategy.aligned')?'本地对齐底图（预览）':'地形为新制艺术示意')));
 }else{
  $('identity').textContent='世界 '+world.worldId.slice(0,8)+' · revision '+world.revision;
  const roster=$('roster');roster.replaceChildren();
  for(const g of currentRoster(world,fixture)){const row=document.createElement('div');row.className='general';const a=document.createElement('strong');a.textContent=g.name;const b=document.createElement('span');b.textContent='HP '+g.hp;row.append(a,b);roster.append(row)}
  $('scene-note').textContent=sceneKind==='strategy'?'工程地图预览 · 导入来源后开启真实历史战役':'人工阵列 · 用于检查显示模式与动作表现';
 }
 const h:SceneHud=snapshot.hud??{title:'群英逐鹿',subtitle:'历史战略 · 即时战术',stats:[{label:'历史剧本',value:'05'},{label:'武将技',value:'110'},{label:'军师技',value:'67'}]};
 hud.render(h);renderer?.setSnapshot(snapshot);audio.update(snapshot,live);$('touch-controls').hidden=!live||battleLive||!touchDevice();quick();
}
modeSelect.addEventListener('change',()=>{
 if(!isRenderMode(modeSelect.value))return;
 mode=modeSelect.value;renderer?.setMode(mode);try{localStorage.setItem('sango2-remake.render-mode',mode)}catch{}
 battleView.disabled=mode==='full-3d';$('map-help').textContent=mapHelp();status('已切换显示模式');
});
battleView.addEventListener('change',()=>{if(isBattleView(battleView.value))renderer?.setBattleCameraView?.(battleView.value)});
sceneSelect.addEventListener('change',()=>{sceneKind=sceneSelect.value==='battle-preview'?'battle-preview':'strategy';refresh();status('已切换预览场景')});
$('zoom-in').onclick=()=>renderer?.zoom?.(1.18);$('zoom-out').onclick=()=>renderer?.zoom?.(1/1.18);$('reset-view').onclick=()=>renderer?.resetView?.();
const openCampaignMenu=()=>{battleQuickbar.openDetails();campaignPanel?.openMenu()};
$('quick-menu').onclick=openCampaignMenu;$('quick-save').onclick=()=>$('campaign-save').click();$('quick-load').onclick=()=>$('campaign-load').click();
$('new').onclick=()=>{world=makeWorld();refresh();status('已新建演示世界')};
$('hp').onclick=()=>{const g=world.generals[0],r=applyFixtureHp(world,{worldId:world.worldId,expectedRevision:world.revision,generalId:g.id,hp:Math.max(0,g.hp-10)});if(r.kind==='applied'){world=r.value;refresh();status('已更新夹具 HP')}};
$('save').onclick=()=>{try{const r=saveWorld(localStorage,world,fixture);status(r.kind==='applied'?'已保存演示世界':'保存失败：当前世界保持')}catch{status('存储不可用')}};
$('load').onclick=()=>{try{const r=restoreWorld(localStorage,fixture);if(r.kind==='applied'){world=r.value;refresh();status('已恢复演示世界')}else status('读取失败：当前世界保持')}catch{status('存储不可用')}};
campaignPanel=mountCampaignPanel(document.querySelector('aside')!,s=>{
 historicalSnapshot=s;$('fixture-controls').hidden=!!s;sceneSelect.disabled=!!s;document.querySelector<HTMLElement>('.preview-select')!.hidden=!!s;
 if(s){sceneKind=s.scene;sceneSelect.value=s.scene}else if(sceneKind==='battle'){sceneKind='strategy';sceneSelect.value='strategy'}
 refresh();frontDoor?.setLive(!!s);renderer?.resize();
},s=>{status(s);quick()},()=>{refreshEntryArt();frontDoor?.sync()});
const settings=mountPresentationSettings(app,audio,()=>{renderer?.reloadAssets?.();campaignPanel?.refreshArt();refresh();frontDoor?.updateArt()},()=>campaignPanel?.pause(),async resource=>{if(!renderer?.validateModel)throw Error('WebGL 不可用，无法核验模型');await renderer.validateModel(resource)},()=>campaignPanel?.artSources()??{scenarios:[],fingerprint:null},renderer?.setBattleQuality?{get:()=>renderer?.getBattleQuality?.()??'auto',set:v=>renderer?.setBattleQuality?.(v)}:undefined);
frontDoor=mountFrontDoor(app,{state:()=>campaignPanel!.entryState(),openWorkspace:()=>campaignPanel?.openMenu(),openSettings:()=>settings.open(),resumePreview:()=>{renderer?.resize();refresh()},initialDiagnostics:new URLSearchParams(location.search).get('entry')==='workspace'});
const audioButton=()=>{const b=$('quick-audio');b.textContent=audio.preferences.enabled?'声音开启':'声音关闭';b.setAttribute('aria-pressed',String(audio.preferences.enabled))};
audio.subscribe(audioButton);audioButton();
$('quick-audio').onclick=()=>{audio.setPreferences({enabled:!audio.preferences.enabled});if(audio.preferences.enabled)void audio.unlock();audioButton()};
$('quick-settings').onclick=()=>settings.open();
$('touch-time').onclick=()=>{const button=$<HTMLButtonElement>(snapshot.scene==='battle'?'battle-run':'strategy-run');if(button&&!button.disabled)button.click()};
$('touch-panel').onclick=()=>{campaignPanel?.openControls();document.querySelector('aside')?.scrollIntoView({block:'start',behavior:'instant'})};
document.addEventListener('click',e=>{
 const button=e.target instanceof Element?e.target.closest<HTMLButtonElement>('button'):null;
 if(!button||button.disabled)return;
 if(['campaign-new','campaign-load','campaign-exit','new','load'].includes(button.id))audio.resetBaseline();
 if(e.isTrusted&&audio.preferences.enabled&&button.id!=='quick-audio'){void audio.unlock();audio.play('click')}
},true);
document.addEventListener('change',e=>{if(e.target instanceof HTMLInputElement&&e.target.id==='campaign-import')audio.resetBaseline()},true);
window.addEventListener('keydown',e=>{
 if($<HTMLDialogElement>('presentation-settings').open)return;
 const target=e.target as HTMLElement|null;if(target?.matches('input,select,textarea,[contenteditable=true]'))return;
 if(e.key==='Escape'){if(!frontDoor?.escape())openCampaignMenu();return}
 if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='s'&&historicalSnapshot){e.preventDefault();$('campaign-save').click();return}
 if(e.code==='Space'&&historicalSnapshot&&!target?.matches('button,summary')){const b=$<HTMLButtonElement>(snapshot.scene==='battle'?'battle-run':'strategy-run');if(b&&!b.disabled){e.preventDefault();b.click()}}
});
window.addEventListener('pagehide',e=>{if(!e.persisted){battleQuickbar.dispose();renderer?.dispose();audio.dispose()}});
refresh();if(renderer)status('战役入口就绪');
void settings.restoreInstalled();
