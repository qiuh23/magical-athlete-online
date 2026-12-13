import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Box3, LoadingManager, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import manifest from '../public/models/carnival-v1/manifest.json' with { type: 'json' };

const kits = [
  {
    file: 'carnival-props-kit.glb', bytes: 260_000, triangles: 22_000,
    names: [
      'prop_start_light', 'prop_confetti_cannon', 'prop_corner_bumper', 'prop_parasol',
      'prop_bunting_strand', 'prop_trophy_stand', 'prop_toy_shrub', 'prop_speaker_post',
      'prop_tile_star', 'prop_tile_hazard', 'prop_tile_boost', 'prop_tile_warp', 'prop_leader_crown',
    ],
  },
  {
    file: 'mechanism-accents-kit.glb', bytes: 90_000, triangles: 6_500,
    names: ['mech_gear_cluster', 'mech_hazard_collar', 'mech_spring_collar', 'mech_status_beacon'],
  },
];

const meshopt = 'EXT_meshopt_compression';
const bulb = 'mech_status_beacon_bulb';
type Part = (typeof manifest.assets)[number]['parts'][number];
const colors: Record<string, string> = {
  red: 'f44735', yellow: 'ffda27', blue: '254de4', mint: '59b898', pink: 'f6a8d0',
  cream: 'fffdf4', ink: '25464c', go: '38d67a', leaf: '68b048', lime: '8cd05a',
  mat: 'f5ead4', coral: 'ee6850', wood: 'd8b282', oak: 'c79d68', gold: 'f2be42',
  steel: '9fb0b5', beacon_lens: 'ffda27',
};

function checkFinish(material: MeshStandardMaterial) {
  const { name, color, roughness, metalness } = material;
  assert.equal(color.getHexString(), colors[name], name);
  const near = (value: number, target: number) => assert.ok(Math.abs(value - target) < 1e-6, name);
  near(metalness, name === 'gold' ? .68 : name === 'steel' ? .62 : 0);
  if (name === 'gold' || name === 'steel') near(roughness, name === 'gold' ? .28 : .34);
  else if (name === 'wood' || name === 'oak') near(roughness, .56);
  else if (name === 'mat' || name === 'coral') assert.ok(roughness >= .68 && roughness <= .74);
  else assert.ok(roughness >= .34 && roughness <= .42);
}

for (const kit of kits) test(kit.file + ' preserves the carnival kit placement and shipping contract', async () => {
  const asset = manifest.assets.find(entry => entry.file === kit.file);
  assert.ok(asset);
  const bytes = readFileSync('public/models/carnival-v1/' + kit.file);
  assert.equal(bytes.readUInt32LE(0), 0x46546c67);
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  assert.ok(bytes.length < kit.bytes);
  assert.equal(asset.bytes, bytes.length);
  assert.equal(asset.sha256, createHash('sha256').update(bytes).digest('hex'));

  const json = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  for (const extension of [meshopt, 'KHR_mesh_quantization']) {
    assert.ok(json.extensionsRequired.includes(extension), extension);
  }
  assert.equal(json.images?.length ?? 0, 0);
  assert.equal(json.textures?.length ?? 0, 0);
  for (const buffer of json.buffers) assert.equal(buffer.uri, undefined);
  assert.ok(json.bufferViews.length > 0);
  for (const view of json.bufferViews) {
    const compressed = view.extensions?.[meshopt];
    assert.equal(compressed?.buffer, 0);
    assert.ok(compressed.byteLength > 0);
  }

  const manager = new LoadingManager().setURLModifier(url => { throw Error('Unexpected resource ' + url); });
  const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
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
    let triangles = 0;
    const meshes: string[] = [];
    node.traverse(child => {
      if (!(child instanceof Mesh)) return;
      meshes.push(child.name);
      const { geometry, material } = child;
      assert.ok(material instanceof MeshStandardMaterial);
      checkFinish(material);
      assert.ok(geometry.index && geometry.index.count % 3 === 0);
      assert.ok(geometry.attributes.position.normalized, child.name);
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
