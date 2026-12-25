import assert from 'node:assert/strict';
import test from 'node:test';
import {BattleQualityController,readBattleQuality,candidateEnabled} from '../src/render/battleQuality.ts';
test('mobile battle quality changes only after sustained slow/fast windows and resets outside battle',()=>{
 const q=new BattleQualityController();q.configure('auto',true,true);
 for(let i=0;i<59;i++)assert.equal(q.observe(60),false);assert.equal(q.observe(60),true);assert.equal(q.scale,1.25);
 for(let i=0;i<60;i++)q.observe(60);assert.equal(q.scale,1.5);
 for(let i=0;i<120;i++)q.observe(16);assert.equal(q.scale,1.25);
 for(let i=0;i<120;i++)q.observe(16);assert.equal(q.scale,1);
 q.configure('balanced',true,true);assert.equal(q.scale,1.25);for(let i=0;i<120;i++)q.observe(100);assert.equal(q.scale,1.25);
 q.configure('balanced',false,true);assert.equal(q.scale,1);
 q.configure('auto',true,false);for(let i=0;i<120;i++)q.observe(70);assert.equal(q.scale,1);
});
test('private candidate bundle switch is opt-in and individual overrides win',()=>{
 assert.equal(candidateEnabled(new URLSearchParams(),'officerRig'),false);
 assert.equal(candidateEnabled(new URLSearchParams('candidateBattle=1'),'troopRig'),true);
 assert.equal(candidateEnabled(new URLSearchParams('candidateBattle=1&enemyRig=0'),'enemyRig'),false);
 assert.equal(candidateEnabled(new URLSearchParams('troopRig=1'),'troopRig'),true);
 assert.equal(readBattleQuality(new URLSearchParams('battleQuality=invalid'),'balanced'),'balanced');
 assert.equal(readBattleQuality(new URLSearchParams('battleQuality=full'),'balanced'),'full');
});
