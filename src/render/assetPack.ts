import {safeLocalPath,indexPackFiles,selectedPackFiles,type LocalPackFile} from '../presentation/localPackStore.ts';
import {POSE_FRAMES,type UnitAction} from './visualProfiles.ts';
/** Local-only raster asset overrides. No network URLs, scripts, source data or save mutations. */
export const PACK_MANIFEST='sango2-art-pack.json';
const MAX_FILES=1200,MAX_BYTES=96*1024*1024,MAX_IMAGE=16*1024*1024,MAX_PIXELS=96*1024*1024;
const keyRE=/^(?:terrain\.(?:strategy(?:\.aligned)?|(?:field|city)(?:\.side\.(?:far|mid|ground(?:\.tile)?))?)|ui\.(?:title(?:\.(?:cast|logo))?|scenario\.times[1-5])|map\.(?:city|waypoint|army)|(?:portrait|illustration)\.[A-Za-z0-9_-]{1,64}|unit\.(?:general\.[A-Za-z0-9_-]{1,64}|troop\.(?:1|2|4|8|16|32|64|128|256|512|1024|2048|4096))\.(?:idle|move|attack|pain|dead)|effect\.(?:[0-9]|[1-3][0-9]|4[0-4]))$/;
const safePath=(s:unknown):s is string=>safeLocalPath(s)&&/\.(png|jpe?g|webp)$/i.test(s);
export type PackEntry={key:string;file:string;frames:number};
export type PackManifest={format:'sango2-art-pack';version:1;name:string;assets:PackEntry[]};
export function parsePackManifest(value:unknown):PackManifest{
 if(!value||typeof value!=='object')throw Error('素材清单无效');
 const m=value as Partial<PackManifest>;
 if(m.format!=='sango2-art-pack'||m.version!==1||typeof m.name!=='string'||!m.name.trim()||m.name.length>80||!Array.isArray(m.assets)||!m.assets.length||m.assets.length>MAX_FILES)throw Error('素材包格式或条目数量无效');
 const keys=new Set<string>();
 const assets=m.assets.map(a=>{
  if(!a||typeof a!=='object'||typeof a.key!=='string'||!keyRE.test(a.key)||keys.has(a.key)||!safePath(a.file))throw Error('无效或重复素材键/路径');
  const frames=a.frames??1;
  const action=a.key.split('.').at(-1) as UnitAction;
  if(!Number.isInteger(frames)||frames!==1&&(!a.key.startsWith('unit.')||frames!==POSE_FRAMES[action]))throw Error('帧数无效：'+a.key);
  keys.add(a.key);return {key:a.key,file:a.file,frames};
 });
 return {format:'sango2-art-pack',version:1,name:m.name.trim(),assets};
}
export function rasterMime(bytes:Uint8Array):string|null{
 if(bytes.length>=8&&[137,80,78,71,13,10,26,10].every((x,i)=>bytes[i]===x))return 'image/png';
 if(bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg';
 if(bytes.length>=12&&String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP')return 'image/webp';
 return null;
}
type Loaded={image:ImageBitmap;frames:number};
type Pack={name:string;assets:Map<string,Loaded>;images:ImageBitmap[];files:LocalPackFile[]};
let active:Pack|null=null,revision=0,request=0;
export const assetRevision=()=>revision;
export const packInfo=()=>active?{name:active.name,count:active.assets.size}:null;
export const assetKeys=()=>[...active?.assets.keys()??[]].sort();
export const assetPackFiles=():readonly LocalPackFile[]=>active?.files.map(f=>({...f}))??[];
export const hasAsset=(key:string)=>active?.assets.has(key)??false;
function close(pack:Pack|null){for(const b of pack?.images??[])b.close()}
export function clearAssetPack(){request++;close(active);active=null;revision++}
export function importAssetPack(files:readonly File[]):Promise<{name:string;count:number}>{
 return loadAssetPack(selectedPackFiles(files));
}
export async function loadAssetPack(files:readonly LocalPackFile[]):Promise<{name:string;count:number}>{
 const sequence=++request;
 const byPath=indexPackFiles(files,MAX_FILES+1);
 const manifest=byPath.get(PACK_MANIFEST);
 if(!manifest||manifest.size>256*1024)throw Error('缺少或无效素材清单 '+PACK_MANIFEST);
 const m=parsePackManifest(JSON.parse(await manifest.text()));
 const decoded=new Map<string,ImageBitmap>(),assets=new Map<string,Loaded>();let bytes=0,pixels=0;
 try{
  for(const entry of m.assets){
   if(sequence!==request)throw Error('素材包导入已取消');
   let image=decoded.get(entry.file);
   if(!image){
    const file=byPath.get(entry.file);
    if(!file||!file.size||file.size>MAX_IMAGE)throw Error('文件缺失或超过单图大小限制：'+entry.file);
    bytes+=file.size;if(bytes>MAX_BYTES)throw Error('素材包超过总大小限制');
    const mime=rasterMime(new Uint8Array(await file.slice(0,16).arrayBuffer()));if(!mime)throw Error('仅支持 PNG/JPEG/WebP 位图');
    image=await createImageBitmap(new Blob([file],{type:mime}));decoded.set(entry.file,image);
    pixels+=image.width*image.height;
    if(!image.width||!image.height||image.width>4096||image.height>4096||pixels>MAX_PIXELS)throw Error('素材尺寸或解码像素预算超限');
   }
   if(entry.key==='terrain.strategy.aligned'&&!((image.width===1280&&image.height===960)||(image.width===2560&&image.height===1920)))throw Error('对齐战略底图必须为1280×960或2560×1920');
   if(image.width%entry.frames!==0)throw Error('横向帧条宽度不能整除帧数：'+entry.file);
   assets.set(entry.key,{image,frames:entry.frames});
  }
  if(sequence!==request)throw Error('素材包导入已取消');
  const stored=[{path:PACK_MANIFEST,blob:new Blob([JSON.stringify(m)],{type:'application/json'})},...[...decoded.keys()].map(path=>({path,blob:byPath.get(path)!}))];
  const next={name:m.name,assets,images:[...decoded.values()],files:stored};close(active);active=next;revision++;
  return {name:next.name,count:next.assets.size};
 }catch(e){for(const image of decoded.values())image.close();throw e}
}
/** Draw one horizontal frame; authored art faces right. Missing keys fall back to procedural art. */
export function drawAsset(ctx:CanvasRenderingContext2D,key:string,width:number,height:number,frame=0,facing:1|-1=1,stretch=false):boolean{
 const asset=active?.assets.get(key);if(!asset)return false;
 const sw=asset.image.width/asset.frames,sh=asset.image.height,sourceX=sw*((Math.floor(frame)%asset.frames+asset.frames)%asset.frames);
 const scale=Math.min(width/sw,height/sh),dw=stretch?width:sw*scale,dh=stretch?height:sh*scale;
 ctx.save();ctx.clearRect(0,0,width,height);
 if(stretch){ctx.fillStyle='#26382e';ctx.fillRect(0,0,width,height)}
 if(facing===-1){ctx.translate(width,0);ctx.scale(-1,1)}
 ctx.drawImage(asset.image,sourceX,0,sw,sh,(width-dw)/2,(height-dh)/2,dw,dh);ctx.restore();return true;
}

/** A background image is decorative. Crop proportionally instead of stretching or embedding any UI. */
export function drawCoverAsset(ctx:CanvasRenderingContext2D,key:string,width:number,height:number):boolean{
 const asset=active?.assets.get(key);if(!asset||asset.frames!==1)return false;
 const sw=asset.image.width,sh=asset.image.height,scale=Math.max(width/sw,height/sh);
 const dw=sw*scale,dh=sh*scale;
 ctx.save();ctx.clearRect(0,0,width,height);ctx.drawImage(asset.image,(width-dw)/2,(height-dh)/2,dw,dh);ctx.restore();return true;
}

/** Layered field textures use their full canvas, including transparent midground. */
export function drawLayerAsset(ctx:CanvasRenderingContext2D,key:string,width:number,height:number):boolean{
 const asset=active?.assets.get(key);if(!asset||asset.frames!==1)return false;
 ctx.clearRect(0,0,width,height);ctx.drawImage(asset.image,0,0,width,height);return true;
}
