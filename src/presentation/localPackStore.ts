/** Browser-local media packages. Assets are independent from campaign saves.
 * IndexedDB is used only when the player explicitly installs a validated pack.
 */
export type PackKind='art'|'sound'|'model';
export type LocalPackFile={path:string;blob:Blob};
export type InstalledPack={version:1;kind:PackKind;name:string;files:LocalPackFile[];installedAt:number};
const DB='sango2-remake.media-packs',STORE='installed';
const pathRE=/^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/;
export function safeLocalPath(path:unknown):path is string{
 return typeof path==='string'&&path.length>0&&path.length<=220&&path.split('/').every(x=>pathRE.test(x)&&x!=='.'&&x!=='..');
}
export function selectedPackFiles(files:readonly File[]):LocalPackFile[]{
 return files.map(f=>({path:f.webkitRelativePath?f.webkitRelativePath.split('/').slice(1).join('/'):f.name,blob:f})).filter(f=>safeLocalPath(f.path));
}
export function indexPackFiles(files:readonly LocalPackFile[],maxFiles:number){
 if(!Array.isArray(files)||!files.length||files.length>maxFiles)throw Error('素材文件数量无效');
 const indexed=new Map<string,Blob>();
 for(const f of files){
  if(!f||!safeLocalPath(f.path)||!(f.blob instanceof Blob)||indexed.has(f.path))throw Error('无效或重复素材文件路径');
  indexed.set(f.path,f.blob);
 }
 return indexed;
}
function open():Promise<IDBDatabase>{
 return new Promise((resolve,reject)=>{
  if(typeof indexedDB==='undefined'){reject(Error('本机存储不可用'));return}
  const request=indexedDB.open(DB,1);
  let settled=false;
  request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(STORE))request.result.createObjectStore(STORE)};
  request.onerror=()=>{if(!settled){settled=true;reject(request.error??Error('无法打开素材存储'))}};
  request.onblocked=()=>{if(!settled){settled=true;reject(Error('素材存储被其他页面占用'))}};
  request.onsuccess=()=>{const db=request.result;if(settled){db.close();return}settled=true;db.onversionchange=()=>db.close();resolve(db)};
 });
}
async function transact<T>(mode:IDBTransactionMode,run:(store:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
 const db=await open();
 try{return await new Promise<T>((resolve,reject)=>{
  let tx:IDBTransaction,request:IDBRequest<T>;
  try{tx=db.transaction(STORE,mode);request=run(tx.objectStore(STORE))}catch(e){reject(e);return}
  tx.oncomplete=()=>resolve(request.result);
  tx.onabort=()=>reject(tx.error??request.error??Error('素材存储事务中止'));
  tx.onerror=()=>reject(tx.error??request.error??Error('素材存储失败'));
 })}finally{db.close()}
}
export function makeInstalledPack(kind:PackKind,name:string,files:readonly LocalPackFile[]):InstalledPack{
 if(!name.trim()||name.length>80)throw Error('素材包名称无效');
 const max=kind==='art'?1201:kind==='model'?65:16;
 const indexed=indexPackFiles(files,max);
 const total=[...indexed.values()].reduce((n,b)=>n+b.size,0);
 if(total>(kind==='sound'?48:96)*1024*1024+256*1024)throw Error('素材包存储预算超限');
 return {version:1,kind,name:name.trim(),files:[...indexed].map(([path,blob])=>({path,blob})),installedAt:Date.now()};
}
export async function installPack(kind:PackKind,name:string,files:readonly LocalPackFile[]){
 const record=makeInstalledPack(kind,name,files);
 await transact('readwrite',s=>s.put(record,kind));
 return record;
}
export async function readInstalledPack(kind:PackKind):Promise<InstalledPack|null>{
 const v:unknown=await transact('readonly',s=>s.get(kind));
 if(v===undefined)return null;
 const record=v as InstalledPack;
 if(!record||record.version!==1||record.kind!==kind||typeof record.name!=='string'||!Number.isFinite(record.installedAt))throw Error('本机素材记录无效');
 // Do not trust persisted metadata. Loaders revalidate the manifest and decode every referenced file.
 return {...makeInstalledPack(kind,record.name,record.files),installedAt:record.installedAt};
}
export async function removeInstalledPack(kind:PackKind){await transact('readwrite',s=>s.delete(kind))}
