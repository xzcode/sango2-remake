import {hasAsset,drawAsset,drawCoverAsset} from './render/assetPack.ts';
import {portraitCanvas,paintCharacter} from './render/characterArt.ts';
import {officerArt,troopArt,poseFor} from './render/visualProfiles.ts';
import {mountWorkspace} from './workspace.ts';
import {playerEncounter} from './domain/civic.ts';
import {mountChroniclePanel} from './chroniclePanel.ts';
import {campaignEnded,currentLeader} from './domain/chronicle.ts';
import {mountSettlementPanel} from './settlementPanel.ts';
import {currentProgress} from './domain/settlement.ts';
import {mountBattlePanel} from './battlePanel.ts';
import {battleSnapshot} from './render/battleSnapshot.ts';
import {mountCivicPanel} from './civicPanel.ts';
import {mountStrategyPanel} from './strategyPanel.ts';
import {cityCapacity} from './domain/strategy.ts';
import {buildContent,learningSlot,FORCE_ALIASES,FORMATION_ALIASES} from './domain/general.ts';
import {loadSource,type SourceBundle} from './data/source.ts';
import {scenarios,contentCounts,startCampaign,encodeCampaign,decodeCampaign,cityRoster,selectGeneralConfiguration,CAMPAIGN_SAVE,LEGACY_CAMPAIGN_SAVE,LEGACY_V9_SAVE,LEGACY_V8_SAVE,LEGACY_V7_SAVE,LEGACY_V6_SAVE,LEGACY_V5_SAVE,LEGACY_V4_SAVE,LEGACY_V3_SAVE,LEGACY_V2_SAVE,type CampaignWorld,type ScenarioSource} from './domain/campaign.ts';
import {campaignSnapshot} from './render/campaignSnapshot.ts';
import type {RenderSnapshot} from './render/contracts.ts';
export function mountCampaignPanel(parent:HTMLElement,change:(s:RenderSnapshot|null)=>void,status:(message:string)=>void,entryArtChanged:()=>void=()=>{}){
  const panel=document.createElement('div');
  panel.className='source-panel';
  panel.innerHTML=`<h2>历史战役</h2>
    <section class="entry-section entry-source" aria-labelledby="entry-source-title">
      <div class="entry-section-heading"><span class="entry-index" aria-hidden="true">01</span><h3 id="entry-source-title">战役资料</h3><span id="source-state" class="entry-state" data-state="empty" role="status">待导入</span></div>
      <label for="source-folder">选择本地原版配置目录</label><input type="file" id="source-folder" webkitdirectory multiple aria-describedby="source-info">
      <p id="source-info" class="muted">仅在本机核验配置，不上传文件。</p>
    </section>
    <section class="entry-section entry-period" aria-labelledby="entry-period-title">
      <div class="entry-section-heading"><span class="entry-index" aria-hidden="true">02</span><h3 id="entry-period-title">选择历史剧本</h3></div>
      <div id="scenario-cards" class="scenario-cards"><p class="entry-empty">导入资料后解锁五个历史时期。</p></div>
      <label class="entry-compact-label" for="scenario-select">当前剧本</label><select id="scenario-select" disabled></select>
    </section>
    <section class="entry-section entry-faction" aria-labelledby="entry-faction-title">
      <div class="entry-section-heading"><span class="entry-index" aria-hidden="true">03</span><h3 id="entry-faction-title">选择势力</h3></div>
      <label for="ruler-select" class="visually-hidden">势力</label><select id="ruler-select" disabled></select>
      <div id="ruler-preview" class="entry-ruler" aria-live="polite"><p class="entry-empty">请选择剧本与君主。</p></div>
      <button id="campaign-new" class="entry-primary" disabled>开始新局 <span aria-hidden="true">›</span></button>
    </section>
    <section class="entry-section entry-save" aria-labelledby="entry-save-title">
      <div class="entry-section-heading"><span class="entry-index" aria-hidden="true">04</span><h3 id="entry-save-title">战役存档</h3></div>
      <label for="campaign-slot" class="entry-compact-label">当前存档槽</label><select id="campaign-slot"><option value="1">存档 1</option><option value="2">存档 2</option><option value="3">存档 3</option></select>
      <div id="entry-slot-cards" class="entry-slot-cards" role="group" aria-label="选择存档槽"></div>
      <p class="muted" id="slot-info" aria-live="polite"></p>
      <div class="actions"><button id="campaign-load" disabled>读取战役</button><button id="campaign-save" disabled>保存战役</button><button id="campaign-exit" disabled>返回演示</button><button id="campaign-export" disabled>导出存档</button></div>
      <label class="import-save">导入存档 JSON <input type="file" accept=".json,application/json" id="campaign-import" disabled></label>
    </section>
    <div id="campaign-info"></div><label id="campaign-search-label" for="campaign-search" hidden>武将搜索</label><input id="campaign-search" type="search" hidden><div id="campaign-city"></div><div id="campaign-roster"></div><div id="general-details"></div>`;
  parent.prepend(panel);
  const el=<T extends HTMLElement=HTMLElement>(id:string)=>panel.querySelector<T>('#'+id)!;
  const input=el<HTMLInputElement>('source-folder'),scenario=el<HTMLSelectElement>('scenario-select'),ruler=el<HTMLSelectElement>('ruler-select'),search=el<HTMLInputElement>('campaign-search');
  const btn=(id:string)=>el<HTMLButtonElement>(id);
  let bundle:SourceBundle|null=null,list:readonly ScenarioSource[]=[],world:CampaignWorld|null=null,sequence=0,selectedCity:string|null=null,selectedGeneral:string|null=null;
  let currentCatalog:ReturnType<typeof buildContent>|null=null;
  const active=()=>list.find(s=>s.id===world?.scenarioId);
  const slot=el<HTMLSelectElement>('campaign-slot'),importSave=el<HTMLInputElement>('campaign-import');
  const slotKey=(value=slot.value)=>value==='1'?CAMPAIGN_SAVE:CAMPAIGN_SAVE+'.slot'+value;
  function rawSave(value=slot.value){
    const raw=localStorage.getItem(slotKey(value));
    return raw??(value==='1'?(localStorage.getItem(LEGACY_CAMPAIGN_SAVE)??localStorage.getItem(LEGACY_V9_SAVE)??localStorage.getItem(LEGACY_V8_SAVE)??localStorage.getItem(LEGACY_V7_SAVE)??localStorage.getItem(LEGACY_V6_SAVE)??localStorage.getItem(LEGACY_V5_SAVE)??localStorage.getItem(LEGACY_V4_SAVE)??localStorage.getItem(LEGACY_V3_SAVE)??localStorage.getItem(LEGACY_V2_SAVE)):null);
  }
  function slotSummary(value:string){
    try{
      const raw=rawSave(value);
      if(!raw)return {state:'empty',label:'空存档',detail:'空存档槽'};
      const p=JSON.parse(raw),w=p.world;
      if(!w||typeof w.year!=='number'||typeof w.scenarioId!=='string'||!Number.isInteger(p.version))return {state:'error',label:'摘要异常',detail:'无法读取存档摘要'};
      const title=list.find(s=>s.id===w.scenarioId)?.name??w.scenarioId;
      return {state:'present',label:w.year+'年'+(w.chronicle?.ending?' · 终局':''),detail:title+' · '+w.year+'年 · V'+p.version+(w.chronicle?.ending?' · 已终局':'')};
    }catch{return {state:'error',label:'摘要异常',detail:'无法读取存档摘要'}}
  }
  function refreshSlot(){
    const selected=slotSummary(slot.value);
    el('slot-info').textContent=selected.detail;
    const root=el('entry-slot-cards');
    if(!root.children.length)for(const value of ['1','2','3']){
      const b=document.createElement('button');b.type='button';b.className='entry-slot';b.value=value;
      const number=document.createElement('strong');number.textContent='存档 '+value;
      const detail=document.createElement('small');b.append(number,detail);
      b.onclick=()=>{slot.value=value;refreshSlot()};root.append(b);
    }
    for(const b of Array.from(root.querySelectorAll<HTMLButtonElement>('button'))){
      const summary=slotSummary(b.value);b.dataset.state=summary.state;
      b.setAttribute('aria-pressed',String(b.value===slot.value));b.title=summary.detail;
      b.querySelector('small')!.textContent=summary.label;
    }
  }
  slot.onchange=refreshSlot;
  const strategy=mountStrategyPanel(panel,()=>({world,scenario:active(),catalog:currentCatalog}),(next,light)=>{
    world=next;
    if(light&&!campaignEnded(next)){const s=active();if(s){change(campaignSnapshot(next,s));strategy.render();civic.render();battle.render();settlement.render();chronicle.render();syncWorkspace();const rev=el('campaign-revision');if(rev)rev.textContent='世界 '+next.worldId.slice(0,8)+' · revision '+next.revision+' · 60城/地点 · 116路线'}}
    else render();
  },status);
  const civic=mountCivicPanel(panel,()=>({world,scenario:active(),catalog:currentCatalog}),next=>{world=next;render()},()=>strategy.pause(),status);
  const battle=mountBattlePanel(panel,()=>({world,scenario:active(),catalog:currentCatalog}),(next,light)=>{
    world=next;
    if(light&&next.battle){const s=active();if(s)change(battleSnapshot(next,s));battle.render();const rev=el('campaign-revision');if(rev)rev.textContent='世界 '+next.worldId.slice(0,8)+' · revision '+next.revision}
    else render();
  },()=>strategy.pause(),status);
  const settlement=mountSettlementPanel(panel,()=>({world,scenario:active(),catalog:currentCatalog}),next=>{world=next;render()},()=>strategy.pause(),status);
  const chronicle=mountChroniclePanel(panel,()=>({world,scenario:active()}));
  const workspace=mountWorkspace(panel,id=>{if(id==='menu'){strategy.pause();battle.pause()}});
  function syncWorkspace(){
   workspace.render({worldId:world?.worldId??null,scene:world?.battle?'battle':'strategy',prepared:!!world?.strategy.encounters.some(e=>e.state==='preparation'&&playerEncounter(world!,e.id)),ended:!!world&&campaignEnded(world)});
  }
  const text=(p:HTMLElement,tag:string,value:string)=>{const node=document.createElement(tag);node.textContent=value;p.append(node)};
  function options<T>(select:HTMLSelectElement,items:readonly T[],label:(x:T)=>string,value:(x:T)=>string){
    select.replaceChildren();for(const item of items){const o=document.createElement('option');o.value=value(item);o.textContent=label(item);select.append(o)}select.disabled=!items.length;
  }
  const periodNotes:Readonly<Record<number,string>>={
    184:'群雄初起，黄巾动荡。',189:'诸侯集结，讨伐董卓。',200:'各方割据，逐鹿中原。',208:'江汉之间，三方竞争。',219:'三方对峙，争夺天下。'
  };
  function renderRulerPreview(){
    const root=el('ruler-preview');root.replaceChildren();
    const s=list.find(x=>x.id===scenario.value),k=s?.kings.find(x=>x.id===ruler.value&&x.selectable);
    if(!s||!k){text(root,'p','请选择剧本与君主。');root.dataset.state='empty';return}
    root.dataset.state='ready';
    const cities=s.cities.filter(c=>c.flags===4&&c.ownerId===k.id),owned=new Set(cities.map(c=>c.id));
    const officers=s.generals.filter(g=>g.flags===0&&g.status==='登'&&g.cityId!==null&&owned.has(g.cityId)&&g.initial!==null);
    const leader=s.generals.find(g=>g.name===k.name&&g.sequence!==null&&g.flags===0);
    const identity=document.createElement('div');identity.className='entry-ruler-identity';
    if(leader){
      const portrait=portraitCanvas(officerArt(leader.sequence!,leader.str,leader.int),'#8b7d5e',144);
      identity.append(portrait);
    }else{
      const mark=document.createElement('div');mark.className='entry-ruler-seal';mark.textContent=k.name.slice(0,1);mark.setAttribute('aria-hidden','true');identity.append(mark);
    }
    const info=document.createElement('div');text(info,'small','开局势力 · '+s.year+'年');text(info,'strong',k.name);
    text(info,'small',leader&&hasAsset('portrait.'+leader.sequence)?'同源素材包头像':leader?'当前基础头像':'势力标记');identity.append(info);root.append(identity);
    const stats=document.createElement('div');stats.className='entry-ruler-stats';
    for(const [label,value] of [['城池',String(cities.length)],['驻将',String(officers.length)],['城池资金',cities.reduce((sum,c)=>sum+c.money,0).toLocaleString('zh-CN')]]){
      const cell=document.createElement('div');text(cell,'small',label);text(cell,'strong',value);stats.append(cell);
    }
    root.append(stats);
    const places=document.createElement('p');places.className='entry-ruler-places';
    places.textContent=cities.length?'开局城池 · '+cities.slice(0,6).map(c=>c.name).join('、')+(cities.length>6?' 等 '+cities.length+' 城':''):'开局无经济城';
    root.append(places);
  }
  function fillRulers(){
    const s=list.find(x=>x.id===scenario.value);
    options(ruler,s?.kings.filter(k=>k.selectable)??[],k=>k.name,k=>k.id);
    btn('campaign-new').disabled=ruler.disabled;
    for(const card of Array.from(el('scenario-cards').querySelectorAll<HTMLButtonElement>('button'))){
      card.classList.toggle('selected',card.value===scenario.value);card.setAttribute('aria-pressed',String(card.value===scenario.value));
    }
    renderRulerPreview();entryArtChanged();
  }
  function refreshScenarioArt(){
    for(const card of Array.from(el('scenario-cards').querySelectorAll<HTMLButtonElement>('button'))){
      const canvas=card.querySelector('canvas');if(!canvas)continue;const ctx=canvas.getContext('2d');
      const drawn=!!ctx&&drawCoverAsset(ctx,'ui.scenario.'+card.value,canvas.width,canvas.height);
      canvas.hidden=!drawn;card.classList.toggle('has-period-art',drawn);
    }
  }
  function scenarioCards(){
    const root=el('scenario-cards');root.replaceChildren();
    for(const [index,s] of list.entries()){
      const b=document.createElement('button');b.type='button';b.value=s.id;b.className='scenario-card';b.dataset.period=String(index+1);
      const year=document.createElement('span');year.className='period-year';year.textContent=String(s.year);
      const info=document.createElement('div');info.className='period-info';text(info,'strong',s.name);text(info,'small',periodNotes[s.year]??'历史战役');
      const count=document.createElement('small');count.className='period-count';count.textContent=s.kings.filter(k=>k.selectable).length+' 势力';
      const background=document.createElement('canvas');background.className='period-art';background.width=640;background.height=144;background.hidden=true;background.setAttribute('aria-hidden','true');
      b.append(background,year,info,count);b.onclick=()=>{scenario.value=s.id;fillRulers()};root.append(b);
    }
    refreshScenarioArt();
  }
  function generalDetails(id:string){
    const p=el('general-details');p.replaceChildren();
    const s=active(),w=world;if(!w||!s||!bundle)return;
    const g=w.generals.find(x=>x.id===id),src=s.generals.find(x=>x.id===g?.sourceId);if(!g||!src)return;
    selectedGeneral=id;
    const identity=document.createElement('div');identity.className='officer-card';
    const portrait=portraitCanvas(officerArt(src.sequence??src.name,src.str,src.int),g.kingId===w.playerKingId?'#568b75':'#9a7861',144);identity.append(portrait);
    const info=document.createElement('div');text(info,'strong',src.name+' · '+g.status);text(info,'small',hasAsset('portrait.'+(src.sequence??src.name))?'本地美术包头像':'原创类型化武将头像');identity.append(info);p.append(identity);
    if(src.sequence&&hasAsset('illustration.'+src.sequence)){
      const illustration=document.createElement('details');illustration.className='officer-illustration';const summary=document.createElement('summary');summary.textContent='查看专属全身立绘';illustration.append(summary);
      const canvas=document.createElement('canvas');canvas.width=320;canvas.height=480;canvas.setAttribute('role','img');canvas.setAttribute('aria-label',src.name+'专属全身立绘');
      const ctx=canvas.getContext('2d');if(ctx)drawAsset(ctx,'illustration.'+src.sequence,320,480);
      illustration.append(canvas);p.append(illustration);
    }
    if(!g.runtime){text(p,'p','此来源记录尚未进入可用运行名册。');return}
    const r=g.runtime,catalog=buildContent(bundle);
    const item=(seq:number)=>catalog.items.find(x=>x.sequence===seq)?.name??String(seq);
    text(p,'p','等级 '+r.level+' · 经验 '+r.experience+' · 武力 '+r.str+' · 智力 '+r.int);
    text(p,'p','生命 '+r.hp+'/'+r.maxHP+' · 技力 '+r.mp+'/'+r.maxMP);
    const pr=currentProgress(w,g.id);if(pr)text(p,'p','士气 '+pr.morale+' · 忠诚 '+pr.loyalty+' · 疲劳 '+pr.fatigue+' · 胜/负/平 '+pr.wins+'/'+pr.losses+'/'+pr.draws);
    text(p,'p','武器：'+item(r.weaponId)+' · 坐骑：'+item(r.horseId));
    text(p,'p','第一类兵 '+(r.firstTroops??'未定')+'/'+r.firstCapacity+' · 第二类兵 '+(r.secondTroops??'未定')+'/'+r.secondCapacity);
    const canEdit=!campaignEnded(w)&&g.admission==='source-initial'&&g.status==='登'&&g.kingId===w.playerKingId&&w.cities.some(c=>c.id===g.cityId&&c.ownerId===w.playerKingId);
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
    const forcePreview=document.createElement('div');forcePreview.className='force-preview';
    const sprite=document.createElement('canvas');sprite.width=256;sprite.height=256;sprite.setAttribute('role','img');sprite.setAttribute('aria-label',troopArt(r.forceSelected).label+'基础造型');const ctx=sprite.getContext('2d');
    if(ctx)paintCharacter(ctx,{id:'preview',kind:'soldier',name:'',x:0,z:0,side:g.kingId===w.playerKingId?0:1,forceMask:r.forceSelected,troopClass:1},poseFor('idle',0,1));forcePreview.append(sprite);
    const forceInfo=document.createElement('div');text(forceInfo,'strong',troopArt(r.forceSelected).label);text(forceInfo,'small','当前出战兵种 · 基础美术');forcePreview.append(forceInfo);p.append(forcePreview);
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
    const s=active();btn('campaign-save').disabled=!world;btn('campaign-export').disabled=!world;btn('campaign-exit').disabled=!world;importSave.disabled=!bundle;refreshSlot();search.hidden=!world||!!world.battle;el('campaign-search-label').hidden=!world||!!world.battle;
    const info=el('campaign-info');info.replaceChildren();el('campaign-city').replaceChildren();roster();for(const id of ['campaign-roster','campaign-city','general-details'])el(id).hidden=!!world?.battle;
    if(world&&s){
      const leader=currentLeader(world,s,world.playerKingId);text(info,'strong',s.name+' · '+world.year+'年 · '+(s.generals.find(g=>g.id===leader?.sourceId)?.name??'无有效君主'));
      text(info,'p','世界 '+world.worldId.slice(0,8)+' · revision '+world.revision+' · 60城/地点 · 116路线');info.lastElementChild!.id='campaign-revision';
      text(info,'p',campaignEnded(world)?'战役已终局，仅可查看与保存。':world.battle?'当前为战术战场，战略时间及内政已锁定。':'战役进行中，当前势力身份与历史事件持续更新。');
      change(world.battle?battleSnapshot(world,s):campaignSnapshot(world,s));
      if(selectedCity&&!world.battle)selectCity(selectedCity,false);
      if(selectedGeneral&&!world.battle)generalDetails(selectedGeneral);else el('general-details').replaceChildren();
    }else {el('general-details').replaceChildren();change(null)}
    strategy.render();civic.render();battle.render();settlement.render();chronicle.render();syncWorkspace();
  }
  input.addEventListener('change',async()=>{
    const seq=++sequence,files=Array.from(input.files??[]);if(!files.length)return;
    const sourceState=el('source-state');sourceState.dataset.state='loading';sourceState.textContent='核验中';
    status('本地核验配置');
    try{
      const candidate=await loadSource(files.map(f=>({name:f.name,bytes:()=>f.arrayBuffer()})));
      const next=scenarios(candidate);if(seq!==sequence)return;bundle=candidate;list=next;currentCatalog=buildContent(candidate);
      sourceState.dataset.state='ready';sourceState.textContent='已核验';
      const c=contentCounts(bundle);
      el('source-info').textContent='配置 '+Object.keys(bundle.documents).length+'；剧本5；道具 '+c.items+'；武将技 '+c.magic+'；军师技 '+c.wise+'。';
      options(scenario,list,s=>s.name+' · '+s.year,s=>s.id);scenarioCards();fillRulers();btn('campaign-load').disabled=false;importSave.disabled=false;refreshSlot();status('导入成功');
    }catch(e){if(seq===sequence){sourceState.dataset.state='error';sourceState.textContent=bundle?'失败 · 原资料保留':'核验失败';status('导入失败：'+(e instanceof Error?e.message:'无效来源'))}}
  });
  scenario.addEventListener('change',fillRulers);
  ruler.addEventListener('change',renderRulerPreview);
  refreshSlot();
  btn('campaign-new').addEventListener('click',()=>{
    strategy.pause();battle.pause();
    const s=list.find(x=>x.id===scenario.value);if(!bundle||!s)return;
    try{world=startCampaign(bundle,s,ruler.value,Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join(''));search.value='';selectedCity=null;selectedGeneral=null;el('general-details').replaceChildren();render();status('已建立历史世界')}catch{status('新局失败')}
  });
  btn('campaign-load').addEventListener('click',()=>{
    strategy.pause();battle.pause();
    try{const raw=rawSave();if(!bundle||!raw){if(localStorage.getItem('sango2-remake.campaign.v1'))throw Error('旧v1存档未迁移，需重新新建');throw Error('缺少来源或存档')}const next=decodeCampaign(raw,bundle,list);world=next;search.value='';selectedCity=null;selectedGeneral=null;el('general-details').replaceChildren();render();status('已恢复历史世界')}catch(e){status('读取失败，当前世界保持：'+(e instanceof Error?e.message:'无效存档'))}
  });
  btn('campaign-save').addEventListener('click',()=>{
    try{const s=active();if(!bundle||!world||!s)return;localStorage.setItem(slotKey(),encodeCampaign(world,bundle,s));refreshSlot();status('已保存历史世界')}catch{status('保存失败，当前世界保持')}
  });
  btn('campaign-export').addEventListener('click',()=>{
    try{const s=active();if(!world||!bundle||!s)return;const data=encodeCampaign(world,bundle,s),url=URL.createObjectURL(new Blob([data],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='sango2-'+world.scenarioId+'-'+world.year+'-v11.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);status('已导出战役存档')}catch{status('导出失败')}
  });
  importSave.addEventListener('change',async()=>{
    const file=importSave.files?.[0];importSave.value='';if(!file||!bundle)return;
    strategy.pause();battle.pause();
    try{if(file.size>16*1024*1024)throw Error('存档文件过大');const activeBundle=bundle,next=decodeCampaign(await file.text(),activeBundle,list);if(bundle!==activeBundle)throw Error('来源已改变');world=next;selectedCity=null;selectedGeneral=null;search.value='';render();status('已导入战役存档')}catch(e){status('导入失败，当前世界保持：'+(e instanceof Error?e.message:'无效存档'))}
  });
  btn('campaign-exit').addEventListener('click',()=>{strategy.pause();battle.pause();world=null;selectedCity=null;selectedGeneral=null;render();status('返回工程演示')});
  search.addEventListener('input',roster);
  function selectCity(id:string,filter=true){
    const s=active(),c=world?.cities.find(c=>c.id===id),src=s?.cities.find(item=>item.id===c?.sourceId);
    if(!world||!s||!c||!src)return;
    const p=el('campaign-city');p.replaceChildren();text(p,'strong',src.name+' · '+(src.flags===4?'经济城':'辅助地点'));
    const owner=s.kings.find(k=>c.ownerId===world!.worldId+'/'+k.id);text(p,'p','所属：'+(owner?.name??(src.ownerId===null&&src.ownerName?'来源名称未匹配：'+src.ownerName:'无所属')));
    if(src.flags===4)text(p,'p','金钱 '+c.money+' · 人口 '+c.population+' · 城防 '+c.defense+' · 驻将 '+cityRoster(world,c.id).length+'/'+cityCapacity(c.population));
    if(filter){strategy.selectCity(id);civic.selectCity(id);selectedCity=id;selectedGeneral=null;el('general-details').replaceChildren();roster()}
  }
  return {entryState:()=>({sourceReady:!!bundle,sourceLoading:el('source-state').dataset.state==='loading',scenarioSelected:!!scenario.value,rulerSelected:!!ruler.value,hasSavedSummary:['1','2','3'].some(v=>slotSummary(v).state==='present')}),artSources:()=>({scenarios:list,fingerprint:bundle?.fingerprint??null}),pause(){strategy.pause();battle.pause()},refreshArt(){refreshScenarioArt();renderRulerPreview();entryArtChanged();if(selectedGeneral&&!world?.battle)generalDetails(selectedGeneral)},openControls(){if(world)workspace.select(world.battle?'battle':'orders')},openMenu(){strategy.pause();battle.pause();workspace.select('menu')},selectCity,selectEntity(id:string){if(world?.battle){workspace.select('battle');battle.selectUnit(id);return}if(world?.strategy.armies.some(a=>a.id===id)){workspace.select('orders');strategy.selectArmy(id)}else{workspace.select('roster');selectCity(id)}}};
}
