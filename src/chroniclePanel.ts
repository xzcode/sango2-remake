import type {CampaignWorld,ScenarioSource} from './domain/campaign.ts';
import {factionLife,currentLeader,campaignEnded} from './domain/chronicle.ts';
const labels={active:'在位',exiled:'流亡',eliminated:'灭亡',bandit:'盗贼'};
const eventLabels:Record<string,string>={succession:'继任',exile:'流亡',restoration:'复起',elimination:'灭亡','bandit-transfer':'盗贼转属',appearance:'出场',year:'年度',ending:'终局'};
export function mountChroniclePanel(parent:HTMLElement,get:()=>{world:CampaignWorld|null;scenario:ScenarioSource|undefined}){
 const root=document.createElement('section');root.className='chronicle-panel';root.hidden=true;
 root.innerHTML='<div id="campaign-ending" hidden><h2 id="ending-title"></h2><p id="ending-detail"></p><p>战役已冻结。可保存、导出、查看地图与档案，或开始新的战役。</p></div><h2>天下形势</h2><p id="chronicle-summary"></p><details open><summary>当前势力与君主</summary><div id="faction-list"></div></details><details><summary>战役纪年</summary><div id="chronicle-years"></div><div id="chronicle-events"></div></details>';
 parent.append(root);
 const el=(id:string)=>root.querySelector<HTMLElement>('#'+id)!;
 let key='';
 const line=(parent:HTMLElement,tag:string,value:string)=>{const x=document.createElement(tag);x.textContent=value;parent.append(x);return x};
 function render(){
  const {world:w,scenario:s}=get();root.hidden=!w||!s||!!w.battle;
  if(!w||!s||w.battle){key='';return}
  const ch=w.chronicle,active=ch.factions.filter(f=>f.status==='active'||f.status==='exiled');
  const gname=(id:string|null)=>s.generals.find(x=>x.id===w.generals.find(g=>g.id===id)?.sourceId)?.name??'无';
  const kname=(id:string|null)=>s.kings.find(x=>w.worldId+'/'+x.id===id)?.name??'';
  const cityCount=(id:string)=>w.cities.filter(c=>c.ownerId===id&&s.cities.some(x=>x.id===c.sourceId&&x.flags===4)).length;
  const current=currentLeader(w,s,w.playerKingId),own=factionLife(w,w.playerKingId);
  el('chronicle-summary').textContent='普通势力 '+active.length+' · 本方 '+cityCount(w.playerKingId)+' / '+s.cities.filter(c=>c.flags===4).length+' 城 · 当前君主 '+gname(current?.id??null)+' · '+(own?labels[own.status]:'未知');
  el('campaign-ending').hidden=!campaignEnded(w);
  if(ch.ending){
   el('ending-title').textContent=ch.ending.result==='victory'?'天下归一 · 战役胜利':'战役失败 · 势力灭亡';
   el('ending-detail').textContent=ch.ending.year+'年 · '+(ch.ending.result==='victory'?'其他普通势力已全部退出竞争；盗贼与无主城不阻止胜利。':'本方已失去有效君主和可继任武将。')+' 累计战斗 '+w.settlement.totalRounds+' 场。';
  }
  const stamp=JSON.stringify([w.worldId,ch.factions,w.cities.map(c=>c.ownerId),w.strategy.armies.map(a=>[a.id,a.kingId]),ch.nextEvent,ch.years.length,ch.ending]);
  if(stamp===key)return;key=stamp;
  const list=el('faction-list');list.replaceChildren();
  for(const f of ch.factions){
   const row=document.createElement('div');row.className='faction-row';
   line(row,'strong',kname(f.kingId)+(f.kingId===w.playerKingId?' · 本方':''));
   line(row,'span',labels[f.status]+' · 君主 '+gname(f.leaderId)+' · '+cityCount(f.kingId)+'城 / '+w.strategy.armies.filter(a=>a.kingId===f.kingId).length+'军团');
   list.append(row);
  }
  const years=el('chronicle-years');years.replaceChildren();
  for(const y of ch.years.slice(-12).reverse())line(years,'p',y.year+'年 · 收入 '+y.income+' · 出场 '+y.appearances+'（关联 '+y.associated+'） · 普通势力 '+y.activeFactions+' · 本方 '+y.playerCities+'城');
  const events=el('chronicle-events');events.replaceChildren();
  for(const e of ch.events.slice(-24).reverse())line(events,'p',e.year+'年 · '+eventLabels[e.kind]+' · '+kname(e.kingId)+(e.generalId?' '+gname(e.generalId):'')+' '+e.detail);
 }
 return {render};
}
