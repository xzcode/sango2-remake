import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
const out=process.env.V22_REPORT_DIR;if(!out)throw Error('V22_REPORT_DIR required');
await fs.mkdir(out,{recursive:true});
const probe=createServer();await new Promise(ok=>probe.listen(0,'127.0.0.1',ok));const port=probe.address().port;await new Promise(ok=>probe.close(ok));
const url='http://127.0.0.1:'+port,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:'inherit'});
let browser;const report={scope:'Synthetic 200/200 archer production candidate; same-force and mixed force; real arrow cues; software WebGL',cases:[],errors:[],warnings:[]};
try{
 let ready=false;for(let i=0;i<80;i++){try{if((await fetch(url)).ok){ready=true;break}}catch{}await delay(250)}assert.ok(ready);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
 const page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(60000);
 page.on('pageerror',e=>report.errors.push(e.message));page.on('console',m=>{if(m.type()==='warning'&&/rig.*fallback|rig unavailable/i.test(m.text()))report.warnings.push(m.text())});
 const state=()=>page.evaluate(()=>{const {renderer:r,snapshot,world}=window.sample,c=document.querySelector('#game-canvas'),p=k=>JSON.parse(c.dataset[k]||'{}');
  const meshes=r.scene.meshes.filter(m=>m.isEnabled()&&/^(spear|troop)-rig-slot:/.test(m.name));
  const byId=new Map(snapshot.entities.map(e=>[e.id,e]));
  const batches=meshes.map(m=>({name:m.name,material:m.material.name,texture:m.material.diffuseTexture?.name,ids:m.metadata?.spearRigEntityIds??[],count:m.thinInstanceCount}));
  const sideCounts=[0,0],classes={};for(const b of batches)for(const id of b.ids){const e=byId.get(id);if(!e)throw Error('unknown instance');sideCounts[e.side]++;const key=e.side+':'+e.forceMask+':'+e.troopClass;classes[key]=(classes[key]??0)+1;}
  return {tick:world.battle.tick,forces:world.battle.sides.map(s=>s.force),entities:snapshot.entities.length,spear:p('spearRigStats'),troop:p('troopRigStats'),sprite:p('spriteBatchStats'),officer:p('officerRigStats'),shadows:p('contactShadowStats'),fx:p('combatFxStats'),sideCounts,classes,instances:batches.reduce((n,b)=>n+b.count,0),uniqueIds:new Set(batches.flatMap(b=>b.ids)).size,batches};
 });
 for(const [friendly,enemy] of [[8,8],[2,8]]){
  await page.goto(url+'/tests/playable-battle-v20.html?battleQuality=balanced&sampleFriendly='+friendly+'&sampleEnemy='+enemy,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>window.sample?.ready&&document.querySelector('#game-canvas').dataset.ready==='true');
  await page.selectOption('#count','200');
  const expectedSpear=100*(Number(friendly===2)+Number(enemy===2));
  await page.waitForFunction(expected=>{const c=document.querySelector('#game-canvas'),p=k=>JSON.parse(c.dataset[k]||'{}');return window.sample.snapshot.entities.length===402&&p('officerRigStats').actors===2&&p('spearRigStats').actors===expected&&p('troopRigStats').actors===400-expected&&p('contactShadowStats').actors===402;},expectedSpear);
  const s=await state();assert.deepEqual(s.forces,[friendly,enemy]);assert.equal(s.instances,400);assert.equal(s.uniqueIds,400);assert.deepEqual(s.sideCounts,[200,200]);assert.equal(s.sprite.actors,0);
  for(const [side,force] of [[0,friendly],[1,enemy]])for(const tier of [1,2])assert.equal(s.classes[side+':'+force+':'+tier],100);
  if(enemy===2){assert.equal(s.spear.atlasCount,2);assert.ok(s.spear.teamChanged>0);assert.ok(s.troop.teamPalettes.find(x=>x.id==='spear-2').changed>0);}
  for(const id of ['bow-1','bow-2'])assert.ok(s.troop.teamPalettes.find(x=>x.id===id).changed>0);
  assert.ok(s.batches.every(b=>b.ids.length===b.count));
  report.cases.push({case:'forces-'+friendly+'-'+enemy,...s});await page.screenshot({path:path.join(out,'forces-'+friendly+'-'+enemy+'.jpg'),type:'jpeg',quality:92});
  // Same-force confrontations must use distinct faction atlases at the same time.
  if(friendly===enemy){assert.ok(s.batches.some(b=>b.texture.includes('-side-')));assert.ok(s.batches.some(b=>!b.texture.includes('-side-')));}
  if(friendly===8){
   const bar=page.locator('.battle-quickbar');await bar.locator('.battle-command-target').selectOption('all-soldiers');await bar.locator('[data-command=charge]').click();
   await bar.locator('[data-command=run]').click();
   await page.waitForFunction(()=>window.sample.snapshot.entities.some(e=>e.kind==='soldier'&&e.forceMask===8&&e.action==='attack'),undefined,{timeout:60000});
   await page.waitForFunction(()=>window.sample.renderer.scene.meshes.some(m=>m.isEnabled()&&m.name.startsWith('troop-rig-slot:bow-')&&m.name.includes(':attack:')),undefined,{timeout:30000});
   const attack=await state();assert.ok(attack.batches.some(b=>b.name.startsWith('troop-rig-slot:bow-')&&b.name.includes(':attack:')));
   await page.waitForFunction(()=>{const f=JSON.parse(document.querySelector('#game-canvas').dataset.combatFxStats||'{}');return f.presented?.arrow>0},undefined,{timeout:60000});
   const arrows=await state();assert.ok(arrows.fx.kinds.arrow>0&&arrows.fx.presented.arrow>0);assert.ok(arrows.fx.pool<=40);
   report.cases.push({case:'actual-arrow-feedback',...arrows});
   report.cases.push({case:'domain-bow-attack',...attack});await page.screenshot({path:path.join(out,'bow-attack.jpg'),type:'jpeg',quality:92});
   if(await bar.locator('[data-command=run]').isEnabled()&&(await bar.locator('[data-command=run]').innerText()).includes('暂停'))await bar.locator('[data-command=run]').click();
  }
 }
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.warnings,[]);report.pass=true;
 await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log('V22 BOW BATTLE PASS',JSON.stringify(report.cases.map(c=>({case:c.case,instances:c.instances,sideCounts:c.sideCounts,classes:c.classes,teamPalettes:c.troop.teamPalettes,spearChanged:c.spear.teamChanged,arrows:c.fx?.presented?.arrow}))));
}finally{await browser?.close();server.kill();}
