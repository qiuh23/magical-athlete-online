// Blender 5.3 does the compression. Validate both staged GLBs before publishing either.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Box3, Matrix4, Mesh, MeshStandardMaterial, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const output = resolve(root, 'public/models/carnival-v1');
const meshopt = 'EXT_meshopt_compression';
const webp = 'EXT_texture_webp';
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
// Replace r186's built-in WebP handler by name, before it requests self.URL in Node.
loader.register(() => ({ name: webp, loadTexture: async () => new Texture() }));

const kits = [
  {
    file: 'carnival-props-kit.glb', bytes: 1_400_000, triangles: 22_000, size: 1024,
    atlas: 'carnival_pbr_atlas',
    names: [
      'prop_start_light', 'prop_confetti_cannon', 'prop_corner_bumper', 'prop_parasol',
      'prop_bunting_strand', 'prop_trophy_stand', 'prop_toy_shrub', 'prop_speaker_post',
      'prop_tile_star', 'prop_tile_hazard', 'prop_tile_boost', 'prop_tile_warp', 'prop_leader_crown',
    ],
  },
  {
    file: 'mechanism-accents-kit.glb', bytes: 600_000, triangles: 6_500, size: 512,
    atlas: 'mechanism_pbr_atlas',
    names: ['mech_gear_cluster', 'mech_hazard_collar', 'mech_spring_collar', 'mech_status_beacon'],
  },
];

function webpDimensions(data) {
  assert.equal(data.toString('ascii', 0, 4), 'RIFF');
  assert.equal(data.readUInt32LE(4) + 8, data.length);
  assert.equal(data.toString('ascii', 8, 12), 'WEBP');
  switch (data.toString('ascii', 12, 16)) {
    case 'VP8 ':
      assert.equal(data.readUIntBE(23, 3), 0x9d012a);
      return [data.readUInt16LE(26) & 0x3fff, data.readUInt16LE(28) & 0x3fff];
    case 'VP8L': {
      assert.equal(data[20], 0x2f);
      const bits = data.readUInt32LE(21);
      return [1 + (bits & 0x3fff), 1 + ((bits >>> 14) & 0x3fff)];
    }
    case 'VP8X':
      return [1 + data.readUIntLE(24, 3), 1 + data.readUIntLE(27, 3)];
    default:
      throw Error('Invalid WebP chunk');
  }
}

function inspect(bytes, kit) {
  assert.equal(bytes.readUInt32LE(0), 0x46546c67);
  assert.equal(bytes.readUInt32LE(4), 2);
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  assert.equal(bytes.readUInt32LE(16), 0x4e4f534a);
  const end = 20 + bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.toString('utf8', 20, end));
  assert.equal(bytes.readUInt32LE(end + 4), 0x004e4942);
  const bin = bytes.subarray(end + 8);
  assert.equal(bin.length, bytes.readUInt32LE(end));
  for (const ext of [meshopt, webp]) assert.ok(json.extensionsRequired.includes(ext), ext);
  for (const buffer of json.buffers) assert.equal(buffer.uri, undefined);
  const slice = ({ buffer, byteOffset = 0, byteLength }) => {
    assert.equal(buffer, 0);
    assert.ok(Number.isInteger(byteOffset) && byteOffset >= 0);
    assert.ok(Number.isInteger(byteLength) && byteLength > 0 && byteOffset + byteLength <= bin.length);
    return bin.subarray(byteOffset, byteOffset + byteLength);
  };

  assert.equal(json.images.length, 3, kit.file);
  const imageViews = new Set();
  const images = json.images.map(({ name, mimeType, bufferView, uri }) => {
    assert.equal(uri, undefined);
    assert.equal(mimeType, 'image/webp');
    assert.ok(Number.isInteger(bufferView) && json.bufferViews[bufferView]);
    assert.ok(!imageViews.has(bufferView));
    imageViews.add(bufferView);
    const data = slice(json.bufferViews[bufferView]);
    const [width, height] = webpDimensions(data);
    assert.deepEqual([width, height], [kit.size, kit.size]);
    return { name: name ?? '', mimeType, bufferView, width, height, bytes: data.length };
  });
  const material = json.materials.find(m => m.name === kit.atlas);
  const pbr = material.pbrMetallicRoughness;
  const source = ref => json.textures[ref.index].extensions[webp].source;
  const orm = source(pbr.metallicRoughnessTexture);
  assert.equal(source(material.occlusionTexture), orm);
  assert.deepEqual([source(pbr.baseColorTexture), orm, source(material.normalTexture)].sort(), [0, 1, 2]);

  assert.ok(json.bufferViews.length > imageViews.size);
  for (const [index, view] of json.bufferViews.entries()) {
    if (imageViews.has(index)) continue;
    const compressed = view.extensions?.[meshopt];
    assert.ok(compressed, 'Missing Meshopt on geometry view ' + index);
    slice(compressed);
  }
  for (const accessor of json.accessors) {
    assert.ok(json.bufferViews[accessor.bufferView]?.extensions?.[meshopt]);
  }
  return images;
}

function bounds(node) {
  const { min, max } = new Box3().setFromObject(node, true);
  assert.ok([...min.toArray(), ...max.toArray()].every(Number.isFinite), node.name);
  assert.ok(min.x < max.x && min.y < max.y && min.z < max.z, node.name);
  assert.ok(Math.abs(min.y) < .002, node.name);
  return { min: min.toArray(), max: max.toArray() };
}

function checkGeometry({ geometry, name }) {
  const { index, attributes: { position, normal } } = geometry;
  assert.ok(index && index.count > 0 && index.count % 3 === 0, name);
  assert.equal(normal.count, position.count, name);
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  for (let i = 0; i < normal.count; i++) {
    assert.ok(Math.abs(a.fromBufferAttribute(normal, i).length() - 1) < .03, name);
  }
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(position, index.getX(i));
    b.fromBufferAttribute(position, index.getX(i + 1));
    c.fromBufferAttribute(position, index.getX(i + 2));
    assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() > 0, name + ' degenerate triangle ' + i / 3);
  }
  return index.count / 3;
}

function measure(node, atlas) {
  const identity = new Matrix4();
  assert.ok(node.matrix.equals(identity) && node.matrixWorld.equals(identity), node.name);
  let triangles = 0;
  const meshes = [], finishes = [];
  node.traverse(child => {
    if (!(child instanceof Mesh)) return;
    const { geometry, material } = child;
    assert.ok(material instanceof MeshStandardMaterial);
    triangles += checkGeometry(child);
    if (material.name === atlas) {
      assert.ok(geometry.attributes.uv && material.map && material.normalMap &&
        material.roughnessMap && material.metalnessMap && material.aoMap, child.name);
    } else {
      assert.equal(material.map, null);
      assert.equal(child.name, material.name === 'beacon_lens'
        ? 'mech_status_beacon_bulb' : 'prop_start_light_' + material.name);
    }
    finishes.push(material.name);
    meshes.push(child.name);
  });
  const lenses = node.name === 'prop_start_light' ? ['red', 'yellow', 'go']
    : node.name === 'mech_status_beacon' ? ['beacon_lens'] : [];
  assert.deepEqual(finishes.sort(), [atlas, ...lenses].sort(), node.name);
  return { name: node.name, pivotY: node.position.y, bounds: bounds(node), triangles, meshes };
}

const manifest = { version: 1, units: 'm', up: '+Y', forward: '+Z', assets: [] };
const verified = new Map();
for (const kit of kits) {
  const { file } = kit;
  const bytes = await readFile(resolve(root, 'tmp/carnival-v1', file));
  assert.ok(bytes.length < kit.bytes, file + ' exceeds byte budget');
  const images = inspect(bytes, kit);
  const { scene } = await loader.parseAsync(Uint8Array.from(bytes).buffer, '');
  scene.updateMatrixWorld(true);
  assert.deepEqual(scene.children.map(child => child.name).sort(), [...kit.names].sort());
  const parts = scene.children.map(node => measure(node, kit.atlas));
  const triangles = parts.reduce((sum, p) => sum + p.triangles, 0);
  assert.ok(triangles > 0 && triangles < kit.triangles, file + ' triangle budget');
  manifest.assets.push({
    file, sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length,
    triangles, bounds: bounds(scene), pivotY: scene.position.y, images, parts,
  });
  verified.set(file, bytes);
  console.log(file, bytes.length, 'bytes,', triangles, 'triangles,', parts.length, 'parts');
}
await mkdir(output, { recursive: true });
for (const [file, bytes] of verified) await writeFile(resolve(output, file), bytes);
await writeFile(resolve(output, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
