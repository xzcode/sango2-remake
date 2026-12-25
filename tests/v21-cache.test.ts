import test from 'node:test';
import assert from 'node:assert/strict';
import {inactiveEvictions} from '../src/render/rigCache.ts';
import {FrameDiagnostics} from '../src/render/frameDiagnostics.ts';
test('cache pressure evicts expired then oldest inactive entries, never active geometry',()=>{
 const items=[{id:1,last:0,active:true},{id:2,last:0,active:false},{id:3,last:800,active:false},{id:4,last:900,active:false}];
 assert.deepEqual(inactiveEvictions(items,x=>x,1000,500,2).map(x=>x.id),[2,3]);
 assert.deepEqual(inactiveEvictions(items,x=>x,1000,500,0).map(x=>x.id),[2,3,4]);
});
test('frame diagnostics is bounded and ignores invalid/suspended samples',()=>{
 const d=new FrameDiagnostics();
 for(let i=0;i<150;i++)d.add({intervalMs:20,updateMs:i,renderMs:2,postMs:1});
 d.add({intervalMs:2000,updateMs:0,renderMs:0,postMs:0});
 assert.equal(d.summary.samples,120);assert.equal(d.summary.total,150);assert.equal(d.summary.update.mean,89.5);assert.equal(d.summary.interval.p90,20);
 d.reset();assert.equal(d.summary.total,0);
});
