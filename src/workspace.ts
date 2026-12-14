type Tab='menu'|'orders'|'roster'|'civic'|'battle'|'settlement'|'chronicle';
const tabs:readonly {id:Tab;name:string;hint:string}[]=[
 {id:'menu',name:'战役',hint:'新局 · 存读档'},{id:'orders',name:'军政',hint:'出征 · 行军'},
 {id:'roster',name:'武将',hint:'城池 · 名册'},{id:'civic',name:'内政',hint:'建设 · 征募'},
 {id:'battle',name:'战斗',hint:'战前 · 战术'},{id:'settlement',name:'战报',hint:'结算 · 俘虏'},
 {id:'chronicle',name:'天下',hint:'势力 · 纪年'}];
export type WorkspaceState={worldId:string|null;scene:'strategy'|'battle-preview'|'battle';prepared:boolean;ended:boolean};
export function mountWorkspace(panel:HTMLElement,onSelect:(id:Tab)=>void=()=>{}){
 const nav=document.createElement('nav');nav.className='workspace-tabs';nav.setAttribute('aria-label','游戏功能');
 const sections=new Map<Tab,HTMLElement>();
 const buttons=new Map<Tab,HTMLButtonElement>();
 let active:Tab='menu',last:WorkspaceState|null=null;
 const select=(id:Tab)=>{
  if(!sections.has(id)||buttons.get(id)?.disabled)return;
  active=id;for(const [key,root] of sections)root.classList.toggle('workspace-inactive',key!==id);
  for(const [key,button] of buttons){button.classList.toggle('selected',key===id);button.setAttribute('aria-pressed',String(key===id))}
  panel.dataset.tab=id;
 };
 for(const tab of tabs){
  const button=document.createElement('button');button.type='button';button.dataset.workspaceTab=tab.id;button.title=tab.hint;button.textContent=tab.name;
  button.onclick=()=>{select(tab.id);onSelect(tab.id)};nav.append(button);buttons.set(tab.id,button);
  const root=document.createElement('div');root.className='workspace-section';root.dataset.workspaceSection=tab.id;sections.set(tab.id,root);
 }
 const roster=sections.get('roster')!,menu=sections.get('menu')!;
 // Move existing elements without recreating listeners or changing command IDs.
 for(const node of Array.from(panel.children)){
  if(!(node instanceof HTMLElement))continue;
  const id=node.id;
  if(node.matches('.strategy-panel'))sections.get('orders')!.append(node);
  else if(node.matches('.civic-panel'))sections.get('civic')!.append(node);
  else if(node.matches('.battle-panel'))sections.get('battle')!.append(node);
  else if(node.matches('.settlement-panel'))sections.get('settlement')!.append(node);
  else if(node.matches('.chronicle-panel'))sections.get('chronicle')!.append(node);
  else if(id.startsWith('campaign-search')||['campaign-city','campaign-roster','general-details'].includes(id))roster.append(node);
  else if(id==='campaign-info')continue;
  else menu.append(node);
 }
 const h=menu.querySelector('h2');if(h)h.textContent='战役入口';
 const intro=document.createElement('p');intro.className='menu-intro';intro.textContent='选择历史剧本与君主，开启属于你的三国征程。首次进入需导入合法本地配置。';
 h?.after(intro);
 // Keep current world header visible regardless of tab.
 panel.prepend(nav);for(const root of sections.values())panel.append(root);
 select('menu');
 function render(state:WorkspaceState){
  const changed=last?.worldId!==state.worldId;
  for(const [id,button] of buttons){
   button.hidden=id!=='menu'&&!state.worldId;
   button.disabled=id!=='menu'&&(!state.worldId||state.ended&&['orders','civic','battle','settlement'].includes(id)||state.scene==='battle'&&id!=='battle'||id==='battle'&&!state.prepared&&state.scene!=='battle');
  }
  if(!state.worldId)select('menu');
  else if(state.ended&&(!last?.ended||changed))select('chronicle');
  else if(state.scene==='battle'&&last?.scene!=='battle')select('battle');
  else if(state.prepared&&!last?.prepared)select('battle');
  else if(changed||last?.scene==='battle'&&state.scene!=='battle')select(state.prepared?'battle':'orders');
  else if(buttons.get(active)?.disabled)select(state.ended?'chronicle':'orders');
  if(state.worldId&&state.scene!=='battle'&&state.prepared)buttons.get('battle')!.classList.add('attention');
  else buttons.get('battle')!.classList.remove('attention');
  last=state;
 }
 render({worldId:null,scene:'strategy',prepared:false,ended:false});
 return {select,render,active:()=>active};
}
