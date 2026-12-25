export type CacheSlot={last:number;active:boolean};
/** Keep all currently active geometry; evict only inactive oldest slots.
 * Counts represent cached mesh objects, not physical GPU-memory bytes. */
export function inactiveEvictions<T>(items:readonly T[],info:(item:T)=>CacheSlot,now:number,ttl:number,limit:number){
 const old=items.map(item=>({item,...info(item)})).filter(x=>!x.active).sort((a,b)=>a.last-b.last);
 const expired=old.filter(x=>now-x.last>ttl),remaining=old.filter(x=>now-x.last<=ttl);
 return [...expired,...remaining.slice(0,Math.max(0,items.length-expired.length-limit))].map(x=>x.item);
}
