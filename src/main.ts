import Phaser from 'phaser';
import {fixture} from './data/fixture.ts';
import {applyFixtureHp,currentRoster,newWorld,type World} from './domain/world.ts';
import {saveWorld,restoreWorld} from './persistence/save.ts';
import './style.css';
const app=document.querySelector<HTMLElement>('#app')!;
app.innerHTML=`<header><div><small>SANGO2 REMAKE · M0</small><h1>三国群英传Ⅱ · 重制计划</h1><p>工程演示世界 / 尚未载入原版历史剧本</p></div><div class="status" id="status" role="status">初始化</div></header><div class="layout"><section><div class="heading"><h2>战略地图原型</h2><span>开发夹具 · 2D</span></div><div id="game"></div></section><aside><h2>当前世界</h2><p id="identity"></p><div id="roster"></div><h2>工程操作</h2><div class="actions"><button id="new">新建演示世界</button><button id="hp">模拟 HP 变更</button><button id="save">保存</button><button id="load">读取</button></div><p class="muted">仅用于验证来源、当前状态和自有存档分离。HP 变更不是原版战斗公式。</p></aside></div>`;
function makeWorld():World{
  const r=newWorld(fixture,Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join(''));
  if(r.kind!=='applied')throw Error('fixture-init-failed');return r.value;
}
let world=makeWorld();
const status=(s:string)=>{document.querySelector('#status')!.textContent=s};
function refresh(){
  document.querySelector('#identity')!.textContent='世界 '+world.worldId.slice(0,8)+' · revision '+world.revision;
  const roster=document.querySelector('#roster')!;roster.replaceChildren();
  for(const g of currentRoster(world,fixture)){const row=document.createElement('div');row.className='general';const a=document.createElement('strong');a.textContent=g.name;const b=document.createElement('span');b.textContent='HP '+g.hp;row.append(a,b);roster.append(row)}
}
class StrategyPreview extends Phaser.Scene{
  constructor(){super('strategy-preview')}
  create(){
    const graphics=this.add.graphics();
    graphics.fillStyle(0x16251e,1).fillRect(0,0,680,420);
    graphics.lineStyle(1,0x324739,0.5);
    for(let i=20;i<680;i+=40){graphics.lineBetween(i,0,i,420)}
    for(let i=20;i<420;i+=40){graphics.lineBetween(0,i,680,i)}
    graphics.lineStyle(5,0xb9a16c,0.9);
    for(const p of fixture.paths){const a=fixture.cities.find(c=>c.sourceId===p.from)!,b=fixture.cities.find(c=>c.sourceId===p.to)!;graphics.lineBetween(a.x,a.y,b.x,b.y)}
    this.add.text(24,20,'SANGO2 · ENGINEERING MAP',{fontSize:'17px',color:'#d9cba9'});
    for(const c of fixture.cities){
      const base=this.add.rectangle(c.x,c.y,64,46,0x6e5837).setStrokeStyle(2,0xe1c995).setInteractive();
      this.add.text(c.x,c.y+32,c.name,{fontSize:'17px',color:'#f2e9ce'}).setOrigin(0.5);
      base.on('pointerdown',()=>status('已查看 '+c.name+' · 演示城市'));
    }
  }
}
new Phaser.Game({type:Phaser.AUTO,width:680,height:420,parent:'game',backgroundColor:'#16251e',scene:StrategyPreview,scale:{mode:Phaser.Scale.FIT,autoCenter:Phaser.Scale.CENTER_BOTH}});
document.querySelector('#new')!.addEventListener('click',()=>{world=makeWorld();refresh();status('已新建演示世界')});
document.querySelector('#hp')!.addEventListener('click',()=>{const g=world.generals[0];const r=applyFixtureHp(world,{worldId:world.worldId,expectedRevision:world.revision,generalId:g.id,hp:Math.max(0,g.hp-10)});if(r.kind==='applied'){world=r.value;refresh();status('已更新夹具 HP')}});
document.querySelector('#save')!.addEventListener('click',()=>{try{const r=saveWorld(localStorage,world,fixture);status(r.kind==='applied'?'已保存演示世界':'保存失败：当前世界保持')}catch{status('存储不可用')}});
document.querySelector('#load')!.addEventListener('click',()=>{try{const r=restoreWorld(localStorage,fixture);if(r.kind==='applied'){world=r.value;refresh();status('已恢复演示世界')}else status('读取失败：当前世界保持')}catch{status('存储不可用')}});
refresh();status('演示就绪');
