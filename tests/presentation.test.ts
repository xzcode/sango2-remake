import test from 'node:test';
import assert from 'node:assert/strict';
import {audioPreferences,DEFAULT_AUDIO,musicStep,musicTheme,snapshotCues} from '../src/presentation/cues.ts';
import {TouchGesture} from '../src/presentation/gestures.ts';
import {parsePackManifest,rasterMime} from '../src/render/assetPack.ts';
import type {RenderSnapshot} from '../src/render/contracts.ts';
const base:RenderSnapshot={worldId:'test',revision:1,scene:'strategy',entities:[],routes:[]};
test('sound preferences are finite and independent; original motifs loop in all three themes',()=>{
 assert.deepEqual(audioPreferences(null),DEFAULT_AUDIO);
 assert.deepEqual(audioPreferences({enabled:true,music:-3,effects:2,master:NaN}),{enabled:true,music:0,effects:1,master:.7});
 for(const t of ['menu','strategy','battle'] as const){
  assert.deepEqual(musicStep(t,16),musicStep(t,0));
  assert.ok(Array.from({length:16},(_,i)=>musicStep(t,i)).every(n=>n.duration>0));
 }
 assert.equal(musicTheme(base,false),'menu');assert.equal(musicTheme(base,true),'strategy');assert.equal(musicTheme({...base,scene:'battle'},true),'battle');
});
test('snapshot sound edges deduplicate attacks, avoid replay on restore, and use explicit result',()=>{
 const battle:RenderSnapshot={...base,revision:2,scene:'battle',sceneId:'one'};
 assert.deepEqual(snapshotCues(base,battle),['battle']);
 const entities=Array.from({length:200},(_,i)=>({id:String(i),kind:'soldier' as const,name:'test',x:0,z:0,side:0 as const,action:'attack' as const}));
 const next:RenderSnapshot={...battle,revision:3,entities,effects:[{id:'cast',kind:'cast',x:0,z:0,side:0},{id:'heal',kind:'heal',x:0,z:0,side:0}]};
 assert.deepEqual(snapshotCues(battle,next),['cast','heal','clash']);
 assert.deepEqual(snapshotCues(next,next),[]);assert.deepEqual(snapshotCues(null,next),[]);assert.deepEqual(snapshotCues(next,battle),[]);
 assert.deepEqual(snapshotCues(next,{...next,revision:4,battleOutcome:'win'}),['win']);
 assert.deepEqual(snapshotCues(next,{...next,worldId:'another'}),[]);
});
test('tap, one-finger pan and pinch retain pointer identities without accidental selection',()=>{
 const g=new TouchGesture();
 g.down(1,{x:20,y:20},'city');assert.equal(g.move(1,{x:23,y:22}),null);
 assert.deepEqual(g.up(1,{x:23,y:22}),{tap:true,point:{x:23,y:22},label:'city'});
 g.down(1,{x:0,y:0});assert.deepEqual(g.move(1,{x:10,y:0}),{dx:10,dy:0,scale:1});assert.equal(g.up(1,{x:10,y:0})?.tap,false);
 g.down(1,{x:0,y:0});g.down(2,{x:100,y:0});assert.equal(g.down(3,{x:30,y:0}),false);
 assert.deepEqual(g.move(2,{x:150,y:0}),{dx:25,dy:0,scale:1.5});
 assert.equal(g.up(2,{x:150,y:0}),null);assert.equal(g.up(1,{x:0,y:0})?.tap,false);
 g.down(5,{x:0,y:0});assert.equal(g.up(5,{x:0,y:0},true)?.tap,false);
});
test('art pack schema only permits local raster keys and known action strip lengths',()=>{
 const manifest={format:'sango2-art-pack',version:1,name:'Fixture',assets:[{key:'terrain.strategy',file:'terrain.png'},{key:'unit.troop.8.move',file:'sprites/bow.png',frames:4},{key:'portrait.123',file:'officer.webp'},{key:'effect.44',file:'fx.jpg'}]};
 assert.equal(parsePackManifest(manifest).assets.length,4);
 for(const bad of [{key:'terrain.strategy',file:'https://example.com/evil.png'},{key:'portrait.1',file:'../test.png'},{key:'unit.troop.3.move',file:'x.png'},{key:'unit.troop.8.move',file:'x.png',frames:3},{key:'effect.45',file:'x.png'},{key:'effect.1',file:'x.svg'}]){
  assert.throws(()=>parsePackManifest({...manifest,assets:[bad]}));
 }
 assert.throws(()=>parsePackManifest({...manifest,assets:[manifest.assets[0],manifest.assets[0]]}));
 assert.equal(rasterMime(Uint8Array.from([137,80,78,71,13,10,26,10])),'image/png');
 assert.equal(rasterMime(Uint8Array.from([255,216,255])),'image/jpeg');
 assert.equal(rasterMime(new TextEncoder().encode('<svg/>')),null);
});

import {parseSoundManifest,soundMime,MUSIC_KEYS,CUE_KEYS} from '../src/presentation/soundPack.ts';
import {safeLocalPath,indexPackFiles,makeInstalledPack} from '../src/presentation/localPackStore.ts';
test('sound pack supports all 3 music and 12 cue keys, rejects unsafe paths and duplicate or unknown keys',()=>{
 const assets=[...MUSIC_KEYS.map(k=>({key:'music.'+k,file:k+'.ogg'})),...CUE_KEYS.map(k=>({key:'cue.'+k,file:'cues/'+k+'.wav'}))];
 const manifest={format:'sango2-sound-pack',version:1,name:'Sound fixture',assets};
 assert.equal(parseSoundManifest(manifest).assets.length,15);
 for(const a of [{key:'music.menu',file:'../menu.wav'},{key:'music.menu',file:'https://example.com/menu.mp3'},{key:'music.menu',file:'data:audio/wav,x'},{key:'cue.unknown',file:'x.wav'},{key:'music.battle',file:'x.svg'},{key:'cue.cast',file:'/x.wav'}])assert.throws(()=>parseSoundManifest({...manifest,assets:[a]}));
 assert.throws(()=>parseSoundManifest({...manifest,assets:[assets[0],assets[0]]}));
 assert.equal(soundMime(new TextEncoder().encode('RIFF1234WAVE')),'audio/wav');assert.equal(soundMime(new TextEncoder().encode('OggS')),'audio/ogg');assert.equal(soundMime(new TextEncoder().encode('ID3')),'audio/mpeg');assert.equal(soundMime(new TextEncoder().encode('RIFF1234WEBP')),null);
});
test('installed package keeps independent kind and normalized blob paths with bounded metadata',()=>{
 const files=[{path:'manifest.json',blob:new Blob(['{}'])},{path:'nested/clip.wav',blob:new Blob(['RIFF'])}];
 assert.ok(safeLocalPath('nested/clip.wav'));for(const p of ['../x','/x','a/../x','https://x','a\\b','a//b'])assert.equal(safeLocalPath(p),false);
 const art=makeInstalledPack('art','Art',files),sound=makeInstalledPack('sound','Sound',files);
 assert.equal(art.kind,'art');assert.equal(sound.kind,'sound');assert.equal(sound.files[1].path,'nested/clip.wav');
 assert.throws(()=>indexPackFiles([...files,files[0]],16));assert.throws(()=>makeInstalledPack('art','',files));
 assert.throws(()=>indexPackFiles([{path:'../x',blob:new Blob()}],16));
});
test('strategic icon asset keys allow city, waypoint and army but not arbitrary mesh/script resources',()=>{
 const m={format:'sango2-art-pack',version:1,name:'Map',assets:['city','waypoint','army'].map(k=>({key:'map.'+k,file:k+'.png'}))};
 assert.equal(parsePackManifest(m).assets.length,3);
 assert.throws(()=>parsePackManifest({...m,assets:[{key:'map.unknown',file:'x.png'}]}));
 assert.throws(()=>parsePackManifest({...m,assets:[{key:'map.city',file:'x.png',frames:2}]}));
});

test('A5 local entry backgrounds and explicitly aligned map keys are bounded',()=>{
 const m={format:'sango2-art-pack',version:1,name:'Entry',assets:[
  {key:'ui.title',file:'title.png'},...Array.from({length:5},(_,i)=>({key:'ui.scenario.times'+(i+1),file:'period'+(i+1)+'.png'})),
  {key:'terrain.strategy.aligned',file:'map.png'}
 ]};
 assert.equal(parsePackManifest(m).assets.length,7);
 for(const bad of [{key:'ui.scenario.times6',file:'x.png'},{key:'ui.anything',file:'x.png'},{key:'ui.title',file:'x.png',frames:2},{key:'terrain.strategy.aligned',file:'x.png',frames:4}]){
  assert.throws(()=>parsePackManifest({...m,assets:[bad]}));
 }
});
test('VL1 independent title logo and group layers are optional local single-frame artwork',()=>{
 const m={format:'sango2-art-pack',version:1,name:'Title components',assets:[
 {key:'ui.title',file:'title.webp'},{key:'ui.title.cast',file:'cast.png'},{key:'ui.title.logo',file:'logo.png'}]};
 assert.equal(parsePackManifest(m).assets.length,3);
 for(const bad of [{key:'ui.title.anything',file:'x.png'},{key:'ui.title.cast',file:'x.png',frames:2},{key:'ui.title.logo',file:'x.svg'}]){
  assert.throws(()=>parsePackManifest({...m,assets:[bad]}));
 }
});

test('side battlefield pack accepts six independent local layers without accepting unknown keys',()=>{
 const assets=['field','city'].flatMap(terrain=>['far','mid','ground'].map(layer=>({key:'terrain.'+terrain+'.side.'+layer,file:terrain+'/'+layer+'.png'})));
 const manifest={format:'sango2-art-pack',version:1,name:'Field layers',assets};
 assert.equal(parsePackManifest(manifest).assets.length,6);
 for(const a of [{key:'terrain.field.side.far',file:'far.png',frames:2},{key:'terrain.field.side.other',file:'other.png'},{key:'terrain.field.side.mid',file:'https://example.com/mid.png'}])assert.throws(()=>parsePackManifest({...manifest,assets:[a]}));
});

test('field terrain supports optional repeatable diffuse tiles without changing full-plane art keys',()=>{
 const m={format:'sango2-art-pack',version:1,name:'Terrain',assets:[{key:'terrain.field.side.ground.tile',file:'tile.webp'},{key:'terrain.field.side.ground',file:'full.webp'}]};
 assert.equal(parsePackManifest(m).assets.length,2);
 assert.throws(()=>parsePackManifest({...m,assets:[{key:'terrain.field.side.ground.tile',file:'tile.webp',frames:2}]}));
});
