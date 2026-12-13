import {Color,MeshStandardMaterial,type Material} from 'three';
import type {TrackId} from '../../../shared/tracks.js';
/** Sparse identity landmarks, not a prop in every pocket. Same on every quality tier. */
export const VENUE_TREE_SELECTION:Record<TrackId,readonly number[]>={
 mild:[0,5],wild:[0,5],'twisty-twirl':[0,5],'whirly-world':[0,5],
 squiggle:[0,3,8,12],boardwalks:[0,4,8],bridges:[0,6,12,19,26],
};
/** Retain the full refined island set, including flowers and ripple strokes. */
export function isQuietLandscapeMesh(_name:string){return true;}
/** Clone before recoloring: GLTF cache assets are shared with other scenes. */
export function mutedVenueMaterial(source:Material){
 const owned=source.clone();
 if(owned instanceof MeshStandardMaterial){
  owned.color.lerp(new Color('#f4ebd6'),.14).multiplyScalar(.95);
  owned.roughness=Math.max(.50,Math.min(.84,owned.roughness));owned.metalness=Math.min(.35,owned.metalness);
 }
 return owned;
}
