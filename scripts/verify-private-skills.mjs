import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {loadSource,SOURCE_HASHES} from '../src/data/source.ts';
import {scenarios,startCampaign,cityRoster,encodeCampaign,decodeCampaign} from '../src/domain/campaign.ts';
import {buildContent,threshold,learningSlot} from '../src/domain/general.ts';
import {dispatchArmy,advanceStrategy,planRoute,prepareEncounter} from '../src/domain/strategy.ts';
import {startBattle,castBattleMagic,useBattleWise,advanceBattle,battleCounts,validateBattle} from '../src/domain/battle.ts';
import {buildSkillDirectory,newSkills,applyWiseEffect} from '../src/domain/skills.ts';
import {isBatch3Magic,isBatch4Magic} from '../src/domain/skillProfiles.ts';
import {sideTactics,battleSettlementModifiers,experienceWithTactics} from '../src/domain/tactics.ts';
const root=process.argv[2];if(!root)throw Error('provide authorized source directory');
const bundle=await loadSource(Object.keys(SOURCE_HASHES).map(name=>({name:path.basename(name),async bytes(){const b=await fs.readFile(path.join(root,name));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}})));
const catalog=buildContent(bundle),list=scenarios(bundle),directory=buildSkillDirectory(catalog);
assert.equal(directory.magic.length,110);assert.equal(new Set(directory.magic.map(e=>e.family)).size,44);assert.equal(directory.wise.length,67);
const env=w=>({worldId:w.worldId,expectedRevision:w.revision,issuerKingId:w.playerKingId});
const options=[];
for(const s of list){
 const first=s.kings.find(k=>k.selectable);
 const preview=startCampaign(bundle,s,first.id,'m5-options-'+s.id);
 for(const city of preview.cities.filter(c=>c.ownerId&&s.cities.find(x=>x.id===c.sourceId)?.flags===4)){
  const king=s.kings.find(k=>preview.worldId+'/'+k.id===city.ownerId&&k.selectable);
  if(!king)continue;
  const targets=preview.cities.filter(c=>c.ownerId&&c.ownerId!==city.ownerId&&cityRoster(preview,c.id).some(g=>g.runtime.hp>0)&&s.cities.find(x=>x.id===c.sourceId)?.flags===4);
  const paths=targets.map(to=>({to,p:planRoute(s,city.sourceId,to.sourceId)})).filter(({p})=>p&&!p.cityIds.slice(1,-1).some(id=>preview.cities.some(c=>c.sourceId===id&&c.ownerId&&c.ownerId!==city.ownerId&&s.cities.find(x=>x.id===id)?.flags===4))).sort((a,b)=>a.p.weight-b.p.weight);
  if(!paths.length)continue;
  for(const g of cityRoster(preview,city.id)){
   const source=s.generals.find(x=>x.id===g.sourceId);
   options.push({s,king,city:city.sourceId,target:paths[0].to.sourceId,source,level:g.runtime.level,maxMP:g.runtime.maxMP});
  }
 }
}
function caseFor(kind,sequence,mode='normal'){
 const candidates=options.flatMap(o=>{
  const slots=kind==='magic'?o.source.configuration.skills:o.source.configuration.wiseSkills;
  for(let lv=1;lv<=99;lv++)if(learningSlot(slots,lv)===sequence)return [{...o,learnLevel:lv}];
  return [];
 }).sort((a,b)=>Number(kind==='magic'&&a.maxMP<(directory.magic.find(e=>e.sequence===sequence)?.mp??0))-Number(kind==='magic'&&b.maxMP<(directory.magic.find(e=>e.sequence===sequence)?.mp??0))||Math.max(0,a.learnLevel-a.level)-Math.max(0,b.learnLevel-b.level));
 const p=candidates[0];if(!p)return null;
 const {s,king,source}=p;
 let w=startCampaign(bundle,s,king.id,'m5-'+kind+'-'+sequence+'-'+mode);
 const g=w.generals.find(g=>g.sourceId===source.id),r=g.runtime;
 // Explicit controlled test input: raise only the level/XP/derived capacity to exercise late skills.
 // Never write these values into real source files or a user campaign.
 const level=Math.max(r.level,p.learnLevel);
 r.level=level;r.experience=Math.max(r.experience,threshold(level),17);
 r.firstCapacity=Math.min(100,level*5);r.secondCapacity=Math.min(100,Math.max(0,(level-20)*5));
 r.firstTroops=mode==='empty'?0:r.firstCapacity;r.secondTroops=mode==='empty'?0:r.secondCapacity;
 if(mode==='injured')r.hp=Math.max(1,r.maxHP-40);
 const required=kind==='magic'?directory.magic.find(e=>e.sequence===sequence).mp:0;
 const raisedMP=r.maxMP<required;if(raisedMP)r.maxMP=required;
 if(mode==='low-mp')r.mp=0;else r.mp=r.maxMP;
 const from=w.worldId+'/'+p.city,to=w.worldId+'/'+p.target;
 w=dispatchArmy(w,s,{...env(w),fromCityId:from,destinationCityId:to,memberIds:[g.id],money:0});
 for(let i=0;i<100&&!w.strategy.encounters.length;i++)w=advanceStrategy(w,s,120);
 const e=w.strategy.encounters[0];assert.ok(e);w=prepareEncounter(w,{...env(w),encounterId:e.id});
 const ready=w;
 // Controlled executor fixtures deliberately do not auto-select an opposing wise
 // or move enemy troops. Separate normal battle regression exercises NPC choices.
 w=startBattle(ready,s,{...env(ready),encounterId:e.id,generalId:g.id,formation:r.formationSelected});
 w.battle.skills=newSkills(ready,s,w.battle,catalog);
 if(kind==='magic')w.battle.sides[1-w.battle.playerSide].orders.fill('hold');
 if(mode==='v7'||mode==='v8'){
  const npc=1-w.battle.playerSide;
  const choice=w.battle.skills.books[npc].wise.find(e=>e.execute>=15&&e.execute<=29);
  if(choice)applyWiseEffect(w.battle,npc,choice.sequence);
 }
 assert.ok(validateBattle(w,s,catalog));return {w,s,controlled:level>p.level,raisedMP};
}
const cast=(w,sequence)=>castBattleMagic(w,{...env(w),battleId:w.battle.id,sequence});
const advance=(w,steps)=>advanceBattle(w,{...env(w),battleId:w.battle.id,steps});
let magicCases=0,wiseCases=0,controlled=0,taskRoundTrips=0,completed=0,noEffect=0,damage=0,summoned=0,healed=0,frozen=0,areaEffects=0,trapsPlaced=0,volleyEffects=0,burstEffects=0,comboDrain=0,childRoundTrips=0,orbitEffects=0,chargeEffects=0,hazardEffects=0,duelEffects=0,hazardCases=0,raisedMP=0;
const unavailable=[];
for(const e of directory.magic){
 const x=caseFor('magic',e.sequence,e.kind==='heal'?'injured':e.kind==='summon'?'empty':'normal');
 if(!x){unavailable.push('MAGIC '+e.sequence);continue}
 let {w,s}=x;const b=w.battle,side=b.playerSide,mp=b.sides[side].mp;
 assert.ok(mp>=e.mp,'insufficient real source MP for controlled case');
 assert.ok(b.skills.books[side].magic.some(k=>k.sequence===e.sequence));const before=JSON.stringify(w);
 w=cast(w,e.sequence);assert.equal(w.battle.sides[side].mp,mp-e.mp);assert.equal(w.battle.skills.tasks.length,1);
 assert.throws(()=>cast(w,e.sequence));assert.equal(JSON.stringify(x.w),before);
 w=advance(w,1);const restored=decodeCampaign(encodeCampaign(w,bundle,s),bundle,list);
 assert.deepEqual(restored,w);assert.deepEqual(advance(restored,3),advance(w,3));taskRoundTrips++;
 let childChecked=false;
 for(let i=0;i<300&&w.battle.skills.casts[0].status==='active';i++){
  w=advance(w,1);
  if(!childChecked&&w.battle.skills.tasks.some(t=>t.role==='effect')){
   const resume=decodeCampaign(encodeCampaign(w,bundle,s),bundle,list);assert.deepEqual(resume,w);
   assert.deepEqual(advance(resume,2),advance(w,2));childRoundTrips++;childChecked=true;
  }
 }
 let c=w.battle.skills.casts[0];assert.notEqual(c.status,'active');
 if(e.kind==='hazard'){
  assert.ok(c.affected===1&&c.hazardHits!==undefined);hazardCases++;
  // Continue independently of the root task until the placed field expires.
  let hazardChecked=false;
  for(let i=0;i<60&&!w.battle.result&&w.battle.skills.hazards.some(h=>h.serial===c.serial);i++){
   if(!hazardChecked){
    const resume=decodeCampaign(encodeCampaign(w,bundle,s),bundle,list);assert.deepEqual(resume,w);
    assert.deepEqual(advance(resume,1),advance(w,1));hazardChecked=true;
   }
   w=advance(w,1);
  }
  c=w.battle.skills.casts[0];assert.ok(c.hazardHits>0,'hazard produced no live effect '+e.sequence);hazardEffects+=c.hazardHits;
 }
 assert.ok(c.affected>0,'no actual effect '+e.sequence);

 assert.ok(validateBattle(w,s,catalog));assert.deepEqual(decodeCampaign(encodeCampaign(w,bundle,s),bundle,list),w);
 magicCases++;controlled+=Number(x.controlled);raisedMP+=Number(x.raisedMP);completed+=Number(c.status==='completed');noEffect+=Number(c.status==='no-effect');
 if(e.kind==='projectile')damage+=c.affected;
 if(e.kind==='heal')healed+=c.affected;
 if(e.kind==='summon'){summoned+=c.affected;assert.ok(c.affected>0)}
 if(e.kind==='freeze')frozen+=c.affected;
 if(['area','sweep','strike'].includes(e.kind)){areaEffects+=c.affected;assert.ok(c.affected>0)}
 if(e.kind==='volley'){volleyEffects+=c.affected;assert.ok(c.affected>0,'volley '+e.sequence+' did not affect targets')}
 if(e.kind==='burst'){burstEffects+=c.affected;assert.ok(c.affected>0,'burst '+e.sequence+' did not affect targets')}
 if(e.sequence===44){assert.ok(c.drain);comboDrain+=c.drain.amount}
 if(e.sequence===110)assert.equal(c.drain,undefined);
 if(e.kind==='orbit')orbitEffects+=c.affected;
 if(e.kind==='charge')chargeEffects+=c.affected;
 if(e.kind==='duel')duelEffects+=c.affected;
 if(e.kind==='trap'){trapsPlaced+=c.affected;assert.equal(c.affected,8);assert.ok(w.battle.skills.traps.length>0)}
 console.log('MAGIC '+e.sequence+' '+e.kind+' '+c.status+' affected '+c.affected);
}
for(const e of directory.wise){
 const x=caseFor('wise',e.sequence);
 if(!x){unavailable.push('WISE '+e.sequence);continue}
 const {w,s}=x,b=w.battle,side=b.playerSide;
 assert.ok(b.skills.books[side].wise.some(k=>k.sequence===e.sequence));
 const n=useBattleWise(w,{...env(w),battleId:b.id,sequence:e.sequence});
 assert.equal(n.battle.skills.wiseUsed[side],e.sequence);
 assert.throws(()=>useBattleWise(n,{...env(n),battleId:b.id,sequence:e.sequence}));
 assert.ok(validateBattle(n,s,catalog));assert.deepEqual(decodeCampaign(encodeCampaign(n,bundle,s),bundle,list),n);
 const effect=sideTactics(n.battle,side),other=sideTactics(n.battle,1-side),handoff=battleSettlementModifiers(n.battle,side);
 if(e.execute>=1&&e.execute<=3)assert.equal(other.morale,Math.max(0,b.skills.tactics.base[1-side].morale-[15,25,40][e.execute-1]));
 if(e.execute>=4&&e.execute<=6)assert.equal(effect.morale,Math.min(100,b.skills.tactics.base[side].morale+[15,25,40][e.execute-4]));
 if(e.execute>=30&&e.execute<=32)assert.equal(battleSettlementModifiers(n.battle,1-side).loyaltyDelta,other.loyalty-b.skills.tactics.base[1-side].loyalty);
 if(e.execute>=53&&e.execute<=55){assert.equal(handoff.experienceBonusPct,[30,50,100][e.execute-53]);assert.equal(experienceWithTactics(100,n.battle,side),100+handoff.experienceBonusPct)}
 const progressed=advance(n,1);assert.ok(validateBattle(progressed,s,catalog));
 wiseCases++;controlled+=Number(x.controlled);
}
const low=caseFor('magic',1,'low-mp');assert.ok(low);const old=JSON.stringify(low.w);assert.throws(()=>cast(low.w,1),/技力不足/);assert.equal(JSON.stringify(low.w),old);
const full=caseFor('magic',5);assert.ok(full);let n=cast(full.w,5);for(let i=0;i<40&&n.battle.skills.casts[0].status==='active';i++)n=advance(n,1);
assert.equal(n.battle.skills.casts[0].status,'no-effect');assert.equal(n.battle.skills.casts[0].affected,0);
assert.equal(directory.magic.filter(e=>e.kind==='unsupported').length,0);assert.equal(directory.wise.filter(e=>!e.supported).length,0);
assert.throws(()=>cast(full.w,111),/未学习/);
const legacy=caseFor('magic',1);assert.ok(legacy);const v5=structuredClone(legacy.w);
v5.battle.rules='m4-grid-c1-hit-engineering-scheduler-v1';delete v5.battle.skills;
for(const side of v5.battle.sides){const r=v5.generals.find(g=>g.id===side.generalId).runtime;side.hp=side.initialHP;side.mp=side.initialMP;side.attackIndex=150;delete side.maxHP;delete side.maxMP;delete side.hitBonus}
for(const u of v5.battle.units)if(u.deathTick===0){u.alive=true;u.action='idle';u.deathTick=null}
const migrated=decodeCampaign(JSON.stringify({format:'sango2-remake-campaign',version:5,world:v5}),bundle,list);assert.ok(validateBattle(migrated,legacy.s,catalog));assert.equal(migrated.battle.skills.casts.length,0);
// V6 migration in the middle of an old, paid heal task; no new wise/trap effects injected.
let oldActive=cast(migrated,1);oldActive=advance(oldActive,4);
const v6=structuredClone(oldActive);v6.battle.rules='m5-grid-skill-tasks-v1';v6.battle.skills.rules='m5-source-bindings-bounded-effects-v1';
const previousMagic=new Set([1,2,5,13,17,19,31,37,52,57,58,59,60,81]);
for(const book of v6.battle.skills.books){
 for(const e of book.magic)if(!previousMagic.has(e.sequence))e.kind='unsupported';
 for(const e of book.wise)e.supported=e.execute>=15&&e.execute<=29||e.execute>=41&&e.execute<=43||e.execute>=58&&e.execute<=60;
}
delete v6.battle.skills.traps;delete v6.battle.skills.recovery;delete v6.battle.skills.wiseRoll;delete v6.battle.skills.hazards;delete v6.battle.skills.tactics;
const v7=decodeCampaign(JSON.stringify({format:'sango2-remake-campaign',version:6,world:v6}),bundle,list);
assert.deepEqual(v7,oldActive);assert.deepEqual(advance(v7,8),advance(oldActive,8));
// V7 mid-cast migration retains existing trap state, phase and contact counters.
const oldTrap=caseFor('magic',12,'v7');
const prior=advance(cast(oldTrap.w,12),8);
assert.ok(prior.battle.skills.traps.length&&prior.battle.skills.tasks.length);
const prev7=structuredClone(prior);prev7.battle.rules='m5-grid-skill-tasks-v2';prev7.battle.skills.rules='m5-source-bindings-bounded-effects-v2';
for(const book of prev7.battle.skills.books){
 for(const e of book.magic)if(isBatch3Magic(e.sequence)||isBatch4Magic(e.sequence))e.kind='unsupported';
 for(const e of book.wise)e.supported=e.execute>=15&&e.execute<=29||e.execute>=35&&e.execute<=43||e.execute>=50&&e.execute<=52||e.execute>=58&&e.execute<=60||e.execute>=65&&e.execute<=67;
}
for(const side of [0,1]){
 const e=prev7.battle.skills.books[side].wise.find(e=>e.sequence===prev7.battle.skills.wiseUsed[side]);
 assert.ok(!e||e.supported,'fixture used post-V7 wise effect');
}
delete prev7.battle.skills.wiseRoll;delete prev7.battle.skills.hazards;delete prev7.battle.skills.tactics;
const v8=decodeCampaign(JSON.stringify({format:'sango2-remake-campaign',version:7,world:prev7}),bundle,list);
assert.deepEqual(v8,prior);assert.deepEqual(advance(v8,8),advance(prior,8));
console.log('V7 active trap migration passed');
const oldVolley=caseFor('magic',62,'v8');const volley=advance(cast(oldVolley.w,62),8);
assert.ok(volley.battle.skills.tasks.some(t=>t.role==='effect'&&typeof t.majorHit==='boolean'));
const prev8=structuredClone(volley);prev8.battle.rules='m5-grid-skill-tasks-v3';prev8.battle.skills.rules='m5-source-bindings-bounded-effects-v3';
for(const book of prev8.battle.skills.books){
 for(const e of book.magic)if(isBatch4Magic(e.sequence))e.kind='unsupported';
 for(const e of book.wise)e.supported=e.execute>=15&&e.execute<=29||e.execute>=35&&e.execute<=43||e.execute>=50&&e.execute<=52||e.execute>=58&&e.execute<=67;
}
delete prev8.battle.skills.hazards;delete prev8.battle.skills.tactics;
const migrated8=decodeCampaign(JSON.stringify({format:'sango2-remake-campaign',version:8,world:prev8}),bundle,list);
assert.deepEqual(migrated8,volley);assert.deepEqual(advance(migrated8,8),advance(volley,8));
console.log('V8 active volley migration passed');
console.log(JSON.stringify({sourceMagic:110,sourceWise:67,sourceFamilies:44,magicCases,wiseCases,controlled,taskRoundTrips,completed,noEffect,damage,summoned,healed,frozen,areaEffects,trapsPlaced,volleyEffects,burstEffects,comboDrain,childRoundTrips,orbitEffects,chargeEffects,hazardCases,hazardEffects,duelEffects,raisedMP,unavailable,scope:'source-backed controlled remake skill cases; not native script execution'}));
assert.equal(magicCases,110);assert.equal(wiseCases,67);assert.equal(hazardCases,3);assert.ok(orbitEffects>0&&chargeEffects>0&&hazardEffects>0&&duelEffects>0);assert.ok(volleyEffects>0&&burstEffects>0&&comboDrain>0);assert.ok(healed>0&&summoned>0&&damage>0&&frozen>0&&areaEffects>0&&trapsPlaced===24);
