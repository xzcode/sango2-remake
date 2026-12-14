import {campaignEnded} from './domain/chronicle.ts';
import type {CampaignWorld,ScenarioSource} from './domain/campaign.ts';
import type {ContentCatalog} from './domain/general.ts';
import {applyCivic,civicCity,reserveCapacity,canEquip,YEAR_TICKS,type CivicCommand,type Autonomy} from './domain/civic.ts';
import {cityCapacity,orderedRoster} from './domain/strategy.ts';
type CommandPayload=CivicCommand extends infer C?C extends CivicCommand?Omit<C,'worldId'|'expectedRevision'|'issuerKingId'>:never:never;
export function mountCivicPanel(parent:HTMLElement,get:()=>{world:CampaignWorld|null;scenario:ScenarioSource|undefined;catalog:ContentCatalog|null},set:(w:CampaignWorld)=>void,pause:()=>void,status:(s:string)=>void){
 const root=document.createElement('section');root.className='civic-panel';root.hidden=true;
 root.innerHTML='<h2>内政与军务</h2><p id="civic-calendar"></p><div class="actions"><button id="civic-year">年度结算</button><button id="civic-autonomy">执行自治</button></div><label for="civic-city">管理城市</label><select id="civic-city"></select><p id="civic-city-info"></p><label for="civic-general">执行武将</label><select id="civic-general"></select><div class="actions"><button id="civic-governor">任命太守</button><button id="civic-advisor">任命军师</button><button id="civic-build">建设</button><button id="civic-search">搜索</button></div><label for="civic-policy">自治策略</label><select id="civic-policy"><option value="1">搜索为主</option><option value="2">建设为主</option><option value="3">平均施行</option><option value="4">方式不限</option><option value="0">取消自治</option></select><div class="civic-troops"><label for="civic-count">兵员数量</label><input id="civic-count" type="number" min="1" max="600" value="1"><div class="actions"><button id="civic-buy">采购预备兵</button><button id="civic-fill">调给武将</button><button id="civic-return">归还预备兵</button></div><p class="muted">采购每兵100金；武将与预备库间调拨不扣金。</p></div><label for="civic-equipment">势力库存 / 装备</label><select id="civic-equipment"></select><button id="civic-equip">赏赐并更换装备</button><p class="muted">当前支持普通武器、坐骑；其他道具保留库存。</p><div id="civic-inventory"></div><details><summary>内政与AI记录</summary><div id="civic-log"></div></details>';
 parent.append(root);
 const el=<T extends HTMLElement=HTMLElement>(id:string)=>root.querySelector<T>('#'+id)!;
 const city=el<HTMLSelectElement>('civic-city'),general=el<HTMLSelectElement>('civic-general'),policy=el<HTMLSelectElement>('civic-policy'),equipment=el<HTMLSelectElement>('civic-equipment'),qty=el<HTMLInputElement>('civic-count');
 const btn=(id:string)=>el<HTMLButtonElement>(id);
 let key='',worldKey='';
 const opt=(select:HTMLSelectElement,rows:readonly {id:string;name:string}[],selected=select.value)=>{
  select.replaceChildren();for(const r of rows){const o=document.createElement('option');o.value=r.id;o.textContent=r.name;select.append(o)}
  if(rows.some(r=>r.id===selected))select.value=selected;select.disabled=!rows.length;
 };
 const generalName=(w:CampaignWorld,s:ScenarioSource,id:string|null)=>id?s.generals.find(g=>g.id===w.generals.find(x=>x.id===id)?.sourceId)?.name??id:'未任命';
 function send(payload:CommandPayload){
  const {world:w,scenario:s,catalog}=get();if(!w||!s||!catalog)return;
  pause();
  try{
   const n=applyCivic(w,s,catalog,{...payload,worldId:w.worldId,expectedRevision:w.revision,issuerKingId:w.playerKingId} as CivicCommand);
   set(n);status(n.civic.log.at(-1)??'内政操作完成');
  }catch(e){status(e instanceof Error?e.message:'内政操作失败')}
 }
 function render(){
  const {world:w,scenario:s,catalog}=get();root.hidden=!w||!s||!catalog||!!w.battle||campaignEnded(w);if(w&&(w.battle||campaignEnded(w)))return;if(!w||!s||!catalog){key='';worldKey='';return}
  if(worldKey!==w.worldId){worldKey=w.worldId;city.replaceChildren();general.replaceChildren();equipment.replaceChildren();key='';qty.value='1'}
  const elapsed=w.strategy.tick-w.civic.yearStartTick;
  el('civic-calendar').textContent=w.year+'年 · 第 '+Math.min(12,Math.floor(elapsed/(YEAR_TICKS/12))+1)+' 期'+(w.civic.yearDue?' · 年度待结算':'');
  btn('civic-year').disabled=!w.civic.yearDue;btn('civic-autonomy').disabled=w.civic.autonomyUsed||w.civic.yearDue;
  const own=w.cities.filter(c=>c.ownerId===w.playerKingId&&s.cities.some(x=>x.id===c.sourceId&&x.flags===4));
  if(!own.some(c=>c.id===city.value))opt(city,own.map(c=>({id:c.id,name:s.cities.find(x=>x.id===c.sourceId)!.name})));
  const selected=own.find(c=>c.id===city.value),c=selected?civicCity(w,selected.id):undefined;
  const roster=selected?orderedRoster(w,s,selected.id).filter(g=>g.kingId===w.playerKingId):[];
  const inv=w.civic.inventories.find(i=>i.kingId===w.playerKingId)?.counts??{};
  const nextKey=JSON.stringify([w.worldId,city.value,general.value,own.map(x=>x.id),roster.map(g=>[g.id,g.runtime?.level,g.runtime?.weaponId,g.runtime?.horseId,g.runtime?.firstTroops,g.runtime?.secondTroops]),c?.governorId,c?.advisorId,c?.autonomy,inv,w.civic.acted,w.civic.yearDue]);
  if(nextKey!==key){
   key=nextKey;opt(city,own.map(x=>({id:x.id,name:s.cities.find(c=>c.id===x.sourceId)!.name})));
   opt(general,roster.map(g=>({id:g.id,name:generalName(w,s,g.id)+(w.civic.acted.includes(g.id)?' · 已行动':'')})));
   const g=roster.find(g=>g.id===general.value),r=g?.runtime;
   opt(equipment,catalog.items.filter(i=>inv[i.sequence]>0&&canEquip(i)&&r&&r.level>=i.level&&i.sequence!==r.weaponId&&i.sequence!==r.horseId).map(i=>({id:String(i.sequence),name:i.name+' ×'+inv[i.sequence]})));
   el('civic-inventory').textContent='势力库存：'+(catalog.items.filter(i=>inv[i.sequence]>0).map(i=>i.name+' ×'+inv[i.sequence]).join('、')||'空');
  }
  if(c&&selected){
   el('civic-city-info').textContent='金钱 '+selected.money+' · 人口 '+selected.population+' · 城防 '+selected.defense+' · 驻将 '+roster.length+'/'+cityCapacity(selected.population)+' · 预备兵 '+c.reserve+'/'+reserveCapacity(selected.population)+' · 太守 '+generalName(w,s,c.governorId)+' · 军师 '+generalName(w,s,c.advisorId);
   policy.value=String(c.autonomy);
  }else el('civic-city-info').textContent='没有可管理经济城';
  const officer=roster.find(g=>g.id===general.value),ready=!!officer&&!w.civic.yearDue;
  policy.disabled=!c||w.civic.yearDue;
  btn('civic-buy').disabled=!c||w.civic.yearDue;
  for(const id of ['civic-governor','civic-advisor','civic-fill','civic-return'])btn(id).disabled=!ready;
  for(const id of ['civic-build','civic-search'])btn(id).disabled=!ready||w.civic.acted.includes(general.value);
  btn('civic-equip').disabled=!ready||equipment.disabled;
  const logs=el('civic-log');logs.replaceChildren();for(const entry of w.civic.log.slice(-12).reverse()){const p=document.createElement('p');p.textContent=entry;logs.append(p)}
  if(w.civic.pending.some(p=>p.kingId===w.playerKingId)){const p=document.createElement('p');p.textContent='等待入城的招募武将 '+w.civic.pending.filter(p=>p.kingId===w.playerKingId).length;logs.append(p)}
 }
 const base=()=>({cityId:city.value,generalId:general.value});
 city.addEventListener('change',()=>{pause();key='';render()});general.addEventListener('change',()=>{key='';render()});
 root.addEventListener('focusin',pause);
 btn('civic-governor').onclick=()=>send({kind:'appoint',role:'governor',...base()});
 btn('civic-advisor').onclick=()=>send({kind:'appoint',role:'advisor',...base()});
 btn('civic-build').onclick=()=>send({kind:'build',...base()});
 btn('civic-search').onclick=()=>send({kind:'search',...base()});
 policy.onchange=()=>send({kind:'policy',cityId:city.value,policy:Number(policy.value) as Autonomy});
 btn('civic-buy').onclick=()=>send({kind:'purchase',cityId:city.value,amount:Number(qty.value)});
 btn('civic-fill').onclick=()=>send({kind:'transfer',...base(),direction:'to-general',amount:Number(qty.value)});
 btn('civic-return').onclick=()=>send({kind:'transfer',...base(),direction:'to-reserve',amount:Number(qty.value)});
 btn('civic-equip').onclick=()=>send({kind:'equip',...base(),itemId:Number(equipment.value)});
 btn('civic-autonomy').onclick=()=>send({kind:'autonomy'});
 btn('civic-year').onclick=()=>send({kind:'year'});
 return {render,selectCity(id:string){if(Array.from(city.options).some(o=>o.value===id)){city.value=id;key='';render()}}};
}
