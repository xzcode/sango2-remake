import assert from 'node:assert/strict';
import test from 'node:test';
import {fixture} from '../src/data/fixture.ts';
import {newWorld,applyFixtureHp,currentRoster,type World} from '../src/domain/world.ts';
import {saveWorld,restoreWorld,SAVE_KEY,type StoragePort} from '../src/persistence/save.ts';
const make=(id='world-a'):World=>{const r=newWorld(fixture,id);assert.equal(r.kind,'applied');if(r.kind!=='applied')throw Error('fixture init');return r.value};
function storage():StoragePort&{map:Map<string,string>}{const map=new Map<string,string>();return {map,getItem:k=>map.get(k)??null,setItem:(k,v)=>{map.set(k,v)}}}
test('separate source and runtime identity; query does not reset current HP',()=>{
  const a=make(),b=make('world-b');assert.notEqual(a.generals[0].id,b.generals[0].id);assert.equal(a.generals[0].sourceId,b.generals[0].sourceId);
  const r=applyFixtureHp(a,{worldId:a.worldId,expectedRevision:0,generalId:a.generals[0].id,hp:73});assert.equal(r.kind,'applied');if(r.kind!=='applied')return;
  assert.equal(currentRoster(r.value,fixture).find(g=>g.sourceId===a.generals[0].sourceId)?.hp,73);assert.equal(fixture.generals[0].hp,100);assert.equal(a.generals[0].hp,100);assert.equal(r.value.revision,1);
});
test('missing flags is explicit unsupported, not zero',()=>{
  const missing={...fixture,generals:fixture.generals.map((g,i)=>i===0?{...g,flags:undefined}:g)};
  const r=newWorld(missing,'world-x');assert.equal(r.kind,'unsupported');if(r.kind==='unsupported')assert.deepEqual(r.missing,['fixture:general:1:FLAGS']);
});
test('reject stale or invalid commands without changing world',()=>{
  const w=make(),before=JSON.stringify(w);for(const revision of [1,-1])assert.equal(applyFixtureHp(w,{worldId:w.worldId,expectedRevision:revision,generalId:w.generals[0].id,hp:90}).kind,'rejected');
  assert.equal(applyFixtureHp(w,{worldId:'wrong',expectedRevision:0,generalId:w.generals[0].id,hp:90}).kind,'rejected');assert.equal(JSON.stringify(w),before);
});
test('own save retains current HP, Type, revision and identity; new game differs',()=>{
  const s=storage(),w=make();w.generals[0].hp=55;w.kings[0].type=9;w.revision=3;assert.equal(saveWorld(s,w,fixture).kind,'applied');
  const r=restoreWorld(s,fixture);assert.equal(r.kind,'applied');if(r.kind==='applied'){assert.deepEqual(r.value,w);assert.notEqual(r.value,w)}assert.equal(make('world-new').generals[0].hp,100);
});
test('reject invalid version, source and references before replacement',()=>{
  const s=storage(),w=make(),before=JSON.stringify(w);const bad=[{...w,sourceFingerprint:'wrong'},{...w,generals:w.generals.map(g=>({...g,cityId:'missing'}))},{...w,paths:w.paths.map(p=>({...p,toCityId:p.fromCityId}))}];
  for(const world of bad){s.setItem(SAVE_KEY,JSON.stringify({format:'sango2-remake',version:1,world}));assert.equal(restoreWorld(s,fixture).kind,'rejected')}
  s.setItem(SAVE_KEY,JSON.stringify({format:'sango2-remake',version:2,world:w}));assert.equal(restoreWorld(s,fixture).kind,'rejected');assert.equal(JSON.stringify(w),before);
});
test('save failure leaves existing storage and live world unchanged',()=>{
  const w=make(),s=storage();assert.equal(saveWorld(s,w,fixture).kind,'applied');const before=s.getItem(SAVE_KEY),snapshot=JSON.stringify(w);const r=saveWorld({...s,setItem(){throw Error('quota')}},w,fixture);assert.equal(r.kind,'rejected');assert.equal(s.getItem(SAVE_KEY),before);assert.equal(JSON.stringify(w),snapshot);
});
