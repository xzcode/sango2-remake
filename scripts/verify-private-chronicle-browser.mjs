import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright';
import {loadSource,REQUIRED_INI} from '../src/data/source.ts';
import {scenarios,startCampaign,encodeCampaign,decodeCampaign} from '../src/domain/campaign.ts';
import {reconcileChronicle} from '../src/domain/chronicle.ts';
import {repairCivicRoles} from '../src/domain/civic.ts';
const root=process.argv[2];if(!root)throw Error('provide authorized configuration directory');
const bundle=await loadSource(REQUIRED_INI.map(name=>({name,async bytes(){const b=await fs.readFile(path.join(root,name));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}})));
const list=scenarios(bundle),s=list[0],king=s.kings.find(k=>k.selectable);
const terminal=(victory)=>{
 let w=startCampaign(bundle,s,king.id,'m7-browser-'+(victory?'win':'loss'));
 const ordinary=w.chronicle.factions.filter(f=>f.status==='active'&&f.kingId!==w.playerKingId),excluded=new Set(victory?ordinary.map(f=>f.kingId):[w.playerKingId]);
 // A valid controlled final state, retaining the authentic source IDs.
 for(const g of w.generals)if(g.kingId!==null&&excluded.has(g.kingId)){g.kingId=null;g.status='野'}
 for(const c of w.cities)if(c.ownerId!==null&&excluded.has(c.ownerId))c.ownerId=null;
 w.revision++;w=repairCivicRoles(reconcileChronicle(w,s));
 assert.equal(w.chronicle.ending.result,victory?'victory':'defeat');return w;
};
const win=terminal(true),lose=terminal(false),winRaw=encodeCampaign(win,bundle,s),loseRaw=encodeCampaign(lose,bundle,s);
const probe=createServer();await new Promise((ok,fail)=>{probe.once('error',fail);probe.listen(0,'127.0.0.1',ok)});
const port=String(probe.address().port);await new Promise(ok=>probe.close(ok));
const url='http://127.0.0.1:'+port+'/';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',port,'--strictPort'],{stdio:'inherit'});
let browser;
try{
 let ready=false;for(let i=0;i<60;i++){if(server.exitCode!==null)throw Error('preview exited');try{if((await fetch(url)).ok){ready=true;break}}catch{}await delay(250)}assert.ok(ready&&server.exitCode===null);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1440,height:1000},acceptDownloads:true});page.setDefaultTimeout(30000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url+'?entry=workspace',{waitUntil:'networkidle'});
 const tab=async(name)=>{const b=page.locator('[data-workspace-tab="'+name+'"]');if(await b.isVisible()&&await b.isEnabled()&&await b.getAttribute('aria-pressed')!=='true')await b.click()};
 const menu=()=>tab('menu');
 await page.locator('#source-folder').setInputFiles(root);
 await page.waitForFunction(()=>document.querySelector('#campaign-new')?.disabled===false);
 await menu();await page.locator('#campaign-new').click();
 await page.waitForFunction(()=>!document.querySelector('.chronicle-panel')?.hidden);
 assert.ok((await page.locator('#faction-list .faction-row').count())>=6);
 const webgl=await page.evaluate(()=>{const c=document.createElement('canvas');return !!(c.getContext('webgl2')||c.getContext('webgl'))});
 if(webgl)await page.waitForFunction(()=>document.querySelector('#game-canvas')?.dataset.ready==='true');else if(process.env.SANGO2_ALLOW_NO_WEBGL!=='1')throw Error('WebGL unavailable');
 const saved=key=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
 await menu();await page.locator('#campaign-save').click();assert.match(await page.locator('#status').innerText(),/已保存/);
 const initial=await saved('sango2-remake.campaign.v11');assert.equal(initial.version,11);
 await menu();await page.locator('#campaign-slot').selectOption('2');await tab('orders');await page.locator('#strategy-step').click();await menu();await page.locator('#campaign-save').click();
 const second=await saved('sango2-remake.campaign.v11.slot2');assert.equal(second.world.strategy.tick,initial.world.strategy.tick+1);
 assert.deepEqual(await saved('sango2-remake.campaign.v11'),initial);
 await menu();await page.locator('#campaign-slot').selectOption('1');await menu();await page.locator('#campaign-load').click();await menu();await page.locator('#campaign-save').click();assert.deepEqual(await saved('sango2-remake.campaign.v11'),initial);
 const downloadPromise=page.waitForEvent('download');await menu();await page.locator('#campaign-export').click();const download=await downloadPromise;
 const downloadPath=await download.path();assert.ok(downloadPath);const exported=await fs.readFile(downloadPath,'utf8');assert.deepEqual(decodeCampaign(exported,bundle,list),initial.world);
 const upload=async raw=>{await menu();return page.locator('#campaign-import').setInputFiles({name:'campaign.json',mimeType:'application/json',buffer:Buffer.from(raw)})};
 await upload(winRaw);await page.waitForFunction(()=>document.querySelector('#ending-title')?.textContent?.includes('战役胜利'));
 assert.equal(await page.locator('.strategy-panel').isHidden(),true);assert.equal(await page.locator('.civic-panel').isHidden(),true);
 await menu();await page.locator('#campaign-slot').selectOption('3');await menu();await page.locator('#campaign-save').click();assert.deepEqual((await saved('sango2-remake.campaign.v11.slot3')).world,win);
 await upload(loseRaw);await page.waitForFunction(()=>document.querySelector('#ending-title')?.textContent?.includes('战役失败'));
 await upload('{"format":"sango2-remake-campaign","version":11,"world":{"bad":true}}');await page.waitForFunction(()=>document.querySelector('#status')?.textContent?.includes('导入失败'));
 await tab('chronicle');assert.match(await page.locator('#ending-title').innerText(),/战役失败/);
 await menu();await page.locator('#campaign-load').click();await page.waitForFunction(()=>document.querySelector('#ending-title')?.textContent?.includes('战役胜利'));
 if(webgl)for(const mode of ['classic-2d','hybrid-2.5d','full-3d']){await page.locator('#render-mode').selectOption(mode);await page.waitForFunction(mode=>{const c=document.querySelector('#game-canvas');return c?.dataset.ready==='true'&&c.dataset.scene==='strategy'&&c.dataset.mode===mode},mode)}
 assert.deepEqual(await saved('sango2-remake.campaign.v11'),initial);assert.deepEqual(await saved('sango2-remake.campaign.v11.slot2'),second);
 await menu();await page.locator('#campaign-new').click();await page.waitForFunction(()=>document.querySelector('#campaign-ending')?.hidden===true&&!document.querySelector('.strategy-panel')?.hidden);
 assert.deepEqual(errors,[]);console.log('M7 browser PASS: source import, three independent slots, JSON export/import, win/lose ending, invalid import rollback, terminal freeze, reload and new game; '+(webgl?'three modes':'DOM ONLY'));
}finally{await browser?.close();server.kill()}
