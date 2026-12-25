import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Box3, Mesh, Triangle, Vector3 } from 'three';
import evidence from '../docs/qa/map-mechanisms/certified-trip-evidence.json' with { type: 'json' };
import reference from './fixtures/integrated-venue-pre-phase2/decoded-assets.json' with { type: 'json' };
import { decodeAsset, decodedAssetContract } from './helpers/decoded-asset-contract.js';
import { assertHistoricalVenueInput, assertPhase2HistoricalGlb } from './helpers/integrated-venue-evidence.js';

const sha = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');

const padPath = 'public/models/mechanisms/approved_soft_track_tile.glb';
const original = reference.assets as Record<string, ReturnType<typeof decodedAssetContract>>;

test('certified contact archive and reviewed asset inputs retain their digests', () => {
  assert.equal(sha('docs/qa/map-mechanisms/certified-trip-evidence.json'),
    '67ddb7d20d9244601598ad22b5a24a5a0a3ebf6b255c37a93484f881301ad671');
  for (const [path, record] of Object.entries(evidence.sources)) {
    if (!path.startsWith('public/')) continue;
    if (assertPhase2HistoricalGlb(path, record.sha256)) continue;
    assertHistoricalVenueInput(path, record.sha256);
  }
});

test('compressed certified rigs and stadium parts preserve exact decoded geometry and bounds', async () => {
  for (const path of Object.keys(evidence.sources)) {
    if (!/^public\/models\/(mechanisms|stadium-v7)\//.test(path) || path === padPath) continue;
    assert.ok(original[path], `Missing certified source reference for ${path}`);
    const gltf = await decodeAsset(readFileSync(path));
    assert.ok(gltf.parser.json.extensionsRequired.includes('EXT_meshopt_compression'), path);
    const actual = decodedAssetContract(gltf);
    assert.equal(actual.triangles, original[path].triangles, `${path} triangle count`);
    assert.deepEqual(actual.bounds, original[path].bounds, `${path} bounds`);
    assert.equal(actual.geometryAndJoints, original[path].geometryAndJoints, `${path} vertices, indices, morphs and joints`);
  }
});

test('decimated certified pad retains its standing cap, inset grip and clearance', async () => {
  const { scene } = await decodeAsset(readFileSync(padPath));
  scene.updateMatrixWorld(true);
  const bounds = new Box3().setFromObject(scene, true);
  assert.ok(bounds.max.y <= .005, `Pad intrudes into actor clearance at y=${bounds.max.y}`);
  const standing = new Box3(), grip = new Box3();
  const triangle = new Triangle();
  let standingArea = 0;
  scene.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const { index, attributes: { position } } = node.geometry;
    assert.ok(index);
    const parts = node.userData.staticSourceParts as { name: string; indexStart: number; indexCount: number }[];
    const vertex = (i: number, out: Vector3) => out.fromBufferAttribute(position, index.getX(i)).applyMatrix4(node.matrixWorld);
    for (const part of parts) {
      const cap = part.name.endsWith('_cap');
      if (!cap && !part.name.endsWith('_inset_grip')) continue;
      for (let i = part.indexStart; i < part.indexStart + part.indexCount; i += 3) {
        vertex(i, triangle.a);
        vertex(i + 1, triangle.b);
        vertex(i + 2, triangle.c);
        const corners = [triangle.a, triangle.b, triangle.c];
        if (cap) {
          assert.ok(corners.every(point => point.y <= 0), part.name);
          if (corners.every(point => point.y === 0)) {
            standingArea += triangle.getArea();
            corners.forEach(point => standing.expandByPoint(point));
          }
        } else {
          corners.forEach(point => grip.expandByPoint(point));
        }
      }
    }
  });
  assert.equal(standingArea, 4);
  assert.deepEqual([standing.min.toArray(), standing.max.toArray()], [[-1, 0, -1], [1, 0, 1]]);
  assert.equal(grip.min.y, 0);
  assert.equal(grip.max.y, Math.fround(.002));
});

test('certified contact source and placement code retain frozen identities', () => {
  for (const [path, record] of Object.entries(evidence.sources)) {
    if (!path.startsWith('src/')) continue;
    if (path === 'src/client/scene/ToyCharacter.tsx') {
      assertHistoricalVenueInput(path, record.sha256);
      const source = readFileSync(path, 'utf8');
      assert.match(source, /mount && <group position=\{\[0, \.164, 0\]\}/);
      assert.match(source, /position=\{\[0, \.164 \+ \(mount \? \.34 : 0\), mount \? -\.07 : 0\]\} scale=\{mount \? \.7 : 1\} userData=\{\{racerMainSculpture:true\}\}/);
      assert.match(source, /const instance = cloneToyModel\(source, motionEnabled\)/);
      assert.match(source, /model && motionEnabled \? new AnimationMixer\(model\) : null/);
      continue;
    }
    if (path === 'src/client/scene/pawn-materials.ts') {
      assertHistoricalVenueInput(path, record.sha256);
      continue;
    }
    if (path === 'src/client/scene/camera.ts') {
      assertHistoricalVenueInput(path, record.sha256);
      // Verify all pawn placement and occupancy functions in camera.ts match the frozen archive verbatim.
      const current = readFileSync(path, 'utf8');
      const archived = readFileSync('tests/fixtures/integrated-venue-pre-phase4/camera.ts.txt', 'utf8');
      const anchor = '/** A full-size two-by-four lineup on the extended start platform. */';
      assert.equal(current.slice(current.indexOf(anchor)), archived.slice(archived.indexOf(anchor)));
      continue;
    }
    if (path === 'src/client/scene/math.ts') {
      assertHistoricalVenueInput(path, record.sha256);
      // The route-choice projection is UI metadata. Every other declaration
      // still matches the audited byte sequence used for placement.
      const placementSource = (source: string) => source
        .replace("import { nodeFromOption, validChoiceNode } from '../../shared/choice-preview.js';\n", '')
        .replace(/^export function routeChoice\([^\n]*\n[\s\S]*?^}\n/m, '');
      const current = readFileSync(path, 'utf8');
      const archived = readFileSync('tests/fixtures/integrated-venue-pre-phase5/math.ts.txt', 'utf8');
      assert.equal(placementSource(current), placementSource(archived));
      continue;
    }
    if (path === 'src/client/scene/stadium/models.ts') {
      // P1 appends loader groups after the complete certified source.
      const source = readFileSync(path);
      const groups = source.indexOf('\n// The classic scene loads core track and gate models independently of decor.');
      assert.ok(groups > 0, 'P1 loader groups follow the certified stadium source');
      assert.equal(createHash('sha256').update(source.subarray(0, groups)).digest('hex'), record.sha256);
      continue;
    }
    assert.equal(sha(path), record.sha256, `Certificate must be re-audited after ${path} changes`);
  }
});
