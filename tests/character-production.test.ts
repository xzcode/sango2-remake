import test from 'node:test';
import assert from 'node:assert/strict';
import type {ScenarioSource} from '../src/domain/campaign.ts';
import {characterCatalog,characterTask,characterKey,identifyCharacterFile,validateCharacterDimensions,mergeCharacterArt,type CharacterCandidate} from '../src/presentation/characterProduction.ts';
import {parsePackManifest,PACK_MANIFEST} from '../src/render/assetPack.ts';
import {artPackZip,crc32} from '../src/presentation/artPackZip.ts';
const row=(sequence:string|null,name:string,flags:number|null=0,str=80,int=50)=>({sequence,name,flags,str,int});
const scenario=(id:string,generals:ReturnType<typeof row>[])=>({id,generals} as unknown as ScenarioSource);
const source=[scenario('times1',[row('001','A'),row('2','B',1),row(null,'unknown'),row('3','C')]),scenario('times2',[row('001','A'),row('2','B',1),row('3','different')])];
const blob=()=>new Blob([Uint8Array.from([137,80,78,71,13,10,26,10])],{type:'image/png'});
const candidate=(key:string,sequence:string,kind:'portrait'|'illustration',state:CharacterCandidate['state']='approved'):CharacterCandidate=>({key,sequence,kind,blob:blob(),sourceWidth:512,sourceHeight:512,warnings:[],state,note:'',fileName:key+'.png'});
test('character production catalog deduplicates stable identity across scenarios without guessing missing numbers or conflicts',()=>{
 const c=characterCatalog(source);assert.equal(c.characters.length,3);assert.equal(c.unnumbered,1);assert.equal(c.conflicts,1);
 const a=c.characters.find(x=>x.sequence==='001')!;assert.deepEqual(a.periods,['times1','times2']);assert.equal(a.role,'武勇');
 assert.equal(c.characters.find(x=>x.sequence==='2')?.locked,true);
 assert.equal(identifyCharacterFile('portrait.001.png',c.characters)?.sequence,'001');
 assert.equal(identifyCharacterFile('illustration.001.WEBP',c.characters)?.kind,'illustration');
 for(const f of ['portrait.1.png','portrait.2.png','portrait.3.png','portrait.001.svg','portrait.unknown.png','../portrait.001.png'])assert.equal(identifyCharacterFile(f,c.characters),null);
 const t=characterTask(a,'illustration','武器穿模');assert.equal(t.filename,'illustration.001.png');assert.equal(t.reviewNote,'武器穿模');assert.deepEqual(t.outputSize,[320,480]);
 assert.throws(()=>characterTask(c.characters.find(x=>x.sequence==='2')!,'portrait'));
});
test('character dimensions are explicit; portrait and full-length illustration remain distinct keys',()=>{
 validateCharacterDimensions('portrait',1024,1024);validateCharacterDimensions('illustration',1024,1536);
 for(const [k,w,h] of [['portrait',1024,1536],['portrait',128,128],['illustration',512,512],['illustration',8192,12288]] as const)assert.throws(()=>validateCharacterDimensions(k,w,h));
 assert.equal(parsePackManifest({format:'sango2-art-pack',version:1,name:'A',assets:[{key:'illustration.001',file:'x.png'}]}).assets[0].key,'illustration.001');
});
test('approved character merge preserves unrelated and shared original files, excludes rejected and pending outputs',async()=>{
 const base=[{path:PACK_MANIFEST,blob:new Blob([JSON.stringify({format:'sango2-art-pack',version:1,name:'Existing',assets:[{key:'portrait.001',file:'old.png'},{key:'effect.1',file:'old.png'},{key:'map.city',file:'map.png'}]})])},{path:'old.png',blob:blob()},{path:'map.png',blob:blob()}];
 const next=await mergeCharacterArt(base,[candidate('portrait.001','001','portrait'),candidate('illustration.001','001','illustration'),candidate('portrait.2','2','portrait','rejected'),candidate('portrait.3','3','portrait','pending')]);
 const m=parsePackManifest(JSON.parse(await next.find(f=>f.path===PACK_MANIFEST)!.blob.text()));assert.equal(m.name,'Existing');assert.deepEqual(m.assets.map(x=>x.key).sort(),['effect.1','illustration.001','map.city','portrait.001']);
 assert.ok(next.some(x=>x.path==='old.png'));assert.equal(m.assets.find(x=>x.key==='effect.1')?.file,'old.png');assert.notEqual(m.assets.find(x=>x.key==='portrait.001')?.file,'old.png');
 await assert.rejects(mergeCharacterArt(base,[candidate('portrait.001','001','portrait','rejected')]));
 await assert.rejects(mergeCharacterArt(base,[candidate('portrait.001','001','portrait'),candidate('portrait.001','001','portrait')]));
});
test('portable ZIP has correct CRC32, local entries and central directory offsets',async()=>{
 assert.equal(crc32(new TextEncoder().encode('123456789')),0xcbf43926);
 const files=[{path:'sango2-art-pack.json',blob:new Blob(['{}'])},{path:'characters/portrait.001.png',blob:blob()}];
 const z=await artPackZip(files),bytes=new Uint8Array(await z.arrayBuffer()),v=new DataView(bytes.buffer),end=bytes.length-22;
 assert.equal(v.getUint32(end,true),0x06054b50);assert.equal(v.getUint16(end+10,true),2);
 let off=v.getUint32(end+16,true);
 for(const f of files){assert.equal(v.getUint32(off,true),0x02014b50);const len=v.getUint16(off+28,true),name=new TextDecoder().decode(bytes.subarray(off+46,off+46+len)),local=v.getUint32(off+42,true);assert.equal(name,f.path);assert.equal(v.getUint32(local,true),0x04034b50);assert.equal(v.getUint32(off+16,true),crc32(new Uint8Array(await f.blob.arrayBuffer())));off+=46+len}
 assert.equal(off,end);await assert.rejects(artPackZip([{path:'../bad',blob:blob()}]));
});
