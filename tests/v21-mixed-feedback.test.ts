import test from 'node:test';
import assert from 'node:assert/strict';
import {clusterFeedback,distantFeedbackCell,feedbackCell} from '../src/render/feedbackClustering.ts';
import {FxClock} from '../src/render/fxClock.ts';
import type {CombatVisualCue} from '../src/render/contracts.ts';
const cue=(i:number,kind:CombatVisualCue['kind']='hit',general=false):CombatVisualCue=>({id:'cue-'+i,tick:i,kind,target:{id:'t'+i,kind:general?'general':'soldier',x:.2,z:.5},actor:{id:'a'+i,kind:'soldier',x:.1,z:.5},weapon:'spear'});
test('distant melee clusters ordinary impacts, preserving all critical real events',()=>{
 const ordinary=[cue(1,'attack'),cue(2),cue(3),cue(4,'attack')],critical=[cue(5,'hit',true),cue(6,'skill-hit')];
 const all=[...ordinary,...critical],g=clusterFeedback(all,1.8);
 assert.equal(g.coalesced,3);assert.deepEqual(g.cues.map(c=>c.id),['cue-6','cue-5','cue-3']);
 assert.equal(clusterFeedback(all,0).cues.length,6);assert.equal(feedbackCell(cue(5,'hit',true),1.8),null);
 assert.equal(distantFeedbackCell(16),1.8);assert.equal(distantFeedbackCell(40),0);
});
test('distant ordinary cue still draws before expiry; critical default stays unchanged',()=>{
 const f=new FxClock();f.reset(0);assert.equal(f.advance(800,165,2,80).progress,0);
 f.draw(810);assert.equal(f.advance(900,165,2,80).done,false);
 f.draw(910);assert.equal(f.advance(1000,165,2,80).done,false);
 f.draw(1010);assert.equal(f.advance(1100,165,2,80).done,true);
});
