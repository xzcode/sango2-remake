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

import {FORCE_ALIASES} from '../src/domain/general.ts';
import {MAGIC_BINDINGS} from '../src/domain/skillBindings.ts';
import {TROOP_ART,SKILL_ART,troopArt,skillArt,officerArt,POSE_FRAMES,animationFrame,poseFor,unitVisualKey} from '../src/render/visualProfiles.ts';
test('all 13 recovered force masks map to distinct original visual equipment profiles',()=>{
 assert.equal(TROOP_ART.length,13);
 assert.deepEqual(TROOP_ART.map(p=>p.alias),FORCE_ALIASES);
 assert.deepEqual(TROOP_ART.map(p=>p.mask),FORCE_ALIASES.map((_,i)=>1<<i));
 assert.equal(new Set(TROOP_ART.map(p=>p.weapon)).size,13);
 assert.equal(troopArt(4096).weapon,'swords');
});
test('all 110 skill bindings have an authored family visual, with bounded fallback',()=>{
 assert.equal(SKILL_ART.length,44);
 for(const [sequence,,family] of MAGIC_BINDINGS){
  const art=skillArt({id:'fixture',kind:'projectile',side:0,x:0,z:0,sequence,family});
  assert.equal(art.family,family);assert.ok(art.scale>0&&art.count>0);
 }
 assert.equal(skillArt({id:'fixture',kind:'cast',side:0,x:0,z:0,family:44}).family,0);
});
test('officer identity and animation frame selection are deterministic visual data',()=>{
 const a=officerArt('officer-42',90,55),b=officerArt('officer-42',90,55);assert.deepEqual(a,b);
 assert.equal(a.archetype,'warrior');assert.equal(officerArt('officer-42',40,90).archetype,'strategist');
 for(const action of Object.keys(POSE_FRAMES) as (keyof typeof POSE_FRAMES)[]){
  for(const ms of [0,105,380,100000]){const frame=animationFrame(action,ms,91);assert.ok(frame>=0&&frame<POSE_FRAMES[action]);assert.equal(poseFor(action,frame,-1).facing,-1)}
 }
 assert.equal(animationFrame('attack',2000),2);assert.equal(poseFor('dead',0,1).fall,1);
 const e={id:'a',kind:'soldier' as const,name:'fixture',x:0,z:0,side:0 as const,troopClass:1 as const,forceMask:2};
 assert.equal(unitVisualKey(e),unitVisualKey({...e,id:'b',x:10}));assert.notEqual(unitVisualKey(e),unitVisualKey({...e,forceMask:4}));
});

import {SOURCE_MAP,SOURCE_MAP_GROUND,SOURCE_MAP_TEXTURE,sourceMapPoint,sourceMapPixel,sourceMapUV} from '../src/render/sourceMap.ts';
test('aligned strategic texture and ground preserve source map coordinates and UV corners',()=>{
 assert.equal(SOURCE_MAP_GROUND.width/SOURCE_MAP_GROUND.height,4/3);
 assert.deepEqual(SOURCE_MAP_TEXTURE,{width:2560,height:1920});
 for(const [x,y] of [[0,0],[1280,960],[640,480],[237,651],[1279,959]]){
  const p=sourceMapPoint(x,y),q=sourceMapPixel(p.x,p.z),uv=sourceMapUV(p.x,p.z);
  assert.ok(Math.abs(q.x-x)<1e-10&&Math.abs(q.y-y)<1e-10);
  assert.ok(Math.abs(uv.u-x/SOURCE_MAP.width)<1e-10);
  assert.ok(Math.abs(uv.v-(1-y/SOURCE_MAP.height))<1e-10);
 }
 assert.deepEqual(sourceMapUV(-SOURCE_MAP_GROUND.width/2,SOURCE_MAP_GROUND.height/2),{u:0,v:1});
});

import {BATTLE_VIEWS,cameraPreset,isBattleView,orthoHalfHeight,SIDE_FIELD,sideFieldKey} from '../src/render/battleView.ts';
test('battle side camera is independent from renderer and leaves strategy projection unchanged',()=>{
 assert.deepEqual(BATTLE_VIEWS,['side','oblique','top']);assert.ok(BATTLE_VIEWS.every(isBattleView));assert.equal(isBattleView('unknown'),false);
 for(const mode of ['classic-2d','hybrid-2.5d'] as const){
  assert.equal(cameraPreset('battle',mode,'side').beta,1.08);
  assert.equal(cameraPreset('battle-preview',mode,'side').side,true);
  assert.equal(cameraPreset('battle',mode,'top').beta,.001);
  assert.equal(cameraPreset('battle',mode,'oblique').beta,.67);
 }
 assert.equal(cameraPreset('strategy','classic-2d','side').beta,.001);assert.equal(cameraPreset('strategy','hybrid-2.5d','side').beta,.67);
 assert.equal(cameraPreset('battle','full-3d','side').side,false);
 for(const aspect of [390/600,1,16/9,844/220,2.4]){
  const h=orthoHalfHeight('battle','hybrid-2.5d','side',aspect,1);
  assert.ok(h*aspect>=22-1e-8);assert.ok(h>=6.4);assert.ok(orthoHalfHeight('battle','hybrid-2.5d','side',aspect,2)<h);
 }
 assert.ok(SIDE_FIELD.rear>8.775);assert.equal(sideFieldKey('city','far'),'terrain.city.side.far');
});

import {sideLegacySprite,RIG_CANDIDATE_BODY_HEIGHT} from '../src/render/battleView.ts';
test('side view calibrates only legacy sprite presentation to the existing rig body scale',()=>{
 const g=sideLegacySprite('general'),s=sideLegacySprite('soldier');
 assert.equal(s.bodyHeight,RIG_CANDIDATE_BODY_HEIGHT);assert.ok(Math.abs(g.bodyHeight/s.bodyHeight-1.25)<1e-9);
 assert.ok(g.size>s.size&&g.y>s.y);assert.equal(sideFieldKey('field','ground.tile'),'terrain.field.side.ground.tile');
});

import {sideBackdropFit} from '../src/render/battleView.ts';
test('side landscape retains proportional texture scale and covers panned/zoomed orthographic views',()=>{
 for(const x of [-24,0,24])for(const w of [12,22,35,50]){
  const f=sideBackdropFit(w,24,x,2.05,0,1.08,'far');
  assert.ok(f.scale*SIDE_FIELD.backdropWidth/2>=w+Math.abs(x-f.x));
  assert.ok(f.scale>=1);
  const m=sideBackdropFit(w,24,x,2.05,0,1.08,'mid');
  assert.ok(m.scale*SIDE_FIELD.backdropWidth/2>=w+Math.abs(x-m.x));assert.notEqual(f.x,m.x===0&&f.x===0?1:m.x);
 }
});

import {contactShadowProfile} from '../src/render/contactShadowProfile.ts';
test('contact shadows are presentation footprints of visible individual soldiers/generals',()=>{
 const e={id:'s',kind:'soldier',name:'兵',x:9,z:2,side:0,visible:true,action:'idle'} as const;
 const p=contactShadowProfile(e,3,4)!;assert.equal(p.x,3);assert.equal(p.z,4);
 assert.equal(contactShadowProfile({...e,visible:false},3,4),null);
 assert.equal(contactShadowProfile({...e,kind:'city'},3,4),null);
 assert.equal(contactShadowProfile(e,Infinity,4),null);
 assert.ok(contactShadowProfile({...e,action:'dead'},3,4)!.width>p.width);
 assert.ok(Math.abs(contactShadowProfile({...e,kind:'general'},3,4)!.width/p.width-1.25)<1e-9);
});
