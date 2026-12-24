import type {RenderEntity} from './contracts.ts';
export type ShadowFootprint={x:number;z:number;width:number;depth:number};
/** Soft ambient contact, not directional realtime shadow casting. Presentation only. */
export function contactShadowProfile(e:RenderEntity,x:number,z:number):ShadowFootprint|null{
 if((e.kind!=='general'&&e.kind!=='soldier')||e.visible===false||!Number.isFinite(x+z))return null;
 const scale=e.kind==='general'?1.25:1,fallen=e.action==='dead';
 // Retain a broad, low contact footprint for visible corpses; remove hidden entities.
 return {x,z,width:scale*(fallen?1.36:.69),depth:scale*(fallen?.64:.46)};
}
