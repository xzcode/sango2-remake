import type {ScenarioSource} from '../domain/campaign.ts';
import {assetKeys,assetPackFiles,drawAsset,hasAsset,packInfo} from '../render/assetPack.ts';
import {characterCatalog,characterKey,characterTask,CHARACTER_SIZE,identifyCharacterFile,prepareCharacterCandidate,mergeCharacterArt,type CharacterCandidate,type CharacterKind,type CharacterRecord} from './characterProduction.ts';
import {artPackZip} from './artPackZip.ts';
import type {LocalPackFile} from './localPackStore.ts';

type Sources={scenarios:readonly ScenarioSource[];fingerprint:string|null};
type Apply=(make:()=>Promise<LocalPackFile[]>)=>Promise<void>;
const download=(blob:Blob,name:string)=>{const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
export function mountCharacterWorkshop(parent:HTMLElement,getSources:()=>Sources,apply:Apply){
 const root=document.createElement('details');root.id='character-workshop';root.className='character-workshop';
 root.innerHTML='<summary><strong>武将美术制作工坊</strong></summary><p class="muted">从本地历史配置生成逐人制作任务，导入完成稿，人工审核后合并到现有美术包。原始图片保留在你的素材目录；工坊仅输出游戏尺寸副本。</p><p id="character-counts" class="character-counts"></p><div class="character-filters"><input id="character-search" type="search" placeholder="搜索武将姓名或编号" aria-label="搜索武将"><select id="character-kind" aria-label="素材类型"><option value="portrait">战斗头像</option><option value="illustration">全身立绘</option></select><select id="character-filter" aria-label="制作状态"><option value="all">全部可制作</option><option value="missing">待制作 / 返工</option><option value="pending">待审核</option><option value="approved">已通过待应用</option><option value="rejected">需返工</option><option value="active">已在当前包</option></select></div><p id="character-page-info" class="muted"></p><div id="character-list" class="character-list"></div><div class="actions"><button id="character-prev">上一页</button><button id="character-next">下一页</button></div><section id="character-detail" hidden><h3 id="character-name"></h3><div class="character-preview-grid"><div><small>当前游戏资源</small><canvas id="character-current"></canvas></div><div><small>待审核素材</small><canvas id="character-preview"></canvas></div></div><p id="character-quality" class="muted"></p><details><summary>查看该武将制作提示词</summary><textarea id="character-prompt" readonly rows="6"></textarea></details><label class="character-check"><input id="character-review" type="checkbox"> 已人工核对人物身份、服饰造型、构图和武器结构</label><input id="character-note" type="text" placeholder="返工原因（例如武器穿模）" maxlength="240" aria-label="返工原因"><div class="actions"><button id="character-approve" disabled>审核通过</button><button id="character-reject" disabled>退回重做</button></div></section><label for="character-files">批量导入完成稿（portrait.编号.png / illustration.编号.png，亦支持 JPG/WebP）</label><input id="character-files" type="file" multiple accept=".png,.jpg,.jpeg,.webp"><div class="actions"><button id="character-export-tasks">导出当前筛选制作任务</button><button id="character-export-review">导出审核记录</button><button id="character-apply">合并已通过素材</button><button id="character-export-pack">导出当前美术包 ZIP</button></div><p id="character-status" role="status" class="character-status">先在战役入口导入合法本地配置。</p><p class="muted">技术校验检查图像尺寸、比例与近乎空白等问题，不自动认定历史人物、服饰或兵器正确。审核记录（包括本会话已应用项）仅保留在当前会话，可导出给制作流程。</p>';
 parent.append(root);
 const el=<T extends HTMLElement=HTMLElement>(id:string)=>root.querySelector<T>('#'+id)!;
 const btn=(id:string)=>el<HTMLButtonElement>(id),input=el<HTMLInputElement>('character-files'),kind=el<HTMLSelectElement>('character-kind'),filter=el<HTMLSelectElement>('character-filter'),search=el<HTMLInputElement>('character-search'),review=el<HTMLInputElement>('character-review'),note=el<HTMLInputElement>('character-note'),output=el('character-status');
 let prior:readonly ScenarioSource[]|null=null,catalog=characterCatalog([]),fingerprint:string|null=null;
 let candidates=new Map<string,CharacterCandidate>(),applied=new Map<string,Record<string,unknown>>(),page=0,selected:string|null=null,busy=false,previewToken=0;
 const pageSize=20;
 const currentKind=()=>kind.value as CharacterKind;
 function state(row:CharacterRecord,k=currentKind()){
  const key=characterKey(k,row.sequence),c=candidates.get(key);
  return c?.state??(hasAsset(key)?'active':'missing');
 }
 const stateNames={missing:'待制作',pending:'待审核',approved:'已通过',rejected:'需返工',active:'已在包内'};
 function filtered(){
  const q=search.value.trim().toLowerCase(),f=filter.value;
  return catalog.characters.filter(r=>!r.locked&&!r.conflict&&(!q||r.name.toLowerCase().includes(q)||r.sequence.toLowerCase().includes(q))&&(f==='all'||(f==='missing'?['missing','rejected'].includes(state(r)):state(r)===f)));
 }
 function syncSource(){
  const sources=getSources();
  if(sources.scenarios!==prior){prior=sources.scenarios;fingerprint=sources.fingerprint;catalog=characterCatalog(prior);candidates.clear();applied.clear();page=0;selected=null}
 }
 function previewCanvas(id:string,k:CharacterKind){
  const c=el<HTMLCanvasElement>(id),[w,h]=CHARACTER_SIZE[k];
  if(c.width!==w||c.height!==h){c.width=w;c.height=h}
  c.getContext('2d')?.clearRect(0,0,w,h);return c;
 }
 function detail(row:CharacterRecord|undefined){
  const token=++previewToken,k=currentKind();el('character-detail').hidden=!row;
  if(!row)return;
  const key=characterKey(k,row.sequence),c=candidates.get(key);
  el('character-name').textContent=row.name+' · '+row.sequence+' · '+row.role+' · '+row.periods.length+'期';
  const current=previewCanvas('character-current',k),ctx=current.getContext('2d');
  if(ctx&&!drawAsset(ctx,key,current.width,current.height)){ctx.fillStyle='#b5bcae';ctx.font='14px sans-serif';ctx.textAlign='center';ctx.fillText('尚未替换 · 内置回退',current.width/2,current.height/2)}
  const canvas=previewCanvas('character-preview',k),preview=canvas.getContext('2d');
  if(c&&preview){
   void createImageBitmap(c.blob).then(img=>{try{if(token===previewToken)preview.drawImage(img,0,0,canvas.width,canvas.height)}finally{img.close()}}).catch(()=>{if(token===previewToken)el('character-quality').textContent='候选预览失败'});
  }
  el('character-quality').textContent=c?c.fileName+' · 原图 '+c.sourceWidth+'×'+c.sourceHeight+' · 游戏 '+canvas.width+'×'+canvas.height+' · '+stateNames[c.state]+(c.warnings.length?' · '+c.warnings.join('；'):'')+(c.note?' · '+c.note:''):'尚无候选素材';
  const task=characterTask(row,k,c?.note??'');
  el<HTMLTextAreaElement>('character-prompt').value=task.prompt+'\n\n负面提示：'+task.negative;
  review.checked=false;review.disabled=busy||!c;note.value=c?.note??'';note.disabled=busy||!c;
  btn('character-approve').disabled=true;btn('character-reject').disabled=busy||!c||!note.value.trim();
 }
 function render(){
  syncSource();const available=catalog.characters.filter(c=>!c.conflict&&!c.locked),k=currentKind(),keys=new Set(assetKeys());
  const covered=(type:CharacterKind)=>available.filter(c=>keys.has(characterKey(type,c.sequence))).length;
  const queue=[...candidates.values()],approved=queue.filter(c=>c.state==='approved').length;
  el('character-counts').textContent=prior?.length?'可制作 '+available.length+' / '+catalog.characters.length+' · 头像 '+covered('portrait')+'/'+available.length+' · 立绘 '+covered('illustration')+'/'+available.length+' · 待审核 '+queue.filter(c=>c.state==='pending').length+' · 待应用 '+approved+' · 返工 '+queue.filter(c=>c.state==='rejected').length:'未导入历史配置';
  const rows=filtered(),pages=Math.max(1,Math.ceil(rows.length/pageSize));page=Math.min(page,pages-1);
  const visible=rows.slice(page*pageSize,(page+1)*pageSize),list=el('character-list');list.replaceChildren();
  if(!rows.some(r=>r.sequence===selected))selected=visible[0]?.sequence??null;
  for(const row of visible){
   const b=document.createElement('button');b.type='button';b.dataset.sequence=row.sequence;b.className='character-row';b.disabled=busy;b.setAttribute('aria-pressed',String(selected===row.sequence));
   const name=document.createElement('strong');name.textContent=row.name+' · '+row.sequence;const sub=document.createElement('small');sub.textContent=row.role+' · '+stateNames[state(row)];
   b.append(name,sub);b.onclick=()=>{selected=row.sequence;render()};list.append(b);
  }
  el('character-page-info').textContent=rows.length+' 项 · '+(page+1)+' / '+pages+' 页（锁定 '+catalog.characters.filter(c=>c.locked).length+'，冲突 '+catalog.conflicts+'，无编号记录 '+catalog.unnumbered+' 不自动绑定）';
  btn('character-prev').disabled=busy||page===0;btn('character-next').disabled=busy||page+1>=pages;
  input.disabled=busy||!available.length;kind.disabled=filter.disabled=search.disabled=busy;
  btn('character-export-tasks').disabled=busy||!rows.length;btn('character-export-review').disabled=busy||(!queue.length&&!applied.size);
  btn('character-apply').disabled=busy||!approved;btn('character-export-pack').disabled=busy||!packInfo();
  detail(available.find(c=>c.sequence===selected));
 }
 const reset=()=>{page=0;selected=null;render()};
 search.oninput=reset;kind.onchange=reset;filter.onchange=reset;
 btn('character-prev').onclick=()=>{page--;selected=null;render()};btn('character-next').onclick=()=>{page++;selected=null;render()};
 root.addEventListener('toggle',()=>{if(root.open)render()});
 function current(){return selected?candidates.get(characterKey(currentKind(),selected)):undefined}
 review.onchange=()=>{btn('character-approve').disabled=busy||!current()||!review.checked};
 note.oninput=()=>{btn('character-reject').disabled=busy||!current()||!note.value.trim()};
 btn('character-approve').onclick=()=>{const c=current();if(!c||!review.checked||busy)return;c.state='approved';c.note='';output.textContent=c.key+' 已人工审核通过，尚未应用';render()};
 btn('character-reject').onclick=()=>{const c=current(),why=note.value.trim();if(!c||!why||busy)return;c.state='rejected';c.note=why;output.textContent=c.key+' 已退回，原游戏资源保持';render()};
 input.onchange=async()=>{
  const files=Array.from(input.files??[]);input.value='';if(!files.length||busy)return;
  syncSource();if(files.length>800){output.textContent='单批最多800张；请分批导入';return}
  const source=prior,rows=catalog.characters,errors:string[]=[],keys=new Map<string,number>();
  for(const file of files){const id=identifyCharacterFile(file.name,rows);if(id)keys.set(id.key,(keys.get(id.key)??0)+1)}
  busy=true;render();let ok=0;
  try{
   for(const f of files){
    const match=identifyCharacterFile(f.name,rows);
    try{
     if(!match||keys.get(match.key)!==1)throw Error('未知、锁定、冲突或重复编号');
     const c=await prepareCharacterCandidate(f,rows);
     if(getSources().scenarios!==source)throw Error('来源配置已变更');
     const bytes=[...candidates.values()].reduce((n,x)=>n+x.blob.size,0)-(candidates.get(c.key)?.blob.size??0)+c.blob.size;
     if(bytes>96*1024*1024)throw Error('候选游戏素材总量超过96MiB，请先审核并合并一批');
     candidates.set(c.key,c);ok++;
    }catch(e){errors.push(f.name+'：'+(e instanceof Error?e.message:'无效文件'))}
   }
   output.textContent='技术校验通过 '+ok+'，拒绝 '+errors.length+'；通过项仍需人工审核。'+(errors.length?' '+errors.slice(0,8).join('；'):'');
  }finally{busy=false;render()}
 };
 btn('character-export-tasks').onclick=()=>{
  const tasks=filtered().map(r=>characterTask(r,currentKind(),candidates.get(characterKey(currentKind(),r.sequence))?.note??''));
  download(new Blob([JSON.stringify({format:'sango2-character-production',version:1,sourceFingerprint:fingerprint,kind:currentKind(),tasks},null,2)],{type:'application/json'}),'sango2-'+currentKind()+'-tasks.json');
  output.textContent='已导出 '+tasks.length+' 个本地制作任务（当前筛选全部页）';
 };
 btn('character-export-review').onclick=()=>{
  const reviews=[...applied.values(),...[...candidates.values()].map(({blob,...c})=>({...c,bytes:blob.size}))];
  download(new Blob([JSON.stringify({format:'sango2-character-review',version:1,sourceFingerprint:fingerprint,reviews},null,2)],{type:'application/json'}),'sango2-character-review.json');
  output.textContent='已导出 '+reviews.length+' 条人工审核记录';
 };
 btn('character-apply').onclick=async()=>{
  const approved=[...candidates.values()].filter(c=>c.state==='approved');if(!approved.length||busy)return;
  busy=true;render();
  try{await apply(()=>mergeCharacterArt(assetPackFiles(),approved));for(const c of approved){const {blob,...record}=c;applied.set(c.key,{...record,state:'applied',bytes:blob.size});candidates.delete(c.key)}output.textContent='已合并 '+approved.length+' 张素材；未通过的候选未应用。可在美术包区安装到本机。'}
  catch(e){output.textContent='合并失败，原美术包及候选保持：'+(e instanceof Error?e.message:'未知错误')}
  finally{busy=false;render()}
 };
 btn('character-export-pack').onclick=async()=>{
  if(busy||!packInfo())return;busy=true;render();
  try{const zip=await artPackZip(assetPackFiles());download(zip,'sango2-art-pack.zip');output.textContent='已导出当前有效美术包 ZIP，解压后可按原格式导入'}
  catch(e){output.textContent='导出失败：'+(e instanceof Error?e.message:'未知错误')}
  finally{busy=false;render()}
 };
 return {refresh:()=>{if(root.open)render()}};
}
