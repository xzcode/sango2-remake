import {campaignEnded} from './domain/chronicle.ts';
import {prisonerCommand,currentProgress} from './domain/settlement.ts';
import type {CampaignWorld,ScenarioSource} from './domain/campaign.ts';
import type {ContentCatalog} from './domain/general.ts';
import {cityCapacity} from './domain/strategy.ts';
import {cityRoster} from './domain/campaign.ts';
const RESOLUTION:Record<string,string>={continue:'继续出战','city-captured':'攻城成功','city-held':'守城成功','road-cleared':'野战结束',disengaged:'双方脱离'};
export function mountSettlementPanel(parent:HTMLElement,get:()=>{world:CampaignWorld|null;scenario:ScenarioSource|undefined;catalog:ContentCatalog|null},set:(w:CampaignWorld)=>void,pause:()=>void,status:(s:string)=>void){
 const root=document.createElement('section');root.className='settlement-panel';root.hidden=true;
 root.innerHTML='<h2>战后与俘虏管理</h2><p id="settlement-summary"></p><div id="settlement-history"></div><label for="prisoner-city">接收城市</label><select id="prisoner-city"></select><label for="prisoner-choice">本势力俘虏</label><select id="prisoner-choice"></select><p id="prisoner-info"></p><div class="actions"><button id="prisoner-recruit">招降登用</button><button id="prisoner-release">释放武将</button></div><label for="treasury-amount">划拨储备金</label><input type="number" id="treasury-amount" min="1" step="1" value="1"><button id="treasury-claim">划拨至城市</button>';
 parent.append(root);
 const el=<T extends HTMLElement=HTMLElement>(id:string)=>root.querySelector<T>('#'+id)!;
 const select=el<HTMLSelectElement>('prisoner-city'),prisoner=el<HTMLSelectElement>('prisoner-choice'),amount=el<HTMLInputElement>('treasury-amount'),btn=(id:string)=>el<HTMLButtonElement>(id);
 let key='';
 function opts(s:HTMLSelectElement,rows:{id:string;name:string}[]){const current=s.value;s.replaceChildren();for(const r of rows){const o=document.createElement('option');o.value=r.id;o.textContent=r.name;s.append(o)}if(rows.some(r=>r.id===current))s.value=current;s.disabled=!rows.length}
 const line=(p:HTMLElement,tag:string,t:string)=>{const a=document.createElement(tag);a.textContent=t;p.append(a)};
 function render(){
  const {world:w,scenario:s}=get();root.hidden=!w||!s||!!w.battle||campaignEnded(w);if(!w||!s||w.battle||campaignEnded(w)){key='';return}
  const st=w.settlement,f=st.factions.find(x=>x.kingId===w.playerKingId),owned=w.cities.filter(c=>c.ownerId===w.playerKingId&&s.cities.some(x=>x.id===c.sourceId&&x.flags===4)),captives=st.prisoners.filter(x=>x.captorKingId===w.playerKingId);
  const gname=(id:string)=>s.generals.find(x=>x.id===w.generals.find(g=>g.id===id)?.sourceId)?.name??id;
  const cname=(id:string)=>s.cities.find(x=>w.worldId+'/'+x.id===id)?.name??id;
  const kname=(id:string)=>s.kings.find(x=>w.worldId+'/'+x.id===id)?.name??id;
  const next=JSON.stringify([w.worldId,owned.map(c=>c.id),captives.map(p=>[p.generalId,p.accepted]),st.totalRounds,st.totalEncounters]);
  if(key!==next){
   key=next;opts(select,owned.map(c=>({id:c.id,name:cname(c.id)})));opts(prisoner,captives.map(p=>({id:p.generalId,name:gname(p.generalId)+(p.accepted?' · 已劝降':' · 俘虏')})));
   const h=el('settlement-history');h.replaceChildren();
   for(const rec of st.receipts.filter(x=>x.kingIds.includes(w.playerKingId)).slice(-4).reverse()){
    line(h,'strong',RESOLUTION[rec.resolution]??rec.resolution);
    line(h,'p',rec.round.map(r=>gname(r.generalId)+' HP '+r.hp+' / MP '+r.mp+' · 兵 '+(r.first+r.second)+' · EXP +'+r.experience).join('；')+(rec.cityId?' · '+cname(rec.cityId):''));
   }
  }
  el('settlement-summary').textContent='累计结算 '+st.totalRounds+' 场 · 完结遭遇 '+st.totalEncounters+' · 本势力经验 '+(f?.experience??0)+' · 储备金 '+(f?.treasury??0)+' · 俘虏 '+captives.length;
  const p=captives.find(p=>p.generalId===prisoner.value),c=owned.find(c=>c.id===select.value),progress=p?currentProgress(w,p.generalId):null;
  el('prisoner-info').textContent=p?'原属 '+kname(p.formerKingId)+' · 忠诚 '+(progress?.loyalty??'未知')+(p.accepted?' · 已接受劝降，免费登用':' · 忠诚不高于80或旧势力失城时可用200金登用'):'当前没有本势力俘虏';
  btn('prisoner-release').disabled=!p||!c;
  btn('prisoner-recruit').disabled=!p||!c||cityRoster(w,c.id).length>=cityCapacity(c.population)||(!p.accepted&&(c.money<200||!!progress&&progress.loyalty>80&&w.cities.some(x=>x.ownerId===p.formerKingId)));
  amount.max=String(c?Math.min(f?.treasury??0,2147483647-c.money):0);btn('treasury-claim').disabled=!c||Number(amount.max)<=0;
 }
 function send(kind:'recruit'|'release'|'claim-treasury'){
  const {world:w,scenario:s,catalog}=get();if(!w||!s||!catalog)return;pause();
  try{const n=prisonerCommand(w,s,catalog,{worldId:w.worldId,expectedRevision:w.revision,issuerKingId:w.playerKingId,kind,cityId:select.value,generalId:prisoner.value,amount:Number(amount.value)});set(n);status(kind==='recruit'?'已登用俘虏':kind==='release'?'已释放俘虏':'已划拨储备金')}
  catch(e){status(e instanceof Error?e.message:'操作失败')}
 }
 select.onchange=render;prisoner.onchange=render;root.addEventListener('focusin',pause);
 btn('prisoner-recruit').onclick=()=>send('recruit');btn('prisoner-release').onclick=()=>send('release');btn('treasury-claim').onclick=()=>send('claim-treasury');
 return {render};
}
