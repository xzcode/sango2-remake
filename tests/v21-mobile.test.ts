import assert from 'node:assert/strict';
import test from 'node:test';
import {nearestTouchUnit,zoomAnchorPan} from '../src/render/battlePicking.ts';
import {orderInstances} from '../src/render/instanceOrdering.ts';
import {TouchGesture} from '../src/presentation/gestures.ts';
test('small touch targets use CSS distance and deterministic visible depth ties',()=>{
 const u=[{id:'rear',kind:'soldier',x:100,y:100,depth:.6},{id:'near',kind:'soldier',x:100,y:100,depth:.4},{id:'far',kind:'general',x:130,y:100,depth:.1}] as const;
 assert.equal(nearestTouchUnit({x:104,y:100},u),'near');
 assert.equal(nearestTouchUnit({x:142,y:100},u),'far');
 assert.equal(nearestTouchUnit({x:160,y:100},u),null);
 assert.equal(nearestTouchUnit({x:100,y:100},[{...u[0],depth:2}]),null);
});
test('pinch midpoint is stable and zoom pan preserves off-center world anchors',()=>{
 const g=new TouchGesture();g.down(1,{x:100,y:100});g.down(2,{x:200,y:100});assert.deepEqual(g.midpoint,{x:150,y:100});g.move(2,{x:240,y:100});assert.deepEqual(g.midpoint,{x:170,y:100});
 assert.deepEqual(zoomAnchorPan({x:250,y:100},300,200,20,10),{x:-100,y:-0});
 assert.deepEqual(zoomAnchorPan({x:150,y:100},300,200,10,10),{x:0,y:0});
});
test('opaque instances avoid depth sorting while translucent instances keep stable picking order',()=>{
 const e=[{id:'b',z:2},{id:'a',z:2},{id:'c',z:4}];let reads=0;
 assert.equal(orderInstances(e,false,x=>{reads++;return x.z},x=>x.id),e);assert.equal(reads,0);
 assert.deepEqual(orderInstances(e,true,x=>{reads++;return x.z},x=>x.id).map(x=>x.id),['c','a','b']);assert.equal(reads,3);
});
