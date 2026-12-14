import {mountCampaignPanel} from './campaignPanel.ts';
import {fixture} from './data/fixture.ts';
import {applyFixtureHp,currentRoster,newWorld,type World} from './domain/world.ts';
import {saveWorld,restoreWorld} from './persistence/save.ts';
import {BabylonSceneRenderer} from './render/babylon.ts';
import {buildSnapshot} from './render/snapshot.ts';
import {isRenderMode,type RenderMode,type SceneKind,type RenderSnapshot,type SceneRenderer} from './render/contracts.ts';
import './style.css';
const app=document.querySelector<HTMLElement>('#app')!;
app.innerHTML=`<header><div><small>SANGO2 REMAKE · M7</small><h1>三国群英传Ⅱ · 重制计划</h1><p>统一 2D / 2.5D / 3D 渲染 · 历史来源导入 / 工程演示</p></div><div class="status" id="status" role="status">初始化</div></header><div class="layout"><section><div class="heading"><h2>渲染预览</h2><span>Babylon.js</span></div><div class="toolbar"><label for="render-mode">显示模式</label><select id="render-mode"><option value="classic-2d">经典 2D</option><option value="hybrid-2.5d">2.5D 混合</option><option value="full-3d">3D 模型</option></select><label for="scene-kind">场景</label><select id="scene-kind"><option value="strategy">战略地图</option><option value="battle-preview">战场渲染</option><option value="battle" disabled>正式战场</option></select></div><div id="game"><canvas id="game-canvas" aria-label="游戏场景预览" data-ready="false"></canvas></div><p id="scene-note" class="muted"></p></section><aside><div id="fixture-controls"><h2>当前世界</h2><p id="identity"></p><div id="roster"></div><h2>工程操作</h2><div class="actions"><button id="new">新建演示世界</button><button id="hp">模拟 HP 变更</button><button id="save">保存</button><button id="load">读取</button></div><p class="muted">渲染模式和场景切换不改变世界、战斗规则或存档。HP 变更及战场阵列仅为工程夹具。</p></div></aside></div>`;
const status=(s:string)=>{document.querySelector('#status')!.textContent=s};
const modeSelect=document.querySelector<HTMLSelectElement>('#render-mode')!;
const sceneSelect=document.querySelector<HTMLSelectElement>('#scene-kind')!;
let mode:RenderMode='hybrid-2.5d';
try{const saved=localStorage.getItem('sango2-remake.render-mode');if(isRenderMode(saved))mode=saved}catch{}
modeSelect.value=mode;
let sceneKind:SceneKind='strategy';
function makeWorld():World{
  const r=newWorld(fixture,Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join(''));
  if(r.kind!=='applied')throw Error('fixture-init-failed');return r.value;
}
let world=makeWorld();
let snapshot:RenderSnapshot;
let campaignPanel:ReturnType<typeof mountCampaignPanel>|null=null;
let historicalSnapshot:RenderSnapshot|null=null;
let renderer:SceneRenderer|null=null;
try{
  renderer=new BabylonSceneRenderer(document.querySelector<HTMLCanvasElement>('#game-canvas')!,id=>{
    const e=snapshot?.entities.find(x=>x.id===id);if(e){campaignPanel?.selectEntity(id);status('已查看 '+e.name)}
  });
  renderer.setMode(mode);
}catch(e){status('WebGL 初始化失败');console.error(e)}
function refresh(){
  if(historicalSnapshot){
    snapshot=historicalSnapshot;renderer?.setSnapshot(snapshot);
    document.querySelector('#scene-note')!.textContent=(renderer?'':'WebGL不可用，地图无法显示；可通过战略指挥区操作。 ' )+(snapshot.scene==='battle'?'实际参战格点、兵数与攻击状态；确认战果后写回战略并清理战场。程序占位美术。':'来源地图：60城/地点，116路线；青色玩家势力，红色其他匹配势力，灰色未归属或未匹配。军团沿原路线移动；可在战略指挥区出征、推进时间及处理遭遇。程序占位美术。');
    return;
  }
  document.querySelector('#identity')!.textContent='世界 '+world.worldId.slice(0,8)+' · revision '+world.revision;
  const roster=document.querySelector('#roster')!;roster.replaceChildren();
  for(const g of currentRoster(world,fixture)){const row=document.createElement('div');row.className='general';const a=document.createElement('strong');a.textContent=g.name;const b=document.createElement('span');b.textContent='HP '+g.hp;row.append(a,b);roster.append(row)}
  snapshot=buildSnapshot(world,fixture,sceneKind);
  renderer?.setSnapshot(snapshot);
  const description=sceneKind==='strategy'?'双城与路线为人工示例；尚未加载五个历史剧本。':'双方武将与固定士兵阵列只用于渲染测试；不是实际兵额、阵型或战斗结果。';
  document.querySelector('#scene-note')!.textContent=description;
}
modeSelect.addEventListener('change',()=>{
  if(!isRenderMode(modeSelect.value))return;
  mode=modeSelect.value;renderer?.setMode(mode);
  try{localStorage.setItem('sango2-remake.render-mode',mode)}catch{}
  status('已切换显示模式');
});
sceneSelect.addEventListener('change',()=>{
  sceneKind=sceneSelect.value==='battle-preview'?'battle-preview':'strategy';refresh();status('已切换预览场景');
});
document.querySelector('#new')!.addEventListener('click',()=>{world=makeWorld();refresh();status('已新建演示世界')});
document.querySelector('#hp')!.addEventListener('click',()=>{const g=world.generals[0];const r=applyFixtureHp(world,{worldId:world.worldId,expectedRevision:world.revision,generalId:g.id,hp:Math.max(0,g.hp-10)});if(r.kind==='applied'){world=r.value;refresh();status('已更新夹具 HP')}});
document.querySelector('#save')!.addEventListener('click',()=>{try{const r=saveWorld(localStorage,world,fixture);status(r.kind==='applied'?'已保存演示世界':'保存失败：当前世界保持')}catch{status('存储不可用')}});
document.querySelector('#load')!.addEventListener('click',()=>{try{const r=restoreWorld(localStorage,fixture);if(r.kind==='applied'){world=r.value;refresh();status('已恢复演示世界')}else status('读取失败：当前世界保持')}catch{status('存储不可用')}});
campaignPanel=mountCampaignPanel(document.querySelector('aside')!,s=>{
  historicalSnapshot=s;
  document.getElementById('fixture-controls')!.hidden=Boolean(s);
  sceneSelect.disabled=Boolean(s);
  if(s){sceneKind=s.scene;sceneSelect.value=s.scene}else if(sceneKind==='battle'){sceneKind='strategy';sceneSelect.value='strategy'}
  refresh();
},status);
window.addEventListener('pagehide',e=>{if(!e.persisted)renderer?.dispose()});
refresh();if(renderer)status('演示就绪');
