import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { TRACKS, type TrackId } from '../src/shared/tracks.js';
import { MAP_ASSEMBLY_TABLE, getMapAssembly, validateSceneAssemblyContract } from '../src/client/scene/environment/map-assembly.js';
import { environmentAssets, environmentUrl, mapEnvironmentAssets, COMMON_ASSETS } from '../src/client/scene/environment/layout.js';
import { racetrackAssetGroups } from '../src/client/scene/preload-racetrack-assets.js';

const tracks = Object.keys(TRACKS) as TrackId[];

test('the assembly table covers all seven maps and keeps corrections on their owning entries', () => {
  assert.equal(tracks.length, 7);
  assert.deepEqual(Object.keys(MAP_ASSEMBLY_TABLE).sort(), [...tracks].sort());
  for (const track of tracks) {
    const entry = getMapAssembly(track);
    assert.equal(entry.track, track);
    assert.deepEqual(entry.gateOffsets, { startX: -3.075, finishX: 0, z: -1.52 });
    assert.ok(Object.values(entry.clearance).every(value => Number.isFinite(value) && value >= 0));
  }
  assert.deepEqual(getMapAssembly('wild').facilities.find(({ asset }) => asset === 'podium')?.offset, [-1.7, 0, 1]);
  assert.deepEqual(Object.fromEntries(tracks.map(track => [track, getMapAssembly(track).treeCorrections])), {
    mild: { INFIELD_TREE_03: [0, 0, -.65] },
    wild: {},
    'twisty-twirl': { INFIELD_TREE_03: [0, 0, -.65] },
    'whirly-world': {},
    squiggle: { REFINED_TREE_02: [1, 0, 0], REFINED_TREE_03: [0, 0, 1.95] },
    boardwalks: {},
    bridges: { REFINED_TREE_06: [-.8, 0, 0] },
  });
  const layout = readFileSync('src/client/scene/environment/layout.ts', 'utf8');
  assert.doesNotMatch(layout, /if\s*\(\s*track\s*===/);
});

test('foreground loaders and preloads share map manifests and GLTF cache group boundaries', () => {
  for (const track of tracks) {
    const assets = environmentAssets(track);
    assert.deepEqual(assets, getMapAssembly(track).preloadAssets);
    assert.equal(new Set(assets).size, assets.length);
    assert.deepEqual(racetrackAssetGroups(track, false, '?environment=1').slice(0, 2), [
      COMMON_ASSETS.map(environmentUrl), mapEnvironmentAssets(track).map(environmentUrl),
    ]);
    assert.deepEqual(racetrackAssetGroups(track, false, '').flat(), []);
  }
});

test('home and race resolve the same stadium and fallback with their respective lighting rigs', () => {
  for (const track of tracks) {
    const home = validateSceneAssemblyContract(track, 'home');
    const race = validateSceneAssemblyContract(track, 'race');
    assert.equal(home.lightingRig, 'studio-day');
    assert.equal(race.lightingRig, 'venue-lighting');
    assert.equal(home.stadiumBuilder, race.stadiumBuilder);
    assert.equal(race.stadiumBuilder, TRACKS[track].nodes ? 'topology' : track === 'whirly-world' ? 'whirly' : 'diorama');
    assert.equal(home.fallbackStadium, race.fallbackStadium);
    assert.equal(race.fallbackStadium, 'diorama');
  }
  assert.throws(() => validateSceneAssemblyContract('invalid' as TrackId, 'race'), /Missing map assembly/);
});
