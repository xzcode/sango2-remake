import {assetRevision,drawAsset,drawCoverAsset,hasAsset} from '../../render/assetPack.ts';

export type EntryView='title'|'source'|'scenario'|'ruler'|'saves'|'diagnostics'|'game'|'closed'|'components';
export type EntryIntent='new'|'continue';
export type EntryState={sourceReady:boolean;sourceLoading:boolean;scenarioSelected:boolean;rulerSelected:boolean;hasSavedSummary:boolean};
type FrontDoorOptions={state:()=>EntryState;openWorkspace:()=>void;openSettings:()=>void;resumePreview:()=>void;initialDiagnostics?:boolean;};

const primaryButtons=[
 ['new','开始游戏','primary'],['continue','继续游戏','secondary'],
 ['scenario','剧本选择','secondary'],['settings','设置','secondary'],['exit','退出游戏','secondary']
] as const;

export function mountFrontDoor(app:HTMLElement,opts:FrontDoorOptions){
 const find=<T extends HTMLElement=HTMLElement>(id:string)=>app.querySelector<T>('#'+id)!;
 const host=document.createElement('section');host.id='vl1-front-door';host.className='vl1-front-door';
 host.innerHTML=`
  <div id="vl1-title-screen" class="vl1-title-screen" aria-label="游戏主菜单">
   <canvas id="vl1-title-landscape" width="1600" height="900" aria-hidden="true" hidden></canvas>
   <div class="vl1-title-wash" aria-hidden="true"></div>
   <canvas id="vl1-title-cast" width="900" height="1000" aria-hidden="true" hidden></canvas>
   <div class="vl1-full-frame" aria-hidden="true"><i></i><i></i><i></i><i></i><div class="vl1-frame-crest">◇</div></div>
   <div id="vl1-wordmark" class="vl1-wordmark"><span class="vl1-wordmark-medallion" aria-hidden="true">漢</span>
    <canvas id="vl1-title-logo" width="1200" height="300" aria-hidden="true" hidden></canvas>
    <h1 id="vl1-title-text">三国群英传<span>Ⅱ</span></h1><span class="vl1-title-subtitle">SANGO II · 历史战役重制</span>
   </div>
   <nav class="vl1-title-actions" aria-label="主菜单">${primaryButtons.map(([id,label,tone])=>'<button type="button" id="vl1-menu-'+id+'" class="vl1-ornate-button" data-tone="'+tone+'"><span>'+label+'</span></button>').join('')}</nav>
   <div class="vl1-title-utilities"><button id="vl1-save-management" type="button">存档管理</button><span aria-hidden="true">·</span><button id="vl1-diagnostics" type="button">工程预览</button><span aria-hidden="true">·</span><button id="vl1-components" type="button">组件检视</button></div>
   <p id="vl1-art-status" class="vl1-art-status">视觉还原进行中</p>
   <p id="vl1-title-status" class="vl1-title-status" role="status" aria-live="polite"></p>
  </div>
  <div id="vl1-closed-screen" class="vl1-closed-screen" hidden><div class="vl1-closed-card"><h2>已离开游戏入口</h2><p>网页端无法主动关闭浏览器标签页。你可以关闭当前标签页，或返回主菜单。</p><button type="button" class="vl1-ornate-button" data-tone="primary" id="vl1-reopen"><span>返回主菜单</span></button></div></div>
  <div id="vl1-component-screen" class="vl1-component-screen" hidden aria-label="开发组件检视"><header><h2>古铜组件母版 · 状态检视</h2><button type="button" id="vl1-components-back" class="vl1-ornate-button" data-tone="secondary"><span>返回主菜单</span></button></header><p>开发检视页面，非玩家玩法。强制状态仅用于截图核验。</p>
   <div class="vl1-component-matrix">${(['normal','primary','secondary','danger'] as const).map(tone=>'<section><h3>'+({normal:'普通',primary:'主要',secondary:'次要',danger:'危险'}[tone])+'</h3><div class="vl1-component-row">'+['default','hover','pressed','selected','disabled','loading','focus'].map((state,i)=>'<div><button type="button" class="vl1-ornate-button" data-tone="'+tone+'" data-sample-state="'+state+'" '+(state==='disabled'?'disabled':'')+' '+(state==='selected'?'aria-pressed="true"':'')+' '+(state==='loading'?'aria-busy="true" disabled':'')+'><span>'+({normal:'确认',primary:'出征',secondary:'详情',danger:'撤退'}[tone])+'</span></button><small>'+['默认','悬停','按下','选中','禁用','加载','焦点'][i]+'</small></div>').join('')+'</div></section>').join('')}</div>
  </div>`;
 app.prepend(host);
 const dialog=document.createElement('dialog');dialog.id='vl1-exit-dialog';dialog.className='vl1-paper-dialog';
 dialog.innerHTML='<h2>退出游戏？</h2><p>网页端将退出至结束页。已保存的存档不会删除。</p><div class="vl1-dialog-actions"><button type="button" class="vl1-ornate-button" data-tone="secondary" id="vl1-exit-cancel"><span>取消</span></button><button type="button" class="vl1-ornate-button" data-tone="danger" id="vl1-exit-confirm"><span>退出</span></button></div>';
 app.append(dialog);
 // Keep the actual source/period/ruler/save nodes and business listeners in the campaign panel.
 const menu=app.querySelector<HTMLElement>('.workspace-section[data-workspace-section=menu]')!;
 const chrome=document.createElement('header');chrome.className='vl1-step-header';
 chrome.innerHTML='<button type="button" class="vl1-step-escape" id="vl1-step-home" aria-label="返回主菜单">‹ 主菜单</button><h2 id="vl1-step-title"></h2><p id="vl1-step-description"></p>';
 menu.prepend(chrome);
 const footer=document.createElement('footer');footer.className='vl1-step-footer';
 footer.innerHTML='<p id="vl1-step-status" role="status" aria-live="polite"></p><div class="vl1-step-actions"><button type="button" id="vl1-step-back" class="vl1-ornate-button" data-tone="secondary"><span>返回</span></button><button type="button" id="vl1-step-next" class="vl1-ornate-button" data-tone="primary"><span>下一步</span></button></div>';
 menu.append(footer);
 const diag=document.createElement('button');diag.type='button';diag.id='vl1-diagnostics-home';diag.className='vl1-diagnostics-home';diag.textContent='‹ 返回正式主菜单';app.querySelector('#fixture-controls')?.prepend(diag);
 let view:EntryView='title',intent:EntryIntent='new',live=false,artCache=-1,lastStatus='';
 const views=['source','scenario','ruler','saves'] as const;
 const isStep=(v:EntryView)=>views.includes(v as typeof views[number]);
 const steps:Record<string,[string,string]>={source:['载入战役资料','首次进入需要核验合法本地配置，文件不会上传。'],scenario:['剧本选择','选择五个真实历史时期之一。'],ruler:['君主选择','根据当前剧本选择合法势力与开局阵容。'],saves:['战役存档','选择存档槽，或导入合法 V11 存档。']};
 function updateArt(){
  const rev=assetRevision();if(artCache===rev)return;artCache=rev;
  for(const [id,key,cover,attribute] of [['vl1-title-landscape','ui.title',true,'landscape'],['vl1-title-cast','ui.title.cast',false,'cast'],['vl1-title-logo','ui.title.logo',false,'logo']] as const){
   const canvas=find<HTMLCanvasElement>(id),ctx=canvas.getContext('2d');
   const drawn=!!(ctx&&hasAsset(key)&&(cover?drawCoverAsset(ctx,key,canvas.width,canvas.height):drawAsset(ctx,key,canvas.width,canvas.height)));
   canvas.hidden=!drawn;find('vl1-title-screen').setAttribute('data-'+attribute+'-art',drawn?'present':'missing');
   if(attribute==='logo')find('vl1-title-text').classList.toggle('visually-hidden',drawn);
  }
  const title=find('vl1-title-screen');
  const missing=[['landscape','标题背景'],['cast','同源武将群像'],['logo','正式书法字标']].filter(([key])=>title.getAttribute('data-'+key+'-art')!=='present').map(([,label])=>label);
  find('vl1-art-status').textContent=missing.length?'视觉样板 · 待制作：'+missing.join('、'):'本地美术预览 · 待逐项视觉验收';
 }
 function setView(next:EntryView){
  if(live&&next!=='game')return;
  view=next;app.dataset.frontView=next;
  host.hidden=next!=='title'&&next!=='closed'&&next!=='components';
  find('vl1-title-screen').hidden=next!=='title';find('vl1-closed-screen').hidden=next!=='closed';find('vl1-component-screen').hidden=next!=='components';
  const layout=app.querySelector<HTMLElement>('.layout')!,header=app.querySelector<HTMLElement>('.app-header')!,scene=app.querySelector<HTMLElement>('.scene-column')!;
  const cover=!host.hidden;
  layout.inert=cover;header.inert=cover||isStep(next);scene.inert=isStep(next);
  if(isStep(next)){opts.openWorkspace();find('vl1-step-title').textContent=steps[next][0];find('vl1-step-description').textContent=steps[next][1];}
  if(next==='diagnostics')opts.resumePreview();
  sync();if(isStep(next))find('vl1-step-title').setAttribute('tabindex','-1');
  const focus=next==='title'?find('vl1-menu-new'):next==='closed'?find('vl1-reopen'):next==='components'?find('vl1-components-back'):isStep(next)?find('vl1-step-title'):null;
  if(focus)focus.focus({preventScroll:true});
  if(isStep(next)){app.querySelector('.control-column')?.scrollTo(0,0);window.scrollTo(0,0);}
 }
 function sync(){
  if(view==='game')return;
  const s=opts.state();
  find<HTMLButtonElement>('vl1-menu-continue').disabled=!s.hasSavedSummary;
  const next=find<HTMLButtonElement>('vl1-step-next');
  next.hidden=view==='ruler'||view==='saves';
  next.disabled=view==='source'?!s.sourceReady||s.sourceLoading:view==='scenario'?!s.scenarioSelected||!s.rulerSelected:true;
  next.querySelector('span')!.textContent=view==='source'?(intent==='continue'?'选择存档':'选择剧本'):'选择君主';
  find('vl1-step-status').textContent=lastStatus;
  find('vl1-title-status').textContent=lastStatus;
  updateArt();
 }
 function begin(wanted:EntryIntent){
  intent=wanted;lastStatus='';const ready=opts.state().sourceReady;
  setView(ready?wanted==='continue'?'saves':'scenario':'source');
 }
 function back(){
  if(view==='ruler')setView('scenario');else setView('title');
 }
 find<HTMLButtonElement>('vl1-menu-new').onclick=()=>begin('new');
 find<HTMLButtonElement>('vl1-menu-scenario').onclick=()=>begin('new');
 find<HTMLButtonElement>('vl1-menu-continue').onclick=()=>begin('continue');
 find<HTMLButtonElement>('vl1-save-management').onclick=()=>begin('continue');
 find<HTMLButtonElement>('vl1-menu-settings').onclick=()=>opts.openSettings();
 find<HTMLButtonElement>('vl1-menu-exit').onclick=()=>dialog.showModal();
 find<HTMLButtonElement>('vl1-exit-cancel').onclick=()=>dialog.close();
 find<HTMLButtonElement>('vl1-exit-confirm').onclick=()=>{dialog.close();setView('closed')};
 find<HTMLButtonElement>('vl1-reopen').onclick=()=>setView('title');
 find<HTMLButtonElement>('vl1-diagnostics').onclick=()=>setView('diagnostics');
 find<HTMLButtonElement>('vl1-diagnostics-home').onclick=()=>setView('title');
 find<HTMLButtonElement>('vl1-components').onclick=()=>setView('components');
 find<HTMLButtonElement>('vl1-components-back').onclick=()=>setView('title');
 find<HTMLButtonElement>('vl1-step-home').onclick=()=>setView('title');
 find<HTMLButtonElement>('vl1-step-back').onclick=back;
 find<HTMLButtonElement>('vl1-step-next').onclick=()=>{
  if(find<HTMLButtonElement>('vl1-step-next').disabled)return;
  if(view==='source')setView(intent==='continue'?'saves':'scenario');else if(view==='scenario')setView('ruler');
 };
 setView(opts.initialDiagnostics?'diagnostics':'title');
 return {sync,updateArt,view:()=>view,setStatus(message:string){lastStatus=message;sync()},setLive(next:boolean){if(live===next)return;live=next;setView(next?'game':opts.initialDiagnostics?'diagnostics':'title')},escape(){if(live)return false;if(dialog.open){dialog.close();return true}if(view!=='title')back();return true}};
}
