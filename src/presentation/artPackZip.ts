import {safeLocalPath,type LocalPackFile} from './localPackStore.ts';
const table=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0});
export function crc32(data:Uint8Array){let c=0xffffffff;for(const b of data)c=table[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0}
/** Portable uncompressed ZIP, UTF-8 paths. Reuse already compressed image
 * blobs rather than recompressing; all paths are bounded safe relative paths. */
export async function artPackZip(files:readonly LocalPackFile[]):Promise<Blob>{
 if(!files.length||files.length>1201)throw Error('无可导出的美术包');
 const parts:BlobPart[]=[],central:Uint8Array[]=[],names=new Set<string>();let offset=0,centralSize=0;
 const encoder=new TextEncoder();
 for(const f of files){
  if(!safeLocalPath(f.path)||names.has(f.path)||f.blob.size>16*1024*1024)throw Error('导出文件无效');
  names.add(f.path);const name=encoder.encode(f.path),bytes=new Uint8Array(await f.blob.arrayBuffer()),crc=crc32(bytes),size=bytes.length;
  const local=new Uint8Array(30+name.length),l=new DataView(local.buffer);l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);l.setUint16(6,0x800,true);l.setUint16(12,0x21,true);l.setUint32(14,crc,true);l.setUint32(18,size,true);l.setUint32(22,size,true);l.setUint16(26,name.length,true);local.set(name,30);
  const record=new Uint8Array(46+name.length),r=new DataView(record.buffer);r.setUint32(0,0x02014b50,true);r.setUint16(4,20,true);r.setUint16(6,20,true);r.setUint16(8,0x800,true);r.setUint16(14,0x21,true);r.setUint32(16,crc,true);r.setUint32(20,size,true);r.setUint32(24,size,true);r.setUint16(28,name.length,true);r.setUint32(42,offset,true);record.set(name,46);
  parts.push(local,f.blob);central.push(record);offset+=local.length+size;centralSize+=record.length;
  if(offset+centralSize>100*1024*1024)throw Error('导出包超过100MiB');
 }
 const end=new Uint8Array(22),v=new DataView(end.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,files.length,true);v.setUint16(10,files.length,true);v.setUint32(12,centralSize,true);v.setUint32(16,offset,true);
 return new Blob([...parts,...central.map(c=>new Uint8Array(c)),end],{type:'application/zip'});
}
