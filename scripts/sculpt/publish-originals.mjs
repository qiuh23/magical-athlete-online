// Run from the repository root after finalize-stage, or pass --from-bundles DIR
// to migrate a Phase 6 catalog (the two GLBs and their matching manifests).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { measure, sha256, writeManifest } from './measure-shipping.ts';

const folder = 'public/models/original';
const stage = 'tmp/sculpt-stage';
const extension = 'EXT_meshopt_compression';
const readJson = async path => JSON.parse(await readFile(path, 'utf8'));
const align = length => (length + 3) & ~3;
const clips = ['fall', 'idle', 'move', 'recover', 'skill'];

function parse(bytes) {
  assert.equal(bytes.readUInt32LE(0), 0x46546c67);
  assert.equal(bytes.readUInt32LE(8), bytes.length);
  const end = 20 + bytes.readUInt32LE(12);
  return { json: JSON.parse(bytes.toString('utf8', 20, end)), bin: bytes.subarray(end + 8) };
}

function encode(json, bin) {
  const text = Buffer.from(JSON.stringify(json));
  const end = 20 + align(text.length);
  const bytes = Buffer.alloc(end + 8 + align(bin.length));
  [0x46546c67, 2, bytes.length, end - 20, 0x4e4f534a].forEach((v, i) => bytes.writeUInt32LE(v, i * 4));
  text.copy(bytes, 20);
  bytes.fill(32, 20 + text.length, end);
  bytes.writeUInt32LE(align(bin.length), end);
  bytes.writeUInt32LE(0x004e4942, end + 4);
  bin.copy(bytes, end + 8);
  return bytes;
}

// The old catalog shares index, animation and inverse-bind views across rigs.
// Slice decoded integer/float bytes directly. Never re-quantize or resample.
async function catalog(path) {
  const require = createRequire(import.meta.url);
  // Full Blender toolchain or the workspace's existing pnpm Meshopt package.
  const paths = [process.env.SCULPT_NODE_MODULES ?? '.tools/sculpt/node_modules', 'node_modules/.pnpm'];
  const { MeshoptDecoder, MeshoptEncoder } = require(require.resolve('meshoptimizer', { paths }));
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const manifest = await readJson(path + '.manifest.json');
  const bytes = await readFile(path + '.glb');
  assert.equal(sha256(bytes), manifest.glbSha256);
  const { json: src, bin } = parse(bytes);
  const decoded = new Map();
  function packView(view, accessors) {
    const ext = view.extensions[extension];
    const { byteOffset, byteLength, count, byteStride, mode } = ext;
    const packed = bin.subarray(byteOffset, byteOffset + byteLength);
    if (accessors.length === 1 && accessors[0].count === count) return { data: packed, mode };
    assert.ok(!ext.filter, 'Shared views must use raw fixed-grid data');
    if (!decoded.has(view)) {
      const raw = Buffer.alloc(view.byteLength);
      MeshoptDecoder.decodeGltfBuffer(raw, count, byteStride, packed, mode);
      decoded.set(view, raw);
    }
    const slices = [];
    let offset = 0;
    for (const a of accessors) {
      const length = a.count * byteStride;
      slices.push(decoded.get(view).subarray(a.byteOffset, a.byteOffset + length));
      a.byteOffset = offset;
      offset += length;
    }
    const raw = Buffer.concat(slices);
    // Triangle encoders may rotate a triangle's first index. Preserve even
    // that ordering when a fresh encoder starts with a different index cache.
    for (const encoding of mode === 'TRIANGLES' ? ['TRIANGLES', 'INDICES'] : [mode]) {
      const result = MeshoptEncoder.encodeGltfBuffer(raw, offset / byteStride, byteStride, encoding);
      const check = Buffer.alloc(offset);
      MeshoptDecoder.decodeGltfBuffer(check, offset / byteStride, byteStride, result, encoding);
      if (raw.equals(check)) return { data: result, mode: encoding };
    }
    throw Error('Meshopt round trip changed accessor bytes');
  }

  function extract(id) {
    const indices = [];
    function visit(index) {
      indices.push(index);
      src.nodes[index].children?.forEach(visit);
    }
    const root = src.nodes.findIndex(n => n.name === 'toy_' + id);
    assert.ok(root !== -1, 'Missing root for ' + id);
    visit(root);
    const local = index => {
      const i = indices.indexOf(index);
      assert.ok(i >= 0, id + ' references a foreign joint');
      return i;
    };
    const nodes = indices.map(i => structuredClone(src.nodes[i]));
    for (const n of nodes) if (n.children) n.children = n.children.map(local);
    const actor = nodes.find(n => n.mesh !== undefined);
    const mesh = structuredClone(src.meshes[actor.mesh]);
    const skin = structuredClone(src.skins[actor.skin]);
    actor.mesh = actor.skin = 0;
    skin.joints = skin.joints.map(local);
    if (skin.skeleton !== undefined) skin.skeleton = local(skin.skeleton);
    const used = new Map();
    function accessor(index) {
      if (!used.has(index)) used.set(index, used.size);
      return used.get(index);
    }
    skin.inverseBindMatrices = accessor(skin.inverseBindMatrices);
    const primitive = mesh.primitives[0];
    primitive.indices = accessor(primitive.indices);
    for (const key of Object.keys(primitive.attributes)) primitive.attributes[key] = accessor(primitive.attributes[key]);
    const animations = structuredClone(src.animations.filter(a => clips.some(name => a.name === id + '-' + name)));
    for (const animation of animations) {
      const unique = new Map();
      const samplers = [];
      for (const channel of animation.channels) {
        channel.target.node = local(channel.target.node);
        const sampler = animation.samplers[channel.sampler];
        const key = JSON.stringify(sampler);
        if (!unique.has(key)) {
          unique.set(key, samplers.length);
          const { input, output, interpolation } = sampler;
          samplers.push({ input: accessor(input), output: accessor(output), interpolation: interpolation === 'LINEAR' ? undefined : interpolation });
        }
        channel.sampler = unique.get(key);
      }
      animation.samplers = samplers;
    }
    const accessors = Array.from(used.keys(), i => ({ ...src.accessors[i] }));
    const bufferViews = [], parts = [];
    let compressed = 0, fallback = 0;
    for (const [index, group] of Map.groupBy(accessors, a => a.bufferView)) {
      const view = src.bufferViews[index];
      const { data, mode } = packView(view, group);
      const ext = { ...view.extensions[extension], mode, byteOffset: compressed, byteLength: data.length };
      ext.count = group.reduce((sum, a) => sum + a.count, 0);
      for (const a of group) {
        a.bufferView = bufferViews.length;
        if (!a.normalized) delete a.normalized;
        if (!a.byteOffset) delete a.byteOffset;
      }
      const byteLength = ext.count * ext.byteStride;
      bufferViews.push({ ...view, byteOffset: fallback, byteLength, extensions: { [extension]: ext } });
      parts.push(data, Buffer.alloc(align(data.length) - data.length));
      compressed += align(data.length);
      fallback += align(byteLength);
    }
    const buffers = [{ byteLength: compressed }, { ...src.buffers[1], byteLength: fallback }];
    return { json: { ...src, scenes: [{ nodes: [0] }], nodes, meshes: [mesh], skins: [skin], animations, accessors, bufferViews, buffers }, bin: Buffer.concat(parts) };
  }
  return { extract, manifest };
}

const legacy = process.argv[2] === '--from-bundles' && process.argv[3];
assert.ok(process.argv.length === 2 || legacy, 'Usage: publish-originals.mjs [--from-bundles DIR]');
const registry = (await readJson('scripts/sculpt/character-registry.json')).filter(r => r.edition === 'original');
assert.equal(new Set(registry.map(r => r.id)).size, 36);
const tiers = ['', '-economy'];
const catalogs = legacy && await Promise.all(tiers.map(s => catalog(resolve(legacy, 'toy-racers' + s))));
const files = new Map(), models = [];
for (const { id, motionProfile } of registry) {
  const reference = catalogs ? catalogs[0].manifest.models.find(m => m.id === id) : await readJson(stage + '/' + id + '.json');
  const records = [];
  for (const [index, suffix] of tiers.entries()) {
    const file = id + suffix + '.glb';
    const { json, bin } = catalogs ? catalogs[index].extract(id) : parse(await readFile(stage + '/' + file));
    for (const clip of json.animations) if (clip.name.startsWith(id + '-')) clip.name = clip.name.slice(id.length + 1);
    assert.deepEqual(json.animations.map(a => a.name).sort(), clips);
    const bytes = encode(json, bin);
    const record = await measure(id, file, bytes);
    if (catalogs) {
      const old = catalogs[index].manifest.models.find(m => m.id === id);
      for (const key of ['bounds', 'pivotY', 'bones', 'triangles', 'draws']) assert.deepEqual(record[key], old[key], id + ' ' + key);
    }
    records.push(record);
    files.set(file, bytes);
  }
  const [full, economy] = records;
  const basis = reference.sourceReference ?? reference.referenceBasis;
  assert.ok(basis && reference.generator, id + ' lacks sculpt provenance');
  models.push({ id, node: 'toy_' + id, ...full, generator: reference.generator,
    referenceBasis: basis, recognition: reference.recognition ?? basis,
    avatar: '/avatars/original/' + id + '.svg', avatarStyle: 'flat-cartoon-svg',
    modelPreview: '/models/original/avatars/' + id + '.png',
    motionProfile: reference.motionProfile ?? (motionProfile === 'QUAD' ? 'quadruped' : motionProfile.toLowerCase()),
    economy: { ...economy, reductionPct: 100 * (1 - economy.triangles / full.triangles) } });
}
await mkdir(folder, { recursive: true });
for (const [name, bytes] of files) await writeFile(folder + '/' + name, bytes);
await writeManifest(folder, models);
