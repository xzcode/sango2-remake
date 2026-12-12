import type {CampaignWorld,ScenarioSource} from './domain/campaign.ts';
import {battleRoster,startBattle,advanceBattle,setBattleOrder,battleCounts,type Order,type Side} from './domain/battle.ts';
import {FORMATION_ALIASES,FORCE_ALIASES} from './domain/general.ts';
import {playerEncounter} from './domain/civic.ts';

const ORDER_NAMES:Record<Order,string>={hold:'待命',advance:'前进',charge:'全军追击',back:'后退',spread:'向外侧',converge:'向中线',follow:'跟随主将',withdraw:'撤离'};
const RESULT_NAMES={'general-defeat':'主将败阵','withdrawal':'撤离','time-limit':'时间到'};
export function mountBattlePanel(parent:HTMLElement,get:()=>{world:CampaignWorld|null;scenario:ScenarioSource|undefined},set:(w:CampaignWorld,light?:boolean)=>void,pauseStrategy:()=>void,status:(message:string)=>void){
 const root=document.createElement('section');root.className='battle-panel';root.hidden=true;
 root.innerHTML='<h2>战术战斗</h2><div id="battle-prepare"><label for="battle-encounter">战前遭遇</label><select id="battle-encounter"></select><p id="battle-enemy"></p><label for="battle-general">己方出战武将</label><select id="battle-general"></select><label for="battle-formation">出战阵型</label><select id="battle-formation"></select><p id="battle-preview-info"></p><button id="battle-start">进入战场</button></div><div id="battle-active" hidden><p id="battle-timer"></p><div id="battle-sides"></div><div class="actions"><button id="battle-run">开始战斗时间</button><button id="battle-step">推进一步</button></div><label for="battle-speed">战斗速度</label><select id="battle-speed"><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option><option value="12">12×</option></select><label for="battle-group">指挥对象</label><select id="battle-group"><option value="all-soldiers">全体士兵</option><option value="0">主将</option><option value="1">第1组</option><option value="2">第2组</option><option value="3">第3组</option><option value="4">第4组</option><option value="5">第5组</option><option value="6">第6组</option><option value="7">第7组</option></select><div class="battle-orders" id="battle-orders"></div><button id="battle-withdraw">全侧撤离</button><p id="battle-unit"></p><p id="battle-result" role="status"></p><p class="muted">战斗结果独立保留，M6 接入战略结算；当前不会自动夺城或永久扣除兵力。</p></div>';
 parent.append(root);
 const el=<T extends HTMLElement=HTMLElement>(id:string)=>root.querySelector<T>('#'+id)!;
 const encounter=el<HTMLSelectElement>('battle-encounter'),general=el<HTMLSelectElement>('battle-general'),formation=el<HTMLSelectElement>('battle-formation'),group=el<HTMLSelectElement>('battle-group'),speed=el<HTMLSelectElement>('battle-speed');
 const btn=(id:string)=>el<HTMLButtonElement>(id);
 let running=false,key='',battleKey='',selectedUnit:string|null=null;
 const orders=el('battle-orders');
 for(const order of ['hold','advance','charge','back','spread','converge','follow'] as Order[]){
  const b=document.createElement('button');b.dataset.order=order;b.textContent=ORDER_NAMES[order];b.onclick=()=>command(order);orders.append(b);
 }
 const envelope=(w:CampaignWorld)=>({worldId:w.worldId,expectedRevision:w.revision,issuerKingId:w.playerKingId});
 const name=(w:CampaignWorld,s:ScenarioSource,id:string)=>s.generals.find(g=>g.id===w.generals.find(x=>x.id===id)?.sourceId)?.name??id;
 function options(select:HTMLSelectElement,rows:readonly {id:string;name:string}[],current=select.value){
  select.replaceChildren();for(const row of rows){const o=document.createElement('option');o.value=row.id;o.textContent=row.name;select.append(o)}
  if(rows.some(r=>r.id===current))select.value=current;select.disabled=!rows.length;
 }
 function pause(){running=false;btn('battle-run').textContent='开始战斗时间'}
 function command(order:Order){
  const {world:w}=get();if(!w?.battle)return;
  try{const n=setBattleOrder(w,{...envelope(w),battleId:w.battle.id,group:order==='withdraw'?'all':group.value==='all-soldiers'?'all-soldiers':Number(group.value),order});set(n,true);status('已下达'+ORDER_NAMES[order])}catch(e){status(e instanceof Error?e.message:'战术指令失败')}
 }
 function prepare(resetFormation=false){
  const {world:w,scenario:s}=get();if(!w||!s)return;
  try{
   const r=battleRoster(w,encounter.value);
   const before=general.value;
   options(general,r.player.map(g=>({id:g.id,name:name(w,s,g.id)+' · HP '+g.runtime!.hp+' · 兵 '+(g.runtime!.firstTroops!+g.runtime!.secondTroops!)})),before);
   const g=r.player.find(g=>g.id===general.value),v=g?.runtime;
   const old=formation.value;
   options(formation,v?FORMATION_ALIASES.map((name,i)=>({id:String(1<<i),name})).filter(x=>Number(x.id)===v.formationSelected||!!(Number(x.id)&v.formationAllowed)):[],!resetFormation&&before===general.value?old:String(v?.formationSelected??1));
   el('battle-enemy').textContent='敌方可出战 '+r.enemy.length+' 名'+(r.enemy.length?' · 首发 '+name(w,s,r.enemy[0].id):' · 无可战武将，待战略结算');
   el('battle-preview-info').textContent=v?'兵种 '+(FORCE_ALIASES[Math.log2(v.forceSelected)]??'未知')+' · 第一类 '+v.firstTroops+' / 第二类 '+v.secondTroops:'无可出战武将';
   btn('battle-start').disabled=!g||!r.enemy.length||w.civic.yearDue;
  }catch{options(general,[]);options(formation,[]);btn('battle-start').disabled=true}
 }
 function line(parent:HTMLElement,tag:string,value:string){const p=document.createElement(tag);p.textContent=value;parent.append(p);return p}
 function render(){
  const {world:w,scenario:s}=get();if(!w||!s){root.hidden=true;pause();key='';battleKey='';return}
  const b=w.battle,prepared=w.strategy.encounters.filter(e=>e.state==='preparation'&&playerEncounter(w,e.id));
  root.hidden=!b&&!prepared.length;el('battle-prepare').hidden=!!b;el('battle-active').hidden=!b;
  if(!b){
   pause();battleKey='';
   const next=JSON.stringify([w.worldId,prepared.map(e=>e.id),w.revision]);
   if(next!==key){key=next;options(encounter,prepared.map(e=>({id:e.id,name:(e.kind==='city'?'攻城/守城':'军团遭遇')+' · '+e.id.split('/').slice(-2).join('/')})));if(prepared.length)prepare()}
   return;
  }
  pauseStrategy();
  if(battleKey!==b.id){battleKey=b.id;selectedUnit=null;pause();group.value='all-soldiers'}
  el('battle-timer').textContent='战斗时间 '+b.tick+' / '+b.limit+' 逻辑步 · '+(b.terrain==='city'?'城战':'野战');
  const sides=el('battle-sides');sides.replaceChildren();
  for(const side of [b.playerSide,(b.playerSide===0?1:0)] as Side[]){
   const info=b.sides[side],counts=battleCounts(b,side),box=document.createElement('div');box.className='battle-side '+(side===b.playerSide?'friendly':'hostile');
   line(box,'strong',(side===b.playerSide?'己方 ':'敌方 ')+name(w,s,info.generalId));
   const meter=document.createElement('progress');meter.max=info.initialHP;meter.value=info.hp;meter.setAttribute('aria-label','生命');box.append(meter);
   line(box,'p','HP '+info.hp+'/'+info.initialHP+' · MP '+info.mp+' · 兵 '+counts.total+'/'+(info.initialFirst+info.initialSecond)+'（'+counts.first+'/'+counts.second+'）');
   sides.append(box);
  }
  const withdrawing=b.sides[b.playerSide].orders[0]==='withdraw';
  btn('battle-run').disabled=!!b.result;btn('battle-step').disabled=!!b.result;
  btn('battle-withdraw').disabled=!!b.result||withdrawing;group.disabled=!!b.result||withdrawing;
  for(const button of Array.from(orders.querySelectorAll<HTMLButtonElement>('button'))){
   const order=button.dataset.order as Order;
   button.disabled=!!b.result||withdrawing||group.value==='0'&&['spread','converge','follow'].includes(order);
   const current=group.value==='all-soldiers'?b.sides[b.playerSide].orders.slice(1):[b.sides[b.playerSide].orders[Number(group.value)]];
   button.classList.toggle('active-order',current.every(x=>x===order));
  }
  const u=b.units.find(x=>x.id===selectedUnit);
  el('battle-unit').textContent=u?(u.side===b.playerSide?'己方':'敌方')+' '+(u.kind==='general'?'主将':'第'+u.group+'组士兵')+' · 格点 '+u.x+','+u.y+' · '+(u.alive?u.action:'阵亡'):'';
  if(b.result){pause();el('battle-result').textContent=(b.result.winner===null?'平局':b.result.winner===b.playerSide?'本场胜利':'本场失败')+' · '+RESULT_NAMES[b.result.reason]+'；已记录待结算战果。'}
  else el('battle-result').textContent=withdrawing?'正在撤离':'';
 }
 function tick(steps:number){
  const {world:w}=get();if(!w?.battle||w.battle.result){pause();return}
  try{const n=advanceBattle(w,{...envelope(w),battleId:w.battle.id,steps});set(n,true);if(n.battle?.result){pause();status('战斗结束，战果待战略结算')}}catch(e){pause();status(e instanceof Error?e.message:'战斗推进失败')}
 }
 encounter.onchange=()=>{general.replaceChildren();prepare(true)};general.onchange=()=>prepare(true);
 btn('battle-start').onclick=()=>{
  const {world:w,scenario:s}=get();if(!w||!s)return;pauseStrategy();
  try{set(startBattle(w,s,{...envelope(w),encounterId:encounter.value,generalId:general.value,formation:Number(formation.value)}));status('已进入战场，请下达指令并开始时间')}catch(e){status(e instanceof Error?e.message:'无法进入战场')}
 };
 btn('battle-run').onclick=()=>{running=!running;btn('battle-run').textContent=running?'暂停战斗时间':'开始战斗时间'};
 btn('battle-step').onclick=()=>{pause();tick(1)};
 btn('battle-withdraw').onclick=()=>command('withdraw');
 group.onchange=render;
 const timer=window.setInterval(()=>{if(running)tick(Number(speed.value))},100);
 window.addEventListener('pagehide',e=>{pause();if(!e.persisted)window.clearInterval(timer)});
 return {render,pause,selectUnit(id:string){selectedUnit=id;render()}};
}
