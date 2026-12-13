import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { Box3, LoadingManager, MeshStandardMaterial, SkinnedMesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { ORIGINAL_CHARACTERS } from '../src/shared/characters.js';

const ids = ORIGINAL_CHARACTERS.map(c => c.id).sort();
const folder = new URL('../public/models/original/', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('manifest.json', folder), 'utf8'));
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

test('original catalog identifies its editable source and exactly two GLBs per character', async () => {
  assert.equal(manifest.edition, 'original');
  assert.equal(manifest.source, 'assets/blender/toy-racers.blend');
  assert.equal(sha(await readFile(manifest.source)), manifest.sourceSha256);
  assert.match(manifest.generator, /^Blender 5\./);
  assert.equal(ids.length, 36);
  assert.deepEqual(manifest.models.map((m: {id: string}) => m.id).sort(), ids);
  assert.deepEqual((await readdir(folder)).filter(f => f.endsWith('.glb')).sort(),
    ids.flatMap(id => [id + '.glb', id + '-economy.glb']).sort());
});

for (const variant of [
  { suffix: '', bytes: 2.25 * 1024 * 1024, triangles: 220_000, modelBytes: 65_536, modelTriangles: 10_000 },
  { suffix: '-economy', bytes: 1.25 * 1024 * 1024, triangles: 80_000, modelBytes: 49_152, modelTriangles: 4_000 },
]) test(`standalone original${variant.suffix} rigs meet shipping, geometry and animation contracts`, async () => {
  const manager = new LoadingManager().setURLModifier(url => { throw Error('External asset dependency: ' + url); });
  const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
  const palette = new Set<string>();
  let totalBytes = 0, totalTriangles = 0;
  for (const model of manifest.models) {
    const { id } = model;
    const record = variant.suffix ? model.economy : model;
    const file = id + variant.suffix + '.glb';
    assert.equal(model.node, 'toy_' + id);
    assert.equal(model.assetVersion, manifest.assetVersion);
    assert.equal(record.url, '/models/original/' + file);
    assert.equal(model.economy.reductionPct, 100 * (1 - model.economy.triangles / model.triangles));
    assert.equal(model.bones, model.economy.bones);
    const bytes = await readFile(new URL(file, folder));
    assert.equal(sha(bytes), record.glbSha256, file);
    assert.equal(bytes.length, record.bytes);
    assert.ok(bytes.length < variant.modelBytes, file);
    totalBytes += bytes.length;
    assert.equal(bytes.readUInt32LE(0), 0x46546c67);
    assert.equal(bytes.readUInt32LE(4), 2);
    assert.equal(bytes.readUInt32LE(8), bytes.length);
    assert.equal(bytes.readUInt32LE(16), 0x4e4f534a);
    const { scene, animations, parser } = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
    const json = parser.json;
    assert.ok(json.buffers.every((buffer: { uri?: string }) => !buffer.uri));
    assert.equal(json.images?.length ?? 0, 0);
    assert.ok(json.extensionsRequired.includes('EXT_meshopt_compression'));
    assert.ok(json.extensionsRequired.includes('KHR_mesh_quantization'));
    assert.equal(json.meshes.length, 1);
    assert.equal(json.meshes[0].primitives.length, 1);
    const position = json.accessors[json.meshes[0].primitives[0].attributes.POSITION];
    assert.equal(position.componentType, 5122);
    assert.equal(position.normalized, true);
    assert.ok(json.bufferViews[position.bufferView].extensions.EXT_meshopt_compression);
    assert.equal(json.materials.length, 1);
    palette.add(JSON.stringify(json.materials[0]));
    assert.deepEqual(scene.children.map(o => o.name), [model.node]);
    const root = scene.children[0]!;
    assert.deepEqual(root.position.toArray(), [0, 0, 0]);
    assert.deepEqual(root.scale.toArray(), [1, 1, 1]);
    const box = new Box3().setFromObject(root, true);
    const size = box.getSize(new Vector3());
    assert.equal(box.min.y, record.pivotY);
    assert.deepEqual(size.toArray(), record.bounds);
    assert.ok(Math.abs(box.min.y) < .001 && size.x <= .601 && size.z <= .601, file);
    const horizontal = id === 'blimp' || id === 'suckerfish';
    assert.ok(size.y > (horizontal ? .30 : .5) && size.y < 1.016, file);
    if (horizontal) assert.ok(Math.max(size.x, size.z) > .55 && Math.min(size.x, size.z) > .25, file);

    const meshes = root.getObjectsByProperty('isMesh', true);
    assert.equal(meshes.length, 1);
    assert.equal(record.draws, 1);
    const mesh = meshes[0];
    assert.ok(mesh instanceof SkinnedMesh);
    assert.equal(json.skins.length, 1);
    assert.equal(mesh.skeleton.bones.length, record.bones);
    assert.ok(record.bones > 0 && mesh.skeleton.bones.every(b => root.getObjectByName(b.name) === b));
    const tier = mesh.geometry.getAttribute('_mat_tier');
    assert.equal(tier.count, mesh.geometry.getAttribute('position').count);
    assert.deepEqual([...new Set(tier.array)].sort(), [0, .5, 1], file);
    assert.ok(mesh.material instanceof MeshStandardMaterial);
    assert.ok(mesh.material.roughness >= .3 && mesh.material.vertexColors);
    assert.equal(mesh.material.map, null);
    const triangles = mesh.geometry.index!.count / 3;
    assert.equal(triangles, record.triangles);
    assert.ok(triangles > 0 && triangles < variant.modelTriangles, file);
    totalTriangles += triangles;
    assert.deepEqual(animations.map(c => c.name), record.animations);
    assert.deepEqual(animations.map(c => c.name).sort(), ['fall', 'idle', 'move', 'recover', 'skill']);
    for (const clip of animations) {
      assert.ok(clip.duration > 0 && Number.isFinite(clip.duration) && clip.validate());
      assert.ok(clip.tracks.length && clip.tracks.every(t => t.times.every(Number.isFinite) && t.values.every(Number.isFinite)));
    }
  }
  assert.equal(palette.size, 1, 'standalone files use the same vertex-color material');
  assert.ok(totalBytes < variant.bytes && totalTriangles < variant.triangles);
  assert.equal(totalBytes, variant.suffix ? manifest.totalEconomyBytes : manifest.totalBytes);
  assert.equal(totalTriangles, variant.suffix ? manifest.totalEconomyTriangles : manifest.totalTriangles);
});
