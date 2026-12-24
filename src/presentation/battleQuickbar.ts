/** Mirror the existing authoritative battle panel, without a second command path. */
export function mountBattleQuickbar(host:HTMLElement,app:HTMLElement,panel:HTMLElement,openControls:()=>void){
 const root=document.createElement('nav');root.className='battle-quickbar';root.hidden=true;root.setAttribute('aria-label','战场快捷指令');
 root.innerHTML='<button data-command="run" class="battle-time-action">开始</button><span class="battle-command-target"></span><button data-command="hold">待命</button><button data-command="advance">前进</button><button data-command="charge">追击</button><button data-command="back">后退</button><button data-command="settle" hidden>结算</button><button data-command="details" aria-expanded="false" aria-controls="battle-detail-panel">详细指挥</button>';
 host.append(root);panel.id='battle-detail-panel';
 const button=(command:string)=>root.querySelector<HTMLButtonElement>('[data-command="'+command+'"]')!;
 const original=(command:string)=>panel.querySelector<HTMLButtonElement>(command==='run'?'#battle-run':command==='settle'?'#battle-settle':'#battle-orders [data-order="'+command+'"]');
 const group=()=>panel.querySelector<HTMLSelectElement>('#battle-group');
 let active=false,drawer=false;
 function showDetails(open:boolean,select=true){
  if(!active)return;
  drawer=open;app.dataset.battleDetails=open?'open':'closed';button('details').setAttribute('aria-expanded',String(open));button('details').textContent=open?'收起详情':'详细指挥';
  if(open&&select)openControls();
 }
 function sync(){
  if(!active)return;
  for(const name of ['run','hold','advance','charge','back','settle']){
   const source=original(name),target=button(name);target.disabled=!source||source.disabled||!!source.closest('[hidden]');
   target.classList.toggle('active-order',!!source?.classList.contains('active-order'));
   if(name==='run')target.textContent=source?.textContent?.includes('暂停')?'暂停':'开始';
   if(name==='settle')target.hidden=!source||source.hidden||!!source.closest('[hidden]');
  }
  const g=group();root.querySelector('.battle-command-target')!.textContent=g?.selectedOptions[0]?.textContent||'指挥';
 }
 for(const name of ['run','hold','advance','charge','back','settle'])button(name).onclick=()=>{const source=original(name);if(source&&!source.disabled&&!source.closest('[hidden]'))source.click();sync()};
 button('details').onclick=()=>showDetails(!drawer);
 const observer=new MutationObserver(sync);observer.observe(panel,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['disabled','hidden','class']});
 panel.addEventListener('change',sync);
 return {setActive(next:boolean){
   if(next!==active){active=next;root.hidden=!next;if(next)showDetails(false,false);else{drawer=false;delete app.dataset.battleDetails}}
   if(next)queueMicrotask(sync);
  },openDetails(){showDetails(true,false)},dispose(){observer.disconnect();panel.removeEventListener('change',sync);root.remove();delete app.dataset.battleDetails}};
}
