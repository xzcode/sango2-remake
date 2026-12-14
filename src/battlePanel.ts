import {campaignEnded} from './domain/chronicle.ts';
import {settleBattle,resolveUncontested} from './domain/settlement.ts';
import {sideTactics,effectiveWise,battleSettlementModifiers} from './domain/tactics.ts';
import {magicUnavailable} from './domain/skills.ts';
import type {ContentCatalog} from './domain/general.ts';
import type {CampaignWorld,ScenarioSource} from './domain/campaign.ts';
import {battleRoster,startBattle,reformBattle,advanceBattle,setBattleOrder,battleCounts,castBattleMagic,useBattleWise,type Order,type Side} from './domain/battle.ts';
import {FORMATION_ALIASES,FORCE_ALIASES} from './domain/general.ts';
import {playerEncounter} from './domain/civic.ts';

const ORDER_NAMES:Record<Order,string>={hold:'待命',advance:'前进',charge:'全军追击',back:'后退',spread:'向外侧',converge:'向中线',follow:'跟随主将',withdraw:'撤离'};
const RESULT_NAMES={'general-defeat':'主将败阵','withdrawal':'撤离','time-limit':'时间到'};
export function mountBattlePanel(parent:HTMLElement,get:()=>{world:CampaignWorld|null;scenario:ScenarioSource|undefined;catalog:ContentCatalog|null},set:(w:CampaignWorld,light?:boolean)=>void,pauseStrategy:()=>void,status:(message:string)=>void){
 const root=document.createElement('section');root.className='battle-panel';root.hidden=true;
 root.innerHTML='<h2>战术战斗</h2><div id="battle-prepare"><label for="battle-encounter">战前遭遇</label><select id="battle-encounter"></select><p id="battle-enemy"></p><label for="battle-general">己方出战武将</label><select id="battle-general"></select><label for="battle-formation">出战阵型</label><select id="battle-formation"></select><p id="battle-preview-info"></p><button id="battle-start">进入战场</button><button id="battle-uncontested" hidden>结算无可出战遭遇</button></div><div id="battle-active" hidden><p id="battle-timer"></p><div id="battle-sides"></div><div class="actions"><button id="battle-run">开始战斗时间</button><button id="battle-step">推进一步</button></div><label for="battle-speed">战斗速度</label><select id="battle-speed"><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option><option value="12">12×</option></select><label for="battle-group">指挥对象</label><select id="battle-group"><option value="all-soldiers">全体士兵</option><option value="0">主将</option><option value="1">第1组</option><option value="2">第2组</option><option value="3">第3组</option><option value="4">第4组</option><option value="5">第5组</option><option value="6">第6组</option><option value="7">第7组</option></select><div class="battle-orders" id="battle-orders"></div><button id="battle-withdraw">全侧撤离</button><section class="battle-skills"><h3>军师技与武将技</h3><p id="battle-advisor"></p><label for="wise-choice">军师技（开战前一次）</label><select id="wise-choice"></select><button id="wise-use">施展军师技</button><div id="late-formation" hidden><label for="late-formation-choice">后选阵型</label><select id="late-formation-choice"></select><button id="late-formation-use">确认重新布阵</button></div><label for="magic-choice">武将技</label><select id="magic-choice"></select><button id="magic-cast">施展武将技</button><p id="magic-state"></p><div id="skill-history"></div><p class="muted">已接入110个武将技和67个军师技的重制机制；时间、碰撞及视觉为重制规则。</p></section><p id="battle-unit"></p><p id="battle-result" role="status"></p><button id="battle-settle" hidden>确认战果并结算</button><p class="muted">战斗期间保留战略快照；确认结算后写回真实伤亡、成长、俘虏与城池关系。</p></div>';
 parent.append(root);
 const el=<T extends HTMLElement=HTMLElement>(id:string)=>root.querySelector<T>('#'+id)!;
 const encounter=el<HTMLSelectElement>('battle-encounter'),general=el<HTMLSelectElement>('battle-general'),formation=el<HTMLSelectElement>('battle-formation'),group=el<HTMLSelectElement>('battle-group'),speed=el<HTMLSelectElement>('battle-speed');
 const btn=(id:string)=>el<HTMLButtonElement>(id);
 const magicSelect=el<HTMLSelectElement>('magic-choice'),wiseSelect=el<HTMLSelectElement>('wise-choice'),lateFormation=el<HTMLSelectElement>('late-formation-choice');
 let running=false,key='',battleKey='',selectedUnit:string|null=null,skillKey='';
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
   el('battle-enemy').textContent='敌方可出战 '+r.enemy.length+' 名'+(r.enemy.length?' · 首发 '+name(w,s,r.enemy[0].id):' · 无可战武将，可直接结算');
   el('battle-preview-info').textContent=v?'兵种 '+(FORCE_ALIASES[Math.log2(v.forceSelected)]??'未知')+' · 第一类 '+v.firstTroops+' / 第二类 '+v.secondTroops:'无可出战武将';
   btn('battle-start').disabled=!g||!r.enemy.length||w.civic.yearDue;
   btn('battle-uncontested').hidden=!!r.player.length&&!!r.enemy.length;btn('battle-uncontested').disabled=w.civic.yearDue;
  }catch{options(general,[]);options(formation,[]);btn('battle-start').disabled=true;btn('battle-uncontested').hidden=true}
 }
 function line(parent:HTMLElement,tag:string,value:string){const p=document.createElement(tag);p.textContent=value;parent.append(p);return p}
 function render(){
  const {world:w,scenario:s,catalog}=get();if(!w||!s||campaignEnded(w)){root.hidden=true;pause();key='';battleKey='';return}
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
   const meter=document.createElement('progress');meter.max=info.maxHP;meter.value=info.hp;meter.setAttribute('aria-label','生命');box.append(meter);
   line(box,'p','HP '+info.hp+'/'+info.maxHP+' · MP '+info.mp+'/'+info.maxMP+' · 兵 '+counts.total+'/'+(Math.min(100,info.level*5)+Math.min(100,Math.max(0,(info.level-20)*5)))+'（'+counts.first+'/'+counts.second+'）');
   const t=sideTactics(b,side);line(box,'p','士气 '+t.morale+' · 忠诚 '+t.loyalty+' · 疲劳修正 '+t.fatigue);
   sides.append(box);
  }
  const book=b.skills.books[b.playerSide];
  el('battle-advisor').textContent='军师：'+name(w,s,book.advisorId);
  const nameFor=(kind:'magic'|'wise',seq:number)=>catalog?.[kind].find(x=>x.sequence===seq)?.name??'#'+seq;
  const sk=JSON.stringify([b.id,book.magic,book.wise,b.skills.wiseUsed,b.tick===0,b.skills.casts.length,b.result!==null]);
  if(sk!==skillKey){
   skillKey=sk;
   options(magicSelect,book.magic.map(e=>({id:String(e.sequence),name:nameFor('magic',e.sequence)+' · MP '+e.mp+(e.kind==='unsupported'?' · 未接入':'')})));
   options(wiseSelect,book.wise.map(e=>({id:String(e.sequence),name:nameFor('wise',e.sequence)+(e.supported?'':' · 未接入')})));
   for(const o of Array.from(magicSelect.options))o.disabled=book.magic.find(e=>e.sequence===Number(o.value))?.kind==='unsupported';
   for(const o of Array.from(wiseSelect.options))o.disabled=!book.wise.find(e=>e.sequence===Number(o.value))?.supported;
   if(magicSelect.selectedOptions[0]?.disabled)magicSelect.value=Array.from(magicSelect.options).find(o=>!o.disabled)?.value??'';
   if(wiseSelect.selectedOptions[0]?.disabled)wiseSelect.value=Array.from(wiseSelect.options).find(o=>!o.disabled)?.value??'';
  }
  const chosen=book.magic.find(e=>e.sequence===Number(magicSelect.value)),wise=book.wise.find(e=>e.sequence===Number(wiseSelect.value));
  const reason=chosen?magicUnavailable(b,b.playerSide,chosen):'没有可用技能';
  btn('magic-cast').disabled=!!reason;
  btn('wise-use').disabled=!!b.result||b.tick!==0||b.skills.casts.length>0||b.skills.wiseUsed[b.playerSide]!==null||!wise?.supported;
  const canReform=sideTactics(b,b.playerSide).reselect&&b.tick===0&&!b.result&&!b.skills.casts.length&&!b.skills.tactics.reselected[b.playerSide];
  el('late-formation').hidden=!canReform;
  if(canReform){
   const r=w.generals.find(g=>g.id===b.sides[b.playerSide].generalId)?.runtime;
   options(lateFormation,r?FORMATION_ALIASES.map((name,i)=>({id:String(1<<i),name})).filter(x=>Number(x.id)===r.formationSelected||!!(Number(x.id)&r.formationAllowed)):[],lateFormation.value||String(b.sides[b.playerSide].formation));
  }
  btn('late-formation-use').disabled=!canReform||lateFormation.disabled;
  const task=b.skills.tasks.find(t=>t.role==='root'),cast=task?b.skills.casts.find(c=>c.serial===task.serial):null;
  el('magic-state').textContent=cast?'施法中：'+nameFor('magic',cast.sequence)+' · '+(cast.side===b.playerSide?'己方':'敌方')+' · '+cast.affected:'技能状态：'+(reason??'可以施展');
  const history=el('skill-history');history.replaceChildren();
  const own=b.skills.recovery[b.playerSide];line(history,'p','己方机关 '+b.skills.traps.filter(t=>t.side===b.playerSide).length+' · 持续阵 '+b.skills.hazards.filter(t=>t.side===b.playerSide).length+' · 被动恢复 HP '+own.hpRestored+' / MP '+own.mpRestored);
  const tac=sideTactics(b,b.playerSide);line(history,'p','当前计策 '+(effectiveWise(b,b.playerSide)||'无')+(tac.persuaded?' · 已接受劝降':'')+' · 战后经验奖励 +'+tac.experienceBonusPct+'%');
  for(const c of b.skills.casts.slice(-3).reverse())line(history,'p',(c.side===b.playerSide?'己方 ':'敌方 ')+nameFor('magic',c.sequence)+' · '+({active:'执行中',completed:'完成','no-effect':'无效果',interrupted:'中断'}[c.status])+' · MP -'+c.paid+' · 效果 '+c.affected+(c.drain?' · 敌方MP -'+c.drain.amount:'')+(c.hazardHits!==undefined?' · 留场效果 '+c.hazardHits:''));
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
  btn('battle-settle').hidden=!b.result;btn('battle-settle').disabled=!b.result;
  if(b.result){pause();el('battle-result').textContent=(b.result.winner===null?'平局':b.result.winner===b.playerSide?'本场胜利':'本场失败')+' · '+RESULT_NAMES[b.result.reason]+'；确认后结算当前回合。'+(battleSettlementModifiers(b,b.playerSide).experienceBonusPct?' 经验奖励 +'+battleSettlementModifiers(b,b.playerSide).experienceBonusPct+'%':'')}
  else el('battle-result').textContent=withdrawing?'正在撤离':'';
 }
 function tick(steps:number){
  const {world:w}=get();if(!w?.battle||w.battle.result){pause();return}
  try{const n=advanceBattle(w,{...envelope(w),battleId:w.battle.id,steps});set(n,true);if(n.battle?.result){pause();status('战斗结束，请确认战果结算')}}catch(e){pause();status(e instanceof Error?e.message:'战斗推进失败')}
 }
 encounter.onchange=()=>{general.replaceChildren();prepare(true)};general.onchange=()=>prepare(true);
 btn('battle-start').onclick=()=>{
  const {world:w,scenario:s,catalog}=get();if(!w||!s||!catalog)return;pauseStrategy();
  try{set(startBattle(w,s,{...envelope(w),encounterId:encounter.value,generalId:general.value,formation:Number(formation.value)},catalog));status('已进入战场，请下达指令并开始时间')}catch(e){status(e instanceof Error?e.message:'无法进入战场')}
 };
 btn('battle-settle').onclick=()=>{
  const {world:w,scenario:s,catalog}=get();if(!w?.battle||!s||!catalog)return;pause();
  try{const n=settleBattle(w,s,catalog,{...envelope(w),battleId:w.battle.id});set(n);status(n.settlement.receipts.at(-1)?.resolution==='continue'?'本轮已结算，选择下一位出战武将':'战果已提交，返回战略地图')}catch(e){status(e instanceof Error?e.message:'结算失败，原世界保持')}
 };
 btn('battle-uncontested').onclick=()=>{
  const {world:w,scenario:s,catalog}=get();if(!w||!s||!catalog)return;
  try{const n=resolveUncontested(w,s,catalog,{...envelope(w),encounterId:encounter.value});set(n);status('无可出战遭遇已结算')}catch(e){status(e instanceof Error?e.message:'结算失败')}
 };
 btn('battle-run').onclick=()=>{running=!running;btn('battle-run').textContent=running?'暂停战斗时间':'开始战斗时间'};
 btn('battle-step').onclick=()=>{pause();tick(1)};
 btn('battle-withdraw').onclick=()=>command('withdraw');
 magicSelect.onchange=render;wiseSelect.onchange=render;
 btn('magic-cast').onclick=()=>{const {world:w}=get();if(!w?.battle)return;try{set(castBattleMagic(w,{...envelope(w),battleId:w.battle.id,sequence:Number(magicSelect.value)}),true);status('武将技已支付并进入执行队列')}catch(e){status(e instanceof Error?e.message:'施法失败')}};
 btn('wise-use').onclick=()=>{const {world:w}=get();if(!w?.battle)return;try{set(useBattleWise(w,{...envelope(w),battleId:w.battle.id,sequence:Number(wiseSelect.value)}),true);status('军师技已执行（封印类结果见战斗记录）')}catch(e){status(e instanceof Error?e.message:'军师技失败')}};
 btn('late-formation-use').onclick=()=>{const {world:w}=get();if(!w?.battle)return;try{set(reformBattle(w,{...envelope(w),battleId:w.battle.id,formation:Number(lateFormation.value)}),true);status('后选阵型已应用')}catch(e){status(e instanceof Error?e.message:'重新布阵失败')}};
 group.onchange=render;
 const timer=window.setInterval(()=>{if(running)tick(Number(speed.value))},100);
 window.addEventListener('pagehide',e=>{pause();if(!e.persisted)window.clearInterval(timer)});
 return {render,pause,selectUnit(id:string){selectedUnit=id;render()}};
}
