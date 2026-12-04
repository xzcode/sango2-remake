import assert from 'node:assert/strict';
import test from 'node:test';
import {fixture} from '../src/data/fixture.ts';
import {newWorld,applyFixtureHp} from '../src/domain/world.ts';
import {buildSnapshot,visualKey} from '../src/render/snapshot.ts';
import {MODES,isRenderMode,placeholderAssets} from '../src/render/contracts.ts';
test('strategy and battle preview never mutate a world or treat preview units as gameplay entities',()=>{
 const r=newWorld(fixture,'world-render');assert.equal(r.kind,'applied');if(r.kind!=='applied')return;
 const w=r.value,before=JSON.stringify(w);
 const strategy=buildSnapshot(w,fixture,'strategy'),battle=buildSnapshot(w,fixture,'battle-preview');
 assert.equal(strategy.entities.length,2);assert.equal(strategy.routes.length,1);
 assert.ok(strategy.entities.every(e=>w.cities.some(c=>c.id===e.id)));
 assert.equal(battle.entities.filter(e=>e.kind==='soldier').length,24);
 assert.ok(battle.entities.filter(e=>e.kind==='soldier').every(e=>e.id.includes('/render-only/')));
 assert.equal(JSON.stringify(w),before);
});
test('nonvisual HP change does not require rebuilding a strategy scene',()=>{
 const r=newWorld(fixture,'world-render');if(r.kind!=='applied')throw Error('init');
 const w=r.value,a=buildSnapshot(w,fixture,'strategy');
 const next=applyFixtureHp(w,{worldId:w.worldId,expectedRevision:w.revision,generalId:w.generals[0].id,hp:50});
 if(next.kind!=='applied')throw Error('change');
 const b=buildSnapshot(next.value,fixture,'strategy');
 assert.equal(b.revision,1);assert.equal(visualKey(a),visualKey(b));
 assert.notEqual(visualKey(a),visualKey(buildSnapshot(w,fixture,'battle-preview')));
});
test('render modes and placeholder resources remain explicit',()=>{
 assert.equal(MODES.length,3);assert.ok(MODES.every(isRenderMode));assert.equal(isRenderMode('anything'),false);
 assert.ok(Object.values(placeholderAssets).every(x=>x.provenance==='engineering-placeholder'));
});
