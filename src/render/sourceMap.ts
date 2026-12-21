/** The owner map coordinates are presentation coordinates, independent of campaign logic. */
export const SOURCE_MAP=Object.freeze({id:'owner-1280x960' as const,width:1280,height:960,unitsPerWorld:36});
export const SOURCE_MAP_GROUND=Object.freeze({width:SOURCE_MAP.width/SOURCE_MAP.unitsPerWorld,height:SOURCE_MAP.height/SOURCE_MAP.unitsPerWorld});
export const SOURCE_MAP_TEXTURE=Object.freeze({width:2560,height:1920});
export function sourceMapPoint(x:number,y:number){return {x:(x-SOURCE_MAP.width/2)/SOURCE_MAP.unitsPerWorld,z:(SOURCE_MAP.height/2-y)/SOURCE_MAP.unitsPerWorld}}
export function sourceMapPixel(x:number,z:number){return {x:x*SOURCE_MAP.unitsPerWorld+SOURCE_MAP.width/2,y:SOURCE_MAP.height/2-z*SOURCE_MAP.unitsPerWorld}}
export function sourceMapUV(x:number,z:number){const p=sourceMapPixel(x,z);return {u:p.x/SOURCE_MAP.width,v:1-p.y/SOURCE_MAP.height}}
