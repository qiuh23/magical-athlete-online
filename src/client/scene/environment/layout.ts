import { Matrix4, Vector3 } from 'three';
import { TRACKS, type TrackId } from '../../../shared/tracks.js';
import { boardPoint } from '../math.js';
import { activeMechanismLayout } from '../mechanisms/layout.js';
import { COMMON_ASSETS, getMapAssembly } from './map-assembly.js';

export { COMMON_ASSETS, FACILITY_ASSETS, TREE_ASSETS } from './map-assembly.js';

/** New recovery candidate, not the lost environment-v1 tested tree. */
export const ENVIRONMENT_REVISION = 'environment-segmented-seating-v1-20261113';

/** The recovery audits temporarily vary the original table entries in place. */
export const ENVIRONMENT_LOCAL_OFFSETS = {
  wildPodium: getMapAssembly('wild').facilities[0]!.offset as [number, number, number],
  squiggleTree02: getMapAssembly('squiggle').treeCorrections.REFINED_TREE_02! as [number, number, number],
  squiggleTree03: getMapAssembly('squiggle').treeCorrections.REFINED_TREE_03! as [number, number, number],
};
export function environmentVenueOffset(track: TrackId | undefined, asset: string) {
  const facility = track && getMapAssembly(track).facilities.find(entry => asset.startsWith(entry.asset));
  return facility ? new Vector3(...facility.offset) : new Vector3();
}

export type EnvironmentOptions = { scale: number; lift: number; lowQuality: boolean; reversed?: boolean };
export const isNaturalMap = (track: TrackId) => getMapAssembly(track).kind === 'natural';
export function environmentEnabled(search = typeof window === 'undefined' ? '' : window.location.search) {
  return new URLSearchParams(search).get('environment') === '1';
}
/** No old contact certificate includes this rebuilt scenery, even while it loads. */
export const environmentAllowsPhysicalContact = (candidate: boolean) => !candidate;
export function mapEnvironmentAssets(track: TrackId) {
  return getMapAssembly(track).preloadAssets.slice(COMMON_ASSETS.length);
}
export const environmentAssets = (track: TrackId) => [...getMapAssembly(track).preloadAssets];
export const environmentUrl = (asset: string) => `/models/environment-rebuilt-v2/${asset}.glb`;
export function environmentPoint(track: TrackId, node: number, options: EnvironmentOptions) {
  // Normalize the current presentation similarity for audits with explicit options.
  const p = boardPoint(node, false, track), current = activeMechanismLayout(track);
  return new Vector3(p[0] / current.scale * options.scale, p[1] - current.lift + options.lift, p[2] / current.scale * options.scale);
}
export function environmentTrees(track: TrackId, options: EnvironmentOptions) {
  const { trees, supportElevation, treeCorrections } = getMapAssembly(track);
  return trees.map(tree => {
    const matrix = new Matrix4().set(...tree.matrix.flat() as Parameters<Matrix4['set']>);
    matrix.elements[12] *= options.scale / tree.sourceScale;
    matrix.elements[14] *= options.scale / tree.sourceScale;
    matrix.elements[13] += options.lift ? supportElevation.liftedTreeY : supportElevation.baseTreeY;
    const delta = treeCorrections[tree.name];
    if (delta) {
      matrix.elements[12] += delta[0];
      matrix.elements[13] += delta[1];
      matrix.elements[14] += delta[2];
    }
    return { name: tree.name, asset: tree.asset, matrix };
  });
}
export function furnitureAnchors(track: TrackId) {
  return getMapAssembly(track).pockets.map(p => new Vector3(p.x, 0, p.z));
}
export function venuePlacements(lift: number): { asset: string; position: number[] }[] {
  return mapFacilityPlacements('mild', lift);
}
export function mapFacilityPlacements(track: TrackId, lift: number) {
  return getMapAssembly(track).facilities.map(({ asset, basePosition, liftedY, baseY }) => ({
    asset, position: [basePosition[0], lift > 0 ? liftedY : baseY, basePosition[2]],
  }));
}
export function gatePlacements(track: TrackId, options: EnvironmentOptions) {
  const { startX, finishX, z } = getMapAssembly(track).gateOffsets;
  return [0, TRACKS[track].finish].map((node, i) => {
    const p = environmentPoint(track, node, options);
    return { asset: i ? 'finish_gate' : 'start_gate', position: [p.x + (i ? finishX : startX), p.y, p.z + z] as [number, number, number] };
  });
}
