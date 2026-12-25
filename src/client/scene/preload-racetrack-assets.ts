import './asset-loading.js';
import { useGLTF } from '@react-three/drei';
import { characterModelUrl } from './expansion-models.js';
import { characterGltfLru } from './gltf-lru.js';
import type { TrackId } from '../../shared/tracks.js';
import { environmentUrl } from './environment/layout.js';
import { COMMON_ASSETS, getMapAssembly } from './environment/map-assembly.js';
import { FLOODLIGHT_ASSETS, floodlightUrl } from './environment/floodlights.js';
import { DISPLAY_URLS, fullCoveragePlacements } from './environment/full-coverage.js';
import { mechanismPadUrl } from './mechanisms/models.js';

export const CARNIVAL_KIT_URLS = [
  '/models/carnival-v1/carnival-props-kit.glb',
  '/models/carnival-v1/mechanism-accents-kit.glb',
] as const;
export function carnivalPreloadUrls(includeMechanisms: boolean): string[] {
  return CARNIVAL_KIT_URLS.slice(0, includeMechanisms ? 2 : 1);
}

export type RacetrackAssetGroup = string | string[];
/** Preserve consumer URL order and array boundaries: Fiber keys array loads as
 * a single cache entry. Per-file preloads would not warm those same entries.
 * Only the released environment is prepared, never opt-out/legacy candidates,
 * all characters, or the rest of the match's maps. */
export function racetrackAssetGroups(track: TrackId, lowQuality: boolean, search: string): RacetrackAssetGroup[] {
  const query = new URLSearchParams(search);
  if (query.get('environment') !== '1') return [];
  const urls = getMapAssembly(track).preloadAssets.map(environmentUrl);
  const groups: RacetrackAssetGroup[] = [urls.slice(0, COMMON_ASSETS.length), urls.slice(COMMON_ASSETS.length), FLOODLIGHT_ASSETS.map(floodlightUrl)];
  if (query.get('mechanisms') === '1') {
    groups.push(mechanismPadUrl(lowQuality));
    for (const variant of new Set(fullCoveragePlacements(track).map(p => p.variant))) groups.push(DISPLAY_URLS[variant]);
  }
  return groups;
}
/** A character is a scalar Fiber cache key, including its quality and version. */
export function racerPreloadUrls(characterIds: readonly string[], lowQuality: boolean): string[] {
  const ids = new Set(characterIds);
  if (ids.has('bite-mark')) ids.add('bite-mark-were');
  if (ids.has('hog-knight')) ids.add('hog-knight-hog');
  return [...ids].map(id => characterModelUrl(id, lowQuality)).filter(Boolean);
}

/** Drei's supported preload API populates the exact parsed GLTF cache used by
 * the real scene. No hidden Canvas, scene assembly, GPU upload, or animation. */
export function preloadRacetrackGroup(group: RacetrackAssetGroup) { useGLTF.preload(group); }

export function preloadRacer(url: string) {
  preloadRacetrackGroup(url);
  characterGltfLru.touch(url);
}
