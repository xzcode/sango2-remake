// GDD R6.0 frozen source identities, not original source values.
export const SOURCE_HASHES:Readonly<Record<string,string>>=Object.freeze({
  "Combine.ini": "12eb9ffa209f7126411c38aa9580f0e29a05e30d03268fc626c5dbe71a70066c",
  "Magic.ini": "6d6df229711ec8a4e291277ce598109767294fb84d950a1a2ce6213fe2d2e4b6",
  "Message.ini": "671e985301723cfa398d2cb144ca3b22035f0db767a7796b2386e2001e23a056",
  "Sango.ini": "254c7b0cb2b6c4fc60585e77a26748065bb7fc95d14e88a6c058cf2a089b0d8e",
  "Things.ini": "8450c9fb6f142f034271d05d43652b6b5fb066445f2fbfb8974d6b82dcecd7e7",
  "Times1.ini": "3ba5f1516e3050d74de628e0fdd116934dca6cc1a6094bd1f435edd9fdbad684",
  "Times2.ini": "5ff7f34005bfe50f932e88ad52097876287ef3169d649573c300c7206c6f43ad",
  "Times3.ini": "441b21f2ed779b2d378f061d60eddebc314923cac22847b67fefbaa1b443a093",
  "Times4.ini": "b3287eb6869ad7f1b24150197dad7ca1e52f3c00de51b8120b92414a1b7ba74d",
  "Times5.ini": "827e480989488eadd0600fa93daaae727591c4c6df3533205623650e83d4dc05",
  "Script/Magic.SO": "5653843da732f9f79d0c5fe5e9046859376429ecb536ba823914252959f14413",
  "Script/System.SO": "5b715898c02d9168a6064ccaccef3a3e11474de13b99a5e2fc105bcf5f616c83"
});
export const REQUIRED_INI=Object.freeze(Object.keys(SOURCE_HASHES).filter(n=>n.endsWith('.ini')));
export type SourceField=Readonly<{line:number;key:string;value:string;raw:string}>;
export type SourceSection=Readonly<{ordinal:number;header:string;line:number;fields:readonly SourceField[];otherLines:readonly {line:number;raw:string}[]}>;
export type IniDocument=Readonly<{name:string;sha256:string;encoding:string;rawText:string;sections:readonly SourceSection[];preamble:readonly {line:number;raw:string}[]}>;
export interface InputFile{readonly name:string;readonly path?:string;bytes():Promise<ArrayBuffer>}
export interface SourceBundle{readonly fingerprint:string;readonly documents:Readonly<Record<string,IniDocument>>;readonly verifiedScripts:readonly string[]}
export function parseIni(name:string,sha256:string,rawText:string,encoding='utf-8'):IniDocument{
  const sections:{ordinal:number;header:string;line:number;fields:SourceField[];otherLines:{line:number;raw:string}[]}[]=[];
  const preamble:{line:number;raw:string}[]=[];let current:typeof sections[number]|undefined;
  for(const [index,raw] of rawText.split(/\r\n|\n|\r/).entries()){
    const line=index+1,content=raw.trim(),withoutComment=content.split(';',1)[0].trim();
    const section=/^\[([^\]]+)\]$/.exec(withoutComment);
    if(section){current={ordinal:sections.length,header:section[1].trim(),line,fields:[],otherLines:[]};sections.push(current);continue}
    const eq=raw.indexOf('=');
    if(current&&eq>=0&&withoutComment&&!/^(?:;|#|\/\/)/.test(content)&&raw.slice(0,eq).trim()){
      current.fields.push(Object.freeze({line,key:raw.slice(0,eq).trim(),value:raw.slice(eq+1).split(';',1)[0].trim(),raw}));
    }else (current?.otherLines??preamble).push(Object.freeze({line,raw}));
  }
  return Object.freeze({name,sha256,encoding,rawText,sections:Object.freeze(sections.map(s=>Object.freeze({...s,fields:Object.freeze(s.fields),otherLines:Object.freeze(s.otherLines)}))),preamble:Object.freeze(preamble)});
}
export const fields=(s:SourceSection,key:string)=>s.fields.filter(f=>f.key.toUpperCase()===key.toUpperCase());
export function single(s:SourceSection,key:string):string|undefined{
  const a=fields(s,key);if(a.length>1)throw Error('duplicate scalar: '+s.header+'/'+key);return a[0]?.value;
}
export function numberField(s:SourceSection,key:string):number{
  const v=single(s,key);if(v===undefined||!/^[-+]?\d+$/.test(v))throw Error('missing/noninteger field: '+s.header+'/'+key);
  const n=Number(v);if(!Number.isSafeInteger(n))throw Error('unsafe integer: '+s.header+'/'+key);return n;
}
export const grouped=(d:IniDocument,kind:string)=>d.sections.filter(s=>new RegExp('^'+kind+'(?:[0-9]+)?$','i').test(s.header));
const hex=(b:ArrayBuffer)=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
export async function loadSource(files:readonly InputFile[]):Promise<SourceBundle>{
  const found=new Map<string,InputFile>();
  for(const f of files){
    const key=Object.keys(SOURCE_HASHES).find(n=>n.split('/').at(-1)?.toLowerCase()===f.name.toLowerCase());
    if(!key)continue;if(found.has(key))throw Error('重复文件: '+key);found.set(key,f);
  }
  const missing=REQUIRED_INI.filter(n=>!found.has(n));if(missing.length)throw Error('缺少文件: '+missing.join(', '));
  const documents:Record<string,IniDocument>={};const scripts:string[]=[];
  for(const [name,expected] of Object.entries(SOURCE_HASHES)){
    const f=found.get(name);if(!f)continue;const data=await f.bytes();
    if(data.byteLength>2*1024*1024)throw Error('文件过大: '+name);
    const sha=hex(await crypto.subtle.digest('SHA-256',data));if(sha!==expected)throw Error('来源指纹不匹配: '+name);
    if(name.endsWith('.SO')){scripts.push(name);continue}
    const encoding=name==='Combine.ini'?'utf-8':'big5';
    const decoded=new TextDecoder(encoding,{fatal:true}).decode(data);
    documents[name]=parseIni(name,sha,decoded,encoding);
  }
  const material=REQUIRED_INI.map(n=>n+':'+documents[n].sha256).join('\n');
  const fingerprint=hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(material)));
  return Object.freeze({fingerprint,documents:Object.freeze(documents),verifiedScripts:Object.freeze(scripts)});
}
