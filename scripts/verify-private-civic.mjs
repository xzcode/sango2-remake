import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {loadSource,SOURCE_HASHES} from '../src/data/source.ts';
import {scenarios,startCampaign,cityRoster,encodeCampaign,decodeCampaign} from '../src/domain/campaign.ts';
import {buildContent} from '../src/domain/general.ts';
import {applyCivic,advanceCampaign,civicCity,reserveCapacity,canEquip,validateCivic,YEAR_TICKS} from '../src/domain/civic.ts';
import {dispatchArmy,planRoute} from '../src/domain/strategy.ts';
const root=process.argv[2];if(!root)throw Error('provide authorized source directory');
const bundle=await loadSource(Object.keys(SOURCE_HASHES).map(name=>({name:path.basename(name),async bytes(){const b=await fs.readFile(path.join(root,name));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}})));
const catalog=buildContent(bundle),list=scenarios(bundle);
const cmd=(w,s,p)=>applyCivic(w,s,catalog,{...p,worldId:w.worldId,expectedRevision:w.revision,issuerKingId:w.playerKingId});
let cityCases=0,yearCases=0,searchItems=0,searchRecruits=0,equipCases=0,npcCases=0,migration=0;
for(const s of list){
 const king=s.kings.find(k=>k.selectable),initial=startCampaign(bundle,s,king.id,'m3-private-'+s.id);
 const city=initial.cities.find(c=>c.ownerId===initial.playerKingId&&c.money>=100&&s.cities.find(x=>x.id===c.sourceId)?.flags===4&&cityRoster(initial,c.id).length);
 assert.ok(city);
 const g=cityRoster(initial,city.id)[0],base={cityId:city.id,generalId:g.id};
 let w=cmd(initial,s,{kind:'appoint',role:'governor',...base});assert.equal(civicCity(w,city.id).governorId,g.id);
 w=cmd(w,s,{kind:'appoint',role:'advisor',...base});assert.equal(civicCity(w,city.id).advisorId,g.id);
 w=cmd(w,s,{kind:'purchase',cityId:city.id,amount:1});
 assert.equal(w.cities.find(c=>c.id===city.id).money,city.money-100);assert.equal(civicCity(w,city.id).reserve,1);
 const total=g.runtime.firstTroops+g.runtime.secondTroops+1;
 w=cmd(w,s,{kind:'transfer',...base,direction:'to-reserve',amount:1});
 assert.equal(civicCity(w,city.id).reserve,2);
 w=cmd(w,s,{kind:'transfer',...base,direction:'to-general',amount:1});
 const runtime=w.generals.find(x=>x.id===g.id).runtime;
 assert.equal(runtime.firstTroops+runtime.secondTroops+civicCity(w,city.id).reserve,total);
 const before=JSON.stringify(w);assert.throws(()=>cmd(w,s,{kind:'purchase',cityId:city.id,amount:600}));assert.equal(JSON.stringify(w),before);
 w=cmd(w,s,{kind:'build',...base});assert.ok(w.cities.find(c=>c.id===city.id).population>=city.population);
 assert.throws(()=>cmd(w,s,{kind:'build',...base}));assert.ok(w.civic.acted.includes(g.id));
 w=cmd(w,s,{kind:'policy',cityId:city.id,policy:2});w=cmd(w,s,{kind:'autonomy'});assert.ok(w.civic.autonomyUsed);assert.throws(()=>cmd(w,s,{kind:'autonomy'}));
 assert.deepEqual(decodeCampaign(encodeCampaign(w,bundle,s),bundle,list),w);cityCases++;
 // Real definitions and candidates, explicitly controlled seed cases (not original game runtime).
 let gotItem=false,gotRecruit=false;
 for(let i=0;i<180&&(!gotItem||!gotRecruit);i++){
   const x=structuredClone(initial);x.civic.rng=[(i*7919+1)>>>0,(i*104729+31)>>>0];
   const n=cmd(x,s,{kind:'search',...base});
   const inv=n.civic.inventories.find(v=>v.kingId===n.playerKingId);
   if(Object.keys(inv.counts).length&&!gotItem){gotItem=true;searchItems++;assert.ok(Object.keys(inv.counts).every(k=>n.civic.discovered.includes(Number(k))));assert.deepEqual(decodeCampaign(encodeCampaign(n,bundle,s),bundle,list),n)}
   if((n.civic.pending.length||n.generals.some((h,j)=>h.kingId!==x.generals[j].kingId))&&!gotRecruit){gotRecruit=true;searchRecruits++;assert.deepEqual(decodeCampaign(encodeCampaign(n,bundle,s),bundle,list),n)}
 }
 const item=catalog.items.find(i=>canEquip(i)&&i.level<=runtime.level&&i.sequence!==runtime.weaponId&&i.sequence!==runtime.horseId);
 if(item){
   const x=structuredClone(initial);const inv=x.civic.inventories.find(v=>v.kingId===x.playerKingId);inv.counts[String(item.sequence)]=1;
   if(!x.civic.discovered.includes(item.sequence))x.civic.discovered.push(item.sequence);
   const old=g.runtime[item.type==='JEWEL_WEAPON'?'weaponId':'horseId'];
   const n=cmd(x,s,{kind:'equip',...base,itemId:item.sequence}),r=n.generals.find(v=>v.id===g.id).runtime;
   assert.equal(r[item.type==='JEWEL_WEAPON'?'weaponId':'horseId'],item.sequence);assert.equal(n.civic.inventories.find(v=>v.kingId===n.playerKingId).counts[String(old)],1);
   assert.deepEqual(decodeCampaign(encodeCampaign(n,bundle,s),bundle,list),n);equipCases++;
 }
 let timed=advanceCampaign(initial,s,120);
 if(timed.strategy.armies.some(a=>a.kingId!==timed.playerKingId)){npcCases++;assert.ok(timed.strategy.armies.every(a=>a.memberIds.length<=5));assert.deepEqual(decodeCampaign(encodeCampaign(timed,bundle,s),bundle,list),timed)}
 const due=structuredClone(w);due.strategy.tick=YEAR_TICKS-1;
 const boundary=advanceCampaign(due,s,1);assert.equal(boundary.civic.yearDue,true);assert.equal(boundary.year,w.year);assert.equal(advanceCampaign(boundary,s,1),boundary);
 const current=boundary.cities.find(c=>c.id===city.id);
 const year=cmd(boundary,s,{kind:'year'});assert.equal(year.year,w.year+1);assert.equal(year.civic.yearDue,false);assert.equal(year.civic.autonomyUsed,false);
 assert.equal(year.cities.find(c=>c.id===city.id).money,current.money+2250+Math.trunc(75*current.population/10000));assert.throws(()=>cmd(year,s,{kind:'year'}));
 assert.deepEqual(decodeCampaign(encodeCampaign(year,bundle,s),bundle,list),year);yearCases++;
 const v3=structuredClone(initial);delete v3.civic;
 const restored=decodeCampaign(JSON.stringify({format:'sango2-remake-campaign',version:3,world:v3}),bundle,list);assert.deepEqual(restored,initial);migration++;
 const bad=structuredClone(year);bad.civic.cities.find(c=>c.cityId===city.id).reserve=99999;assert.throws(()=>encodeCampaign(bad,bundle,s));
 console.log(s.id+': civic transactions, autonomy, year boundary/settlement, persistence passed; NPC launch '+Number(timed.strategy.armies.length>0));
}
assert.equal(cityCases,5);assert.equal(yearCases,5);assert.ok(npcCases>0);assert.ok(searchItems>0);assert.ok(searchRecruits>0);assert.ok(equipCases>0);
console.log(JSON.stringify({cityCases,yearCases,searchItems,searchRecruits,equipCases,npcCases,migration,scope:'source-backed remake and controlled search/year-boundary tests'}));
