import {Material} from '@babylonjs/core/Materials/material';
import type {StandardMaterial} from '@babylonjs/core/Materials/standardMaterial';
/** Upright opaque silhouettes write depth, empty texture pixels do not.
 * Use a real cutout rather than sorting entire instanced formations by their
 * mesh centroid. Fading/dead characters retain the earlier blend path. */
export function rigDepthMaterial(m:StandardMaterial,solid:boolean){
 m.transparencyMode=solid?Material.MATERIAL_ALPHATEST:Material.MATERIAL_ALPHABLEND;
 m.alphaCutOff=.42;
 m.disableDepthWrite=!solid;
}
