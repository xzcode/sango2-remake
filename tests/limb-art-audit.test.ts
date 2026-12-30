import test from 'node:test';
import assert from 'node:assert/strict';
import {auditLimbArt,type LimbArtEvidence} from '../src/render/limbArtAudit.ts';
const keys=['upper','fore','hand','thigh','shin','foot','skirt'];
const names=keys.flatMap(k=>['near-'+k,'far-'+k]);
const parts=names.map(name=>({name,bone:name,file:'parts/'+name+'.png'}));
const evidence=():LimbArtEvidence=>({version:1,method:'independent-panels',records:names.map((name,i)=>({name,sourceSha256:'a'.repeat(64),sourceSize:[1600,1000],region:[i*100,0,90,100],outputSha256:i.toString(16).padStart(64,'0')}))});
test('legacy rigs are not approved, independent nonoverlapping pairs can enter visual review',()=>{
 assert.equal(auditLimbArt(parts,undefined).status,'unverified');
 assert.deepEqual(auditLimbArt(parts,evidence()),{status:'independent-candidate',pairs:7,issues:[]});
});
test('independent art evidence rejects copied panels even after recoloring or renaming',()=>{
 const e=evidence();e.records[1].region=e.records[0].region;
 assert.equal(auditLimbArt(parts,e).status,'rework-required');
 const copy=evidence();copy.records[1].outputSha256=copy.records[0].outputSha256;
 assert.equal(auditLimbArt(parts,copy).status,'rework-required');
 const missing=evidence();missing.records.pop();
 assert.equal(auditLimbArt(parts,missing).status,'rework-required');
});
test('audit verifies final bytes and disallows out of bounds regions',()=>{
 const e=evidence(),hashes=Object.fromEntries(e.records.map(r=>['parts/'+r.name+'.png',r.outputSha256]));
 assert.equal(auditLimbArt(parts,e,hashes).status,'independent-candidate');
 hashes[parts[0].file]='f'.repeat(64);
 assert.equal(auditLimbArt(parts,e,hashes).status,'rework-required');
 const outside=evidence();outside.records[0].region=[1590,0,90,100];
 assert.equal(auditLimbArt(parts,outside).status,'rework-required');
});
