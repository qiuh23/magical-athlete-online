import { TRACKS, type TrackId } from '../../../shared/tracks.js';
import { VENUE_TREE_SELECTION } from './scene-hierarchy.js';
import source from './source-layout.json' with { type: 'json' };

type Position = readonly [number, number, number];
type Facility = {
  asset: 'podium' | 'scoreboard';
  basePosition: Position;
  liftedY: number;
  baseY: number;
  offset: Position;
};
type SceneContract = {
  stadiumBuilder: 'diorama' | 'topology' | 'whirly';
  lightingRig: 'venue-lighting' | 'studio-day';
  fallbackStadium: 'diorama';
};

export interface MapAssemblyEntry {
  track: TrackId;
  kind: 'classic' | 'natural';
  supportElevation: {
    liftedTreeY: number; baseTreeY: number;
    podiumLiftedY: number; podiumBaseY: number;
    scoreboardLiftedY: number; scoreboardBaseY: number;
    gateBaseY: number;
  };
  gateLiftedY: number;
  terrainElevation: number;
  facilities: readonly Facility[];
  treeCorrections: Readonly<Record<string, Position>>;
  trees: readonly (typeof source.mild.trees[number])[];
  pockets: readonly { x: number; z: number; r: number }[];
  gateOffsets: { startX: number; finishX: number; z: number };
  clearance: { minTreeTileClearance: number; minFacilityClearance: number };
  preloadAssets: readonly string[];
  sceneContract: SceneContract;
  homeLightingRig: SceneContract['lightingRig'];
}

export const TREE_ASSETS = ['tree_elm_rebuilt_lod2', 'tree_maple_rebuilt_lod2', 'tree_sapling_rebuilt_lod2'];
export const FACILITY_ASSETS = ['podium', 'scoreboard', 'podium_plinth'] as const;
export const COMMON_ASSETS = [...TREE_ASSETS, 'start_gate', 'finish_gate', 'bleachers', 'spectators', 'grandstand_rostrum'];

const facilityBaseY = .234;
const podium: Facility = {
  asset: 'podium', basePosition: [-7.7, facilityBaseY, -.10],
  liftedY: .484, baseY: facilityBaseY, offset: [0, 0, 0],
};
const scoreboard: Facility = {
  asset: 'scoreboard', basePosition: [8.3, facilityBaseY, -.30],
  liftedY: .884, baseY: facilityBaseY, offset: [0, 0, 0],
};
const terrainElevation = .7;

function assembly(
  track: TrackId,
  kind: MapAssemblyEntry['kind'],
  stadiumBuilder: SceneContract['stadiumBuilder'],
  treeCorrections: MapAssemblyEntry['treeCorrections'] = {},
): MapAssemblyEntry {
  const natural = kind === 'natural';
  const supportElevation = {
    liftedTreeY: natural ? terrainElevation : 0,
    baseTreeY: natural ? terrainElevation : .09,
    podiumLiftedY: podium.liftedY,
    podiumBaseY: podium.baseY,
    scoreboardLiftedY: scoreboard.liftedY,
    scoreboardBaseY: scoreboard.baseY,
    gateBaseY: natural ? 0 : .15,
  };
  return {
    track, kind, supportElevation,
    gateLiftedY: natural ? 0 : .06,
    terrainElevation,
    facilities: natural ? [] : [podium, scoreboard],
    treeCorrections,
    trees: source[track].trees.filter((_, index) => VENUE_TREE_SELECTION[track].includes(index)),
    pockets: source[track].pockets,
    gateOffsets: { startX: -3.075, finishX: 0, z: -1.52 },
    // Environment collision audits require separation from the track surface.
    clearance: { minTreeTileClearance: 0, minFacilityClearance: 0 },
    preloadAssets: [...COMMON_ASSETS, ...(natural ? [`${track}_base`, `${track}_landscape_reexport_v1`] : FACILITY_ASSETS)],
    sceneContract: { stadiumBuilder, lightingRig: 'venue-lighting', fallbackStadium: 'diorama' },
    homeLightingRig: 'studio-day',
  };
}

export const MAP_ASSEMBLY_TABLE: Record<TrackId, MapAssemblyEntry> = {
  mild: assembly('mild', 'classic', 'diorama', { INFIELD_TREE_03: [0, 0, -.65] }),
  wild: {
    ...assembly('wild', 'classic', 'diorama'),
    facilities: [{ ...podium, offset: [-1.7, 0, 1.0] }, scoreboard],
  },
  'twisty-twirl': assembly('twisty-twirl', 'classic', 'diorama', { INFIELD_TREE_03: [0, 0, -.65] }),
  'whirly-world': assembly('whirly-world', 'classic', 'whirly'),
  squiggle: assembly('squiggle', 'natural', 'topology', { REFINED_TREE_02: [1.0, 0, 0], REFINED_TREE_03: [0, 0, 1.95] }),
  boardwalks: assembly('boardwalks', 'natural', 'topology'),
  bridges: assembly('bridges', 'natural', 'topology', { REFINED_TREE_06: [-.8, 0, 0] }),
};

export function getMapAssembly(track: TrackId) {
  return MAP_ASSEMBLY_TABLE[track];
}

export function validateSceneAssemblyContract(track: TrackId, context: 'home' | 'race'): SceneContract {
  const entry = getMapAssembly(track);
  if (!entry || entry.track !== track) throw new Error(`Missing map assembly for ${track}`);
  const contract = entry.sceneContract;
  const { stadiumBuilder, fallbackStadium } = contract;
  const lightingRig = context === 'home' ? entry.homeLightingRig : contract.lightingRig;
  if (!['diorama', 'topology', 'whirly'].includes(stadiumBuilder)
    || (stadiumBuilder === 'topology') !== Boolean(TRACKS[track].nodes)
    || fallbackStadium !== 'diorama'
    || lightingRig !== (context === 'home' ? 'studio-day' : 'venue-lighting')) {
    throw new Error(`Invalid ${context} scene assembly for ${track}`);
  }
  return { ...contract, lightingRig };
}
