import {loadSource,type SourceBundle} from './data/source.ts';
import {scenarios,contentCounts,startCampaign,encodeCampaign,decodeCampaign,CAMPAIGN_SAVE,type CampaignWorld,type ScenarioSource} from './domain/campaign.ts';
import {campaignSnapshot} from './render/campaignSnapshot.ts';
import type {RenderSnapshot} from './render/contracts.ts';
export function mountCampaignPanel(parent:HTMLElement,change:(s:RenderSnapshot|null)=>void,status:(message:string)=>void){
  const panel=document.createElement('div');
  panel.className='source-panel';
  panel.innerHTML='<h2>历史战役</h2><label for="source-folder">导入本地原版配置目录</label><input type="file" id="source-folder" webkitdirectory multiple><p id="source-info" class="muted">配置只在本地读取，需匹配冻结版来源。</p><label for="scenario-select">剧本</label><select id="scenario-select" disabled></select><label for="ruler-select">势力</label><select id="ruler-select" disabled></select><div class="actions"><button id="campaign-new" disabled>开始新局</button><button id="campaign-load" disabled>读取战役</button><button id="campaign-save" disabled>保存战役</button><button id="campaign-exit" disabled>返回演示</button></div><div id="campaign-info"></div><label id="campaign-search-label" for="campaign-search" hidden>武将搜索</label><input id="campaign-search" type="search" hidden><div id="campaign-roster"></div><div id="campaign-city"></div>';
  parent.prepend(panel);
  const el=<T extends HTMLElement=HTMLElement>(id:string)=>panel.querySelector<T>('#'+id)!;
  const input=el<HTMLInputElement>('source-folder'),scenario=el<HTMLSelectElement>('scenario-select'),ruler=el<HTMLSelectElement>('ruler-select'),search=el<HTMLInputElement>('campaign-search');
  const btn=(id:string)=>el<HTMLButtonElement>(id);
  let bundle:SourceBundle|null=null,list:readonly ScenarioSource[]=[],world:CampaignWorld|null=null,sequence=0;
  const active=()=>list.find(s=>s.id===world?.scenarioId);
  const text=(p:HTMLElement,tag:string,value:string)=>{const node=document.createElement(tag);node.textContent=value;p.append(node)};
  function options<T>(select:HTMLSelectElement,items:readonly T[],label:(x:T)=>string,value:(x:T)=>string){
    select.replaceChildren();for(const item of items){const o=document.createElement('option');o.value=value(item);o.textContent=label(item);select.append(o)}select.disabled=!items.length;
  }
  function fillRulers(){const s=list.find(x=>x.id===scenario.value);options(ruler,s?.kings.filter(k=>k.selectable)??[],k=>k.name,k=>k.id);btn('campaign-new').disabled=ruler.disabled}
  function roster(){
    const p=el('campaign-roster');p.replaceChildren();const s=active();if(!world||!s)return;
    const q=search.value.trim(),matches=s.generals.filter(g=>!q||g.name.includes(q)||g.status.includes(q));
    text(p,'p','来源武将 '+matches.length+' / '+s.generals.length+'（显示前40条）');
    for(const g of matches.slice(0,40))text(p,'div',g.name+' · '+g.status+' · 武 '+g.str+' / 智 '+g.int+(g.flags===null?' · 入场未决':g.flags?' · 来源标志门控':''));
  }
  function render(){
    const s=active();btn('campaign-save').disabled=!world;btn('campaign-exit').disabled=!world;search.hidden=!world;el('campaign-search-label').hidden=!world;
    const info=el('campaign-info');info.replaceChildren();el('campaign-city').replaceChildren();roster();
    if(world&&s){
      text(info,'strong',s.name+' · '+world.year+'年 · '+(s.kings.find(k=>world!.playerKingId===world!.worldId+'/'+k.id)?.name??''));
      text(info,'p','世界 '+world.worldId.slice(0,8)+' · revision '+world.revision+' · 60城/地点 · 116路线');
      text(info,'p','当前为来源初始化世界；HP/MP和战斗未实现，未决记录不视为可用武将。');
      change(campaignSnapshot(world,s));
    }else change(null);
  }
  input.addEventListener('change',async()=>{
    const seq=++sequence,files=Array.from(input.files??[]);if(!files.length)return;
    status('本地核验配置');
    try{
      const candidate=await loadSource(files.map(f=>({name:f.name,bytes:()=>f.arrayBuffer()})));
      const next=scenarios(candidate);if(seq!==sequence)return;bundle=candidate;list=next;
      const c=contentCounts(bundle);
      el('source-info').textContent='配置 '+Object.keys(bundle.documents).length+'；剧本5；道具 '+c.items+'；武将技 '+c.magic+'；军师技 '+c.wise+'。';
      options(scenario,list,s=>s.name+' · '+s.year,s=>s.id);fillRulers();btn('campaign-load').disabled=false;status('导入成功');
    }catch(e){if(seq===sequence)status('导入失败：'+(e instanceof Error?e.message:'无效来源'))}
  });
  scenario.addEventListener('change',fillRulers);
  btn('campaign-new').addEventListener('click',()=>{
    const s=list.find(x=>x.id===scenario.value);if(!bundle||!s)return;
    try{world=startCampaign(bundle,s,ruler.value,Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join(''));search.value='';render();status('已建立历史世界')}catch{status('新局失败')}
  });
  btn('campaign-load').addEventListener('click',()=>{
    try{const raw=localStorage.getItem(CAMPAIGN_SAVE);if(!bundle||!raw)throw Error('缺少来源或存档');const next=decodeCampaign(raw,bundle,list);world=next;search.value='';render();status('已恢复历史世界')}catch{status('读取失败，当前世界保持')}
  });
  btn('campaign-save').addEventListener('click',()=>{
    try{const s=active();if(!bundle||!world||!s)return;localStorage.setItem(CAMPAIGN_SAVE,encodeCampaign(world,bundle,s));status('已保存历史世界')}catch{status('保存失败，当前世界保持')}
  });
  btn('campaign-exit').addEventListener('click',()=>{world=null;render();status('返回工程演示')});
  search.addEventListener('input',roster);
  return {selectCity(id:string){
    const s=active(),c=world?.cities.find(c=>c.id===id),src=s?.cities.find(item=>item.id===c?.sourceId);
    if(!world||!s||!c||!src)return;
    const p=el('campaign-city');p.replaceChildren();text(p,'strong',src.name+' · '+(src.flags===4?'经济城':'辅助地点'));
    const owner=s.kings.find(k=>c.ownerId===world!.worldId+'/'+k.id);text(p,'p','所属：'+(owner?.name??(src.ownerName?'来源名称未匹配：'+src.ownerName:'无所属')));
    if(src.flags===4)text(p,'p','金钱 '+c.money+' · 人口 '+c.population+' · 城防 '+c.defense);
  }};
}
