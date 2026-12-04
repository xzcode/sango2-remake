import {validateWorld,type SourceCatalog,type World,type Result} from '../domain/world.ts';
export const SAVE_KEY='sango2-remake.demo.v1';
export interface StoragePort {getItem(key:string):string|null;setItem(key:string,value:string):void}
export function saveWorld(storage:StoragePort,w:World,c:SourceCatalog):Result<void>{
  if(!validateWorld(w,c))return {kind:'rejected',code:'invalid-world',unchanged:true};
  try{storage.setItem(SAVE_KEY,JSON.stringify({format:'sango2-remake',version:1,world:w}));return {kind:'applied',value:undefined};}
  catch{return {kind:'rejected',code:'save-failed',unchanged:true};}
}
export function restoreWorld(storage:StoragePort,c:SourceCatalog):Result<World>{
  try{
    const raw=storage.getItem(SAVE_KEY);
    if(raw===null)return {kind:'rejected',code:'save-missing',unchanged:true};
    const data:unknown=JSON.parse(raw);
    if(typeof data!=='object'||data===null||!('format' in data)||data.format!=='sango2-remake'||!('version' in data)||data.version!==1||!('world' in data)||!validateWorld(data.world,c))return {kind:'rejected',code:'save-invalid',unchanged:true};
    return {kind:'applied',value:structuredClone(data.world)};
  }catch{return {kind:'rejected',code:'save-invalid',unchanged:true};}
}
