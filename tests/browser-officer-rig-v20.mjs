import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
const root=process.env.OFFICER_PACK_DIR,out=process.env.OFFICER_REPORT_DIR;
if(!root||!out)throw Error('OFFICER_PACK_DIR and OFFICER_REPORT_DIR are private diagnostic directories');
await fs.mkdir(out,{recursive:true});
const manifest=JSON.parse(await fs.readFile(path.join(root,'rig.json'),'utf8'));
const files=await Promise.all(manifest.attachments.map(async a=>({path:a.file,bytes:(await fs.readFile(path.join(root,a.file))).toString('base64')})));
const probe=createServer();await new Promise(ok=>probe.listen(0,'127.0.0.1',ok));const port=probe.address().port;await new Promise(ok=>probe.close(ok));
const url='http://127.0.0.1:'+port,server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:'inherit'});
let browser;const report={status:'ENGINEERING_CANDIDATE',scope:'Actual continuous geometry preview, not formal action visual approval or historical battle',samples:[],errors:[]};
try{
 let ready=false;for(let i=0;i<80;i++){try{if((await fetch(url)).ok){ready=true;break}}catch{}await delay(250)}assert.ok(ready);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
 const page=await browser.newPage({viewport:{width:1360,height:900}});page.on('pageerror',e=>report.errors.push(e.message));page.setDefaultTimeout(60000);
 await page.goto(url+'/tests/officer-rig-v20.html',{waitUntil:'networkidle'});await page.waitForFunction(()=>!!window.preview);
 await page.evaluate(async({manifest,files})=>window.preview.load(manifest,files),{manifest,files});await page.waitForFunction(()=>window.preview.state().ready);
 for(const clip of ['idle','walk','run','attack','hit','down']){
  const sums=[];
  for(const phase of [0,.25,.5,.75,1]){
   await page.evaluate(({clip,phase})=>window.preview.setPose(clip,phase),{clip,phase});await delay(100);
   const s=await page.evaluate(()=>window.preview.state());assert.equal(s.geometry.parts,manifest.attachments.length);assert.equal(s.meshes,1);assert.ok(Number.isFinite(s.geometry.positionSum));if(clip==='down'&&phase===1)assert.ok(s.geometry.contactBottom<=1000.1&&s.pose.released);sums.push(s.geometry.positionSum);report.samples.push({clip,phase,geometry:s.geometry,gripError:s.pose.gripError,footError:s.pose.footError});
   if(phase===0||phase===.25||phase===.5||phase===.75||clip==='down'&&phase===1)await page.screenshot({path:path.join(out,clip+'-'+phase+'.jpg'),type:'jpeg',quality:93});
  }
  assert.ok(Math.max(...sums)-Math.min(...sums)>1e-4,'continuous geometry '+clip);
 }
 await page.evaluate(()=>window.preview.setPose('walk',0,1));const startState=await page.evaluate(()=>window.preview.state());
 await page.click('#play');await delay(430);const runningState=await page.evaluate(()=>window.preview.state());assert.ok(runningState.phase>0.02&&runningState.geometry.positionSum!==startState.geometry.positionSum);await page.click('#play');
 report.continuousPlayback={clip:'walk',phase:runningState.phase,changedGeometry:true};
 await page.evaluate(()=>{window.preview.setPose('idle',0,-1);window.preview.setMarkers(true)});await delay(150);await page.screenshot({path:path.join(out,'idle-mirror-bones.jpg'),type:'jpeg',quality:93});
 assert.deepEqual(report.errors,[]);report.pass=true;await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log('OFFICER DIAGNOSTIC PASS',JSON.stringify({parts:manifest.attachments.length,samples:report.samples.length,maximumGripError:Math.max(...report.samples.flatMap(s=>s.gripError)),maximumFootError:Math.max(...report.samples.flatMap(s=>s.footError)),geometry:report.samples[0].geometry}));
}finally{await browser?.close();server.kill();}
