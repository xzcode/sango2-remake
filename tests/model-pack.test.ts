import test from 'node:test';
import assert from 'node:assert/strict';
import {parseModelManifest,inspectGLB,embeddedImageSize,loadModelPack,modelPackInfo,clearModelPack,modelKey} from '../src/render/modelPack.ts';
import {makeInstalledPack} from '../src/presentation/localPackStore.ts';
// @ts-expect-error: JS fixture helper shared by Node and browser driver.
import {fixtureGLB} from './fixtures/modelFixture.mjs';
const manifest={format:'sango2-model-pack',version:1,name:'Original fixture',assets:[{key:'model.troop.2',file:'rig.glb',clips:{idle:'idle',move:'walk',attack:'attack',pain:'pain',dead:'dead'}},{key:'model.map.city',file:'city.glb'}]};
test('GLB model manifest validates fixed resource keys, size, yaw, and named animation clips',()=>{
 const m=parseModelManifest(manifest);assert.equal(m.assets.length,2);assert.equal(m.assets[0].height,.8);assert.equal(m.assets[1].height,1.4);assert.equal(m.assets[0].clips.move,'walk');
 for(const bad of [{key:'model.troop.3',file:'x.glb'},{key:'model.general.1',file:'../x.glb'},{key:'model.general.1',file:'x.gltf'},{key:'model.troop.2',file:'x.glb',height:20},{key:'model.troop.2',file:'x.glb',clips:{jump:'x'}},{key:'model.map.city',file:'x.glb',clips:{idle:'idle'}}])assert.throws(()=>parseModelManifest({...manifest,assets:[bad]}));
 assert.throws(()=>parseModelManifest({...manifest,assets:[manifest.assets[0],manifest.assets[0]]}));
 assert.equal(modelKey({id:'a',kind:'soldier',name:'a',side:0,x:0,z:0,forceMask:2048}),'model.troop.2048');
});
test('GLB structural gate checks embedded buffers, skeletal and animation budgets, rejects remote and malformed content',()=>{
 const info=inspectGLB(fixtureGLB());assert.equal(info.skins,1);assert.equal(info.joints,2);assert.equal(info.vertices,5);assert.deepEqual(info.animations,['idle','walk','attack','pain','dead']);
 assert.equal(inspectGLB(fixtureGLB(false)).skins,0);
 for(const mutate of [(j:any)=>j.buffers[0].uri='https://invalid.example/remote.bin',(j:any)=>j.extensionsUsed=['KHR_draco_mesh_compression'],(j:any)=>j.nodes[1].children=[0],(j:any)=>j.accessors[0].count=1000000,(j:any)=>j.animations[0].channels[0].target.path='weights',(j:any)=>j.animations[1].name='idle'])assert.throws(()=>inspectGLB(fixtureGLB(true,mutate)));
 assert.throws(()=>inspectGLB(fixtureGLB().subarray(0,40)));
});
test('model package commits only after loader validation and stores independent referenced files',async()=>{
 clearModelPack();const files=(m:unknown)=>[{path:'sango2-model-pack.json',blob:new Blob([JSON.stringify(m)])},{path:'rig.glb',blob:new Blob([new Uint8Array(fixtureGLB())])},{path:'city.glb',blob:new Blob([new Uint8Array(fixtureGLB(false))])}];
 let validated=0;await loadModelPack(files(manifest),async()=>{validated++});assert.equal(validated,2);assert.equal(modelPackInfo()?.count,2);
 await assert.rejects(loadModelPack(files({...manifest,name:'bad'}),async()=>{throw Error('loader rejected')}));assert.equal(modelPackInfo()?.name,'Original fixture');
 await assert.rejects(loadModelPack(files({...manifest,assets:[{...manifest.assets[0],clips:{idle:'missing'}}]}),async()=>{}));
 assert.equal(makeInstalledPack('model','Model',files(manifest)).kind,'model');clearModelPack();assert.equal(modelPackInfo(),null);
});

test('embedded texture dimensions are checked before GPU decode',()=>{
 const p=new Uint8Array(33),v=new DataView(p.buffer);p.set([137,80,78,71,13,10,26,10]);v.setUint32(8,13);p.set([73,72,68,82],12);v.setUint32(16,4096);v.setUint32(20,512);
 assert.deepEqual(embeddedImageSize(p,'image/png'),{width:4096,height:512});
 const j=Uint8Array.from([255,216,255,192,0,8,8,0,128,1,0,3]);
 assert.deepEqual(embeddedImageSize(j,'image/jpeg'),{width:256,height:128});assert.throws(()=>embeddedImageSize(new Uint8Array(10),'image/png'));
});
