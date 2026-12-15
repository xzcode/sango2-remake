import {safeLocalPath,indexPackFiles,selectedPackFiles,type LocalPackFile} from '../presentation/localPackStore.ts';
import type {RenderEntity} from './contracts.ts';
import type {UnitAction} from './visualProfiles.ts';

export const MODEL_MANIFEST='sango2-model-pack.json';
const MAX_ENTRIES=64,MAX_FILE=20*1024*1024,MAX_BYTES=96*1024*1024;
export const ACTIONS=['idle','move','attack','pain','dead'] as const satisfies readonly UnitAction[];
const keyRE=/^(?:model\.map\.(?:city|waypoint|army)|model\.general\.[A-Za-z0-9_-]{1,64}|model\.troop\.(?:1|2|4|8|16|32|64|128|256|512|1024|2048|4096))$/;
export type ModelEntry={key:string;file:string;height:number;yaw:number;clips:Partial<Record<UnitAction,string>>};
export type ModelManifest={format:'sango2-model-pack';version:1;name:string;assets:ModelEntry[]};
export function parseModelManifest(value:unknown):ModelManifest{
 if(!value||typeof value!=='object')throw Error('模型清单无效');
 const m=value as Partial<ModelManifest>;
 if(m.format!=='sango2-model-pack'||m.version!==1||typeof m.name!=='string'||!m.name.trim()||m.name.length>80||!Array.isArray(m.assets)||!m.assets.length||m.assets.length>MAX_ENTRIES)throw Error('模型包格式或条目数量无效');
 const seen=new Set<string>();
 const assets=m.assets.map(a=>{
  if(!a||typeof a!=='object'||typeof a.key!=='string'||!keyRE.test(a.key)||seen.has(a.key)||!safeLocalPath(a.file)||!/\.glb$/i.test(a.file))throw Error('无效或重复模型键/路径');
  const map=a.key.startsWith('model.map.'),troop=a.key.startsWith('model.troop.');
  const height=a.height??(troop?.8:map?1.4:1.65),yaw=a.yaw??0;
  if(typeof height!=='number'||!Number.isFinite(height)||height<.2||height>(troop?1.5:map?4:3)||typeof yaw!=='number'||!Number.isFinite(yaw)||Math.abs(yaw)>360)throw Error('模型尺寸或朝向无效');
  const clips:ModelEntry['clips']={};
  if(a.clips!==undefined){
   if(!a.clips||typeof a.clips!=='object'||Array.isArray(a.clips))throw Error('动画映射无效');
   for(const [action,name] of Object.entries(a.clips)){
    if(!ACTIONS.includes(action as UnitAction)||typeof name!=='string'||!name.trim()||name.length>100)throw Error('未知动作或动画名称无效');
    clips[action as UnitAction]=name;
   }
   if(map&&Object.keys(clips).length)throw Error('地图模型仅支持静态模型');
  }
  seen.add(a.key);return {key:a.key,file:a.file,height,yaw,clips};
 });
 return {format:'sango2-model-pack',version:1,name:m.name.trim(),assets};
}
type Obj=Record<string,any>;
const integer=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const array=(v:unknown,max:number,label:string):Obj[]=>{
 if(v===undefined)return [];
 if(!Array.isArray(v)||v.length>max||v.some(x=>!x||typeof x!=='object'||Array.isArray(x)))throw Error(label+' 超出模型预算或格式无效');
 return v;
};
/** Read raster dimensions before handing embedded images to the GPU loader. */
export function embeddedImageSize(bytes:Uint8Array,mime:string):{width:number;height:number}{
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(mime==='image/png'&&bytes.length>=33&&[137,80,78,71,13,10,26,10].every((x,i)=>bytes[i]===x)&&view.getUint32(8,false)===13&&String.fromCharCode(...bytes.subarray(12,16))==='IHDR'){
  const width=view.getUint32(16,false),height=view.getUint32(20,false);if(width&&height)return {width,height};
 }
 if(mime==='image/jpeg'&&bytes.length>4&&bytes[0]===255&&bytes[1]===216){
  let i=2;
  while(i<bytes.length){
   if(bytes[i++]!==255)break;while(bytes[i]===255)i++;const marker=bytes[i++];
   if(marker===217||marker===218)break;
   if(marker===1||marker>=208&&marker<=215)continue;
   if(i+2>bytes.length)break;const size=view.getUint16(i,false);if(size<2||i+size>bytes.length)break;
   if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)&&size>=8){
    const height=view.getUint16(i+3,false),width=view.getUint16(i+5,false);if(width&&height)return {width,height};break;
   }
   i+=size;
  }
 }
 throw Error('GLB 内嵌纹理头无效');
}
export type GLBInfo={vertices:number;triangles:number;nodes:number;joints:number;skins:number;animations:readonly string[];images:number};
/** A deliberately bounded, self-contained glTF 2.0 subset.
 * Reject external resources and extensions before invoking the renderer loader.
 */
export function inspectGLB(bytes:Uint8Array):GLBInfo{
 if(bytes.byteLength<28||bytes.byteLength>MAX_FILE)throw Error('GLB 文件长度无效');
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(v.getUint32(0,true)!==0x46546c67||v.getUint32(4,true)!==2||v.getUint32(8,true)!==bytes.byteLength)throw Error('仅支持 GLB 2.0');
 let off=12,json:Obj|null=null,bin=0,binOffset=0;
 while(off<bytes.length){
  if(off+8>bytes.length)throw Error('GLB 块头不完整');
  const len=v.getUint32(off,true),kind=v.getUint32(off+4,true);off+=8;
  if(!len||len%4||off+len>bytes.length)throw Error('GLB 块长度无效');
  if(kind===0x4e4f534a&&!json&&off===20){
   if(len>1024*1024)throw Error('GLB JSON 超过1MiB');
   json=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(off,off+len)));
  }else if(kind===0x004e4942&&json&&!bin){bin=len;binOffset=off}
  else throw Error('GLB 仅允许 JSON 与单个 BIN 块');
  off+=len;
 }
 if(!json||typeof json!=='object'||Array.isArray(json)||json.asset?.version!=='2.0'||!bin)throw Error('GLB 缺少有效模型数据');
 // No URI, extension-based loading, sparse accessors or executable metadata.
 const scan=(root:unknown,depth=0):void=>{
  if(depth>32)throw Error('GLB 数据嵌套超限');
  if(!root||typeof root!=='object')return;
  for(const [key,value] of Object.entries(root)){
   if(key==='uri'||key==='sparse'||key==='extensions'&&Object.keys(value??{}).length||['extensionsUsed','extensionsRequired'].includes(key)&&Array.isArray(value)&&value.length)throw Error('GLB 不允许外部 URI、扩展或稀疏访问器');
   scan(value,depth+1);
  }
 };
 scan(json);
 const buffers=array(json.buffers,1,'缓冲区');if(buffers.length!==1||!integer(buffers[0].byteLength,1,bin)||bin-buffers[0].byteLength>3)throw Error('GLB BIN 长度与清单不符');
 const views=array(json.bufferViews,512,'缓冲视图');
 for(const b of views)if(b.buffer!==0||!integer(b.byteOffset??0,0,bin)||!integer(b.byteLength,1,bin)||(b.byteOffset??0)+b.byteLength>buffers[0].byteLength||b.byteStride!==undefined&&(!integer(b.byteStride,4,252)||b.byteStride%4))throw Error('缓冲视图越界');
 const accessors=array(json.accessors,512,'访问器');
 let accessorValues=0;
 const comps:Record<string,number>={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT2:4,MAT3:9,MAT4:16},sizes:Record<string,number>={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4};
 for(const a of accessors){
  const n=comps[a.type],size=sizes[a.componentType];
  if(!n||!size||!integer(a.bufferView,0,views.length-1)||!integer(a.count,1,300000)||!integer(a.byteOffset??0,0,bin))throw Error('访问器格式/数量无效');
  // Float matrices are the only supported matrix encoding (inverse bind matrices).
  if(a.type.startsWith('MAT')&&a.componentType!==5126)throw Error('仅支持浮点矩阵访问器');
  const b=views[a.bufferView],elem=n*size,stride=b.byteStride??elem;
  if(stride<elem||(a.byteOffset??0)+(a.count-1)*stride+elem>b.byteLength)throw Error('访问器越界');
  accessorValues+=a.count*n;if(accessorValues>6000000)throw Error('访问器数据预算超限');
 }
 const meshes=array(json.meshes,64,'网格');let vertices=0,triangles=0;const meshStats:{vertices:number;triangles:number}[]=[];
 for(const mesh of meshes){
  const startV=vertices,startT=triangles;
  if(mesh.weights!==undefined)throw Error('暂不支持形态键');
  const ps=array(mesh.primitives,16,'网格图元');if(!ps.length)throw Error('空网格');
  for(const p of ps){
   if((p.mode??4)!==4||p.targets!==undefined||!p.attributes||!integer(p.attributes.POSITION,0,accessors.length-1))throw Error('仅支持三角网格，不支持形态键');
   const pos=accessors[p.attributes.POSITION];
   if(pos.type!=='VEC3'||pos.componentType!==5126)throw Error('POSITION 必须为浮点 VEC3');
   for(const index of Object.values(p.attributes))if(!integer(index,0,accessors.length-1)||accessors[index].count!==pos.count)throw Error('顶点属性数量不匹配');
   const indices=p.indices===undefined?pos.count:integer(p.indices,0,accessors.length-1)&&accessors[p.indices].type==='SCALAR'&&[5121,5123,5125].includes(accessors[p.indices].componentType)?accessors[p.indices].count:0;
   if(!indices||indices%3)throw Error('三角索引无效');
   vertices+=pos.count;triangles+=indices/3;
  }
  meshStats.push({vertices:vertices-startV,triangles:triangles-startT});
 }
 if(!vertices||vertices>100000||triangles>150000)throw Error('模型网格预算超限');
 const nodes=array(json.nodes,128,'节点'),parents=new Set<number>();
 for(const node of nodes){
  if(node.camera!==undefined||node.weights!==undefined)throw Error('不允许模型内相机或形态键');
  if(node.mesh!==undefined&&!integer(node.mesh,0,meshes.length-1))throw Error('无效网格节点');
  if(node.children!==undefined){
   if(!Array.isArray(node.children)||node.children.length>128)throw Error('子节点格式无效');
   for(const child of node.children){if(!integer(child,0,nodes.length-1)||parents.has(child))throw Error('重复父节点或无效节点');parents.add(child)}
  }
 }
 // Count repeated mesh references as additional draw instances, rather than only unique buffers.
 let sceneVertices=0,sceneTriangles=0;for(const node of nodes)if(node.mesh!==undefined){sceneVertices+=meshStats[node.mesh].vertices;sceneTriangles+=meshStats[node.mesh].triangles}
 if(!sceneVertices||sceneVertices>100000||sceneTriangles>150000)throw Error('场景网格预算超限');
 vertices=Math.max(vertices,sceneVertices);triangles=Math.max(triangles,sceneTriangles);
 const visiting=new Set<number>(),visited=new Set<number>();
 const visit=(i:number)=>{if(visiting.has(i))throw Error('模型节点循环');if(visited.has(i))return;visiting.add(i);for(const c of nodes[i].children??[])visit(c);visiting.delete(i);visited.add(i)};
 for(let i=0;i<nodes.length;i++)visit(i);
 const scenes=array(json.scenes,1,'场景');if(scenes.length!==1||(json.scene??0)!==0||!Array.isArray(scenes[0].nodes)||!scenes[0].nodes.length||scenes[0].nodes.some((n:unknown)=>!integer(n,0,nodes.length-1)||parents.has(n)))throw Error('仅支持一个合法根场景');
 const roots=new Set<number>();const mark=(i:number)=>{if(roots.has(i))throw Error('场景重复节点');roots.add(i);for(const c of nodes[i].children??[])mark(c)};
 for(const n of scenes[0].nodes)mark(n);
 if(roots.size!==nodes.length)throw Error('模型含场景外节点');
 const skins=array(json.skins,4,'骨骼');let joints=0;
 for(const skin of skins){
  if(!Array.isArray(skin.joints)||!skin.joints.length||skin.joints.length>64||new Set(skin.joints).size!==skin.joints.length||skin.joints.some((j:unknown)=>!integer(j,0,nodes.length-1)))throw Error('骨骼关节无效');
  joints+=skin.joints.length;
 }
 if(joints>128||nodes.some(n=>n.skin!==undefined&&!integer(n.skin,0,skins.length-1)))throw Error('骨骼预算超限');
 const animations=array(json.animations,20,'动画'),names=new Set<string>();let tracks=0;
 for(const a of animations){
  if(typeof a.name!=='string'||!a.name.trim()||a.name.length>100||names.has(a.name))throw Error('动画必须使用唯一名称');
  names.add(a.name);const samplers=array(a.samplers,128,'动画采样器'),channels=array(a.channels,128,'动画通道');
  tracks+=channels.length;if(tracks>512||!channels.length)throw Error('动画轨道预算超限');
  for(const s of samplers)if(!integer(s.input,0,accessors.length-1)||!integer(s.output,0,accessors.length-1)||!['LINEAR','STEP','CUBICSPLINE'].includes(s.interpolation??'LINEAR')||accessors[s.input].count>3600)throw Error('动画采样器无效');
  for(const c of channels)if(!integer(c.sampler,0,samplers.length-1)||!integer(c.target?.node,0,nodes.length-1)||!['translation','rotation','scale'].includes(c.target?.path))throw Error('动画只允许节点变换');
 }
 const images=array(json.images,8,'纹理图像');let pixels=0;
 for(const im of images){
  if(!integer(im.bufferView,0,views.length-1)||!['image/png','image/jpeg'].includes(im.mimeType))throw Error('仅支持内嵌PNG/JPEG纹理');
  const b=views[im.bufferView],raw=bytes.subarray(binOffset+(b.byteOffset??0),binOffset+(b.byteOffset??0)+b.byteLength);
  const dim=embeddedImageSize(raw,im.mimeType);
  pixels+=dim.width*dim.height;
  if(dim.width>2048||dim.height>2048||pixels>16*1024*1024)throw Error('模型纹理尺寸超限');
 }
 array(json.textures,16,'纹理');array(json.materials,16,'材质');array(json.samplers,16,'纹理采样器');
 if(json.cameras!==undefined)throw Error('不允许模型内相机');
 return {vertices,triangles,nodes:nodes.length,joints,skins:skins.length,animations:[...names],images:images.length};
}
export type ModelResource={entry:ModelEntry;bytes:Uint8Array;info:GLBInfo};
export type ModelValidator=(resource:ModelResource)=>Promise<void>;
type Pack={name:string;assets:Map<string,ModelResource>;files:LocalPackFile[]};
let active:Pack|null=null,revision=0,request=0;
export const modelRevision=()=>revision;
export const modelPackInfo=()=>active?{name:active.name,count:active.assets.size}:null;
export const modelKeys=()=>[...active?.assets.keys()??[]].sort();
export const modelPackFiles=():readonly LocalPackFile[]=>active?.files.map(f=>({...f}))??[];
export const modelAsset=(key:string)=>active?.assets.get(key);
export function modelKey(e:RenderEntity){
 if(e.kind==='city')return 'model.map.'+(e.auxiliary?'waypoint':'city');
 if(e.kind==='army')return 'model.map.army';
 if(e.kind==='soldier')return 'model.troop.'+(e.forceMask??1);
 return e.officer?'model.general.'+e.officer.key:null;
}
export function clearModelPack(){request++;active=null;revision++}
export function importModelPack(files:readonly File[],validate:ModelValidator){return loadModelPack(selectedPackFiles(files),validate)}
export async function loadModelPack(files:readonly LocalPackFile[],validate:ModelValidator){
 const seq=++request,byPath=indexPackFiles(files,256),manifest=byPath.get(MODEL_MANIFEST);
 if(!manifest||manifest.size>256*1024)throw Error('缺少或无效模型清单 '+MODEL_MANIFEST);
 const m=parseModelManifest(JSON.parse(await manifest.text())),decoded=new Map<string,{bytes:Uint8Array;info:GLBInfo}>(),assets=new Map<string,ModelResource>();let bytes=0,vertices=0;
 for(const entry of m.assets){
  if(seq!==request)throw Error('模型包导入已取消');
  let data=decoded.get(entry.file);
  if(!data){const file=byPath.get(entry.file);if(!file||!file.size||file.size>MAX_FILE)throw Error('模型缺失或单文件过大：'+entry.file);
   bytes+=file.size;if(bytes>MAX_BYTES)throw Error('模型包大小预算超限');
   const raw=new Uint8Array(await file.arrayBuffer()),info=inspectGLB(raw);
   vertices+=info.vertices;if(vertices>500000)throw Error('模型包顶点预算超限');
   data={bytes:raw,info};decoded.set(entry.file,data);
  }
  if(entry.key.startsWith('model.troop.')&&(data.info.vertices>12000||data.info.triangles>18000||data.info.joints>48))throw Error('兵种模型超出同屏预算：'+entry.key);
  if(entry.key.startsWith('model.map.')&&(data.info.skins||data.info.animations.length))throw Error('地图模型必须静态');
  if(Object.values(entry.clips).some(n=>!data.info.animations.includes(n)))throw Error('模型缺少指定动画：'+entry.key);
  const resource={entry,...data};await validate(resource);assets.set(entry.key,resource);
 }
 if(seq!==request)throw Error('模型包导入已取消');
 const stored=[{path:MODEL_MANIFEST,blob:new Blob([JSON.stringify(m)],{type:'application/json'})},...[...decoded.keys()].map(path=>({path,blob:byPath.get(path)!}))];
 active={name:m.name,assets,files:stored};revision++;
 return {name:m.name,count:assets.size};
}
