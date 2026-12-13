// Run after build-carnival-kits.py with @gltf-transform/{core,extensions,functions}
// 4.5.1 and meshoptimizer 1.3.0 in .tools/sculpt/node_modules, the workspace,
// or the node_modules directory specified by SCULPT_NODE_MODULES.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Box3, Matrix4, Mesh } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const modules = process.env.SCULPT_NODE_MODULES ?? resolve(root, '.tools/sculpt/node_modules');
const load = createRequire(resolve(modules, 'carnival.cjs'));
const { NodeIO } = load('@gltf-transform/core');
const { ALL_EXTENSIONS } = load('@gltf-transform/extensions');
const { meshopt, weld } = load('@gltf-transform/functions');
const { MeshoptEncoder } = load('meshoptimizer');
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const output = resolve(root, 'public/models/carnival-v1');
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const manifest = { version: 1, units: 'm', up: '+Y', forward: '+Z', assets: [] };

function bounds(node) {
  const { min, max } = new Box3().setFromObject(node, true);
  assert.ok([...min.toArray(), ...max.toArray()].every(Number.isFinite), node.name);
  assert.ok(Math.abs(min.y) < .002, node.name);
  return { min: min.toArray(), max: max.toArray() };
}

function measure(node) {
  assert.ok(node.matrix.equals(new Matrix4()), node.name);
  let triangles = 0;
  const meshes = [];
  node.traverse(child => {
    if (!(child instanceof Mesh)) return;
    meshes.push(child.name);
    triangles += child.geometry.index.count / 3;
  });
  assert.ok(triangles > 0, node.name);
  return { name: node.name, pivotY: node.position.y, bounds: bounds(node), triangles, meshes };
}

await mkdir(output, { recursive: true });
for (const [file, count, byteLimit, triLimit] of [
  ['carnival-props-kit.glb', 13, 260000, 22000],
  ['mechanism-accents-kit.glb', 4, 90000, 6500],
]) {
  const document = await io.read(resolve(root, 'tmp/carnival-v1', file));
  await document.transform(weld(), meshopt({
    encoder: MeshoptEncoder, level: 'high', quantizePosition: 16, quantizationVolume: 'mesh',
  }));
  const bytes = await io.writeBinary(document);
  const { scene } = await loader.parseAsync(Uint8Array.from(bytes).buffer, '');
  scene.updateMatrixWorld(true);
  const parts = scene.children.map(measure);
  const triangles = parts.reduce((sum, p) => sum + p.triangles, 0);
  console.log(file, bytes.length, 'bytes,', triangles, 'triangles');
  assert.equal(parts.length, count);
  assert.ok(bytes.length < byteLimit && triangles < triLimit, file);
  manifest.assets.push({
    file, sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length,
    triangles, bounds: bounds(scene), pivotY: scene.position.y, parts,
  });
  await writeFile(resolve(output, file), bytes);
}
await writeFile(resolve(output, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
