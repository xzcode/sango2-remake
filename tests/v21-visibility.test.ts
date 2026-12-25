import test from 'node:test';
import assert from 'node:assert/strict';
import {soldierInView} from '../src/render/battleVisibility.ts';
import {feedbackPriority,feedbackSlot,FEEDBACK_LIMIT,FEEDBACK_RESERVE,type FeedbackSlot} from '../src/render/feedbackBudget.ts';
import type {CombatVisualCue} from '../src/render/contracts.ts';
test('side-view culling retains weapon-sized margins and fails open on invalid transforms',()=>{
 const matrix=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
 const view={left:-5,right:5,bottom:-2,top:2,matrix};
 assert.ok(soldierInView(view,8,0));assert.equal(soldierInView(view,8.3,0),false);
 assert.ok(soldierInView(null,100,0));assert.ok(soldierInView({...view,matrix:[]},100,0));
 matrix[12]=-10;assert.ok(soldierInView(view,10,0));assert.equal(soldierInView(view,-10,0),false);
});
test('mass ordinary hits leave eight visual slots for critical hits; skill can replace lower priority',()=>{
 const slots:FeedbackSlot[]=Array.from({length:FEEDBACK_LIMIT-FEEDBACK_RESERVE},(_,born)=>({active:true,priority:2,presented:false,born}));
 assert.equal(feedbackSlot(slots,2),-1);
 for(let i=0;i<FEEDBACK_RESERVE;i++){const next=feedbackSlot(slots,3);assert.equal(next,slots.length);slots.push({active:true,priority:3,presented:false,born:100+i});}
 assert.equal(slots.length,40);assert.equal(feedbackSlot(slots,4),0);
 assert.equal(feedbackSlot(slots,1),-1);
 const cue={id:'x',tick:1,kind:'hit',weapon:'spear',target:{id:'g',x:0,z:0,kind:'general'}} as CombatVisualCue;
 assert.equal(feedbackPriority(cue),3);assert.equal(feedbackPriority({...cue,kind:'skill-hit'}),4);
 slots[0].active=false;assert.equal(feedbackSlot(slots,3),0);
});
