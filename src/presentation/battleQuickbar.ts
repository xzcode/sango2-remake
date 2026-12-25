/** Mirrors the authoritative battle panel; no independent battle command path. */
export function mountBattleQuickbar(host:HTMLElement,app:HTMLElement,panel:HTMLElement,openControls:()=>void){
 const root=document.createElement('nav');root.className='battle-quickbar';root.hidden=true;root.setAttribute('aria-label','战场快捷指令');
 root.innerHTML='<button data-command="run" class="battle-time-action">开始</button><select class="battle-command-target" aria-label="快捷指挥对象"></select><button data-command="hold">待命</button><button data-command="advance">前进</button><button data-command="charge">追击</button><button data-command="back">后退</button><button data-command="skills" aria-expanded="false" aria-controls="battle-quick-skills">技能</button><button data-command="settle" hidden>结算</button><button data-command="details" aria-expanded="false" aria-controls="battle-detail-panel">详细指挥</button>';
 const sheet=document.createElement('section');sheet.id='battle-quick-skills';sheet.className='battle-quick-skills';sheet.hidden=true;sheet.setAttribute('aria-label','快捷技能');
 sheet.innerHTML='<div class="quick-skill-heading"><strong>战场技能</strong><button data-quick-close aria-label="收起快捷技能">关闭</button></div><div class="quick-skill-row"><select data-quick-select="magic-choice" aria-label="快捷武将技"></select><button data-quick-action="magic-cast">施放</button></div><div class="quick-skill-row"><select data-quick-select="wise-choice" aria-label="快捷军师技"></select><button data-quick-action="wise-use">施展</button></div><p data-quick-status role="status"></p>';
 host.append(root,sheet);panel.id='battle-detail-panel';
 const button=(command:string)=>root.querySelector<HTMLButtonElement>('[data-command="'+command+'"]')!;
 const original=(command:string)=>panel.querySelector<HTMLButtonElement>(command==='run'?'#battle-run':command==='settle'?'#battle-settle':'#battle-orders [data-order="'+command+'"]');
 const group=root.querySelector<HTMLSelectElement>('.battle-command-target')!;
 const optionSignature=new WeakMap<HTMLSelectElement,string>();
 let active=false,drawer=false,skills=false,queued=false;
 const usable=(source:HTMLButtonElement|null)=>!!source&&!source.disabled&&!source.closest('[hidden]');
 function setText(e:Element,value:string){if(e.textContent!==value)e.textContent=value;}
 function mirrorSelect(target:HTMLSelectElement,id:string){
  const source=panel.querySelector<HTMLSelectElement>('#'+id);
  const options=Array.from(source?.options??[]),key=JSON.stringify(options.map(o=>[o.value,o.textContent,o.disabled]));
  if(optionSignature.get(target)!==key){target.replaceChildren(...options.map(o=>{const el=document.createElement('option');el.value=o.value;el.textContent=o.textContent;el.disabled=o.disabled;return el;}));optionSignature.set(target,key);}
  if(source&&target.value!==source.value)target.value=source.value;
  target.disabled=!source||source.disabled||!!source.closest('[hidden]');
 }
 function selectMirror(target:HTMLSelectElement,id:string){const s=panel.querySelector<HTMLSelectElement>('#'+id);if(s&&!s.disabled&&!s.closest('[hidden]')){s.value=target.value;s.dispatchEvent(new Event('change',{bubbles:true}));}sync();}
 const updateGeometry=()=>{
  const layout=host.parentElement,hud=host.querySelector('#scene-hud-host,#hud');
  if(!layout||!hud||!active)return;
  const box=layout.getBoundingClientRect(),h=hud.getBoundingClientRect(),b=root.getBoundingClientRect();
  app.style.setProperty('--battle-hud-offset',Math.max(0,Math.round(h.bottom-box.top+3))+'px');
  app.style.setProperty('--battle-bar-offset',Math.max(0,Math.round(box.bottom-b.top+3))+'px');
 };
 const resize=new ResizeObserver(updateGeometry);resize.observe(host);resize.observe(root);
 const hud=host.querySelector('#scene-hud-host,#hud');if(hud)resize.observe(hud);
 function showSkills(open:boolean){skills=active&&open;sheet.hidden=!skills;button('skills').setAttribute('aria-expanded',String(skills));if(skills&&drawer)showDetails(false,false);if(skills)sync();}
 function showDetails(open:boolean,select=true){
  if(!active)return;
  drawer=open;if(open&&skills)showSkills(false);
  app.dataset.battleDetails=open?'open':'closed';button('details').setAttribute('aria-expanded',String(open));setText(button('details'),open?'收起详情':'详细指挥');
  if(open&&select)openControls();
  updateGeometry();
 }
 function sync(){
  if(!active)return;
  for(const name of ['run','hold','advance','charge','back','settle']){
   const source=original(name),target=button(name);target.disabled=!usable(source);
   target.classList.toggle('active-order',!!source?.classList.contains('active-order'));
   if(name==='run')setText(target,source?.textContent?.includes('暂停')?'暂停':'开始');
   if(name==='settle')target.hidden=!source||source.hidden||!!source.closest('[hidden]');
  }
  mirrorSelect(group,'battle-group');
  const magic=panel.querySelector<HTMLSelectElement>('#magic-choice'),wise=panel.querySelector<HTMLSelectElement>('#wise-choice');
  button('skills').disabled=!(magic?.options.length||wise?.options.length)||!usable(original('run'));
  if(button('skills').disabled&&skills)showSkills(false);
  if(skills){
   for(const target of Array.from(sheet.querySelectorAll<HTMLSelectElement>('[data-quick-select]')))mirrorSelect(target,target.dataset.quickSelect!);
   for(const target of Array.from(sheet.querySelectorAll<HTMLButtonElement>('[data-quick-action]')))target.disabled=!usable(panel.querySelector<HTMLButtonElement>('#'+target.dataset.quickAction));
   setText(sheet.querySelector('[data-quick-status]')!,panel.querySelector('#magic-state')?.textContent??'');
  }
 }
 function schedule(){if(queued)return;queued=true;queueMicrotask(()=>{queued=false;sync();});}
 for(const name of ['run','hold','advance','charge','back','settle'])button(name).onclick=()=>{const source=original(name);if(usable(source))source!.click();sync();};
 group.onchange=()=>selectMirror(group,'battle-group');
 button('details').onclick=()=>showDetails(!drawer);
 button('skills').onclick=()=>showSkills(!skills);
 sheet.querySelector<HTMLButtonElement>('[data-quick-close]')!.onclick=()=>showSkills(false);
 for(const target of Array.from(sheet.querySelectorAll<HTMLSelectElement>('[data-quick-select]')))target.onchange=()=>selectMirror(target,target.dataset.quickSelect!);
 for(const target of Array.from(sheet.querySelectorAll<HTMLButtonElement>('[data-quick-action]')))target.onclick=()=>{const source=panel.querySelector<HTMLButtonElement>('#'+target.dataset.quickAction);if(usable(source))source!.click();sync();};
 const observer=new MutationObserver(schedule);observer.observe(panel,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['disabled','hidden','class']});
 panel.addEventListener('change',schedule);
 return {setActive(next:boolean){
   if(next!==active){active=next;root.hidden=!next;if(next)showDetails(false,false);else{drawer=false;showSkills(false);delete app.dataset.battleDetails}}
   if(next)schedule();
  },openDetails(){showDetails(true,false)},dispose(){observer.disconnect();resize.disconnect();panel.removeEventListener('change',schedule);root.remove();sheet.remove();delete app.dataset.battleDetails;app.style.removeProperty('--battle-hud-offset');app.style.removeProperty('--battle-bar-offset');}};
}
