import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {loadSource,REQUIRED_INI,single} from '../src/data/source.ts';
import {scenarios,startCampaign,encodeCampaign,decodeCampaign} from '../src/domain/campaign.ts';
import {applyCivic,YEAR_TICKS} from '../src/domain/civic.ts';
import {buildContent} from '../src/domain/general.ts';
const root=process.argv[2];if(!root)throw Error('provide authorized source directory');
const b=await loadSource(REQUIRED_INI.map(name=>({name,async bytes(){const v=await fs.readFile(path.join(root,name));return v.buffer.slice(v.byteOffset,v.byteOffset+v.byteLength)}})));
const list=scenarios(b),catalog=buildContent(b);let passed=0,appearances=0,associated=0;
for(const s of list){
 const initial=startCampaign(b,s,s.kings.find(k=>k.selectable).id,'m7-appearance-'+s.id);
 // Controlled late-year boundary, retaining source records and eligibility.
 let best=null;
 for(const nextYear of [194,204,213,214,220,225].filter(y=>y>s.year)){
  const idx=nextYear<187?0:nextYear<195?1:nextYear<205?2:nextYear<214?3:4;
  const eligible=initial.generals.filter(g=>g.status==='未'&&g.runtime&&g.admission==='source-initial'&&s.cities.some(c=>c.name===single(s.generals.find(x=>x.id===g.sourceId).record,'POS')?.trim().split(/\s+/)[idx]));
  const linked=eligible.filter(g=>{const n=single(s.generals.find(x=>x.id===g.sourceId).record,'BLOOD');return !!n&&initial.generals.some(q=>q.kingId&&q.runtime&&q.status==='登'&&s.generals.find(x=>x.id===q.sourceId).name===n)});
  if(!best||linked.length>best.linked||linked.length===best.linked&&eligible.length>best.eligible)best={nextYear,eligible:eligible.length,linked:linked.length};
 }
 if(!best||!best.eligible){console.log(s.id,'no source eligible future appearance');continue}
 const w=structuredClone(initial);w.year=best.nextYear-1;w.strategy.tick=YEAR_TICKS;w.civic.yearDue=true;
 const n=applyCivic(w,s,catalog,{worldId:w.worldId,expectedRevision:w.revision,issuerKingId:w.playerKingId,kind:'year'});
 assert.equal(n.year,best.nextYear);assert.deepEqual(decodeCampaign(encodeCampaign(n,b,s),b,list),n);
 const report=n.chronicle.years.at(-1);const events=n.chronicle.events.filter(e=>e.kind==='appearance');
 for(const e of events){const g=n.generals.find(g=>g.id===e.generalId);assert.ok(g&&g.runtime&&g.status!=='未');if(e.kingId!==null){assert.ok(g.kingId===e.kingId||n.civic.pending.some(p=>p.generalId===g.id&&p.kingId===e.kingId))}}
 appearances+=report.appearances;associated+=report.associated;passed++;
 console.log(JSON.stringify({scenario:s.id,year:n.year,eligible:best.eligible,linked:best.linked,appearances:report.appearances,associated:report.associated}));
}
assert.ok(appearances>0&&associated>0);console.log(JSON.stringify({passed,appearances,associated,scope:'controlled source-backed future annual boundary'}));
