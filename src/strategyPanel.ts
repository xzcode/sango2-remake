import {campaignEnded} from './domain/chronicle.ts';
import type {ContentCatalog} from './domain/general.ts';
import {advanceCampaign,playerEncounter,YEAR_TICKS} from './domain/civic.ts';
import type {CampaignWorld,ScenarioSource} from './domain/campaign.ts';
import {advanceStrategy,dispatchArmy,planRoute,orderedRoster,cityCapacity,armyPosition,legDistance,inspectEncounter,prepareEncounter,redirectArmy} from './domain/strategy.ts';
const reason:Record<string,string>={'marching':'行军中','waiting-capacity':'城满等待','contact':'敌对接触','blocked':'暂停（条件未满足）','city-full':'容量不足','hostile-city':'敌城接触','hostile-army':'敌军接触','unresolved-city-owner':'归属未决','money-overflow':'资金超限'};
export function mountStrategyPanel(parent:HTMLElement,get:()=>{world:CampaignWorld|null;scenario:ScenarioSource|undefined;catalog?:ContentCatalog|null},set:(next:CampaignWorld,light?:boolean)=>void,status:(message:string)=>void){
  const root=document.createElement('div');root.className='strategy-panel';root.hidden=true;
  root.innerHTML='<h2>战略指挥</h2><div class="strategic-clock"><strong id="strategy-clock"></strong><div class="actions"><button id="strategy-run">开始时间</button><button id="strategy-step">推进一步</button></div><label for="strategy-speed">速度</label><select id="strategy-speed"><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option></select></div><details id="dispatch-box" open><summary>军团出征</summary><label for="dispatch-origin">出发城市</label><select id="dispatch-origin"></select><label for="dispatch-target">目的城市</label><select id="dispatch-target"></select><p id="dispatch-route" class="muted"></p><div id="dispatch-members"></div><label for="dispatch-money">随军金钱</label><input id="dispatch-money" type="number" min="0" step="1" value="0"><button id="dispatch-submit">确认出征</button></details><h3>军团与遭遇</h3><div id="army-list"></div><div id="army-detail"></div><div id="encounter-list"></div>';
  parent.append(root);
  const el=<T extends HTMLElement=HTMLElement>(key:string)=>root.querySelector<T>('#'+key)!;
  const origin=el<HTMLSelectElement>('dispatch-origin'),target=el<HTMLSelectElement>('dispatch-target'),money=el<HTMLInputElement>('dispatch-money'),speed=el<HTMLSelectElement>('strategy-speed');
  const button=(key:string)=>el<HTMLButtonElement>(key);
  let running=false,selectedArmy:string|null=null,selectedEncounter:string|null=null,draftKey='',worldKey='',armyKey='',lastEncounterCount=0;
  const line=(p:HTMLElement,tag:string,t:string)=>{const n=document.createElement(tag);n.textContent=t;p.append(n);return n};
  function opts(select:HTMLSelectElement,entries:readonly {id:string;name:string}[],value=select.value){
    select.replaceChildren();for(const e of entries){const o=document.createElement('option');o.value=e.id;o.textContent=e.name;select.append(o)}
    if(entries.some(e=>e.id===value))select.value=value;
    select.disabled=entries.length===0;
  }
  function pause(){running=false;button('strategy-run').textContent='开始时间'}
  function envelope(w:CampaignWorld){return {worldId:w.worldId,expectedRevision:w.revision,issuerKingId:w.playerKingId}}
  const cityName=(w:CampaignWorld,s:ScenarioSource,id:string)=>s.cities.find(c=>w.worldId+'/'+c.id===id)?.name??id;
  const generalName=(w:CampaignWorld,s:ScenarioSource,id:string)=>s.generals.find(g=>g.id===w.generals.find(x=>x.id===id)?.sourceId)?.name??id;
  function routeInfo(){
    const {world:w,scenario:s}=get();if(!w||!s)return;
    const src=w.cities.find(c=>c.id===origin.value),dst=w.cities.find(c=>c.id===target.value);
    const plan=src&&dst?planRoute(s,src.sourceId,dst.sourceId):null;
    el('dispatch-route').textContent=plan?plan.cityIds.map(id=>s.cities.find(c=>c.id===id)?.name??id).join(' → ')+' · 路线权重 '+plan.weight:'无可用路径';
    button('dispatch-submit').disabled=w.civic.yearDue||!plan||!el('dispatch-members').querySelector('input:checked');
  }
  function updateDraft(){
    const {world:w,scenario:s}=get();if(!w||!s)return;
    const cities=w.cities.filter(c=>c.ownerId===w.playerKingId&&s.cities.some(x=>x.id===c.sourceId&&x.flags===4));
    if(!cities.some(c=>c.id===origin.value))opts(origin,cities.map(c=>({id:c.id,name:cityName(w,s,c.id)})));
    const c=w.cities.find(x=>x.id===origin.value),roster=c?orderedRoster(w,s,c.id).filter(g=>g.kingId===w.playerKingId&&!!g.runtime&&g.runtime.hp>0&&g.runtime.firstTroops!==null&&g.runtime?.secondTroops!==null):[];
    const key=JSON.stringify([w.worldId,origin.value,cities.map(c=>c.id),roster.map(g=>g.id),c?.money,w.cities.map(c=>c.ownerId)]);
    if(key!==draftKey){
      draftKey=key;opts(origin,cities.map(c=>({id:c.id,name:cityName(w,s,c.id)})));
      const old=new Set(Array.from(el('dispatch-members').querySelectorAll<HTMLInputElement>('input:checked')).map(x=>x.value));
      const options=s.cities.filter(x=>x.flags===4&&x.id!==c?.sourceId&&!!c&&!!planRoute(s,c.sourceId,x.id)).map(x=>{
        const dest=w.cities.find(a=>a.sourceId===x.id)!;
        return {id:dest.id,name:x.name+(dest.ownerId===w.playerKingId?' · 己方':dest.ownerId===null?' · 无主/未决':' · 敌方')};
      });
      opts(target,options);
      const memberBox=el('dispatch-members');memberBox.replaceChildren();line(memberBox,'p','选择 1–5 名驻城武将');
      for(const g of roster){
        const label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.value=g.id;check.checked=old.has(g.id);
        label.className='dispatch-member';label.append(check, generalName(w,s,g.id)+' · 兵 '+g.runtime!.firstTroops+'/'+g.runtime!.secondTroops);
        check.addEventListener('change',()=>{if(memberBox.querySelectorAll('input:checked').length>5){check.checked=false;status('每军团最多5人')}routeInfo()});memberBox.append(label);
      }
      money.max=String(c?.money??0);if(Number(money.value)>Number(money.max))money.value=money.max;
      if(!roster.length)line(memberBox,'p','本城没有可出征武将');
    }
    routeInfo();
  }
  function selectArmy(id:string){selectedArmy=id;selectedEncounter=null;armyKey='';render()}
  function renderArmies(w:CampaignWorld,s:ScenarioSource){
    const list=el('army-list'),detail=el('army-detail'),encounters=el('encounter-list');
    if(selectedArmy&&!w.strategy.armies.some(a=>a.id===selectedArmy))selectedArmy=null;
    if(selectedEncounter&&!w.strategy.encounters.some(e=>e.id===selectedEncounter))selectedEncounter=null;
    const key=JSON.stringify([w.worldId,w.strategy.armies.map(a=>[a.id,a.state,a.reason,a.leg,a.destinationCityId,a.memberIds]),w.strategy.encounters,selectedArmy,selectedEncounter]);
    if(key!==armyKey){
      armyKey=key;list.replaceChildren();detail.replaceChildren();encounters.replaceChildren();
      if(!w.strategy.armies.length)line(list,'p','暂无在外军团');
      for(const a of w.strategy.armies){
        const b=document.createElement('button');b.className='roster-entry';b.textContent=generalName(w,s,a.commanderId)+'军 · '+(reason[a.state]??a.state)+' · '+cityName(w,s,a.destinationCityId);b.addEventListener('click',()=>selectArmy(a.id));list.append(b);
      }
      const a=w.strategy.armies.find(x=>x.id===selectedArmy);
      if(a){
        line(detail,'strong',generalName(w,s,a.commanderId)+'军');
        line(detail,'p',a.memberIds.map(g=>generalName(w,s,g)).join('、')+' · 携金 '+a.money);
        line(detail,'p','目的地：'+cityName(w,s,a.destinationCityId)+(a.reason?' · '+reason[a.reason]:''));
        const progress=line(detail,'p','');progress.id='army-progress';
        if(a.kingId===w.playerKingId&&a.state!=='marching'&&a.reason!=='hostile-army'&&a.progress===legDistance(s,a.plan,a.leg)){
          const retreat=document.createElement('select');
          const from=a.plan.cityIds[a.leg+1];
          opts(retreat,w.cities.filter(c=>c.ownerId===w.playerKingId&&s.cities.some(x=>x.id===c.sourceId&&x.flags===4)&&!!planRoute(s,from,c.sourceId)).map(c=>({id:c.id,name:cityName(w,s,c.id)})));
          detail.append(retreat);const b=document.createElement('button');b.textContent=a.state==='contact'?'撤回友城':'改道友城';b.disabled=retreat.disabled;
          b.addEventListener('click',()=>{const {world:latest,scenario:src}=get();if(!latest||!src)return;try{pause();set(redirectArmy(latest,src,{...envelope(latest),armyId:a.id,destinationCityId:retreat.value}));status('已下达改道命令')}catch(e){status(String(e))}});detail.append(b);
        }
      }
      for(const e of w.strategy.encounters){
        const b=document.createElement('button');b.className='roster-entry';b.textContent=(e.kind==='city'?'攻城':'军团交战')+' · '+(e.state==='preparation'?'战前准备':playerEncounter(w,e.id)?'等待处理':'NPC遭遇（自动结算）');b.disabled=!playerEncounter(w,e.id);
        b.addEventListener('click',()=>{pause();selectedEncounter=e.id;selectedArmy=null;armyKey='';render()});encounters.append(b);
      }
      if(selectedEncounter){
        try{
          const v=inspectEncounter(w,selectedEncounter);
          line(encounters,'strong',v.encounter.kind==='city'?'攻城战前':'野战战前');
          if(v.encounter.kind==='city')line(encounters,'p','目标 '+cityName(w,s,v.encounter.targetId));
          line(encounters,'p','进攻：'+v.attackers.map(g=>generalName(w,s,g.id)+' HP '+g.runtime?.hp+' 兵 '+g.runtime?.firstTroops).join('、'));
          line(encounters,'p','防守：'+(v.defenders.map(g=>generalName(w,s,g.id)+' HP '+g.runtime?.hp+' 兵 '+g.runtime?.firstTroops).join('、')||'无当前驻军'));
          if(v.encounter.state==='pending'){
            const b=document.createElement('button');b.textContent='进入战前准备';
            b.addEventListener('click',()=>{const {world:latest}=get();if(!latest)return;try{set(prepareEncounter(latest,{...envelope(latest),encounterId:v.encounter.id}));status('战前名册已准备，在战术战斗面板选择武将')}catch(e){status(String(e))}});encounters.append(b);
          }else line(encounters,'p','战前状态已保存；在战术战斗面板进入战场。');
        }catch(e){line(encounters,'p',String(e))}
      }
    }
    const a=w.strategy.armies.find(x=>x.id===selectedArmy),p=detail.querySelector('#army-progress');
    if(a&&p){const [x,y]=armyPosition(s,a),total=legDistance(s,a.plan,a.leg);p.textContent='路线 '+(a.leg+1)+'/'+a.plan.routeIds.length+' · '+Math.round(total?a.progress/total*100:100)+'% · 坐标 '+Math.round(x)+','+Math.round(y)}
  }
  function render(){
    const {world:w,scenario:s}=get();root.hidden=!w||!s||!!w.battle||campaignEnded(w);
    if(w&&(w.battle||campaignEnded(w))){pause();return}
    if(!w||!s){pause();worldKey='';return}
    if(worldKey!==w.worldId){worldKey=w.worldId;draftKey='';armyKey='';selectedArmy=null;selectedEncounter=null;pause();lastEncounterCount=w.strategy.encounters.filter(e=>playerEncounter(w,e.id)).length;money.value='0';origin.replaceChildren();target.replaceChildren()}
    if(w.strategy.encounters.filter(e=>playerEncounter(w,e.id)).length>lastEncounterCount){pause();status('发现敌对接触，已暂停战略时间')}
    lastEncounterCount=w.strategy.encounters.filter(e=>playerEncounter(w,e.id)).length;
    el('strategy-clock').textContent='逻辑时间 '+w.strategy.tick+' · 军团 '+w.strategy.armies.length+(w.civic.yearDue?' · 年度待结算':'');
    if(w.civic.yearDue)pause();
    const held=w.strategy.encounters.some(e=>playerEncounter(w,e.id));if(held)pause();
    button('strategy-run').disabled=w.civic.yearDue||held;button('strategy-step').disabled=w.civic.yearDue||held;
    updateDraft();renderArmies(w,s);
  }
  function tick(steps:number){
    const {world:w,scenario:s,catalog}=get();if(!w||!s)return;
    try{
      const next=advanceCampaign(w,s,steps,catalog??undefined);
      if(next.civic.yearDue){pause();status('年度到期，请执行年度结算')}
      const changed=w.strategy.armies.length!==next.strategy.armies.length||w.cities.some((c,i)=>c.ownerId!==next.cities[i].ownerId||c.money!==next.cities[i].money);
      set(next,!changed);
    }catch(e){pause();status('时间推进停止：'+(e instanceof Error?e.message:'无效状态'))}
  }
  origin.addEventListener('change',()=>{pause();draftKey='';updateDraft()});
  target.addEventListener('change',routeInfo);
  root.querySelector('#dispatch-box')?.addEventListener('focusin',pause);
  button('dispatch-submit').addEventListener('click',()=>{
    const {world:w,scenario:s}=get();if(!w||!s)return;pause();
    const members=Array.from(el('dispatch-members').querySelectorAll<HTMLInputElement>('input:checked')).map(x=>x.value);
    try{const next=dispatchArmy(w,s,{...envelope(w),fromCityId:origin.value,destinationCityId:target.value,memberIds:members,money:money.value.trim()===''?NaN:Number(money.value)});
      selectedArmy=next.strategy.armies.at(-1)!.id;money.value='0';draftKey='';set(next);status('军团出征成功，点击开始时间推进行军');
    }catch(e){status('出征失败：'+(e instanceof Error?e.message:'无效命令'))}
  });
  button('strategy-run').addEventListener('click',()=>{running=!running;button('strategy-run').textContent=running?'暂停时间':'开始时间'});
  button('strategy-step').addEventListener('click',()=>{pause();tick(1)});
  const timer=window.setInterval(()=>{if(running)tick(Number(speed.value))},100);
  window.addEventListener('pagehide',e=>{pause();if(!e.persisted)window.clearInterval(timer)});
  return {render,pause,selectArmy,selectCity(id:string){
    const {world:w}=get();if(w?.cities.some(c=>c.id===id&&c.ownerId===w.playerKingId)&&Array.from(origin.options).some(o=>o.value===id)){pause();origin.value=id;draftKey='';updateDraft()}
  }};
}
