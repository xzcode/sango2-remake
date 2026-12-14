import {isCurrentLeader} from './chronicle.ts';
import type {BattleState,Side,Unit,Order} from './battle.ts';
import type {CampaignWorld,ScenarioSource} from './campaign.ts';
import {single} from '../data/source.ts';

const other=(s:Side):Side=>s===0?1:0;
const clamp=(x:number,min:number,max:number)=>Math.min(max,Math.max(min,x));
export type TacticBase={morale:number;loyalty:number;fatigue:number;ruler:boolean;maxHP:number;maxMP:number};
export type TacticState={base:[TacticBase,TacticBase];persuasion:[number|null,number|null];reselected:[boolean,boolean]};
export const rawWise=(b:BattleState,s:Side)=>b.skills.books[s].wise.find(e=>e.sequence===b.skills.wiseUsed[s])?.execute??0;
// Both choices remain recorded; counter-tactics cancel the opposing effective choice.
export function effectiveWise(b:BattleState,s:Side){
 const own=rawWise(b,s),enemy=rawWise(b,other(s));
 return enemy===57&&own!==57?0:own;
}
export function makeTactics(w:CampaignWorld,s:ScenarioSource,b:BattleState):TacticState{
 const base=b.sides.map(side=>{
  const g=w.generals.find(g=>g.id===side.generalId),src=s.generals.find(x=>x.id===g?.sourceId),r=g?.runtime;
  const value=(key:string)=>{const v=src?.record?single(src.record,key):undefined;return v!==undefined&&/^\d+$/.test(v)?clamp(Number(v),0,100):70};
  const king=s.kings.find(k=>w.worldId+'/'+k.id===side.kingId);
  const progress=w.settlement?.officers.find(x=>x.generalId===side.generalId);
  return {morale:progress?.morale??value('SPIRIT'),loyalty:progress?.loyalty??value('LOYAL'),fatigue:progress?.fatigue??0,ruler:!!g&&isCurrentLeader(w,s,g),maxHP:r?.maxHP??side.maxHP,maxMP:r?.maxMP??side.maxMP};
 }) as [TacticBase,TacticBase];
 return {base,persuasion:[null,null],reselected:[false,false]};
}
export type SideTactics={morale:number;loyalty:number;fatigue:number;experienceBonusPct:number;persuaded:boolean;guard:boolean;escape:boolean;feint:boolean;reselect:boolean;counter:boolean;disorder:boolean;specialFormation:boolean;advance:number;surround:boolean;stunTicks:number};
export function sideTactics(b:BattleState,s:Side):SideTactics{
 const own=effectiveWise(b,s),enemy=effectiveWise(b,other(s)),base=b.skills.tactics.base[s];
 const morale=clamp(base.morale+(own>=4&&own<=6?[15,25,40][own-4]:0)-(enemy>=1&&enemy<=3?[15,25,40][enemy-1]:0),0,100);
 const loyalty=clamp(base.loyalty-(enemy>=30&&enemy<=32?[8,15,25][enemy-30]:0),0,100);
 return {morale,loyalty,fatigue:clamp(Math.min(3,Math.floor(base.fatigue/30))+(enemy>=9&&enemy<=11?enemy-8:0)-(own>=12&&own<=14?own-11:0),-3,3),
  experienceBonusPct:own>=53&&own<=55?[30,50,100][own-53]:0,
  persuaded:enemy===33&&b.skills.tactics.persuasion[other(s)]===0,
  guard:own===46,escape:own===56,feint:own===45,reselect:own===34,counter:own===57,
  disorder:enemy===7,specialFormation:own===8,advance:own===47?8:own===49?5:0,surround:own===47,stunTicks:enemy===44?8:enemy===48?12:0};
}
export function persuasionEligible(b:BattleState,side:Side){
 const target=b.skills.tactics.base[other(side)];
 // Known ruler and loyalty guard; missing raw C7 context is not fabricated.
 // Remake policy uses this supported domain and a one-in-three surrender offer.
 return !target.ruler&&target.loyalty<=90;
}
export function validateTactics(w:CampaignWorld,b:BattleState,s?:ScenarioSource){
 const t=b.skills.tactics;
 if(!t||!Array.isArray(t.base)||t.base.length!==2||!Array.isArray(t.persuasion)||t.persuasion.length!==2||!Array.isArray(t.reselected)||t.reselected.length!==2)return false;
 if(s&&JSON.stringify(t.base)!==JSON.stringify(makeTactics(w,s,b).base))return false;
 for(const side of [0,1] as const){
  const r=w.generals.find(g=>g.id===b.sides[side].generalId)?.runtime,v=t.base[side],roll=t.persuasion[side];
  if(!v||!r||v.maxHP!==r.maxHP||v.maxMP!==r.maxMP||typeof v.ruler!=='boolean'||![v.morale,v.loyalty,v.fatigue].every(n=>Number.isInteger(n)&&n>=0&&n<=100)||typeof t.reselected[side]!=='boolean')return false;
  if(rawWise(b,side)===33&&persuasionEligible(b,side)){if(roll===null||!Number.isInteger(roll)||roll<0||roll>2)return false}else if(roll!==null)return false;
  if(t.reselected[side]&&(rawWise(b,side)!==34||side!==b.playerSide&&b.tick===0))return false;
 }
 return true;
}
// Typed M6 handoff. No campaign mutation during combat.
export function battleSettlementModifiers(b:BattleState,side:Side){
 const t=sideTactics(b,side),base=b.skills.tactics.base[side];
 return {generalId:b.sides[side].generalId,moraleDelta:t.morale-base.morale,loyaltyDelta:t.loyalty-base.loyalty,fatigueDelta:(effectiveWise(b,other(side))>=9&&effectiveWise(b,other(side))<=11?effectiveWise(b,other(side))-8:0)-(effectiveWise(b,side)>=12&&effectiveWise(b,side)<=14?effectiveWise(b,side)-11:0),experienceBonusPct:t.experienceBonusPct,persuasionAccepted:t.persuaded,escaped:t.escape&&b.result?.reason==='withdrawal'&&b.result.winner===other(side)};
}
export function experienceWithTactics(base:number,b:BattleState,side:Side){
 if(!Number.isSafeInteger(base)||base<0||base>1073741823)throw Error('experience outside supported domain');
 return base+Math.trunc(base*sideTactics(b,side).experienceBonusPct/100);
}
// Bijective row permutations and disjoint half-fields preserve occupancy.
export function openingTactics(b:BattleState){
 for(const side of [0,1] as const){
  const t=sideTactics(b,side),direction=side===0?1:-1;
  for(const u of b.units.filter(u=>u.side===side)){
   u.x+=direction*t.advance;
   if(u.kind==='soldier'){
    if(t.disorder)u.y=(u.y+(u.x%5)*3)%14;
    if(t.specialFormation)u.y=(u.y%2)*7+Math.floor(u.y/2);
    if(t.surround)u.y=[6,5,4,3,2,1,0,13,12,11,10,9,8,7][u.y];
   }
  }
  if(t.persuaded)b.sides[side].orders.fill('withdraw');
 }
}
export function tacticalOrder(t:SideTactics,u:Unit,order:Order,tick:number):Order{
 if(order==='withdraw')return order;
 if(u.kind==='soldier'){
  if(t.feint&&tick<=8)return 'back';
  if(t.feint&&tick<=24)return 'charge';
  if(t.guard&&tick<=24)return 'follow';
 }
 return order;
}
export function tacticalBlocked(t:SideTactics,u:Unit,tick:number){
 if(u.kind==='soldier')return tick<=t.stunTicks;
 return t.fatigue>0&&tick%(6-t.fatigue)===0;
}
export function tacticalHitAdjustment(b:BattleState,t:SideTactics,u:Unit){
 return u.kind==='soldier'?Math.trunc((t.morale-b.skills.tactics.base[u.side].morale)/2):t.fatigue<0?-t.fatigue*5:0;
}
export function tacticalDamage(b:BattleState,target:Unit,amount:number,t=sideTactics(b,target.side)){
 if(target.kind!=='general'||amount<=0)return amount;
 if(t.guard&&b.units.some(u=>u.alive&&u.side===target.side&&u.kind==='soldier'&&Math.max(Math.abs(u.x-target.x),Math.abs(u.y-target.y))<=2))return Math.max(1,Math.trunc(amount/2));
 return amount;
}
