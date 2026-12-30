import '../src/style.css';
import '../src/presentation/theme-a5.css';
import '../src/presentation/battle-v19.css';
import './playable-battle-v20.css';
import {BabylonSceneRenderer} from '../src/render/babylon.ts';
import {mountSceneHud} from '../src/sceneHud.ts';
import {mountBattlePanel} from '../src/battlePanel.ts';
import {mountBattleQuickbar} from '../src/presentation/battleQuickbar.ts';
import {loadAssetPack} from '../src/render/assetPack.ts';
import {makeOfficerBattle} from './fixtures/officerBattleFixture.ts';
import type {RenderSnapshot} from '../src/render/contracts.ts';

const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const app=$('app'),canvas=$<HTMLCanvasElement>('game-canvas'),controls=document.querySelector<HTMLElement>('.control-column')!;
const status=(message:string)=>{$('sample-status').textContent=message;};
const params=new URLSearchParams(location.search);
for(const key of ['spearRig','spearBatch','spriteBatch','officerRig','enemyRig','troopRig','battleFx'])if(!params.has(key))params.set(key,'1');
history.replaceState(null,'',location.pathname+'?'+params);
const force=(key:string,def:1|2|4|8|16|32|64|128|256):1|2|4|8|16|32|64|128|256=>params.get(key)==='1'?1:params.get(key)==='2'?2:params.get(key)==='4'?4:params.get(key)==='8'?8:params.get(key)==='16'?16:params.get(key)==='32'?32:params.get(key)==='64'?64:params.get(key)==='128'?128:params.get(key)==='256'?256:def;
const forces=[force('sampleFriendly',2),force('sampleEnemy',1)] as const;
let fixture=makeOfficerBattle(30,true,true,forces),snapshot:RenderSnapshot|null=null;
let loaded=false,generation=0;
const renderer=new BabylonSceneRenderer(canvas,id=>{renderer.selectEntity(id);panel.selectUnit(id);});
const hud=mountSceneHud($('hud'));
const bar=mountBattleQuickbar(document.querySelector<HTMLElement>('.scene-column')!,app,controls,()=>{});
function render(){
 if(fixture.world.battle){
  snapshot=fixture.snapshot();
  renderer.setSnapshot(snapshot);
  hud.render({...snapshot.hud!,title:'野战 · 赵云 对 张辽',subtitle:'合成演武 · 技能及数值仅用于样板'});
  bar.setActive(true);
 }else{
  // Retain the final rendered battle and show the real settlement receipt.
  // This standalone sample deliberately does not pretend to have a strategic map.
  bar.setActive(false);showReceipt();
 }
 panel.render();
}
const panel=mountBattlePanel(controls,()=>({world:fixture.world,scenario:fixture.scenario,catalog:fixture.catalog}),
 next=>{fixture.replace(next);render();},()=>{},status);
function showReceipt(){
 const r=fixture.world.settlement.receipts.at(-1);if(!r)return;
 $('receipt').hidden=false;app.dataset.sampleSettled='true';
 const result=r.winner===null?'平局':r.winner===0?'胜利':'失败';
 $('receipt-title').textContent=result+' · 战果已结算';
 $('receipt-summary').textContent='真实结算：'+({withdrawal:'撤离', 'general-defeat':'主将败阵','time-limit':'时间到',uncontested:'无可出战'}[r.reason])+' · 经验奖励 '+r.experienceAwarded+' · 撤退 '+r.retreated.length+' · 俘虏 '+r.captured.length;
 $('receipt-round').replaceChildren();
 for(const row of r.round){
  const g=fixture.world.generals.find(g=>g.id===row.generalId),name=fixture.scenario.generals.find(x=>x.id===g?.sourceId)?.name??'武将';
  const p=document.createElement('p');p.textContent=name+'  HP '+row.hp+' · MP '+row.mp+' · 剩余兵力 '+(row.first+row.second)+' · 获得经验 '+row.experience;$('receipt-round').append(p);
 }
}
function restart(){
 if(!loaded)return;
 panel.pause();generation++;fixture=makeOfficerBattle(Number($<HTMLSelectElement>('count').value)===200?200:30,true,true,forces);
 // The same fixture IDs are used on restart. Reset the renderer through a fresh
 // scene identity before sending the new battle so no old action clocks survive.
 renderer.setSnapshot({worldId:'sample-reset-'+generation,scene:'strategy',revision:0,entities:[],routes:[]});
 $('receipt').hidden=true;delete app.dataset.sampleSettled;renderer.selectEntity(null);renderer.resetView();
 render();status('演武就绪 · 下达指令后开始');
}
$('restart').onclick=restart;$('replay').onclick=restart;
$<HTMLSelectElement>('count').onchange=restart;$<HTMLSelectElement>('view').onchange=()=>{const v=$<HTMLSelectElement>('view').value;if(v==='side'||v==='oblique'||v==='top')renderer.setBattleCameraView(v);};
$('zoom-in').onclick=()=>renderer.zoom(1.4);$('zoom-out').onclick=()=>renderer.zoom(1/1.4);$('reset-view').onclick=()=>renderer.resetView();
window.addEventListener('pagehide',()=>{panel.pause();bar.dispose();renderer.dispose();},{once:true});
async function boot(){
 try{
  const base='/__sample_v20/',m=await fetch(base+'sango2-art-pack.json');
  if(!m.ok)throw Error('候选场景资源未部署');
  const manifest=await m.json(),paths=Array.from(new Set<string>(manifest.assets.map((a:{file:string})=>a.file)));
  const files=await Promise.all(paths.map(async path=>{if(!/^[a-zA-Z0-9_-]+\.(png|jpg|webp)$/.test(path))throw Error('素材路径无效');const r=await fetch(base+path);if(!r.ok)throw Error('缺少素材 '+path);return {path,blob:await r.blob()};}));
  await loadAssetPack([...files,{path:'sango2-art-pack.json',blob:new Blob([JSON.stringify(manifest)])}]);
  loaded=true;$('sample-loading').hidden=true;$<HTMLButtonElement>('restart').disabled=false;$<HTMLSelectElement>('count').disabled=false;
  render();status('演武就绪 · 下达指令后开始');
 }catch(error){$('sample-loading').textContent=error instanceof Error?error.message:'素材加载失败';status('样板资源未就绪');}
}
Object.assign(window,{sample:{renderer,get world(){return fixture.world},get snapshot(){return snapshot},get ready(){return loaded;},get receipt(){return fixture.world.settlement.receipts.at(-1)??null;}}});
void boot();
