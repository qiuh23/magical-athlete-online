import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { Box3, DoubleSide, InstancedMesh, LoadingManager, Matrix4, Mesh, MeshStandardMaterial, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { buildRebuiltPads } from '../src/client/scene/environment/deck-runtime.js';
import { createDisplayMechanism, displayPunchOutlet } from '../src/client/scene/environment/full-coverage.js';
import { environmentUrl, isNaturalMap, mapEnvironmentAssets } from '../src/client/scene/environment/layout.js';
import { boardPoint, trackNodeIds } from '../src/client/scene/math.js';
import { mechanismPadUrl } from '../src/client/scene/mechanisms/models.js';
import { racetrackAssetGroups } from '../src/client/scene/preload-racetrack-assets.js';
import { TRACKS, type TrackId } from '../src/shared/tracks.js';
import environmentManifest from '../public/models/environment-rebuilt-v2/asset-manifest.json' with { type: 'json' };
import reference from './fixtures/integrated-venue-pre-phase2/decoded-assets.json' with { type: 'json' };
import { decodedAssetContract } from './helpers/decoded-asset-contract.js';

const tracks = Object.keys(TRACKS) as TrackId[];
const materials = {
  copper_latch: [[.5840784311294556, .2581828534603119, .09305896610021591], .3499999940395355, .3499999940395355],
  chassis_dark: [[.008568125776946545, .045186202973127365, .05951123684644699], .5400000214576721, 0],
  ocean_shell: [[.02955683507025242, .2015562504529953, .24228112399578094], .3400000035762787, 0],
  inlaid_mark: [[.4969329833984375, .577580451965332, .4910208582878113], .6000000238418579, 0],
  rubber_tread: [[.022173885256052017, .045186202973127365, .05951123684644699], .6800000071525574, 0],
};
type Part = { name: string; vertexStart: number; vertexCount: number; indexStart: number; indexCount: number; hadUV: boolean };
const padMin = new Vector3(-1, -.405, -1.44), padMax = new Vector3(1, .005, 1.21);
const near = (actual: number, target: number, message: string) =>
  assert.ok(Math.abs(actual - target) < 1e-6, `${message}: ${actual} != ${target}`);

async function load(file: string) {
  const bytes = readFileSync(file), jsonLength = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString());
  assert.ok(json.extensionsRequired.includes('EXT_meshopt_compression'), file);
  assert.ok(json.bufferViews.some((view: { extensions?: Record<string, unknown> }) => view.extensions?.EXT_meshopt_compression), file);
  const manager = new LoadingManager().setURLModifier(url => { throw Error(`External dependency in ${file}: ${url}`); });
  const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
  // The Whirly test pins the embedded PNG bytes. Node has no image decoder here.
  if (file.endsWith('/whirly-world.glb')) loader.register(() => ({ name: 'embedded-texture-check', loadTexture: async () => new Texture() }));
  const gltf = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  gltf.scene.updateMatrixWorld(true);
  return gltf;
}

test('both pad LODs preserve material batches, part ranges and the standing plane on all seven tracks', async () => {
  for (const economy of [false, true]) {
    const { scene } = await load('public' + mechanismPadUrl(economy));
    const bounds = new Box3().setFromObject(scene, true), partNames = new Set<string>();
    assert.ok(bounds.min.distanceTo(padMin) < 1e-6);
    assert.ok(bounds.max.distanceTo(padMax) < 1e-6);
    const meshes: Mesh[] = [];
    scene.traverse(node => { if (node instanceof Mesh) meshes.push(node); });
    assert.equal(meshes.length, 5);
    let triangles = 0;
    for (const [key, [color, roughness, metalness]] of Object.entries(materials)) {
      const name = 'Craft_MOD_' + key;
      const mesh = meshes.find(node => node.name === `approved_track_${name}_batch`);
      assert.ok(mesh);
      const { material, geometry } = mesh;
      assert.ok(material instanceof MeshStandardMaterial);
      assert.deepEqual([material.name, material.color.toArray(), material.roughness, material.metalness,
        material.opacity, material.transparent, material.side, material.vertexColors],
      [name, color, roughness, metalness, 1, false, DoubleSide, false]);
      const index = geometry.index, position = geometry.getAttribute('position');
      assert.ok(index);
      let vertex = 0, offset = 0;
      for (const part of mesh.userData.staticSourceParts as Part[]) {
        assert.ok(!partNames.has(part.name), part.name);
        partNames.add(part.name);
        assert.equal(part.vertexStart, vertex, part.name);
        assert.equal(part.indexStart, offset, part.name);
        assert.equal(part.indexCount % 3, 0, part.name);
        assert.equal(part.hadUV, /_axle_fastener|_diagonal_rib/.test(part.name), part.name);
        const partBox = new Box3();
        for (let i = offset; i < offset + part.indexCount; i++) {
          const v = index.getX(i);
          assert.ok(v >= vertex && v < vertex + part.vertexCount, part.name);
          partBox.expandByPoint(new Vector3().fromBufferAttribute(position, v).applyMatrix4(mesh.matrixWorld));
        }
        if (part.name.endsWith('_cap')) near(partBox.max.y, 0, part.name);
        if (part.name.endsWith('_inset_grip')) {
          near(partBox.min.y, 0, part.name);
          near(partBox.max.y, .002, part.name);
        }
        if (part.name.includes('_grip_tick')) {
          near(partBox.min.y, .001, part.name);
          near(partBox.max.y, .005, part.name);
          assert.equal(part.indexCount / 3, economy ? 10 : 12, part.name);
        }
        if (part.name.includes('_axle_fastener')) {
          const uv = geometry.getAttribute('uv');
          for (let i = offset; i < offset + part.indexCount; i += 3) {
            const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
            const area2 = (uv.getX(b) - uv.getX(a)) * (uv.getY(c) - uv.getY(a))
              - (uv.getX(c) - uv.getX(a)) * (uv.getY(b) - uv.getY(a));
            assert.ok(Math.abs(area2) > 1e-9, `${part.name} has a degenerate UV triangle at ${i}`);
          }
        }
        vertex += part.vertexCount;
        offset += part.indexCount;
      }
      assert.equal(vertex, position.count, mesh.name);
      assert.equal(offset, index.count, mesh.name);
      triangles += index.count / 3;
    }
    assert.equal(partNames.size, 37);
    assert.ok(triangles <= (economy ? 1000 : 2000));

    const instance = new Matrix4();
    for (const track of tracks) {
      const ids = trackNodeIds(track), pads = buildRebuiltPads(scene, track, economy);
      assert.equal(pads.children.length, 5);
      let submitted = 0;
      for (const batch of pads.children) {
        assert.ok(batch instanceof InstancedMesh);
        assert.equal(batch.count, ids.length, track);
        assert.ok(batch.boundingSphere && [...batch.boundingSphere.center, batch.boundingSphere.radius].every(Number.isFinite), track);
        const source = meshes.find(mesh => `approved-pad:${mesh.name}` === batch.name)!;
        const local = new Box3().setFromObject(source, true);
        assert.equal(batch.geometry, source.geometry);
        assert.equal(batch.material, source.material);
        submitted += batch.count * batch.geometry.index!.count / 3;
        const positions = batch.geometry.getAttribute('position');
        for (const [i, id] of ids.entries()) {
          const expectedY = boardPoint(id, false, track)[1];
          batch.getMatrixAt(i, instance);
          assert.ok(instance.elements.every(Number.isFinite), `${track}:${id}`);
          const actual = new Box3();
          for (let v = 0; v < positions.count; v++) actual.expandByPoint(new Vector3().fromBufferAttribute(positions, v).applyMatrix4(instance));
          assert.ok([...actual.min, ...actual.max].every(Number.isFinite));
          near(actual.min.y, expectedY + local.min.y, `${track}:${id} ${batch.name} bottom`);
          near(actual.max.y, expectedY + local.max.y, `${track}:${id} ${batch.name} top`);
        }
        batch.dispose();
      }
      if (track === 'boardwalks') {
        assert.equal(ids.length, 59);
        assert.equal(submitted, 59 * triangles);
        assert.ok(submitted <= (economy ? 59000 : 118000));
      }
    }
  }
});

test('all 56 Phase 2A GLBs require Meshopt and decode to finite geometry', async () => {
  const groups = { 'environment-rebuilt-v2': 22, 'stadium-v7': 19, mechanisms: 9, 'floodlights-rebuilt-v3': 5 };
  const paths = Object.entries(groups).flatMap(([directory, count]) => {
    const files = readdirSync(`public/models/${directory}`).filter(name => name.endsWith('.glb'));
    assert.equal(files.length, count, directory);
    return files.map(name => `public/models/${directory}/${name}`);
  });
  paths.push('public/models/tracks/whirly-world.glb');
  for (const path of paths) {
    const { scene } = await load(path);
    const bounds = new Box3().setFromObject(scene, true);
    assert.ok(!bounds.isEmpty() && [...bounds.min, ...bounds.max].every(Number.isFinite), path);
  }
});

test('environment manifest Git blob SHA-1 values identify all 22 shipping GLBs', () => {
  const directory = 'public/models/environment-rebuilt-v2';
  const files = readdirSync(directory).filter(name => name.endsWith('.glb'));
  assert.equal(files.length, 22);
  assert.deepEqual(environmentManifest.assets.map(asset => asset.file).sort(), files.sort());
  const hashes = execFileSync('git', ['hash-object', ...environmentManifest.assets.map(asset => `${directory}/${asset.file}`)], { encoding: 'utf8' });
  assert.deepEqual(hashes.trim().split('\n'), environmentManifest.assets.map(asset => asset.git_blob_sha1));
});

test('the seven mechanism rigs and five floodlight parts retain exact decoded vertices, joints and clips', async () => {
  for (const [path, expected] of Object.entries(reference.assets)) {
    if (!/^public\/models\/(mechanisms|floodlights-rebuilt-v3)\//.test(path)) continue;
    assert.deepEqual(decodedAssetContract(await load(path)), expected, path);
  }
});

test('native and R1 punch outlets retain the original t=.22 release coordinates', async () => {
  for (const [variant, file] of [
    ['punch', 'punch_outboard_joint.glb'], ['punch-r1', 'punch-rebuild-r1.glb'],
  ] as const) {
    const gltf = await load(`public/models/mechanisms/${file}`);
    const model = createDisplayMechanism(variant, gltf.scene, gltf.animations[0]);
    try {
      model.sample(.22, true);
      const displacement = displayPunchOutlet(model.object).distanceTo(new Vector3().fromArray(reference.punchOutlets[variant]));
      assert.ok(displacement <= 1e-9, `${variant} outlet displacement: ${displacement} m`);
    } finally {
      model.dispose();
    }
  }
});

test('natural map requests contain only base and landscape in preload and mount order', () => {
  for (const track of tracks.filter(isNaturalMap)) {
    const names = mapEnvironmentAssets(track);
    assert.deepEqual(names, [`${track}_base`, `${track}_landscape_reexport_v1`]);
    assert.deepEqual(racetrackAssetGroups(track, false, '?environment=1&mechanisms=1')[1], names.map(environmentUrl));
  }
});
