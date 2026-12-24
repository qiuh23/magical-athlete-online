import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Box3, LoadingManager, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import manifest from '../public/models/carnival-v1/manifest.json' with { type: 'json' };

const kits = [
  {
    file: 'carnival-props-kit.glb', bytes: 1_400_000, triangles: 22_000,
    atlas: 'carnival_pbr_atlas', size: 1024,
    names: [
      'prop_start_light', 'prop_confetti_cannon', 'prop_corner_bumper', 'prop_parasol',
      'prop_bunting_strand', 'prop_trophy_stand', 'prop_toy_shrub', 'prop_speaker_post',
      'prop_tile_star', 'prop_tile_hazard', 'prop_tile_boost', 'prop_tile_warp', 'prop_leader_crown',
    ],
  },
  {
    file: 'mechanism-accents-kit.glb', bytes: 600_000, triangles: 6_500,
    atlas: 'mechanism_pbr_atlas', size: 512,
    names: ['mech_gear_cluster', 'mech_hazard_collar', 'mech_spring_collar', 'mech_status_beacon'],
  },
];

const meshopt = 'EXT_meshopt_compression';
const bulb = 'mech_status_beacon_bulb';
type Part = (typeof manifest.assets)[number]['parts'][number];
// Fixed pre-atlas envelopes. Regenerating the manifest must not bless placement drift.
const originalBounds: Record<string, number[]> = {
  prop_bunting_strand: [-1.73386, 0, -0.13387, 1.73386, 1.60501, 0.13387],
  prop_confetti_cannon: [-0.2355, 0, -0.30703, 0.2355, 0.79036, 0.43616],
  prop_corner_bumper: [-0.87991, 0, -0.23573, 0.87991, 0.39001, 0.1565],
  prop_leader_crown: [-0.18831, 0, -0.164, 0.18831, 0.258, 0.19672],
  prop_parasol: [-0.80579, 0, -0.80579, 0.80579, 1.897, 0.80579],
  prop_speaker_post: [-0.24131, 0, -0.22309, 0.24131, 1.66829, 0.25117],
  prop_start_light: [-0.21, 0, -0.175, 0.21, 1.554, 0.22],
  prop_tile_boost: [-0.16002, 0, -0.073, 0.16313, 0.231, 0.073],
  prop_tile_hazard: [-0.12, 0, -0.12, 0.12, 0.338, 0.12],
  prop_tile_star: [-0.148, 0, -0.073, 0.148, 0.22228, 0.073],
  prop_tile_warp: [-0.13077, 0, -0.124, 0.13197, 0.386, 0.124],
  prop_toy_shrub: [-0.41661, 0, -0.32104, 0.41021, 0.72717, 0.37504],
  prop_trophy_stand: [-0.34548, 0, -0.33536, 0.34548, 1.066, 0.33536],
  mech_gear_cluster: [-0.18299, 0, -0.0215, 0.18183, 0.26243, 0.05583],
  mech_hazard_collar: [-0.29, 0, -0.29, 0.29, 0.091, 0.29],
  mech_spring_collar: [-0.151, 0, -0.158, 0.151, 0.2, 0.158],
  mech_status_beacon: [-0.111, 0, -0.111, 0.111, 0.262, 0.111],
};
const lenses: Record<string, string> = {
  red: 'f44735', yellow: 'ffda27', go: '38d67a', beacon_lens: 'ffda27',
};

function checkFinish(material: MeshStandardMaterial, atlas: string) {
  const { name, color, roughness, metalness } = material;
  const near = (value: number, target: number) => assert.ok(Math.abs(value - target) < 1e-6, name);
  assert.ok(material instanceof MeshPhysicalMaterial, name);
  if (name === atlas) {
    near(roughness, 1);
    near(metalness, 1);
    near(material.clearcoat, .22);
    near(material.clearcoatRoughness, .28);
    assert.ok(material.map && material.normalMap && material.roughnessMap && material.metalnessMap && material.aoMap);
    assert.equal(material.roughnessMap, material.metalnessMap);
    assert.equal(new Set([material.map, material.normalMap, material.roughnessMap]).size, 3);
    near(material.normalScale.x, .85);
  } else {
    assert.equal(color.getHexString(), lenses[name], name);
    near(metalness, 0);
    near(roughness, .22);
    near(material.clearcoat, .45);
    assert.ok(material.emissive.isColor);
    for (const map of [material.map, material.normalMap, material.roughnessMap, material.metalnessMap, material.aoMap]) {
      assert.equal(map, null);
    }
  }
}

for (const kit of kits) test(kit.file + ' preserves the carnival kit placement and shipping contract', async () => {
  const asset = manifest.assets.find(entry => entry.file === kit.file);
  assert.ok(asset);
  const bytes = readFileSync('public/models/carnival-v1/' + kit.file);
  assert.equal(bytes.readUInt32LE(0), 0x46546c67);
  assert.equal(bytes.readUInt32LE(4), 2);
  assert.equal(bytes.readUInt32LE(16), 0x4e4f534a);
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  assert.ok(bytes.length < kit.bytes);
  assert.equal(asset.bytes, bytes.length);
  assert.equal(asset.sha256, createHash('sha256').update(bytes).digest('hex'));

  const end = 20 + bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.toString('utf8', 20, end));
  assert.equal(bytes.readUInt32LE(end + 4), 0x004e4942);
  const bin = bytes.subarray(end + 8);
  assert.equal(bin.length, bytes.readUInt32LE(end));
  for (const extension of [meshopt, 'EXT_texture_webp']) {
    assert.ok(json.extensionsRequired.includes(extension), extension);
  }
  for (const buffer of json.buffers) assert.equal(buffer.uri, undefined);
  assert.ok(json.images.length >= 2);
  const images = [], imageViews = new Set<number>();
  for (const { name, uri, mimeType, bufferView } of json.images) {
    assert.equal(uri, undefined);
    assert.equal(mimeType, 'image/webp');
    assert.ok(Number.isInteger(bufferView) && json.bufferViews[bufferView]);
    const { buffer, byteOffset = 0, byteLength } = json.bufferViews[bufferView];
    assert.equal(buffer, 0);
    assert.ok(byteOffset >= 0 && byteLength > 12 && byteOffset + byteLength <= bin.length);
    assert.equal(bin.toString('ascii', byteOffset, byteOffset + 4), 'RIFF');
    assert.equal(bin.toString('ascii', byteOffset + 8, byteOffset + 12), 'WEBP');
    imageViews.add(bufferView);
    images.push({ name: name ?? '', mimeType, bufferView, width: kit.size, height: kit.size, bytes: byteLength });
  }
  assert.equal(imageViews.size, 3);
  assert.equal(images.length, 3);
  assert.ok('images' in asset);
  assert.deepEqual(asset.images, images);
  const atlas = json.materials.find((m: { name: string }) => m.name === kit.atlas);
  const source = (ref: { index: number }) => json.textures[ref.index].extensions.EXT_texture_webp.source;
  const orm = source(atlas.pbrMetallicRoughness.metallicRoughnessTexture);
  assert.equal(source(atlas.occlusionTexture), orm);
  assert.deepEqual([source(atlas.pbrMetallicRoughness.baseColorTexture), orm, source(atlas.normalTexture)].sort(), [0, 1, 2]);
  assert.ok(json.bufferViews.length > imageViews.size);
  for (const [index, view] of json.bufferViews.entries()) {
    if (imageViews.has(index)) continue;
    const compressed = view.extensions?.[meshopt];
    assert.equal(compressed?.buffer, 0);
    const offset = compressed.byteOffset ?? 0;
    assert.ok(offset >= 0 && compressed.byteLength > 0 && offset + compressed.byteLength <= bin.length);
  }
  for (const accessor of json.accessors) assert.ok(json.bufferViews[accessor.bufferView]?.extensions?.[meshopt]);

  const manager = new LoadingManager().setURLModifier(url => { throw Error('Unexpected resource ' + url); });
  const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
  loader.register(() => ({ name: 'EXT_texture_webp', loadTexture: async () => new Texture() }));
  const { scene } = await loader.parseAsync(Uint8Array.from(bytes).buffer, '');
  scene.updateMatrixWorld(true);
  assert.deepEqual(scene.children.map(child => child.name).sort(), [...kit.names].sort());
  assert.deepEqual(asset.parts.map(part => part.name).sort(), [...kit.names].sort());
  const identity = new Matrix4();
  let total = 0;
  for (const node of scene.children) {
    const part: Part | undefined = asset.parts.find(item => item.name === node.name);
    assert.ok(part);
    assert.deepEqual(node.position.toArray(), [0, 0, 0]);
    assert.deepEqual(node.quaternion.toArray(), [0, 0, 0, 1]);
    assert.deepEqual(node.scale.toArray(), [1, 1, 1]);
    assert.ok(node.matrix.equals(identity) && node.matrixWorld.equals(identity), node.name);
    assert.equal(part.pivotY, node.position.y);

    const box = new Box3().setFromObject(node, true);
    const size = box.getSize(new Vector3());
    assert.ok(size.toArray().every(v => Number.isFinite(v) && v > 0), node.name);
    assert.ok(Math.abs(box.min.y) < .002, node.name);
    assert.deepEqual(part.bounds, { min: box.min.toArray(), max: box.max.toArray() });
    const envelope = [...box.min.toArray(), ...box.max.toArray()];
    assert.ok(envelope.every((v, i) => Math.abs(v - originalBounds[node.name][i]) < .002), node.name);
    let triangles = 0;
    const finishes: string[] = [];
    const meshes: string[] = [];
    node.traverse(child => {
      if (!(child instanceof Mesh)) return;
      meshes.push(child.name);
      const { geometry, material } = child;
      assert.ok(material instanceof MeshStandardMaterial);
      finishes.push(material.name);
      checkFinish(material, kit.atlas);
      if (material.name === kit.atlas) {
        const uv = geometry.attributes.uv;
        assert.ok(uv && uv.count === geometry.attributes.position.count, child.name);
        for (let i = 0; i < uv.count; i++) {
          assert.ok(uv.getX(i) >= 0 && uv.getX(i) <= 1 && uv.getY(i) >= 0 && uv.getY(i) <= 1, child.name);
        }
      } else if (material.name === 'beacon_lens') {
        assert.equal(child.name, bulb);
      } else {
        assert.equal(child.name, 'prop_start_light_' + material.name);
      }
      assert.ok(geometry.index && geometry.index.count % 3 === 0);
      assert.equal(geometry.attributes.normal.count, geometry.attributes.position.count);
      const normal = new Vector3();
      for (let i = 0; i < geometry.attributes.normal.count; i++) {
        assert.ok(Math.abs(normal.fromBufferAttribute(geometry.attributes.normal, i).length() - 1) < .03, child.name);
      }
      const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
      const pos = geometry.attributes.position;
      for (let i = 0; i < geometry.index.count; i += 3) {
        a.fromBufferAttribute(pos, geometry.index.getX(i));
        b.fromBufferAttribute(pos, geometry.index.getX(i + 1));
        c.fromBufferAttribute(pos, geometry.index.getX(i + 2));
        assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() > 0, child.name);
      }
      triangles += geometry.index.count / 3;
    });
    const signals = node.name === 'prop_start_light' ? ['red', 'yellow', 'go']
      : node.name === 'mech_status_beacon' ? ['beacon_lens'] : [];
    assert.deepEqual(finishes.sort(), [kit.atlas, ...signals].sort(), node.name);
    assert.deepEqual(meshes, part.meshes);
    assert.ok(triangles > 0);
    assert.equal(triangles, part.triangles);
    total += triangles;
  }
  assert.equal(total, asset.triangles);
  assert.ok(total < kit.triangles);
  const box = new Box3().setFromObject(scene, true);
  assert.deepEqual(asset.bounds, { min: box.min.toArray(), max: box.max.toArray() });
  if (kit.names.includes('mech_status_beacon')) {
    const lamp = scene.getObjectByName('mech_status_beacon')?.getObjectByName(bulb);
    assert.ok(lamp instanceof Mesh && lamp.material instanceof MeshStandardMaterial);
    scene.traverse(node => {
      if (node instanceof Mesh && node !== lamp) assert.notEqual(node.material, lamp.material);
    });
  }
});
