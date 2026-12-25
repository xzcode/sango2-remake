/** Solid cutouts rely on depth testing. Only alpha-blended instances need
 * back-to-front ordering. Keep stable IDs and compute depth only once. */
export function orderInstances<T>(entries:readonly T[],blended:boolean,depth:(x:T)=>number,id:(x:T)=>string):readonly T[]{
 if(!blended||entries.length<2)return entries;
 return entries.map(entry=>({entry,depth:depth(entry),id:id(entry)}))
  .sort((a,b)=>b.depth-a.depth||a.id.localeCompare(b.id)).map(x=>x.entry);
}
