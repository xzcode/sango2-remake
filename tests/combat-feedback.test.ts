import test from 'node:test';
import assert from 'node:assert/strict';
import {makeOfficerBattle} from './fixtures/officerBattleFixture.ts';
import {CombatFeedback} from '../src/render/combatFeedback.ts';
import {TroopMotion} from '../src/render/troopMotion.ts';
import {OfficerMotion} from '../src/render/officerMotion.ts';
import {sampleOfficerPose,blendOfficerPose,OFFICER_RIG_DIMENSIONS,type Point} from '../src/render/officerRigCore.ts';
import type {RenderSnapshot,CombatVisualCue} from '../src/render/contracts.ts';
const dist=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
test('real domain emits distinct attack/hit/miss cues, and serialized restores do not replay them',()=>{
 const f=makeOfficerBattle(30);const gate=new CombatFeedback();assert.deepEqual(gate.accept(f.snapshot()),[]);
 f.order('all-soldiers','charge');f.order(0,'charge');
 const seen=new Set<string>(),kinds=new Set<string>();let lethal=0,attacks=0;
 for(let i=0;i<160&&!f.result;i++){
  const s=f.step();assert.ok(f.valid);
  const cues=gate.accept(s);assert.deepEqual(gate.accept(s),[]);
  for(const e of cues){
   assert.equal(e.tick,s.combatTick);assert.ok(!seen.has(e.id));seen.add(e.id);kinds.add(e.kind);
   if(e.kind==='attack'){attacks++;assert.ok(e.actor);const a=s.entities.find(a=>a.id===e.actor!.id);if(a?.action==='attack')assert.equal(a.attackCue,e.id);}
   if(e.kind==='hit'&&e.lethal){lethal++;assert.equal(s.entities.find(t=>t.id===e.target.id)?.action,'dead');}
   if(e.kind==='miss')assert.equal(e.damage,undefined);
  }
  assert.deepEqual(f.restoredSnapshot().combatCues,[]);
 }
 assert.ok(attacks>0&&lethal>0&&kinds.has('miss')&&kinds.has('hit'));
});
test('feedback watermark filters old and duplicate cues, rollback and first restore',()=>{
 const target={id:'b',x:0,z:0,kind:'soldier'} as const;
 const cue=(tick:number,kind:CombatVisualCue['kind']='hit'):CombatVisualCue=>({id:'event-'+tick+'-'+kind,tick,kind,target,weapon:'spear'});
 const snap=(tick:number,cues:CombatVisualCue[],id='battle'):RenderSnapshot=>({worldId:'w',revision:tick,scene:'battle',sceneId:id,combatTick:tick,combatCues:cues,entities:[],routes:[]});
 const g=new CombatFeedback();assert.deepEqual(g.accept(snap(10,[cue(10)])),[]);
 assert.deepEqual(g.accept(snap(11,[cue(11),cue(11),cue(10)])).map(x=>x.id),[cue(11).id]);
 assert.deepEqual(g.accept(snap(11,[cue(11)])),[]);
 assert.deepEqual(g.accept(snap(20,[cue(16),cue(18),cue(20,'attack'),cue(20)])).map(x=>x.id),[cue(20).id,cue(18).id,cue(20,'attack').id]);
 assert.deepEqual(g.accept(snap(2,[cue(2)])),[]);assert.equal(g.accept(snap(3,[cue(3)])).length,1);
 assert.deepEqual(g.accept(snap(4,[cue(4)],'new')),[]);
});
test('troop transitions use bounded LOD samples, distance phase, and distinct attack identifiers',()=>{
 const m=new TroopMotion('idle',0,0);m.update('walk',20,.2,1);
 assert.ok(m.spec(false).from);assert.equal(m.spec(false).bins,8);assert.equal(m.spec(true).bins,24);
 const start=m.diagnostics.phase;m.update('walk',200,0,1);assert.equal(m.diagnostics.phase,start);assert.equal(m.spec(false).from,undefined);
 m.update('attack',220,0,1,'a');m.update('attack',320,0,1);assert.ok(m.diagnostics.phase>.4);
 m.update('attack',340,0,1,'a');assert.ok(m.diagnostics.phase>.4);
 m.update('attack',350,0,1,'b');assert.equal(m.diagnostics.phase,0);assert.ok(m.spec(false).from);
 const o=new OfficerMotion('glaive');o.update('attack',0,0,1,'a');o.update('attack',100,0,1);assert.ok(o.diagnostics.phase>.4);
 o.update('attack',120,0,1,'b');assert.equal(o.diagnostics.phase,0);
 for(const style of ['sabre','sabre-shield','spear-shield'] as const){
  const a=sampleOfficerPose('walk',.25,style),b=sampleOfficerPose('attack',.35,style),p=blendOfficerPose(a,b,.5);
  assert.ok(Math.abs(dist(p.joints.nearShoulder,p.joints.nearElbow)-OFFICER_RIG_DIMENSIONS.upper)<1e-6);
  assert.ok(Math.max(...p.gripError)<1e-4);
 }
});
