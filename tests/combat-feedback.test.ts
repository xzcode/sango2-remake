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

import {TransitionPalette,transitionDistance} from '../src/render/transitionPalette.ts';
import type {TroopPoseSpec} from '../src/render/troopMotion.ts';
import {FxClock} from '../src/render/fxClock.ts';
import {gradeRigPixels} from '../src/render/rigLighting.ts';
test('synchronous full formation transitions coalesce compatible poses rather than discarding blends',()=>{
 const palette=new TransitionPalette();palette.begin(false);
 const ids=['sabre-1','sabre-2','spear-2'] as const;
 for(const id of ids)for(let n=0;n<100;n++){
  const spec:TroopPoseSpec={clip:'run',bin:n%8,bins:8,from:{clip:'idle',bin:Math.floor(n/8)%4,bins:4,mix:n%2,levels:2}};
  const chosen=palette.choose(id,spec,id==='spear-2'?1:-1);
  assert.ok(chosen.from);assert.equal(chosen.clip,spec.clip);assert.equal(chosen.from.clip,spec.from!.clip);assert.ok(Number.isFinite(transitionDistance(spec,chosen)));
 }
 assert.equal(palette.diagnostics.actors,300);assert.equal(palette.diagnostics.batches,12);assert.ok(palette.diagnostics.coalesced>200);
 // Mandatory new clip pair cannot fall through to a bare pose under pressure.
 const last:TroopPoseSpec={clip:'down',bin:0,bins:8,from:{clip:'hit',bin:1,bins:4,mix:0,levels:2}};
 assert.deepEqual(palette.choose('sabre-1',last,-1),last);assert.equal(palette.diagnostics.budgetOverflow,1);
});
test('feedback visual clock waits for actual draws and survives slow software-rendered frames',()=>{
 const clock=new FxClock();clock.reset(0);
 assert.equal(clock.advance(1000,240).progress,0);assert.equal(clock.advance(1800,240).done,false);
 clock.draw(1900);assert.equal(clock.advance(2000,240).progress,1/6);
 for(let i=1;i<=5;i++){clock.draw(2000+i*500);const r=clock.advance(2000+i*500+10,240);assert.equal(r.done,i===5);}
 clock.reset(6000);assert.ok(clock.advance(8600,240).timedOut);
});
test('atlas grading preserves transparent pixels, alpha and bounded exposure',()=>{
 const pixels=new Uint8ClampedArray([14,22,30,0,30,40,50,255,70,80,90,255,170,180,190,255,20,40,60,128]);
 const before=pixels.slice(),g=gradeRigPixels(pixels,'sabre-1');
 assert.deepEqual([...pixels.slice(0,4)],[...before.slice(0,4)]);for(let i=3;i<pixels.length;i+=4)assert.equal(pixels[i],before[i]);
 assert.equal(g.pixels,3);assert.ok(g.after>g.before);assert.ok(g.gamma>=.68&&g.gamma<=1.3);assert.ok(pixels[4]<pixels[5]&&pixels[5]<pixels[6]);
});
test('learned synthetic skill produces actual skill-hit trace after payment and task progression',()=>{
 const f=makeOfficerBattle(30,true);assert.deepEqual(f.learned,[42]);const initial=f.snapshot();const mp=initial.hud!.sides![0].mp,hp=initial.hud!.sides![1].hp;
 const cast=f.cast();assert.equal(cast.hud!.sides![0].mp,mp-5);assert.ok(cast.effects?.some(e=>e.kind==='cast'));
 let hit:CombatVisualCue|undefined;
 for(let i=0;i<20&&!hit;i++){const s=f.step();hit=s.combatCues?.find(c=>c.kind==='skill-hit');assert.ok(f.valid);}
 assert.ok(hit);assert.equal(hit.target.kind,'general');assert.ok((hit.damage??0)>0);assert.equal(f.snapshot().hud!.sides![1].hp,hp-hit.damage!);assert.deepEqual(f.restoredSnapshot().combatCues,[]);
});

import {skillImpactMotif} from '../src/render/skillImpactArt.ts';
test('skill-hit cues retain the real skill sequence and family through a damage task',()=>{
 const f=makeOfficerBattle(30,true,true);const initial=f.snapshot();f.cast();
 let cue:CombatVisualCue|undefined;for(let i=0;i<12&&!cue;i++)cue=f.step().combatCues?.find(c=>c.kind==='skill-hit');
 assert.ok(cue);assert.equal(cue.skill?.sequence,42);assert.equal(cue.skill?.family,16);assert.equal(skillImpactMotif(cue),'lightning');assert.equal(f.snapshot().hud!.sides![1].hp,initial.hud!.sides![1].hp-cue.damage!);
});
test('playable synthetic battle commits an actual settlement once and retains the resulting resources',()=>{
 for(const count of [30,200] as const){
  const f=makeOfficerBattle(count,true,true);f.cast();f.step(6);f.order('all','withdraw');f.step(10);
  assert.equal(f.result?.reason,'withdrawal');const before=f.snapshot(),receipt=f.settle();assert.equal(f.world.battle,null);assert.equal(receipt.resolution,'road-cleared');
  assert.equal(receipt.round[0].mp,before.hud!.sides![0].mp);assert.equal(receipt.round[1].hp,before.hud!.sides![1].hp);assert.equal(f.world.settlement.receipts.length,1);assert.throws(()=>f.settle());
 }
});
