/** Evidence of independent authored cutouts, not a visual approval.
 * Distinct file names or PNG hashes alone cannot prove independent art. */
export type LimbArtRecord={name:string;sourceSha256:string;sourceSize:readonly [number,number];region:readonly [number,number,number,number];outputSha256:string};
export type LimbArtEvidence={version:1;method:'independent-panels';records:LimbArtRecord[]};
type Part={name:string;bone:string;file:string};
export type LimbArtAudit={status:'unverified'|'rework-required'|'independent-candidate';pairs:number;issues:string[]};
const digest=(s:unknown):s is string=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const integer=(n:unknown)=>typeof n==='number'&&Number.isSafeInteger(n);
const core=['upper','fore','hand','thigh','shin','foot','skirt'];
const extra=['pad','open-hand','bracer','reinforcement'];
const overlap=(a:readonly number[],b:readonly number[])=>a[0]<b[0]+b[2]&&b[0]<a[0]+a[2]&&a[1]<b[1]+b[3]&&b[1]<a[1]+a[3];
export function auditLimbArt(attachments:readonly Part[],evidence:unknown,actualHashes?:Readonly<Record<string,string>>):LimbArtAudit{
 if(evidence===undefined)return {status:'unverified',pairs:0,issues:['no independently authored panel evidence']};
 const e=evidence as Partial<LimbArtEvidence>|null,issues:string[]=[];
 if(!e||e.version!==1||e.method!=='independent-panels'||!Array.isArray(e.records))return {status:'rework-required',pairs:0,issues:['invalid limb art evidence']};
 const parts=new Map(attachments.map(a=>[a.name,a])),records=new Map<string,LimbArtRecord>(),sources=new Map<string,string>();
 const required=[...core,...extra.filter(k=>parts.has('near-'+k)||parts.has('far-'+k))];
 for(const r of e.records){
  if(!r||typeof r.name!=='string'||!parts.has(r.name)||records.has(r.name)||!digest(r.sourceSha256)||!digest(r.outputSha256)||!Array.isArray(r.sourceSize)||r.sourceSize.length!==2||!r.sourceSize.every(n=>integer(n)&&n>0)||!Array.isArray(r.region)||r.region.length!==4||!r.region.every(integer)){
   issues.push('invalid or duplicated record '+String(r?.name));continue;
  }
  const [x,y,w,h]=r.region,[sw,sh]=r.sourceSize;
  if(x<0||y<0||w<=0||h<=0||x+w>sw||y+h>sh){issues.push('out of source bounds '+r.name);continue;}
  const size=JSON.stringify(r.sourceSize);
  if(sources.has(r.sourceSha256)&&sources.get(r.sourceSha256)!==size)issues.push('conflicting source size '+r.name);
  sources.set(r.sourceSha256,size);
  if(actualHashes&&actualHashes[parts.get(r.name)!.file]!==r.outputSha256)issues.push('attachment bytes mismatch '+r.name);
  records.set(r.name,r);
 }
 let pairs=0;
 for(const k of required){
  const n='near-'+k,f='far-'+k,a=records.get(n),b=records.get(f);
  if(!parts.has(n)||!parts.has(f)||!a||!b){issues.push('missing independent pair '+k);continue;}
  if(a.outputSha256===b.outputSha256){issues.push('identical attachment bytes '+k);continue;}
  if(a.sourceSha256===b.sourceSha256&&overlap(a.region,b.region)){issues.push('shared source panel '+k);continue;}
  pairs++;
 }
 // Cross-pair reuse is also invalid, even if renamed or recolored.
 const all=[...records.values()];
 for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++){
  const a=all[i],b=all[j];
  if(a.sourceSha256===b.sourceSha256&&overlap(a.region,b.region))issues.push('overlapping authored panels '+a.name+' / '+b.name);
  if(a.outputSha256===b.outputSha256)issues.push('duplicated bytes '+a.name+' / '+b.name);
 }
 return {status:issues.length?'rework-required':'independent-candidate',pairs,issues};
}
