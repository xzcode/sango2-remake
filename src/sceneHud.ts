import {assetRevision} from './render/assetPack.ts';
import {portraitCanvas} from './render/characterArt.ts';
import type {OfficerArt} from './render/visualProfiles.ts';
export type Tone='neutral'|'friendly'|'hostile';
export type HudStat={label:string;value:string};
export type HudSide={name:string;level:number;hp:number;maxHP:number;mp:number;maxMP:number;troops:number;capacity:number;officer?:OfficerArt;force?:string};
export type SceneHud={title:string;subtitle:string;stats:readonly HudStat[];sides?:readonly [HudSide,HudSide];timer?:{tick:number;limit:number};ending?:'victory'|'defeat'};
export function mountSceneHud(parent:HTMLElement){
 const root=document.createElement('div');root.className='scene-hud';
 root.innerHTML='<div class="hud-title"><strong id="hud-title"></strong><span id="hud-subtitle"></span></div><div id="hud-stats"></div><div id="hud-battle" hidden><div class="hud-duel" id="hud-friendly"></div><div class="hud-time"><span>剩余步数</span><strong id="hud-time"></strong><progress id="hud-clock" aria-label="战斗进度"></progress></div><div class="hud-duel enemy" id="hud-hostile"></div></div>';
 parent.prepend(root);
 const el=<T extends HTMLElement=HTMLElement>(id:string)=>root.querySelector<T>('#'+id)!;
 let last='';
 function sideBox(target:HTMLElement,data:HudSide){
  if(!target.childElementCount){
   target.innerHTML='<div class="duel-portrait" aria-hidden="true"><span>将</span></div><div class="duel-body"><div class="duel-title"><strong></strong><span></span></div><div class="duel-meter"><span>HP</span><progress class="hp" aria-label="生命"></progress><small class="hp-value"></small></div><div class="duel-meter"><span>MP</span><progress class="mp" aria-label="技力"></progress><small class="mp-value"></small></div><div class="duel-troops"></div></div>';
  }
  const portrait=target.querySelector<HTMLElement>('.duel-portrait')!,portraitKey=data.officer?data.officer.key+'@'+assetRevision():'';
  if(target.dataset.portraitKey!==portraitKey){
   portrait.querySelector('.officer-portrait')?.remove();
   if(data.officer)portrait.append(portraitCanvas(data.officer,target.classList.contains('enemy')?'#9a5142':'#568b75',96));
   portrait.querySelector<HTMLElement>('span')!.hidden=!!data.officer;target.dataset.portraitKey=portraitKey;
  }
  const q=<T extends HTMLElement=HTMLElement>(selector:string)=>target.querySelector<T>(selector)!;
  q('strong').textContent=data.name;q('.duel-title span').textContent='Lv.'+data.level;
  for(const [key,value,max] of [['hp',data.hp,data.maxHP],['mp',data.mp,data.maxMP]] as const){const p=q<HTMLProgressElement>('.'+key);p.max=Math.max(1,max);p.value=value;q('.'+key+'-value').textContent=value+'/'+max}
  q('.duel-troops').textContent='兵力 '+data.troops+' / '+data.capacity+(data.force?' · '+data.force:'');
 }
 return {render(h:SceneHud){
  const stamp=assetRevision()+'|'+JSON.stringify(h);if(stamp===last)return;last=stamp;
  root.dataset.kind=h.sides?'battle':'strategy';el('hud-title').textContent=h.title;el('hud-subtitle').textContent=h.subtitle;
  const stats=el('hud-stats');stats.hidden=!!h.sides;
  if(!h.sides){stats.replaceChildren();for(const s of h.stats){const item=document.createElement('div');item.className='hud-stat';const label=document.createElement('span');label.textContent=s.label;const v=document.createElement('strong');v.textContent=s.value;item.append(label,v);stats.append(item)}}
  el('hud-battle').hidden=!h.sides;
  if(h.sides){sideBox(el('hud-friendly'),h.sides[0]);sideBox(el('hud-hostile'),h.sides[1]);const t=h.timer;el('hud-time').textContent=(t?Math.max(0,t.limit-t.tick):0).toString();const p=el<HTMLProgressElement>('hud-clock');p.max=t?.limit??1;p.value=t?.tick??0}
 }};
}
