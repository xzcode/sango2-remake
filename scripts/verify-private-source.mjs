import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {loadSource,SOURCE_HASHES} from '../src/data/source.ts';
import {scenarios,contentCounts,startCampaign,encodeCampaign,decodeCampaign,cityRoster,selectGeneralConfiguration} from '../src/domain/campaign.ts';
import {buildContent,learningSlot} from '../src/domain/general.ts';
import {campaignSnapshot} from '../src/render/campaignSnapshot.ts';
const root=process.argv[2];if(!root)throw Error('usage: node --experimental-strip-types scripts/verify-private-source.mjs /authorized/source/directory');
const bundle=await loadSource(Object.keys(SOURCE_HASHES).map(n=>({name:path.basename(n),async bytes(){const b=await fs.readFile(path.join(root,n));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}})));
const list=scenarios(bundle);assert.deepEqual(contentCounts(bundle),{items:77,magic:110,wise:67,messages:524});
const catalog=buildContent(bundle);
const refPath=process.argv[3];const ref=refPath?JSON.parse(await fs.readFile(refPath,'utf8')):null;
const reference=new Map(ref?.rows.map(row=>[row[0]+':'+row[1],Object.fromEntries(ref.columns.map((k,i)=>[k,row[i]]))])??[]);
let compared=0,conflicts=0,missingForce=0,standardSlots=0,nonstandardSlots=0,selectionCases=0;
for(const s of list){
 for(const g of s.generals){
  for(const [slots,defs] of [[g.configuration.skills,catalog.magic],[g.configuration.wiseSkills,catalog.wise]]){
   for(const slot of slots){
    if(slot.tuple===null){nonstandardSlots++;continue}
    standardSlots++;assert.ok(defs.some(x=>x.sequence===slot.tuple[1]),'unresolved skill definition');
   }
   if(g.sequence!==null)for(const slot of slots)if(slot.tuple){const expected=slots.slice(0,8).find(x=>x.tuple?.[0]===slot.tuple[0])?.tuple?.[1]??null;assert.equal(learningSlot(slots,slot.tuple[0]),expected)}
  }
  if(g.sequence===null){assert.equal(g.initial,null);continue}
  assert.ok(g.initial);if(g.configuration.formationConflict)conflicts++;if(g.configuration.forceAllowed===null)missingForce++;
  if(ref){const old=reference.get(Number(s.id.slice(5))+':'+Number(g.sequence));assert.ok(old,'missing previous reference row');
   const v=g.initial;
   assert.deepEqual([g.name,v.level,v.str,v.int,v.maxHP,v.maxMP,v.weaponId,v.horseId,v.speedBonus],[old.name,old.sourceLevel,old.effectiveStartingSTR,old.effectiveStartingINT,old.initialMaxHp,old.initialMaxMp,old.sourceWeaponSequence,old.sourceHorseSequence,old.startingSpeedBonus]);compared++;
  }
 }

 const king=s.kings.find(k=>k.selectable);assert.ok(king);
 const w=startCampaign(bundle,s,king.id,'private-verify-'+s.id);assert.equal(w.generals.filter(g=>g.admission==='unresolved').length,1);
 assert.equal(w.generals.filter(g=>g.admission==='locked-source').length,3);
 assert.equal(w.cities.length,60);assert.equal(w.generals.length,401);
 assert.equal(w.generals.filter(g=>g.runtime!==null).length,397);
 const own=w.cities.filter(c=>c.ownerId===w.playerKingId);
 const roster=own.flatMap(c=>cityRoster(w,c.id));
 assert.ok(roster.every(g=>g.kingId===w.playerKingId&&g.runtime!==null));
 const changeable=roster.find(g=>g.runtime&&(g.runtime.formationAllowed&~g.runtime.formationSelected)!==0);
 if(changeable){
  const r=changeable.runtime,other=(r.formationAllowed&~r.formationSelected)&-(r.formationAllowed&~r.formationSelected);
  const cmd={worldId:w.worldId,expectedRevision:w.revision,generalId:changeable.id,kind:'formation',mask:other};
  const next=selectGeneralConfiguration(w,cmd);assert.equal(next.revision,1);assert.equal(next.generals.find(g=>g.id===changeable.id).runtime.formationSelected,other);
  assert.notEqual(r.formationSelected,other);assert.throws(()=>selectGeneralConfiguration(next,cmd));
  assert.deepEqual(decodeCampaign(encodeCampaign(next,bundle,s),bundle,list),next);
  selectionCases++;
 }
 const enemy=w.generals.find(g=>g.kingId!==null&&g.kingId!==w.playerKingId&&g.runtime);
 if(enemy)assert.throws(()=>selectGeneralConfiguration(w,{worldId:w.worldId,expectedRevision:0,generalId:enemy.id,kind:'formation',mask:enemy.runtime.formationSelected}));

 assert.deepEqual(decodeCampaign(encodeCampaign(w,bundle,s),bundle,list),w);
 const snap=campaignSnapshot(w,s);assert.equal(snap.entities.length,60);assert.equal(snap.routes.length,116);
 const broken=structuredClone(w);broken.cities[0].ownerId='invalid';assert.throws(()=>encodeCampaign(broken,bundle,s));
 console.log(s.id+': source verified; 60 cities, 401 records, 116 routes; world + own-save round trip passed');
}
assert.equal(standardSlots,18140);assert.equal(nonstandardSlots,5);assert.equal(conflicts,1245);if(ref)assert.equal(compared,2000);
console.log(JSON.stringify({compared,conflicts,missingForce,standardSlots,nonstandardSlots,selectionCases,files:Object.keys(bundle.documents).length,scripts:bundle.verifiedScripts.length,scenarios:list.length,counts:contentCounts(bundle),result:'passed-source-projection-not-owner-runtime'}));
