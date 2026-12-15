import type {ScenarioSource} from '../domain/campaign.ts';
import {PACK_MANIFEST,parsePackManifest,rasterMime,type PackEntry} from '../render/assetPack.ts';
import type {LocalPackFile} from './localPackStore.ts';

export type CharacterKind='portrait'|'illustration';
export type CharacterRecord={sequence:string;name:string;periods:string[];role:'武勇'|'谋略'|'统御';locked:boolean;conflict:boolean};
export type CharacterCatalog={characters:CharacterRecord[];unnumbered:number;conflicts:number};
const safe=/^[A-Za-z0-9_-]{1,64}$/;
export const characterKey=(kind:CharacterKind,sequence:string)=>kind+'.'+sequence;
export const CHARACTER_SIZE:Readonly<Record<CharacterKind,readonly [number,number]>>={portrait:[256,256],illustration:[320,480]};
export function characterCatalog(scenarios:readonly ScenarioSource[]):CharacterCatalog{
 const rows=new Map<string,CharacterRecord>();let unnumbered=0;
 for(const s of scenarios){
  const seen=new Set<string>();
  for(const g of s.generals){
   if(!g.sequence||!safe.test(g.sequence)){unnumbered++;continue}
   const role=g.int>=g.str+15?'谋略':g.str>=g.int+12?'武勇':'统御';
   const old=rows.get(g.sequence);
   if(old){if(old.name!==g.name||old.role!==role||seen.has(g.sequence))old.conflict=true;if(!old.periods.includes(s.id))old.periods.push(s.id);old.locked&&=g.flags!==0}
   else rows.set(g.sequence,{sequence:g.sequence,name:g.name,periods:[s.id],role,locked:g.flags!==0,conflict:false});
   seen.add(g.sequence);
  }
 }
 const characters=[...rows.values()].sort((a,b)=>a.sequence.localeCompare(b.sequence,'en',{numeric:true}));
 return {characters,unnumbered,conflicts:characters.filter(c=>c.conflict).length};
}
export type CharacterTask={key:string;sequence:string;name:string;kind:CharacterKind;filename:string;prompt:string;negative:string;reviewNote:string;outputSize:readonly [number,number]};
export function characterTask(row:CharacterRecord,kind:CharacterKind,reviewNote=''):CharacterTask{
 if(row.conflict||row.locked)throw Error('来源冲突或锁定记录不可直接生成任务');
 const identity=row.name+'（三国历史题材，'+row.role+'型；依据已确认人物设定，不凭空添加专属武器或官爵）';
 const common='原创三国历史题材游戏角色美术，统一写实厚涂、克制的古典色彩、清晰人物轮廓、合理汉末服饰甲胄，准确人体结构；同一角色的脸型、发式、服装配色和装备在所有素材中保持一致。';
 const composition=kind==='portrait'?'正方形头像，头肩近景，面部清晰，头部完整，保留四周安全区，简洁深色背景，不出现遮脸武器。':'2:3竖幅完整站姿立绘，人物从发冠到鞋履完整入镜、四周留安全区，身体自然三分之四侧向右，重心合理，兵器与身体不穿插，握持和佩挂结构符合物理关系，透明背景或便于分离的纯净背景。';
 return {key:characterKey(kind,row.sequence),sequence:row.sequence,name:row.name,kind,filename:characterKey(kind,row.sequence)+'.png',prompt:identity+'。'+common+composition,negative:'文字、水印、边框、多人、裁切头脚、重复肢体、错位手指、武器穿模、断裂或弯曲的直柄兵器、现代服装、日式甲胄混用、未经确认的专属武器',reviewNote,outputSize:CHARACTER_SIZE[kind]};
}
export type CharacterCandidate={key:string;sequence:string;kind:CharacterKind;blob:Blob;sourceWidth:number;sourceHeight:number;warnings:string[];state:'pending'|'approved'|'rejected';note:string;fileName:string};
export function identifyCharacterFile(name:string,rows:readonly CharacterRecord[]){
 const m=/^(portrait|illustration)\.([A-Za-z0-9_-]{1,64})\.(png|jpe?g|webp)$/i.exec(name);
 if(!m)return null;
 const kind=m[1].toLowerCase() as CharacterKind,sequence=m[2],row=rows.find(r=>r.sequence===sequence);
 if(!row||row.conflict||row.locked)return null;
 return {key:characterKey(kind,sequence),kind,sequence};
}
export function validateCharacterDimensions(kind:CharacterKind,width:number,height:number){
 if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width>4096||height>4096||width<CHARACTER_SIZE[kind][0]||height<CHARACTER_SIZE[kind][1])throw Error('图像尺寸不足或超出4096像素边界');
 const expected=kind==='portrait'?1:2/3;
 if(Math.abs(width/height/expected-1)>.02)throw Error(kind==='portrait'?'头像需要1:1比例':'全身立绘需要2:3比例');
}
const encode=(canvas:HTMLCanvasElement)=>new Promise<Blob>((ok,fail)=>canvas.toBlob(b=>b?ok(b):fail(Error('图像编码失败')),'image/webp',.94));
export async function prepareCharacterCandidate(file:File,rows:readonly CharacterRecord[]):Promise<CharacterCandidate>{
 const match=identifyCharacterFile(file.name,rows);if(!match)throw Error('文件名、武将编号或来源状态无效');
 if(!file.size||file.size>16*1024*1024)throw Error('单图超过16MiB或为空');
 const mime=rasterMime(new Uint8Array(await file.slice(0,16).arrayBuffer()));if(!mime)throw Error('图像签名无效');
 const image=await createImageBitmap(new Blob([file],{type:mime}));
 try{
  validateCharacterDimensions(match.kind,image.width,image.height);
  const [w,h]=CHARACTER_SIZE[match.kind],canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)throw Error('无法读取图像像素');
  // Contain rather than crop, to preserve every authored edge.
  const scale=Math.min(w/image.width,h/image.height),dw=image.width*scale,dh=image.height*scale;
  ctx.imageSmoothingQuality='high';ctx.drawImage(image,(w-dw)/2,(h-dh)/2,dw,dh);
  const pixels=ctx.getImageData(0,0,w,h).data;let visible=0,trans=0,min=255,max=0;
  for(let i=0;i<pixels.length;i+=4){if(pixels[i+3]<24){trans++;continue}visible++;const l=(pixels[i]+pixels[i+1]+pixels[i+2])/3;min=Math.min(min,l);max=Math.max(max,l)}
  if(visible<w*h*.03||max-min<3)throw Error('图像近乎空白或单色');
  const warnings:string[]=[];
  if(match.kind==='illustration'&&trans<w*h*.03)warnings.push('未检测到明显透明背景；请人工检查是否需要抠图');
  const blob=await encode(canvas);
  return {...match,blob,sourceWidth:image.width,sourceHeight:image.height,warnings,state:'pending',note:'',fileName:file.name};
 }finally{image.close()}
}
/** Merge reviewed character images into the existing v1 art pack. Preserve
 * all unrelated keys, including shared files, and never edit original input. */
export async function mergeCharacterArt(base:readonly LocalPackFile[],candidates:readonly CharacterCandidate[]):Promise<LocalPackFile[]>{
 const approved=candidates.filter(c=>c.state==='approved');
 if(!approved.length)throw Error('没有已审核通过的素材');
 const files=new Map(base.map(f=>[f.path,f.blob]));
 if(files.size!==base.length)throw Error('现有素材文件重复');
 const manifest=files.get(PACK_MANIFEST),old=manifest?parsePackManifest(JSON.parse(await manifest.text())):null;
 if(base.length&&!old)throw Error('现有美术包缺少清单');
 const entries=new Map<string,PackEntry>((old?.assets??[]).map(a=>[a.key,a])),seen=new Set<string>();
 for(const c of approved){
  if(!safe.test(c.sequence)||c.key!==characterKey(c.kind,c.sequence)||seen.has(c.key)||!c.blob.size)throw Error('候选资源身份无效或重复');
  seen.add(c.key);
  const mime=rasterMime(new Uint8Array(await c.blob.slice(0,16).arrayBuffer()));
  if(!mime)throw Error('候选图像无效');
  const extension=mime==='image/webp'?'webp':mime==='image/jpeg'?'jpg':'png';
  let path='characters/'+c.key+'.'+extension,n=1;
  while(files.has(path))path='characters/'+c.key+'-'+(n++)+'.'+extension;
  files.set(path,c.blob);entries.set(c.key,{key:c.key,file:path,frames:1});
 }
 const normalized=parsePackManifest({format:'sango2-art-pack',version:1,name:old?.name??'武将美术资源',assets:[...entries.values()].sort((a,b)=>a.key.localeCompare(b.key))});
 const used=new Set(normalized.assets.map(a=>a.file));
 const result:LocalPackFile[]=[{path:PACK_MANIFEST,blob:new Blob([JSON.stringify(normalized,null,2)],{type:'application/json'})}];
 for(const path of used){const blob=files.get(path);if(!blob)throw Error('缺少已引用文件：'+path);result.push({path,blob})}
 return result;
}
