import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
const out=process.env.OFFICER_REPORT_DIR;if(!out)throw Error('OFFICER_REPORT_DIR required');await fs.mkdir(out,{recursive:true});
const probe=createServer();await new Promise(ok=>probe.listen(0,'127.0.0.1',ok));const port=probe.address().port;await new Promise(ok=>probe.close(ok));
const url='http://127.0.0.1:'+port,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:'inherit'});
let browser;const report={scope:'Actual production battle panel on isolated synthetic fixture; no historical campaign, private assets, software WebGL',cases:[],errors:[]};
try{
 let ready=false;for(let i=0;i<80;i++){try{if((await fetch(url)).ok){ready=true;break}}catch{}await delay(250)}assert.ok(ready);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
 const page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(60000);page.on('pageerror',e=>report.errors.push(e.message));
 const state=()=>page.evaluate(()=>{const {world,snapshot,receipt,renderer:r}=window.sample,b=world.battle,c=document.querySelector('#game-canvas'),p=k=>JSON.parse(c.dataset[k]||'null');return {tick:b?.tick,revision:world.revision,result:b?.result,orders:b?.sides[0].orders,mp:b?.sides[0].mp,hp:b?.sides[1].hp,casts:b?.skills.casts,entities:snapshot?.entities.length,receipt,receipts:world.settlement.receipts.length,troop:p('troopRigStats'),spear:p('spearRigStats'),officer:p('officerRigStats'),fx:p('combatFxStats'),shadows:p('contactShadowStats'),depthMaterials:r.scene?.materials.filter(m=>/^(spear-v15-skeletal|officer-.*-rig-material|troop-.*-normal)$/.test(m.name)).map(m=>({name:m.name,mode:m.transparencyMode,depth:!m.disableDepthWrite}))};});
 const wait=async n=>page.waitForFunction(n=>{const c=document.querySelector('#game-canvas'),p=k=>JSON.parse(c.dataset[k]||'{}');return window.sample?.ready&&c.dataset.ready==='true'&&window.sample.snapshot.entities.length===2*n+2&&p('officerRigStats').actors===2&&p('spearRigStats').actors===Math.min(100,n)&&p('troopRigStats').actors===(n===30?30:300)},n);
 await page.goto(url+'/tests/playable-battle-v20.html',{waitUntil:'networkidle'});await wait(30);
 let s=await state();assert.equal(s.tick,0);assert.ok(s.depthMaterials.length>=3&&s.depthMaterials.every(m=>m.mode===1&&m.depth));report.cases.push({case:'initial',...s});
 await page.screenshot({path:path.join(out,'sample-30.jpg'),type:'jpeg',quality:92});
 await page.selectOption('#count','200');await wait(200);s=await state();assert.equal(s.entities,402);assert.equal(s.shadows.actors,402);report.cases.push({case:'full-formation',...s});
 await page.screenshot({path:path.join(out,'sample-200.jpg'),type:'jpeg',quality:92});
 await page.selectOption('#count','30');await wait(30);
 await page.click('.battle-quickbar [data-command=charge]');s=await state();assert.ok(s.orders.slice(1).every(o=>o==='charge'));
 await page.click('.battle-quickbar [data-command=run]');await page.waitForFunction(()=>window.sample.world.battle.tick>=3);
 await page.click('.battle-quickbar [data-command=run]');s=await state();const paused=s.tick;await delay(350);assert.equal((await state()).tick,paused);report.cases.push({case:'run-pause-orders',...s});
 await page.click('.battle-quickbar [data-command=details]');assert.ok(await page.locator('#magic-cast').isVisible());assert.equal(await page.locator('#magic-choice').inputValue(),'42');
 const mp=s.mp,hp=s.hp;
 // Observe real actual render frames after user clicks the genuine skill button.
 await page.evaluate(()=>{const r=window.sample.renderer;window.skillCapture=null;const scene=r.scene;let ob;ob=scene.onAfterRenderObservable.add(()=>{const ps=r.combatFx?.particles.filter(p=>p.kind==='skill'&&p.mesh.isEnabled()&&p.clock.draws>0)??[];if(ps.length){window.skillCapture={image:document.querySelector('#game-canvas').toDataURL('image/png'),diagnostics:r.combatFx.diagnostics};scene.onAfterRenderObservable.remove(ob);}});});
 await page.click('#magic-cast');s=await state();assert.equal(s.mp,mp-5);assert.equal(s.casts[0].sequence,42);
 // Move camera to the real opposing general to inspect the skill impact.
 await page.evaluate(()=>{const {renderer:r,snapshot}=window.sample,e=snapshot.entities.find(e=>e.officer?.key==='199');r.zoom(2.7);r.camera.setTarget(new r.camera.target.constructor(e.x,1.2,e.z));});
 for(let i=0;i<8;i++){if((await state()).hp<hp)break;await page.click('#battle-step');}
 await page.waitForFunction(()=>!!window.skillCapture);const capture=await page.evaluate(()=>window.skillCapture);assert.ok(capture.diagnostics.skillMotifs.lightning>0);
 await fs.writeFile(path.join(out,'lightning-actual.png'),Buffer.from(capture.image.split(',')[1],'base64'));
 s=await state();assert.equal(s.hp,hp-25);report.cases.push({case:'skill-hit',...s,capture:capture.diagnostics});
 // Real withdrawal and settlement, not a fabricated end-state.
 await page.click('#battle-withdraw');await page.waitForFunction(()=>window.sample.world.battle.sides[0].orders.every(o=>o==='withdraw'));
 await page.selectOption('#battle-speed','12');await page.click('#battle-run');await page.waitForFunction(()=>!!window.sample.world.battle.result);
 s=await state();assert.equal(s.result.reason,'withdrawal');assert.equal(s.result.winner,1);report.cases.push({case:'actual-end',...s});
 await page.click('.battle-quickbar [data-command=settle]');await page.waitForFunction(()=>window.sample.world.battle===null&&!!window.sample.receipt);
 s=await state();assert.equal(s.receipts,1);assert.equal(s.receipt.resolution,'road-cleared');assert.equal(s.receipt.reason,'withdrawal');assert.equal(s.receipt.round[0].mp,mp-5);assert.ok(await page.locator('#receipt').isVisible());report.cases.push({case:'settled',...s});await page.screenshot({path:path.join(out,'settlement.jpg'),type:'jpeg',quality:92});
 await page.click('#replay');await wait(30);s=await state();assert.equal(s.tick,0);assert.equal(s.receipts,0);assert.equal(s.mp,80);assert.ok(!(await page.locator('#receipt').isVisible()));
 await page.setViewportSize({width:844,height:390});await delay(300);await page.screenshot({path:path.join(out,'sample-mobile.jpg'),type:'jpeg',quality:92});report.cases.push({case:'replay-mobile',...s});
 assert.deepEqual(report.errors,[]);report.pass=true;await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log('PLAYABLE PASS',JSON.stringify(report.cases.map(c=>({case:c.case,tick:c.tick,entities:c.entities,mp:c.mp,hp:c.hp,result:c.result,receipt:c.receipt?.resolution,receipts:c.receipts,fx:c.capture,depth:c.depthMaterials}))));
}finally{await browser?.close();server.kill();}
