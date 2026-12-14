import {mountSettlementPanel} from './settlementPanel.ts';
import {currentProgress} from './domain/settlement.ts';
import {mountBattlePanel} from './battlePanel.ts';
import {battleSnapshot} from './render/battleSnapshot.ts';
import {mountCivicPanel} from './civicPanel.ts';
import {mountStrategyPanel} from './strategyPanel.ts';
import {cityCapacity} from './domain/strategy.ts';
import {buildContent,learningSlot,FORCE_ALIASES,FORMATION_ALIASES} from './domain/general.ts';
import {loadSource,type SourceBundle} from './data/source.ts';
import {scenarios,contentCounts,startCampaign,encodeCampaign,decodeCampaign,cityRoster,selectGeneralConfiguration,CAMPAIGN_SAVE,LEGACY_CAMPAIGN_SAVE,LEGACY_V8_SAVE,LEGACY_V7_SAVE,LEGACY_V6_SAVE,LEGACY_V5_SAVE,LEGACY_V4_SAVE,LEGACY_V3_SAVE,LEGACY_V2_SAVE,type CampaignWorld,type ScenarioSource} from './domain/campaign.ts';
import {campaignSnapshot} from './render/campaignSnapshot.ts';
import type {RenderSnapshot} from './render/contracts.ts';
export function mountCampaignPanel(parent:HTMLElement,change:(s:RenderSnapshot|null)=>void,status:(message:string)=>void){
  const panel=document.createElement('div');
  panel.className='source-panel';
  panel.innerHTML='<h2>历史战役</h2><label for="source-folder">导入本地原版配置目录</label><input type="file" id="source-folder" webkitdirectory multiple><p id="source-info" class="muted">配置只在本地读取，需匹配冻结版来源。</p><label for="scenario-select">剧本</label><select id="scenario-select" disabled></select><label for="ruler-select">势力</label><select id="ruler-select" disabled></select><div class="actions"><button id="campaign-new" disabled>开始新局</button><button id="campaign-load" disabled>读取战役</button><button id="campaign-save" disabled>保存战役</button><button id="campaign-exit" disabled>返回演示</button></div><div id="campaign-info"></div><label id="campaign-search-label" for="campaign-search" hidden>武将搜索</label><input id="campaign-search" type="search" hidden><div id="campaign-city"></div><div id="campaign-roster"></div><div id="general-details"></div>';
  parent.prepend(panel);
  const el=<T extends HTMLElement=HTMLElement>(id:string)=>panel.querySelector<T>('#'+id)!;
  const input=el<HTMLInputElement>('source-folder'),scenario=el<HTMLSelectElement>('scenario-select'),ruler=el<HTMLSelectElement>('ruler-select'),search=el<HTMLInputElement>('campaign-search');
  const btn=(id:string)=>el<HTMLButtonElement>(id);
  let bundle:SourceBundle|null=null,list:readonly ScenarioSource[]=[],world:CampaignWorld|null=null,sequence=0,selectedCity:string|null=null,selectedGeneral:string|null=null;
  let currentCatalog:ReturnType<typeof buildContent>|null=null;
  const active=()=>list.find(s=>s.id===world?.scenarioId);
  const strategy=mountStrategyPanel(panel,()=>({world,scenario:active(),catalog:currentCatalog}),(next,light)=>{
    world=next;
    if(light){const s=active();if(s){change(campaignSnapshot(next,s));strategy.render();civic.render();settlement.render();const rev=el('campaign-revision');if(rev)rev.textContent='世界 '+next.worldId.slice(0,8)+' · revision '+next.revision+' · 60城/地点 · 116路线'}}
    else render();
  },status);
  const civic=mountCivicPanel(panel,()=>({world,scenario:active(),catalog:currentCatalog}),next=>{world=next;render()},()=>strategy.pause(),status);
  const battle=mountBattlePanel(panel,()=>({world,scenario:active(),catalog:currentCatalog}),(next,light)=>{
    world=next;
    if(light&&next.battle){const s=active();if(s)change(battleSnapshot(next,s));battle.render();const rev=el('campaign-revision');if(rev)rev.textContent='世界 '+next.worldId.slice(0,8)+' · revision '+next.revision}
    else render();
  },()=>strategy.pause(),status);
  const settlement=mountSettlementPanel(panel,()=>({world,scenario:active(),catalog:currentCatalog}),next=>{world=next;render()},()=>strategy.pause(),status);
  const text=(p:HTMLElement,tag:string,value:string)=>{const node=document.createElement(tag);node.textContent=value;p.append(node)};
  function options<T>(select:HTMLSelectElement,items:readonly T[],label:(x:T)=>string,value:(x:T)=>string){
    select.replaceChildren();for(const item of items){const o=document.createElement('option');o.value=value(item);o.textContent=label(item);select.append(o)}select.disabled=!items.length;
  }
  function fillRulers(){const s=list.find(x=>x.id===scenario.value);options(ruler,s?.kings.filter(k=>k.selectable)??[],k=>k.name,k=>k.id);btn('campaign-new').disabled=ruler.disabled}
  function generalDetails(id:string){
    const p=el('general-details');p.replaceChildren();
    const s=active(),w=world;if(!w||!s||!bundle)return;
    const g=w.generals.find(x=>x.id===id),src=s.generals.find(x=>x.id===g?.sourceId);if(!g||!src)return;
    selectedGeneral=id;
    text(p,'strong',src.name+' · '+g.status);
    if(!g.runtime){text(p,'p','此来源记录尚未进入可用运行名册。');return}
    const r=g.runtime,catalog=buildContent(bundle);
    const item=(seq:number)=>catalog.items.find(x=>x.sequence===seq)?.name??String(seq);
    text(p,'p','等级 '+r.level+' · 经验 '+r.experience+' · 武力 '+r.str+' · 智力 '+r.int);
    text(p,'p','生命 '+r.hp+'/'+r.maxHP+' · 技力 '+r.mp+'/'+r.maxMP);
    const pr=currentProgress(w,g.id);if(pr)text(p,'p','士气 '+pr.morale+' · 忠诚 '+pr.loyalty+' · 疲劳 '+pr.fatigue+' · 胜/负/平 '+pr.wins+'/'+pr.losses+'/'+pr.draws);
    text(p,'p','武器：'+item(r.weaponId)+' · 坐骑：'+item(r.horseId));
    text(p,'p','第一类兵 '+(r.firstTroops??'未定')+'/'+r.firstCapacity+' · 第二类兵 '+(r.secondTroops??'未定')+'/'+r.secondCapacity);
    const canEdit=g.admission==='source-initial'&&g.status==='登'&&g.kingId===w.playerKingId&&w.cities.some(c=>c.id===g.cityId&&c.ownerId===w.playerKingId);
    const choice=(kind:'force'|'formation',label:string,aliases:readonly string[],allowed:number|null,chosen:number)=>{
      const line=document.createElement('label');line.className='general-choice';line.append(label+' ');
      const select=document.createElement('select');const entries=aliases.map((name,i)=>({name,mask:1<<i})).filter(x=>x.mask===chosen||!!(allowed!==null&&(allowed&x.mask)));
      options(select,entries,x=>x.name+(allowed===null||!(allowed&x.mask)?'（源初选/不可重选）':''),x=>String(x.mask));select.value=String(chosen);
      for(const o of Array.from(select.options))if(allowed===null||!(allowed&Number(o.value)))o.disabled=true;
      select.disabled=!canEdit||allowed===null;line.append(select);p.append(line);
      select.addEventListener('change',()=>{
        if(!world)return;
        try{world=selectGeneralConfiguration(world,{worldId:world.worldId,expectedRevision:world.revision,generalId:id,kind,mask:Number(select.value)});render();status('已更新'+label)}catch{select.value=String(chosen);status('不允许修改该配置')}
      });
    };
    choice('force','兵种',FORCE_ALIASES,r.forceAllowed,r.forceSelected);
    choice('formation','阵型',FORMATION_ALIASES,r.formationAllowed,r.formationSelected);
    if(src.configuration.formationConflict)text(p,'p','阵型：重制版采用来源初选，C1候选末项不同；非原版等价声明。');
    const skills=(slots:typeof src.configuration.skills,defs:typeof catalog.magic)=>{
      const learned:string[]=[];
      for(let lv=1;lv<=r.level;lv++){
        const skill=learningSlot(slots,lv);if(skill!==null)learned.push(defs.find(d=>d.sequence===skill)?.name??String(skill));
      }
      return learned.join('、')||'无';
    };
    text(p,'p','候选学习表 · 武将技：'+skills(src.configuration.skills,catalog.magic));
    text(p,'p','候选学习表 · 军师技：'+skills(src.configuration.wiseSkills,catalog.wise));
    text(p,'small','战斗技能按已接入主体及当前学习槽判定可用性。');
  }
  function roster(){
    const p=el('campaign-roster');p.replaceChildren();const s=active(),w=world;if(!w||!s)return;
    const q=search.value.trim(),current=selectedCity?cityRoster(w,selectedCity):w.generals;
    if(selectedCity){
      const clear=document.createElement('button');clear.textContent='查看全部武将';clear.addEventListener('click',()=>{selectedCity=null;selectedGeneral=null;render()});p.append(clear);
    }
    const matches=current.map(g=>({g,src:s.generals.find(x=>x.id===g.sourceId)!})).filter(({g,src})=>!q||src.name.includes(q)||g.status.includes(q));
    text(p,'p',(selectedCity?'驻城可用名册 ':'武将记录 ')+matches.length+' / '+current.length+'（显示前40条）');
    for(const {g,src} of matches.slice(0,40)){
      const b=document.createElement('button');b.className='roster-entry';b.textContent=src.name+' · '+g.status+(g.runtime?' · Lv '+g.runtime.level+' · HP '+g.runtime.hp+'/'+g.runtime.maxHP:' · 未决/门控');b.addEventListener('click',()=>generalDetails(g.id));p.append(b);
    }
  }
  function render(){
    const s=active();btn('campaign-save').disabled=!world;btn('campaign-exit').disabled=!world;search.hidden=!world||!!world.battle;el('campaign-search-label').hidden=!world||!!world.battle;
    const info=el('campaign-info');info.replaceChildren();el('campaign-city').replaceChildren();roster();for(const id of ['campaign-roster','campaign-city','general-details'])el(id).hidden=!!world?.battle;
    if(world&&s){
      text(info,'strong',s.name+' · '+world.year+'年 · '+(s.kings.find(k=>world!.playerKingId===world!.worldId+'/'+k.id)?.name??''));
      text(info,'p','世界 '+world.worldId.slice(0,8)+' · revision '+world.revision+' · 60城/地点 · 116路线');info.lastElementChild!.id='campaign-revision';
      text(info,'p',world.battle?'当前为战术战场，战略时间及内政已锁定。':'战斗结算、连续出战、俘虏管理与NPC自动交战已接入。');
      change(world.battle?battleSnapshot(world,s):campaignSnapshot(world,s));
      if(selectedCity&&!world.battle)selectCity(selectedCity,false);
      if(selectedGeneral&&!world.battle)generalDetails(selectedGeneral);else el('general-details').replaceChildren();
    }else {el('general-details').replaceChildren();change(null)}
    strategy.render();civic.render();battle.render();settlement.render();
  }
  input.addEventListener('change',async()=>{
    const seq=++sequence,files=Array.from(input.files??[]);if(!files.length)return;
    status('本地核验配置');
    try{
      const candidate=await loadSource(files.map(f=>({name:f.name,bytes:()=>f.arrayBuffer()})));
      const next=scenarios(candidate);if(seq!==sequence)return;bundle=candidate;list=next;currentCatalog=buildContent(candidate);
      const c=contentCounts(bundle);
      el('source-info').textContent='配置 '+Object.keys(bundle.documents).length+'；剧本5；道具 '+c.items+'；武将技 '+c.magic+'；军师技 '+c.wise+'。';
      options(scenario,list,s=>s.name+' · '+s.year,s=>s.id);fillRulers();btn('campaign-load').disabled=false;status('导入成功');
    }catch(e){if(seq===sequence)status('导入失败：'+(e instanceof Error?e.message:'无效来源'))}
  });
  scenario.addEventListener('change',fillRulers);
  btn('campaign-new').addEventListener('click',()=>{
    strategy.pause();battle.pause();
    const s=list.find(x=>x.id===scenario.value);if(!bundle||!s)return;
    try{world=startCampaign(bundle,s,ruler.value,Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join(''));search.value='';selectedCity=null;selectedGeneral=null;el('general-details').replaceChildren();render();status('已建立历史世界')}catch{status('新局失败')}
  });
  btn('campaign-load').addEventListener('click',()=>{
    strategy.pause();battle.pause();
    try{const raw=localStorage.getItem(CAMPAIGN_SAVE)??localStorage.getItem(LEGACY_CAMPAIGN_SAVE)??localStorage.getItem(LEGACY_V8_SAVE)??localStorage.getItem(LEGACY_V7_SAVE)??localStorage.getItem(LEGACY_V6_SAVE)??localStorage.getItem(LEGACY_V5_SAVE)??localStorage.getItem(LEGACY_V4_SAVE)??localStorage.getItem(LEGACY_V3_SAVE)??localStorage.getItem(LEGACY_V2_SAVE);if(!bundle||!raw){if(localStorage.getItem('sango2-remake.campaign.v1'))throw Error('旧v1存档未迁移，需重新新建');throw Error('缺少来源或存档')}const next=decodeCampaign(raw,bundle,list);world=next;search.value='';selectedCity=null;selectedGeneral=null;el('general-details').replaceChildren();render();status('已恢复历史世界')}catch(e){status('读取失败，当前世界保持：'+(e instanceof Error?e.message:'无效存档'))}
  });
  btn('campaign-save').addEventListener('click',()=>{
    try{const s=active();if(!bundle||!world||!s)return;localStorage.setItem(CAMPAIGN_SAVE,encodeCampaign(world,bundle,s));status('已保存历史世界')}catch{status('保存失败，当前世界保持')}
  });
  btn('campaign-exit').addEventListener('click',()=>{strategy.pause();battle.pause();world=null;selectedCity=null;selectedGeneral=null;render();status('返回工程演示')});
  search.addEventListener('input',roster);
  function selectCity(id:string,filter=true){
    const s=active(),c=world?.cities.find(c=>c.id===id),src=s?.cities.find(item=>item.id===c?.sourceId);
    if(!world||!s||!c||!src)return;
    const p=el('campaign-city');p.replaceChildren();text(p,'strong',src.name+' · '+(src.flags===4?'经济城':'辅助地点'));
    const owner=s.kings.find(k=>c.ownerId===world!.worldId+'/'+k.id);text(p,'p','所属：'+(owner?.name??(src.ownerName?'来源名称未匹配：'+src.ownerName:'无所属')));
    if(src.flags===4)text(p,'p','金钱 '+c.money+' · 人口 '+c.population+' · 城防 '+c.defense+' · 驻将 '+cityRoster(world,c.id).length+'/'+cityCapacity(c.population));
    if(filter){strategy.selectCity(id);civic.selectCity(id);selectedCity=id;selectedGeneral=null;el('general-details').replaceChildren();roster()}
  }
  return {selectCity,selectEntity(id:string){if(world?.battle){battle.selectUnit(id);return}if(world?.strategy.armies.some(a=>a.id===id))strategy.selectArmy(id);else selectCity(id)}};
}
