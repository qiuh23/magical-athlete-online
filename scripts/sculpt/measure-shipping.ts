import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { Box3, SkinnedMesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const version = 'phase6-20261202';
export const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

export async function measure(id: string, file: string, bytes: Buffer<ArrayBuffer>) {
  const { scene, animations, parser } = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
  assert.deepEqual(scene.children.map(o => o.name), ['toy_' + id]);
  const root = scene.children[0]!;
  const mesh = root.getObjectByProperty('isSkinnedMesh', true);
  assert.ok(mesh instanceof SkinnedMesh);
  assert.equal(parser.json.meshes.length, 1);
  assert.equal(parser.json.meshes[0].primitives.length, 1);
  const position = parser.json.accessors[parser.json.meshes[0].primitives[0].attributes.POSITION];
  assert.ok(position.normalized && position.componentType === 5122, file);
  assert.deepEqual(root.position.toArray(), [0, 0, 0]);
  assert.deepEqual(root.scale.toArray(), [1, 1, 1]);
  const box = new Box3().setFromObject(root, true);
  const size = box.getSize(new Vector3());
  assert.ok(Math.abs(box.min.y) < .001 && size.x <= .601 && size.z <= .601, file);
  return {
    url: '/models/original/' + file, bytes: bytes.length, glbSha256: sha256(bytes),
    triangles: mesh.geometry.index!.count / 3, draws: 1, bones: mesh.skeleton.bones.length,
    bounds: size.toArray(), pivotY: box.min.y, animations: animations.map(a => a.name),
  };
}

type Tier = Awaited<ReturnType<typeof measure>>;
export async function writeManifest(folder: string, rows: (Tier & { generator: string; economy: Tier })[]) {
  const source = 'assets/blender/toy-racers.blend';
  const models = rows.map(row => ({ ...row, sculptVersion: version, assetVersion: version }));
  const manifest = {
    version: 2, edition: 'original', generator: models[0]!.generator,
    source, sourceSha256: sha256(await readFile(source)), assetVersion: version,
    units: 'metres', up: '+Y', forward: '+Z', pivot: 'ground-centre', skeletalAnimation: true,
    compression: 'EXT_meshopt_compression, KHR_mesh_quantization, fixed world-unit SNORM16 positions',
    totalBytes: models.reduce((sum, m) => sum + m.bytes, 0),
    totalTriangles: models.reduce((sum, m) => sum + m.triangles, 0),
    totalEconomyBytes: models.reduce((sum, m) => sum + m.economy.bytes, 0),
    totalEconomyTriangles: models.reduce((sum, m) => sum + m.economy.triangles, 0),
    models,
  };
  await writeFile(folder + '/manifest.json', JSON.stringify(manifest, null, 2) + '\n');
  console.log(folder, models.length, manifest.totalBytes, manifest.totalEconomyBytes);
}
