import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright';
const [original,landscapePack,reference,out]=process.argv.slice(2);
if(!original||!landscapePack||!reference||!out)throw Error('logo PNG, existing title preview pack, locked reference PNG, private output required');
await fs.mkdir(out,{recursive:true});
const sha=b=>createHash('sha256').update(b).digest('hex');
const targets=JSON.parse(await fs.readFile('docs/art/vl1-title-reference-anchors.json','utf8'));
const refBytes=await fs.readFile(reference);assert.equal(sha(refBytes),targets.sha256);
const raw=await fs.readFile(original);
const previewPack=path.join(out,'title-logo-preview-pack');await fs.mkdir(previewPack,{recursive:true});
const probe=createServer();await new Promise((ok,fail)=>{probe.once('error',fail);probe.listen(0,'127.0.0.1',ok)});
const port=String(probe.address().port);await new Promise(ok=>probe.close(ok));
const url='http://127.0.0.1:'+port+'/';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',port,'--strictPort'],{stdio:'inherit'});
let browser;
try{
 let ready=false;for(let i=0;i<80;i++){try{if((await fetch(url)).ok){ready=true;break}}catch{}await delay(200)}assert.ok(ready);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--disable-dev-shm-usage']});
 const page=await browser.newPage({viewport:{width:1672,height:941},deviceScaleFactor:1});page.setDefaultTimeout(45000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.querySelector('#app')?.dataset.frontView==='title',null,{timeout:45000});
 const prepared=await page.evaluate(async encoded=>{
  const image=await createImageBitmap(new Blob([Uint8Array.from(atob(encoded),v=>v.charCodeAt(0))],{type:'image/png'}));
  const src=document.createElement('canvas');src.width=image.width;src.height=image.height;const cx=src.getContext('2d');cx.drawImage(image,0,0);
  function alpha(c){
   const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
   let l=c.width,t=c.height,r=-1,b=-1,visible=0,clear=0;
   for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){
    const a=d[(y*c.width+x)*4+3];if(a===0)clear++;if(a<=8)continue;visible++;l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y);
   }
   return {bounds:[l,t,r+1,b+1],visible,clear};
  }
  const orig=alpha(src);const [l,t,r,b]=orig.bounds;
  if(!orig.clear||orig.visible===0||r<=l||b<=t)throw Error('transparent wordmark required');
  const crop=[Math.max(0,l-12),Math.max(0,t-12),Math.min(src.width,r+12),Math.min(src.height,b+12)];
  const w=crop[2]-crop[0],h=crop[3]-crop[1],c=document.createElement('canvas');c.width=1600;c.height=420;
  const scale=Math.min((c.width-24)/w,(c.height-24)/h),dw=w*scale,dh=h*scale;
  c.getContext('2d').drawImage(src,crop[0],crop[1],w,h,(c.width-dw)/2,(c.height-dh)/2,dw,dh);
  const result=alpha(c);return {original:[src.width,src.height],originalAlpha:orig,crop,game:[c.width,c.height],gameAlpha:result,scale,png:c.toDataURL('image/png').split(',')[1]};
 },raw.toString('base64'));
 assert.ok(prepared.gameAlpha.clear>0);const [l,t,r,b]=prepared.gameAlpha.bounds;
 assert.ok(l>=12&&t>=12&&1600-r>=12&&420-b>=12,'logo safety margin');
 const normalized=Buffer.from(prepared.png,'base64');
 await fs.writeFile(path.join(previewPack,'title-logo.png'),normalized);
 await fs.copyFile(path.join(landscapePack,'title.webp'),path.join(previewPack,'title.webp'));
 const manifest={format:'sango2-art-pack',version:1,name:'A5 VL1 title logo v01 candidate',assets:[{key:'ui.title',file:'title.webp'},{key:'ui.title.logo',file:'title-logo.png'}]};
 await fs.writeFile(path.join(previewPack,'sango2-art-pack.json'),JSON.stringify(manifest,null,2)+'\n');
 const load=async(p,dir)=>{
  await p.locator('#vl1-menu-settings').click();await p.locator('#art-pack-folder').setInputFiles(dir);
  await p.waitForFunction(()=>document.querySelector('#art-pack-status')?.textContent?.includes('素材键'),null,{timeout:45000});
  await p.locator('#settings-close').click();
 };
 await load(page,previewPack);
 await page.waitForFunction(()=>document.querySelector('#vl1-title-screen')?.dataset.logoArt==='present',null,{timeout:45000});
 assert.equal(await page.locator('#vl1-title-screen').getAttribute('data-cast-art'),'missing');
 assert.equal(await page.locator('#vl1-title-screen').getAttribute('data-landscape-art'),'present');
 assert.ok(await page.locator('#vl1-title-logo').isVisible());
 assert.ok(await page.locator('#vl1-title-text').evaluate(n=>n.classList.contains('visually-hidden')));
 assert.equal(await page.locator('#vl1-title-text').textContent(),'三国群英传Ⅱ');
 const drawn=await page.locator('#vl1-title-logo').evaluate(c=>{
  const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let visible=0,clear=0;
  for(let i=3;i<d.length;i+=4){if(d[i]>8)visible++;if(!d[i])clear++}return {visible,clear,width:c.width,height:c.height};
 });assert.ok(drawn.visible>10000&&drawn.clear>10000);
 const actual=await page.evaluate(ids=>ids.map(id=>{const p=document.querySelector('#'+id).getBoundingClientRect();return {id,x:p.x,y:p.y,width:p.width,height:p.height}}),targets.buttons.map(b=>b.id));
 const deltas=actual.map((v,i)=>({id:v.id,...Object.fromEntries(['x','y','width','height'].map(k=>[k,Math.abs(v[k]-targets.buttons[i][k])]))}));
 const max=Math.max(...deltas.flatMap(d=>['x','y','width','height'].map(k=>d[k])));assert.ok(max<=targets.buttonToleranceCssPx,'button anchor deviation '+JSON.stringify(deltas));
 assert.ok(await page.locator('#vl1-menu-continue').isDisabled());assert.equal(await page.locator('.vl1-title-actions button').count(),5);
 await page.mouse.move(800,800);await page.screenshot({path:path.join(out,'title-v2-1672x941.png')});
 const current=await fs.readFile(path.join(out,'title-v2-1672x941.png'));
 // Same-resolution original/current comparison is a diagnostic, not a final acceptance.
 const comparison=await page.evaluate(async ({ref,cur,targets,actual})=>{
  const decode=async b64=>createImageBitmap(new Blob([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))],{type:'image/png'}));
  const [a,b]=await Promise.all([decode(ref),decode(cur)]);
  const c=document.createElement('canvas');c.width=1672;c.height=1015;const ctx=c.getContext('2d');ctx.fillStyle='#171e18';ctx.fillRect(0,0,c.width,c.height);
  ctx.drawImage(a,0,30,836,470.5);ctx.drawImage(b,836,30,836,470.5);
  ctx.font='16px sans-serif';ctx.fillStyle='#f0dfb8';ctx.fillText('Locked REF-01 (source)',12,22);ctx.fillText('Runtime candidate (cast pending)',848,22);
  ctx.lineWidth=1.5;for(const v of targets){ctx.strokeStyle='#8de1af';ctx.strokeRect(v.x*.5,v.y*.5+30,v.width*.5,v.height*.5)}
  for(const v of actual){ctx.strokeStyle='#8de1af';ctx.strokeRect(836+v.x*.5,v.y*.5+30,v.width*.5,v.height*.5)}
  ctx.fillText('50% overlay: source and runtime. Green = target bounds; amber = measured runtime bounds.',12,523);
  ctx.globalAlpha=.5;ctx.drawImage(a,418,537,836,470.5);ctx.drawImage(b,418,537,836,470.5);ctx.globalAlpha=1;
  for(const v of targets){ctx.strokeStyle='#8de1af';ctx.strokeRect(418+v.x*.5,v.y*.5+537,v.width*.5,v.height*.5)}
  for(const v of actual){ctx.strokeStyle='#e2b961';ctx.strokeRect(418+v.x*.5,v.y*.5+537,v.width*.5,v.height*.5)}
  return c.toDataURL('image/png').split(',')[1];
 },{ref:refBytes.toString('base64'),cur:current.toString('base64'),targets:targets.buttons,actual});
 await fs.writeFile(path.join(out,'QA-ONLY-reference-overlay.png'),Buffer.from(comparison,'base64'));
 await page.locator('#vl1-components').click();await page.waitForFunction(()=>document.querySelector('#app')?.dataset.frontView==='components');assert.equal(await page.locator('.vl1-component-matrix button').count(),28);
 await page.screenshot({path:path.join(out,'component-v2-matrix.png')});
 await page.locator('#vl1-components-back').click();await page.locator('#vl1-menu-exit').click();
 assert.ok(await page.locator('#vl1-exit-dialog').evaluate(n=>n.open));await page.screenshot({path:path.join(out,'exit-v2-dialog.png')});
 await page.locator('#vl1-exit-cancel').click();assert.equal(await page.locator('#vl1-exit-dialog').evaluate(n=>n.open),false);
 await load(page,landscapePack);await page.waitForFunction(()=>document.querySelector('#vl1-title-screen')?.dataset.logoArt==='missing');
 assert.ok(await page.locator('#vl1-title-text').evaluate(n=>!n.classList.contains('visually-hidden')));
 await load(page,previewPack);await page.waitForFunction(()=>document.querySelector('#vl1-title-screen')?.dataset.logoArt==='present');
 assert.deepEqual(errors,[]);console.log('Desktop title art + exact menu anchors + fallback PASS, max error='+max);
 await page.close();
 const phone=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});phone.on('pageerror',e=>errors.push(e.message));phone.setDefaultTimeout(45000);
 await phone.goto(url,{waitUntil:'domcontentloaded'});await phone.waitForFunction(()=>document.querySelector('#app')?.dataset.frontView==='title',null,{timeout:45000});
 await load(phone,previewPack);await phone.waitForFunction(()=>document.querySelector('#vl1-title-screen')?.dataset.logoArt==='present',null,{timeout:45000});
 const mobile=await phone.evaluate(()=>({inner:innerWidth,doc:document.documentElement.scrollWidth,buttons:[...document.querySelectorAll('.vl1-title-actions button')].map(b=>{const r=b.getBoundingClientRect();return {height:r.height,bottom:r.bottom}}),logo:document.querySelector('#vl1-title-logo').getBoundingClientRect().width}));
 assert.ok(mobile.doc<=mobile.inner+1&&mobile.buttons.every(b=>b.height>=44&&b.bottom<=844)&&mobile.logo>0);
 await phone.screenshot({path:path.join(out,'title-v2-390x844.png')});
 await phone.locator('#vl1-menu-new').tap();await phone.waitForFunction(()=>document.querySelector('#app')?.dataset.frontView==='source');assert.ok(await phone.locator('#source-folder').isVisible());
 assert.deepEqual(errors,[]);
 const {png,...logo}=prepared;
 const report={pass:true,referenceSha256:sha(refBytes),logo:{...logo,originalSha256:sha(raw),gameSha256:sha(normalized),gameBytes:normalized.length,drawn,review:'candidate, not final approval'},targetAnchors:targets.buttons,actualAnchors:actual,anchorDeltas:deltas,maxButtonAnchorErrorCssPx:max,buttonStateSamples:28,localPackFallback:true,mobile,pageErrors:errors,cast:'missing',referenceOverlay:'diagnostic only; dynamic differences and artistic details remain under review',formalVisualAcceptance:false};
 await fs.writeFile(path.join(out,'validation.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
}finally{await browser?.close();server.kill()}
