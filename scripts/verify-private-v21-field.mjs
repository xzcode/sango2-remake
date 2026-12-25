import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {loadSource,REQUIRED_INI} from '../src/data/source.ts';
import {scenarios,startCampaign,cityRoster,encodeCampaign,decodeCampaign} from '../src/domain/campaign.ts';
import {planRoute,dispatchArmy,advanceStrategy,prepareEncounter,validateStrategy} from '../src/domain/strategy.ts';
import {buildContent} from '../src/domain/general.ts';
import {startBattle,battleRoster,castBattleMagic,setBattleOrder,advanceBattle} from '../src/domain/battle.ts';
import {settleBattle,validateSettlement} from '../src/domain/settlement.ts';
import {battleSnapshot} from '../src/render/battleSnapshot.ts';

const root=process.argv[2],out=process.env.V21_REPORT_DIR;
if(!root||!out)throw Error('authorized configuration directory and V21_REPORT_DIR required');
await fs.mkdir(out,{recursive:true});
const bundle=await loadSource(REQUIRED_INI.map(name=>({name,async bytes(){const b=await fs.readFile(path.join(root,name));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}})));
const list=scenarios(bundle),catalog=buildContent(bundle),s=list.find(x=>x.id==='times2');assert.ok(s);
const base=startCampaign(bundle,s,s.kings.find(k=>k.selectable).id,'v21-field-scan');
const cityName=id=>s.cities.find(c=>c.id===id)?.name;
const sourceGeneral=g=>s.generals.find(x=>x.id===g.sourceId);
const candidates=[];
for(const from of base.cities.filter(c=>c.ownerId&&s.cities.find(x=>x.id===c.sourceId)?.flags===4)){
 const king=s.kings.find(k=>base.worldId+'/'+k.id===from.ownerId&&k.selectable);if(!king)continue;
 const actor=cityRoster(base,from.id).find(g=>String(sourceGeneral(g)?.sequence)==='199'&&g.runtime?.hp>0&&g.runtime.forceSelected===2);if(!actor)continue;
 for(const to of base.cities.filter(c=>c.ownerId&&c.ownerId!==from.ownerId&&s.cities.find(x=>x.id===c.sourceId)?.flags===4)){
  const defender=cityRoster(base,to.id).find(g=>g.runtime?.hp>0&&g.runtime.forceSelected===1);if(!defender)continue;
  const p=planRoute(s,from.sourceId,to.sourceId),q=planRoute(s,to.sourceId,from.sourceId);if(!p||!q||p.routeIds.join('|')!==q.routeIds.slice().reverse().join('|'))continue;
  candidates.push({from,to,king,actor,defender,p});
 }
}
const env=(w,issuerKingId=w.playerKingId)=>({worldId:w.worldId,expectedRevision:w.revision,issuerKingId});
let chosen=null;
for(const c of candidates.sort((a,b)=>a.p.weight-b.p.weight)){
 const id='v21-field-source',map=x=>id+'/'+x.sourceId,initial=startCampaign(bundle,s,c.king.id,id);
 let w=dispatchArmy(initial,s,{...env(initial),fromCityId:map(c.from),destinationCityId:map(c.to),memberIds:[map(c.actor)],money:0});
 const enemy=w.cities.find(x=>x.id===map(c.to)).ownerId;
 w=dispatchArmy(w,s,{...env(w,enemy),fromCityId:map(c.to),destinationCityId:map(c.from),memberIds:[map(c.defender)],money:0});
 for(let i=0;i<400&&!w.strategy.encounters.length;i++)w=advanceStrategy(w,s,1);
 const e=w.strategy.encounters.find(x=>x.kind==='army');if(!e)continue;
 chosen={w,e,c,initial};break;
}
assert.ok(chosen,'no actual road encounter from legal opposing dispatches');
let {w,e,c,initial}=chosen;
assert.equal(w.strategy.armies.length,2);assert.ok(validateStrategy(w,s));
const contactTick=w.strategy.tick;
const prepared=prepareEncounter(w,{...env(w),encounterId:e.id});
const roster=battleRoster(prepared,e.id),actor=roster.player.find(g=>String(sourceGeneral(g)?.sequence)==='199');assert.ok(actor);
w=startBattle(prepared,s,{...env(prepared),encounterId:e.id,generalId:actor.id,formation:actor.runtime.formationSelected},catalog);
assert.equal(w.battle.terrain,'field');
const initialBattle=w.battle,initialUnits=battleSnapshot(w,s).entities.length;
const loaded=decodeCampaign(encodeCampaign(w,bundle,s),bundle,list);assert.deepEqual(loaded,w);w=loaded;
const book=w.battle.skills.books[w.battle.playerSide].magic;
const spell=book.find(x=>x.sequence===52&&x.mp<=w.battle.sides[w.battle.playerSide].mp);assert.ok(spell);
const mp=w.battle.sides[w.battle.playerSide].mp;
w=castBattleMagic(w,{...env(w),battleId:w.battle.id,sequence:spell.sequence});assert.equal(w.battle.sides[w.battle.playerSide].mp,mp-spell.mp);
w=setBattleOrder(w,{...env(w),battleId:w.battle.id,group:'all-soldiers',order:'charge'});
w=setBattleOrder(w,{...env(w),battleId:w.battle.id,group:0,order:'advance'});
for(let i=0;i<150&&!w.battle.result;i++)w=advanceBattle(w,{...env(w),battleId:w.battle.id,steps:12});
assert.ok(w.battle.result,'field battle did not finish');
const final=w.battle;w=settleBattle(w,s,catalog,{...env(w),battleId:final.id});
const receipt=w.settlement.receipts.at(-1);assert.ok(receipt);assert.equal(receipt.resolution,'road-cleared');
assert.equal(w.battle,null);assert.ok(validateStrategy(w,s));assert.ok(validateSettlement(w,s));
assert.deepEqual(decodeCampaign(encodeCampaign(w,bundle,s),bundle,list),w);
const resumed=advanceStrategy(w,s,1);assert.equal(resumed.strategy.tick,w.strategy.tick+1);
const report={scope:'authorized original configuration; two legal domain-level dispatch commands, no edited source data or fabricated historical encounter; domain verification, not browser or physical-device rendering',scenario:s.id,king:c.king.name,actor:sourceGeneral(c.actor).name,defender:sourceGeneral(c.defender).name,from:cityName(c.from.sourceId),to:cityName(c.to.sourceId),contactTick,terrain:initialBattle.terrain,initialUnits,skill:spell.sequence,paid:spell.mp,battleTick:final.tick,result:final.result,resolution:receipt.resolution,continued:true};
await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log('V21 FIELD PASS',JSON.stringify(report));
