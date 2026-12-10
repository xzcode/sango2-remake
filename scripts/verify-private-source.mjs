import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {loadSource,SOURCE_HASHES} from '../src/data/source.ts';
import {scenarios,contentCounts,startCampaign,encodeCampaign,decodeCampaign} from '../src/domain/campaign.ts';
import {campaignSnapshot} from '../src/render/campaignSnapshot.ts';
const root=process.argv[2];if(!root)throw Error('usage: node --experimental-strip-types scripts/verify-private-source.mjs /authorized/source/directory');
const bundle=await loadSource(Object.keys(SOURCE_HASHES).map(n=>({name:path.basename(n),async bytes(){const b=await fs.readFile(path.join(root,n));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}})));
const list=scenarios(bundle);assert.deepEqual(contentCounts(bundle),{items:77,magic:110,wise:67,messages:524});
for(const s of list){
 const king=s.kings.find(k=>k.selectable);assert.ok(king);
 const w=startCampaign(bundle,s,king.id,'private-verify-'+s.id);assert.equal(w.generals.filter(g=>g.admission==='unresolved').length,1);
 assert.equal(w.generals.filter(g=>g.admission==='locked-source').length,3);
 assert.equal(w.cities.length,60);assert.equal(w.generals.length,401);
 assert.deepEqual(decodeCampaign(encodeCampaign(w,bundle,s),bundle,list),w);
 const snap=campaignSnapshot(w,s);assert.equal(snap.entities.length,60);assert.equal(snap.routes.length,116);
 const broken=structuredClone(w);broken.cities[0].ownerId='invalid';assert.throws(()=>encodeCampaign(broken,bundle,s));
 console.log(s.id+': source verified; 60 cities, 401 records, 116 routes; world + own-save round trip passed');
}
console.log(JSON.stringify({files:Object.keys(bundle.documents).length,scripts:bundle.verifiedScripts.length,scenarios:list.length,counts:contentCounts(bundle),result:'passed-source-projection-not-owner-runtime'}));
