import assert from 'node:assert/strict';
import test from 'node:test';
import {parseIni,fields,single,loadSource,REQUIRED_INI} from '../src/data/source.ts';
test('parser preserves repeated headings/keys, missing and empty values, source lines and comments',()=>{
 const d=parseIni('fixture.ini','synthetic','; comment\n[GENERAL]\nFLAGS=\nSKILL=1\nSKILL=2 ; comment\n[GENERAL]\nNAME=fixture\nunknown line');
 assert.equal(d.sections.length,2);assert.equal(single(d.sections[0],'FLAGS'),'');assert.equal(single(d.sections[1],'FLAGS'),undefined);
 assert.deepEqual(fields(d.sections[0],'SKILL').map(f=>f.value),['1','2']);assert.throws(()=>single(d.sections[0],'SKILL'));assert.equal(d.sections[1].otherLines[0].raw,'unknown line');
 assert.equal(d.sections[0].fields[2].raw,'SKILL=2 ; comment');
});
test('require complete pinned local source; reject modified inputs before parsing',async()=>{
 await assert.rejects(loadSource([]),/缺少文件/);
 await assert.rejects(loadSource(REQUIRED_INI.map(name=>({name,async bytes(){return new TextEncoder().encode('modified').buffer}}))),/指纹不匹配/);
});
