export type FrameSample={intervalMs:number;updateMs:number;renderMs:number;postMs:number};
export class FrameDiagnostics{
 private samples:FrameSample[]=[];private next=0;private count=0;
 reset(){this.samples=[];this.next=0;this.count=0;}
 add(s:FrameSample){if(!Object.values(s).every(n=>Number.isFinite(n)&&n>=0)||s.intervalMs>1000)return;this.count++;this.samples[this.next]=s;this.next=(this.next+1)%120;}
 get summary(){
  const stats=(key:keyof FrameSample)=>{const a=this.samples.map(s=>s[key]).sort((a,b)=>a-b);return {mean:a.length?a.reduce((n,v)=>n+v,0)/a.length:0,p90:a.length?a[Math.ceil(a.length*.9)-1]:0};};
  return {samples:this.samples.length,total:this.count,interval:stats('intervalMs'),update:stats('updateMs'),renderSubmission:stats('renderMs'),post:stats('postMs')};
 }
}
