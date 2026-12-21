import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import {loadSource,REQUIRED_INI} from '../src/data/source.ts';
import {scenarios} from '../src/domain/campaign.ts';
import {characterCatalog} from '../src/presentation/characterProduction.ts';
import {crc32} from '../src/presentation/artPackZip.ts';
const root=process.argv[2];if(!root)throw Error('provide authorized configuration folder');
const bundle=await loadSource(REQUIRED_INI.map(name=>({name,async bytes(){const b=await fs.readFile(path.join(root,name));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}})));
const list=scenarios(bundle),catalog=characterCatalog(list),eligible=catalog.characters.filter(r=>!r.locked&&!r.conflict);
assert.equal(catalog.characters.length,400);assert.equal(eligible.length,397);assert.equal(catalog.unnumbered,5);assert.equal(catalog.conflicts,0);
const target=eligible.find(c=>list[0].generals.some(g=>g.sequence===c.sequence&&g.status==='登')),rejected=eligible.find(c=>c.sequence!==target.sequence),invalid=eligible.find(c=>![target.sequence,rejected.sequence].includes(c.sequence));
assert.ok(target&&rejected&&invalid);
const probe=createServer();await new Promise((ok,fail)=>{probe.once('error',fail);probe.listen(0,'127.0.0.1',ok)});
const port=String(probe.address().port);await new Promise(ok=>probe.close(ok));
const url='http://127.0.0.1:'+port+'/';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',port,'--strictPort'],{stdio:'inherit'});
let browser;
try{
 let ready=false;for(let i=0;i<80;i++){if(server.exitCode!==null)throw Error('preview exited');try{if((await fetch(url)).ok){ready=true;break}}catch{}await delay(250)}assert.ok(ready);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1440,height:1000},acceptDownloads:true});page.setDefaultTimeout(30000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url+'?entry=workspace',{waitUntil:'networkidle'});await page.waitForFunction(()=>document.querySelector('#game-canvas')?.dataset.ready==='true');
 await page.locator('#source-folder').setInputFiles(root);await page.waitForFunction(()=>!document.querySelector('#campaign-new')?.disabled);
 await page.locator('#campaign-new').click();await page.waitForFunction(()=>document.querySelector('.source-panel')?.dataset.tab==='orders');
 await page.locator('#quick-save').click();assert.match(await page.locator('#status').innerText(),/已保存/);
 const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('sango2-remake.campaign.v11')));
 const initial=await saved();
 // Synthetic test pixels only. Not shipped artwork.
 const img=async(w,h,opaque=false)=>Buffer.from(await page.evaluate(({w,h,opaque})=>{
  const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');
  if(opaque){x.fillStyle='#20302a';x.fillRect(0,0,w,h)}
  const g=x.createLinearGradient(0,0,w,h);g.addColorStop(0,'#df9e56');g.addColorStop(1,'#376fb9');x.fillStyle=g;x.fillRect(w*.15,h*.08,w*.7,h*.84);x.fillStyle='#dfda9b';x.fillRect(w*.37,h*.16,w*.26,h*.12);return c.toDataURL('image/png').split(',')[1];
 },{w,h,opaque}),'base64');
 const portrait=await img(512,512,true),illustration=await img(640,960),bad=await img(512,512,true);
 await page.locator('#quick-settings').click();
 await page.waitForFunction(()=>!document.querySelector('#art-pack-files')?.disabled);
 const existing={format:'sango2-art-pack',version:1,name:'Existing test pack',assets:[{key:'map.city',file:'map.png'},{key:'effect.1',file:'map.png'}]};
 await page.locator('#art-pack-files').setInputFiles([{name:'sango2-art-pack.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(existing))},{name:'map.png',mimeType:'image/png',buffer:portrait}]);
 await page.waitForFunction(()=>document.querySelector('#art-pack-status')?.textContent.includes('2 个素材键'));
 await page.locator('#character-workshop > summary').click();
 await page.waitForFunction(()=>document.querySelector('#character-counts')?.textContent.includes('397 / 400'));
 const getDownload=async(button)=>{const p=page.waitForEvent('download');await page.locator(button).click();const d=await p,fp=await d.path();assert.ok(fp);return fs.readFile(fp)};
 const tasks=JSON.parse((await getDownload('#character-export-tasks')).toString());
 assert.equal(tasks.tasks.length,397);assert.equal(tasks.sourceFingerprint,bundle.fingerprint);assert.ok(tasks.tasks.some(t=>t.key==='portrait.'+target.sequence));
 await page.locator('#character-files').setInputFiles([
  {name:'portrait.'+target.sequence+'.png',mimeType:'image/png',buffer:portrait},
  {name:'illustration.'+target.sequence+'.png',mimeType:'image/png',buffer:illustration},
  {name:'portrait.'+rejected.sequence+'.png',mimeType:'image/png',buffer:portrait},
  {name:'illustration.'+invalid.sequence+'.png',mimeType:'image/png',buffer:bad},
  {name:'portrait.DOES_NOT_EXIST.png',mimeType:'image/png',buffer:portrait}
 ]);
 await page.waitForFunction(()=>document.querySelector('#character-status')?.textContent.includes('技术校验通过 3，拒绝 2'));
 const select=async(kind,record)=>{
  await page.locator('#character-kind').selectOption(kind);await page.locator('#character-search').fill(record.name);
  await page.locator('[data-sequence="'+record.sequence+'"]').click();
 };
 await select('portrait',target);
 assert.equal(await page.locator('#character-approve').isDisabled(),true);
 await page.waitForFunction(()=>{const c=document.querySelector('#character-preview');return c?.getContext('2d').getImageData(128,128,1,1).data[3]>0});
 await page.locator('#character-review').check();await page.locator('#character-approve').click();
 await select('illustration',target);await page.locator('#character-review').check();await page.locator('#character-approve').click();
 await select('portrait',rejected);await page.locator('#character-note').fill('人工测试：武器结构需重做');await page.locator('#character-reject').click();
 await page.locator('#character-filter').selectOption('rejected');await page.locator('#character-search').fill('');
 const retry=JSON.parse((await getDownload('#character-export-tasks')).toString());
 assert.equal(retry.tasks.length,1);assert.equal(retry.tasks[0].sequence,rejected.sequence);assert.match(retry.tasks[0].reviewNote,/武器结构/);
 await page.locator('#character-apply').click();await page.waitForFunction(()=>document.querySelector('#character-status')?.textContent.includes('已合并 2 张素材'));
 assert.match(await page.locator('#art-pack-status').innerText(),/4 个素材键/);
 const review=JSON.parse((await getDownload('#character-export-review')).toString());assert.equal(review.reviews.filter(r=>r.state==='applied').length,2);assert.equal(review.reviews.filter(r=>r.state==='rejected').length,1);
 // Verify the actual ZIP entries, manifest keys and CRC, including preexisting shared map/effect file.
 const zip=await getDownload('#character-export-pack'),end=zip.length-22;assert.equal(zip.readUInt32LE(end),0x06054b50);
 let off=zip.readUInt32LE(end+16);const records=new Map();
 for(let i=0;i<zip.readUInt16LE(end+10);i++){
  assert.equal(zip.readUInt32LE(off),0x02014b50);const len=zip.readUInt16LE(off+28),name=zip.subarray(off+46,off+46+len).toString(),local=zip.readUInt32LE(off+42),size=zip.readUInt32LE(off+24),start=local+30+zip.readUInt16LE(local+26);const bytes=zip.subarray(start,start+size);assert.equal(crc32(bytes),zip.readUInt32LE(off+16));records.set(name,bytes);off+=46+len;
 }
 assert.equal(off,end);const packed=JSON.parse(records.get('sango2-art-pack.json').toString());
 assert.deepEqual(packed.assets.map(a=>a.key).sort(),['effect.1','illustration.'+target.sequence,'map.city','portrait.'+target.sequence].sort());
 assert.ok(records.has('map.png'));
 await page.locator('#art-pack-install').click();await page.waitForFunction(()=>document.querySelector('#art-pack-badge')?.textContent==='已安装');
 await page.locator('#settings-close').click();
 await page.locator('[data-workspace-tab=roster]').click();
 await page.locator('#campaign-search').fill(target.name);
 await page.locator('.roster-entry').filter({hasText:target.name+' ·'}).first().click();
 assert.equal(await page.locator('.officer-illustration').count(),1);await page.locator('.officer-illustration summary').click();assert.ok(await page.locator('.officer-illustration canvas').isVisible());
 assert.match(await page.locator('#general-details').innerText(),/本地美术包头像/);
 await page.locator('#quick-save').click();assert.deepEqual(await saved(),initial);
 await page.reload({waitUntil:'networkidle'});await page.waitForFunction(()=>document.querySelector('#art-pack-badge')?.textContent==='已安装');
 await page.locator('#source-folder').setInputFiles(root);await page.waitForFunction(()=>!document.querySelector('#campaign-new')?.disabled);
 await page.locator('#quick-settings').click();await page.locator('#character-workshop > summary').click();
 await page.waitForFunction(()=>document.querySelector('#character-counts')?.textContent.includes('头像 1/397 · 立绘 1/397'));
 assert.deepEqual(await saved(),initial);assert.deepEqual(errors,[]);
 console.log(JSON.stringify({catalog:400,eligible:397,tasks:397,validCandidates:3,rejectedFiles:2,approvedApplied:2,manualRetry:1,otherKeysPreserved:2,zipEntries:records.size,portraitAndIllustration:true,installedReload:true,v11Unchanged:true,scope:'original synthetic pixel fixtures with actual authorized source identities'}));
}finally{await browser?.close();server.kill()}
