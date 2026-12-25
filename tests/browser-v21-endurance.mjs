import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';

const out=process.env.V21_REPORT_DIR;if(!out)throw Error('V21_REPORT_DIR required');
await fs.mkdir(out,{recursive:true});
const probe=createServer();await new Promise(ok=>probe.listen(0,'127.0.0.1',ok));const port=probe.address().port;await new Promise(ok=>probe.close(ok));
const url='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:'inherit'});
let browser;
const report={scope:'synthetic 200 versus 200 fixture, actual production battle panel, mobile viewport in software WebGL; CPU timing and object counts, not hardware GPU memory or FPS benchmarks',cases:[],errors:[],warnings:[]};
try{
 let ready=false;for(let i=0;i<80;i++){try{if((await fetch(url)).ok){ready=true;break}}catch{}await delay(250)}assert.ok(ready);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
 const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true,deviceScaleFactor:1});page.setDefaultTimeout(60000);
 page.on('pageerror',e=>report.errors.push(e.message));page.on('console',m=>{if(m.type()==='warning'&&/rig.*fallback|rig unavailable|merge failed/i.test(m.text()))report.warnings.push(m.text())});
 const state=()=>page.evaluate(()=>{const {world,snapshot}=window.sample,c=document.querySelector('#game-canvas'),p=k=>JSON.parse(c.dataset[k]||'null'),b=world.battle;return {tick:b?.tick??null,entities:snapshot?.entities.length,mp:b?.sides[b.playerSide].mp,casts:b?.skills.casts.length,orders:b?.sides[b.playerSide].orders,result:b?.result??null,spear:p('spearRigStats'),troop:p('troopRigStats'),officer:p('officerRigStats'),perf:p('battlePerf'),quality:p('battleQuality')}});
 const wait=async n=>page.waitForFunction(n=>{const c=document.querySelector('#game-canvas'),p=k=>JSON.parse(c.dataset[k]||'{}');return window.sample?.ready&&c.dataset.ready==='true'&&window.sample.snapshot.entities.length===n*2+2&&p('officerRigStats').actors===2&&p('spearRigStats').actors===Math.min(100,n)&&p('troopRigStats').actors===(n===30?30:300)},n);
 await page.goto(url+'/tests/playable-battle-v20.html?battleQuality=balanced&battlePerf=1',{waitUntil:'networkidle'});await wait(30);
 await page.selectOption('#count','200');await wait(200);
 const bar=page.locator('.battle-quickbar'),cmd=n=>bar.locator('[data-command="'+n+'"]');
 const group=bar.locator('.battle-command-target');
 await group.selectOption('0');assert.equal(await page.locator('#battle-group').inputValue(),'0');
 await cmd('advance').tap();assert.equal((await state()).orders[0],'advance');
 await group.selectOption('all-soldiers');await cmd('charge').tap();assert.ok((await state()).orders.slice(1).every(v=>v==='charge'));
 // Skill selection and cast work without expanding the original command drawer.
 const before=await state();await cmd('skills').tap();assert.equal(await cmd('details').getAttribute('aria-expanded'),'false');
 const skill=page.locator('[data-quick-select="magic-choice"]');await skill.selectOption('42');assert.equal(await page.locator('#magic-choice').inputValue(),'42');
 await page.locator('[data-quick-action="magic-cast"]').tap();const cast=await state();assert.equal(cast.casts,before.casts+1);assert.ok(cast.mp<before.mp);
 const bounds=await page.evaluate(()=>{const box=e=>{const b=e.getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height,bottom:b.bottom}};return {hud:box(document.querySelector('#hud')),sheet:box(document.querySelector('#battle-quick-skills')),bar:box(document.querySelector('.battle-quickbar')),canvas:box(document.querySelector('#game-canvas'))}});
 assert.ok(bounds.sheet.y>=bounds.hud.bottom-2);assert.ok(bounds.sheet.bottom<=bounds.bar.y+2);
 await page.screenshot({path:path.join(out,'skill-quick-mobile.jpg'),type:'jpeg',quality:92});
 report.cases.push({case:'compact-commands',group:'all-soldiers',beforeMp:before.mp,afterMp:cast.mp,casts:cast.casts,bounds});
 await cmd('details').tap();assert.equal(await cmd('skills').getAttribute('aria-expanded'),'false');
 const drawer=await page.evaluate(()=>{const h=document.querySelector('#hud').getBoundingClientRect(),d=document.querySelector('.control-column').getBoundingClientRect(),b=document.querySelector('.battle-quickbar').getBoundingClientRect();return {top:d.top,bottom:d.bottom,width:d.width,hudBottom:h.bottom,barTop:b.top,viewport:innerWidth}});
 assert.ok(drawer.top>=drawer.hudBottom-2);assert.ok(drawer.bottom<=drawer.barTop+2);assert.ok(drawer.width<=drawer.viewport*.43);
 await page.screenshot({path:path.join(out,'details-mobile.jpg'),type:'jpeg',quality:92});
 // Use the highest supported speed, through the actual battle panel.
 const speeds=await page.locator('#battle-speed option').evaluateAll(os=>os.map(o=>Number(o.value)));await page.selectOption('#battle-speed',String(Math.max(...speeds)));
 await cmd('details').tap();await cmd('run').tap();
 const samples=[];
 const began=Date.now();
 while(Date.now()-began<100000){
  await delay(750);const s=await state();samples.push(s);
  if(s.result||s.tick>=240)break;
 }
 const end=await state();if(!end.result&&await cmd('run').isEnabled())await cmd('run').tap();
 assert.ok(end.tick>=120||end.result,'battle failed to advance');
 assert.ok(samples.some(s=>s.perf?.total>=10),'no frame samples');
 assert.ok(samples.every(s=>!s.spear||s.spear.cachedSlots<=Math.max(128,s.spear.slots)));
 assert.ok(samples.every(s=>!s.troop||s.troop.cachedSlots<=Math.max(160,s.troop.activeSlots??s.troop.slots??0)),'troop cache ceiling exceeded');
 assert.ok(samples.every(s=>!s.perf||s.perf.samples<=120));
 report.cases.push({case:'endurance',endTick:end.tick,result:end.result,elapsedMs:Date.now()-began,peakSpearSlots:Math.max(...samples.map(s=>s.spear?.peakSlots??0)),peakTroopSlots:Math.max(...samples.map(s=>s.troop?.peakSlots??0)),spearEvictions:end.spear?.evictions,troopEvictions:end.troop?.evictions,samples});
 await page.screenshot({path:path.join(out,'endurance-mobile.jpg'),type:'jpeg',quality:92});
 // Reset real renderer scene and make sure old caches do not accumulate.
 await page.locator('#restart').tap();await wait(200);
 const reset=await state();assert.equal(reset.tick,0);assert.equal(reset.casts,0);assert.ok(reset.spear.cachedSlots<=128);assert.ok(reset.troop.cachedSlots<=160);
 report.cases.push({case:'restart',...reset});
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.warnings,[]);
 report.pass=true;await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));
 console.log('V21.3 PASS',JSON.stringify(report.cases.map(c=>({case:c.case,endTick:c.endTick,peakSpearSlots:c.peakSpearSlots,peakTroopSlots:c.peakTroopSlots,spearEvictions:c.spearEvictions,troopEvictions:c.troopEvictions,frames:c.samples?.at(-1)?.perf?.total,result:c.result,mp:c.afterMp}))));
}finally{await browser?.close();server.kill();}
