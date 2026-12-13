import {assertHistoricalVenueInput} from './helpers/integrated-venue-evidence.js';
import test from'node:test';import assert from'node:assert/strict';import{readFileSync,existsSync}from'node:fs';import{createHash}from'node:crypto';
import { Mesh, type BufferAttribute, type BufferGeometry, type InterleavedBufferAttribute, type Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { bindRebuildDriver, reviewPose } from '../art/mechanisms/punch-rebuild-r1/driver.js';
import{R1_EVIDENCE,R1_SCENE_HASH}from'../src/client/scene/mechanisms/punch-r1/evidence.js';
const proof=JSON.parse(readFileSync('docs/qa/punch-r1-contact/release-evidence.json','utf8'));
const sha=(p:string)=>createHash('sha256').update(readFileSync(p)).digest('hex');
const archiveRig = 'art/mechanisms/punch-rebuild-r1/punch-rebuild-r1.glb';
const shippingRig = 'public/models/mechanisms/punch-rebuild-r1.glb';
const sceneRoot=process.env.R1_SCENE_ROOT??'.';
function checkInput(p: string, expected: unknown) {
 const path=p.startsWith('src/client/scene/environment/')?`${sceneRoot}/${p}`:existsSync(p)?p:`${sceneRoot}/${p}`;
 assertHistoricalVenueInput(p,expected,path.endsWith(p)?path.slice(0,-p.length)||'.':sceneRoot);
}

test('historical r1 GLB inputs retain their archived identities', () => {
 for (const [path, expected] of Object.entries(proof.inputs)) if (path.endsWith('.glb')) checkInput(path, expected);
});

test('historical r1 evidence retains original actor/scene/self identity without authorizing moved current mounts',()=>{
 assert.equal(R1_EVIDENCE.fixtures.length,12);assert.equal(R1_SCENE_HASH,proof.sceneHash);
 assert.equal(createHash('sha256').update(JSON.stringify(proof.inputs)).digest('hex'),proof.sceneHash);
 for(const[p,expected]of Object.entries(proof.proofSHA256))assert.equal(sha(`docs/qa/punch-r1-contact/${p}`),expected,p);
 // The report pins the pre-split scripts as well as the historical meshes.
 for (const [p, expected] of Object.entries(proof.auditScriptSHA256)) {
  const path = ['contact.ts', 'world.ts', 'finalize.ts'].includes(p)
    ? 'docs/qa/punch-r1-contact/pre-a1/' + p + '.txt'
    : 'scripts/recovery/punch-r1/' + p;
  assert.equal(sha(path), expected, p);
 }
 assert.equal(sha(`${sceneRoot}/scripts/recovery/scene-collision.ts`),proof.collisionKernelSHA256);
 assert.equal(proof.summary.positiveFixtures,12);assert.equal(proof.summary.actorPoseSamples,4812);assert.equal(proof.summary.unexpectedHardPairs,0);assert.ok(proof.summary.maximumDirectionalSoftClearanceM<=.02);
 assert.deepEqual([...new Set(R1_EVIDENCE.fixtures.map(f=>f.node))],[23,24]);
 for(const f of R1_EVIDENCE.fixtures){assert.equal(f.sceneHash,R1_SCENE_HASH);assert.equal(f.foundationBottom,.10399999672174455);assert.equal(f.solution.rigVersion,'punch-rebuild-r1');}
 const differences: string[] = [];
 for (const [path, expected] of Object.entries(proof.inputs)) if (!path.endsWith('.glb')) {
  try { checkInput(path, expected); } catch (error) { differences.push(String(error)); }
 }
 assert.deepEqual(differences, []);
});

test('shipping R1 decodes to exactly the archive geometry, spring morph and driven joint poses', async () => {
 async function load(path: string) {
  const bytes = readFileSync(path);
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
   .parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
  scene.updateMatrixWorld(true);
  return scene;
 }
 const [archived, shipping] = await Promise.all([load(archiveRig), load(shippingRig)]);
 const nodes = (root: Object3D) => {
  const result: Object3D[] = [];
  root.traverse(node => result.push(node));
  return result;
 };
 const original = nodes(archived), current = nodes(shipping);
 assert.deepEqual(current.map(n => [n.name, n.parent?.name, n.type]), original.map(n => [n.name, n.parent?.name, n.type]));
 const values = (attribute: BufferAttribute | InterleavedBufferAttribute | null) => attribute &&
  Array.from({ length: attribute.count * attribute.itemSize }, (_, i) =>
   attribute.getComponent(Math.floor(i / attribute.itemSize), i % attribute.itemSize));
 for (const [i, source] of original.entries()) {
  const target = current[i]!;
  assert.deepEqual(target.matrix.elements, source.matrix.elements, source.name);
  if (!(source instanceof Mesh)) continue;
  assert.ok(target instanceof Mesh);
  const a: BufferGeometry = source.geometry, b: BufferGeometry = target.geometry;
  assert.deepEqual(values(b.index), values(a.index), source.name + ' indices');
  assert.deepEqual(Object.keys(b.attributes).sort(), Object.keys(a.attributes).sort());
  for (const [name, attribute] of Object.entries(a.attributes)) {
   assert.deepEqual(values(b.getAttribute(name)), values(attribute), source.name + '/' + name);
  }
  const morphs = (mesh: Mesh) => Object.entries(mesh.geometry.morphAttributes).sort()
   .map(([name, attributes]) => [name, attributes.map(values)]);
  assert.deepEqual(morphs(target), morphs(source), source.name);
  assert.deepEqual(target.morphTargetDictionary, source.morphTargetDictionary, source.name);
 }
 const sourceDriver = bindRebuildDriver(archived), targetDriver = bindRebuildDriver(shipping);
 for (const t of [0, .25, .45, .65, .80, .90, 1]) {
  const pose = reviewPose(t);
  sourceDriver.sample(pose); targetDriver.sample(pose);
  for (const [i, source] of original.entries()) {
   const target = current[i]!;
   assert.deepEqual(target.matrixWorld.elements, source.matrixWorld.elements, source.name);
   if (source instanceof Mesh && target instanceof Mesh) assert.deepEqual(target.morphTargetInfluences, source.morphTargetInfluences);
  }
 }
});
