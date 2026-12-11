import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {loadSource,SOURCE_HASHES} from '../src/data/source.ts';
import {scenarios,startCampaign,encodeCampaign,decodeCampaign,cityRoster} from '../src/domain/campaign.ts';
import {planRoute,dispatchArmy,advanceStrategy,cityCapacity,inspectEncounter,prepareEncounter,redirectArmy,validateStrategy} from '../src/domain/strategy.ts';
import {campaignSnapshot} from '../src/render/campaignSnapshot.ts';
const root=process.argv[2];if(!root)throw Error('usage: node --experimental-strip-types scripts/verify-private-strategy.mjs /authorized/source/directory');
const bundle=await loadSource(Object.keys(SOURCE_HASHES).map(n=>({name:path.basename(n),async bytes(){const b=await fs.readFile(path.join(root,n));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}})));
const list=scenarios(bundle);
let friendly=0,neutral=0,enemy=0,multiLeg=0,roundTrip=0,migrated=0;
for(const s of list){
  const king=s.kings.find(k=>k.selectable);
  assert.ok(king);
  const initial=startCampaign(bundle,s,king.id,'m2-private-'+s.id);
  const own=initial.cities.filter(c=>c.ownerId===initial.playerKingId&&s.cities.find(x=>x.id===c.sourceId)?.flags===4&&cityRoster(initial,c.id).length);
  assert.ok(own.length);
  const plans=[];
  for(const from of own)for(const to of initial.cities){
    if(from===to||s.cities.find(x=>x.id===to.sourceId)?.flags!==4)continue;
    const plan=planRoute(s,from.sourceId,to.sourceId);
    if(!plan)continue;
    const middle=plan.cityIds.slice(1,-1).map(id=>initial.cities.find(c=>c.sourceId===id));
    if(middle.some(c=>c.ownerId!==null&&c.ownerId!==initial.playerKingId&&s.cities.find(x=>x.id===c.sourceId)?.flags===4))continue;
    plans.push({from,to,plan});
  }
  const safe=plans.filter(({to})=>(to.ownerId===initial.playerKingId||to.ownerId===null&&!s.cities.find(c=>c.id===to.sourceId).ownerName)&&cityRoster(initial,to.id).length<cityCapacity(to.population));
  const arrival=safe.find(p=>p.plan.routeIds.length>1)??safe[0];assert.ok(arrival,'no safe target in fixture scenario');
  const hostile=plans.find(({to})=>to.ownerId!==null&&to.ownerId!==initial.playerKingId);assert.ok(hostile,'no hostile route');
  const funds=initial.cities.reduce((a,c)=>a+c.money,0);
  const launch=({from,to})=>{
    const member=cityRoster(initial,from.id)[0],money=Math.min(123,from.money);
    const cmd={worldId:initial.worldId,expectedRevision:initial.revision,issuerKingId:initial.playerKingId,fromCityId:from.id,destinationCityId:to.id,memberIds:[member.id],money};
    let w=dispatchArmy(initial,s,cmd);assert.equal(w.cities.find(c=>c.id===from.id).money,from.money-money);
    assert.equal(cityRoster(w,from.id).some(g=>g.id===member.id),false);assert.ok(validateStrategy(w,s));
    assert.equal(campaignSnapshot(w,s).entities.filter(e=>e.kind==='army').length,1);
    w=advanceStrategy(w,s,1);assert.equal(w.strategy.armies.length,1);
    w=decodeCampaign(encodeCampaign(w,bundle,s),bundle,list);roundTrip++;
    assert.equal(w.strategy.armies[0].memberIds[0],member.id);
    return {w,member,money};
  };
  const advance=w=>{
    for(let i=0;i<500&&w.strategy.armies.some(a=>a.state==='marching');i++)w=advanceStrategy(w,s,120);
    assert.ok(w.strategy.armies.every(a=>a.state!=='marching'));
    return w;
  };
  let {w,member}=launch(arrival);w=advance(w);
  assert.equal(w.strategy.armies.length,0);assert.equal(w.generals.find(g=>g.id===member.id).cityId,arrival.to.id);
  assert.equal(w.cities.find(c=>c.id===arrival.to.id).ownerId,initial.playerKingId);
  assert.equal(w.cities.reduce((a,c)=>a+c.money,0),funds);
  assert.deepEqual(decodeCampaign(encodeCampaign(w,bundle,s),bundle,list),w);
  if(arrival.to.ownerId===null)neutral++;else friendly++;if(arrival.plan.routeIds.length>1)multiLeg++;
  const attack=launch(hostile);w=advance(attack.w);
  assert.equal(w.strategy.encounters.length,1);const e=w.strategy.encounters[0];assert.equal(e.kind,'city');
  assert.equal(e.targetId,hostile.to.id);assert.equal(w.cities.find(c=>c.id===e.targetId).ownerId,hostile.to.ownerId);
  const view=inspectEncounter(w,e.id);assert.equal(view.attackers[0].id,attack.member.id);
  w=prepareEncounter(w,{worldId:w.worldId,expectedRevision:w.revision,issuerKingId:w.playerKingId,encounterId:e.id});assert.equal(w.strategy.encounters[0].state,'preparation');
  assert.deepEqual(decodeCampaign(encodeCampaign(w,bundle,s),bundle,list),w);enemy++;
  const invalid=structuredClone(w);invalid.strategy.armies[0].memberIds.push('missing');assert.throws(()=>encodeCampaign(invalid,bundle,s));
  // Simulate actual previous v2 schema (no armies, troop counts not initialized).
  const v2=structuredClone(initial);delete v2.strategy;
  for(const g of v2.generals){delete g.armyId;if(g.runtime){g.runtime.firstTroops=null;g.runtime.secondTroops=null}}
  const restored=decodeCampaign(JSON.stringify({format:'sango2-remake-campaign',version:2,world:v2}),bundle,list);
  assert.deepEqual(restored,initial);migrated++;
  console.log(s.id+': safe destination + hostile preparation + mid-route save/load + v2 migration passed');
}
console.log(JSON.stringify({scenarios:list.length,friendly,neutral,enemy,multiLeg,roundTrip,migrated,scope:'remake strategy, not original Win32 runtime'}));
