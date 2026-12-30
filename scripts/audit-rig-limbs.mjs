import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {auditLimbArt} from '../src/render/limbArtAudit.ts';
const sha=b=>createHash('sha256').update(b).digest('hex');
const args=process.argv.slice(2),strict=args.includes('--require-paired'),dirs=args.filter(a=>a!=='--require-paired');
if(!dirs.length)throw Error('usage: node --experimental-strip-types scripts/audit-rig-limbs.mjs [--require-paired] rig-directories...');
const results=[];
for(const dir of dirs){
 const p=JSON.parse(await fs.readFile(path.join(dir,'rig.json'),'utf8'));
 const attachments=p.attachments??[];
 const hashes=Object.fromEntries(await Promise.all(attachments.map(async a=>{
  if(typeof a.file!=='string'||!/^parts\/[a-zA-Z0-9_-]{1,40}\.png$/.test(a.file))throw Error('invalid attachment path');
  return [a.file,sha(await fs.readFile(path.join(dir,a.file)))];
 })));
 const result=auditLimbArt(attachments,p.limbArt,hashes);
 // Older manifests are review candidates, never accepted by the strict gate.
 if(result.status==='unverified'){
  let prov;try{prov=JSON.parse(await fs.readFile(path.join(dir,'provenance.json'),'utf8'));}catch{}
  if(Array.isArray(prov?.notes)&&prov.notes.some(n=>typeof n==='string'&&/near\/far limb textures share the same source/i.test(n))){
   result.status='rework-required';result.issues.push('provenance explicitly records shared limb art');
  }
 }
 results.push({identity:p.identity??path.basename(dir),...result});
}
console.log(JSON.stringify({scope:'source-region evidence and attachment-byte check; not visual approval',results},null,2));
if(strict&&results.some(r=>r.status!=='independent-candidate'))process.exitCode=1;
