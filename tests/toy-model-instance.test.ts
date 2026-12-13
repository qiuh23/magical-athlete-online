import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { AnimationMixer, Bone, Box3, Group, Mesh, SkinnedMesh, Vector3, type Skeleton } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { cloneToyModel, disposeToyModel, resolveCharacterSource } from '../src/client/scene/toy-model-instance.js';
import { CHARACTERS, ORIGINAL_CHARACTERS } from '../src/shared/characters.js';

async function load(path: string) {
  const bytes = await readFile(new URL(`../public/models/${path}.glb`, import.meta.url));
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
}

test('the character source must match its exact root in a multi-character scene', () => {
  const scene = new Group();
  const alchemist = new Group(), alternate = new Group();
  alchemist.name = 'toy_alchemist';
  alternate.name = 'toy_bite-mark-were';
  scene.add(alchemist, alternate);
  assert.deepEqual(resolveCharacterSource(scene, 'hare'), { source: null, expectedRoot: 'toy_hare' });
  assert.deepEqual(resolveCharacterSource(scene, 'alchemist'), { source: alchemist, expectedRoot: 'toy_alchemist' });
  assert.deepEqual(resolveCharacterSource(scene, 'bite-mark', alternate.name), { source: alternate, expectedRoot: alternate.name });
});

test('20 repeated animated instances release their skeleton textures without releasing shared GLB resources', async t => {
  const { scene } = await load('banana/banana');
  const source = scene.getObjectByProperty('type', 'SkinnedMesh');
  assert.ok(source instanceof SkinnedMesh);
  const sourceTexture = source.skeleton.computeBoneTexture().boneTexture;
  assert.ok(sourceTexture);
  let sharedDisposals = 0;
  for (const resource of [sourceTexture, source.geometry, ...[source.material].flat()]) {
    resource.addEventListener('dispose', () => sharedDisposals++);
  }
  const sourceDispose = t.mock.method(source.skeleton, 'dispose');
  const seen = new Set<Skeleton>();
  for (let i = 0; i < 20; i++) {
    const instance = cloneToyModel(scene, true);
    const skin = instance.getObjectByProperty('type', 'SkinnedMesh');
    assert.ok(skin instanceof SkinnedMesh);
    const skeleton = skin.skeleton;
    assert.notEqual(skeleton, source.skeleton);
    assert.ok(!seen.has(skeleton));
    seen.add(skeleton);
    assert.equal(skin.geometry, source.geometry);
    assert.equal(skin.material, source.material);
    const sharedSkin = skin.clone();
    assert.equal(sharedSkin.skeleton, skeleton);
    instance.add(sharedSkin);

    const dispose = t.mock.method(skeleton, 'dispose');
    const texture = skeleton.computeBoneTexture().boneTexture;
    assert.ok(texture);
    assert.notEqual(texture, sourceTexture);
    let textureDisposals = 0;
    texture.addEventListener('dispose', () => textureDisposals++);
    disposeToyModel(instance);
    assert.equal(dispose.mock.callCount(), 1);
    assert.equal(textureDisposals, 1);
    assert.equal(skeleton.boneTexture, null);
  }
  assert.equal(sourceDispose.mock.callCount(), 0);
  assert.equal(sharedDisposals, 0);
  assert.equal(source.skeleton.boneTexture, sourceTexture);
});

test('disposing a static instance leaves its shared geometry and materials in use', async () => {
  const { scene } = await load('banana/banana-economy');
  const instance = cloneToyModel(scene, false);
  let disposals = 0;
  instance.traverse(object => {
    assert.ok(!(object instanceof SkinnedMesh));
    if (object instanceof Mesh) {
      for (const resource of [object.geometry, ...[object.material].flat()]) {
        resource.addEventListener('dispose', () => disposals++);
      }
    }
  });
  disposeToyModel(instance);
  assert.equal(disposals, 0);
});

// Reduced motion bypasses skinning. Check every original vertex in both tiers.
const modelPaths = [
  ...ORIGINAL_CHARACTERS.flatMap(({ id }) => ['original/' + id, 'original/' + id + '-economy']),
  'banana/banana', 'banana/banana-economy',
  ...CHARACTERS.filter(character => character.edition && character.edition !== 'original')
    .map(character => `${character.edition}/${character.id}`),
  'second-wind/bite-mark-were', 'second-wind/hog-knight-hog',
];
for (const path of modelPaths) {
  test(`${path}: reduced motion uses shared static bind-pose geometry and can restore independent animation`, async () => {
    const asset = await load(path), source = asset.scene;
    source.updateWorldMatrix(true, true);
    source.traverse(object => { if (object instanceof SkinnedMesh) object.skeleton.update(); });
    const instance = cloneToyModel(source, false), sourceMeshes: Mesh[] = [], staticMeshes: Mesh[] = [];
    source.traverse(object => { if (object instanceof Mesh) sourceMeshes.push(object); });
    instance.traverse(object => {
      assert.ok(!(object instanceof Bone));
      assert.ok(!(object instanceof SkinnedMesh), 'static path must not select a skinning shader');
      if (object instanceof Mesh) staticMeshes.push(object);
    });
    assert.ok(sourceMeshes.some(mesh => mesh instanceof SkinnedMesh));
    assert.equal(staticMeshes.length, sourceMeshes.length);
    instance.updateWorldMatrix(true, true);
    const expected = new Vector3(), actual = new Vector3();
    for (let index = 0; index < sourceMeshes.length; index++) {
      const original = sourceMeshes[index]!, rendered = staticMeshes[index]!;
      assert.equal(rendered.geometry, original.geometry, 'no per-racer geometry copies');
      assert.deepEqual(rendered.material, original.material, 'no per-racer material copies');
      assert.ok(rendered.matrixWorld.equals(original.matrixWorld));
      // Check every actual shipping vertex, including bind matrices and all
      // non-identity GLTF node transforms, rather than just nominal root bounds.
      for (let vertex = 0; vertex < original.geometry.attributes.position!.count; vertex++) {
        original.getVertexPosition(vertex, expected).applyMatrix4(original.matrixWorld);
        rendered.getVertexPosition(vertex, actual).applyMatrix4(rendered.matrixWorld);
        assert.ok(expected.distanceTo(actual) < .00001, `${original.name}: bind pose vertex moved`);
      }
    }
    const originalBounds = new Box3().setFromObject(source, true), staticBounds = new Box3().setFromObject(instance, true);
    assert.ok(originalBounds.min.distanceTo(staticBounds.min) < .00001);
    assert.ok(originalBounds.max.distanceTo(staticBounds.max) < .00001);

    const animated = cloneToyModel(source, true), other = cloneToyModel(source, true);
    const skins: SkinnedMesh[] = [], otherSkins: SkinnedMesh[] = [];
    animated.traverse(object => { if (object instanceof SkinnedMesh) skins.push(object); });
    other.traverse(object => { if (object instanceof SkinnedMesh) otherSkins.push(object); });
    assert.ok(skins.length > 0);
    assert.notEqual(skins[0]!.skeleton.bones[0], otherSkins[0]!.skeleton.bones[0]);
    const clip = asset.animations.find(clip => clip.name.endsWith('move'))!;
    assert.ok(clip);
    const before = skins.flatMap(mesh => mesh.skeleton.bones.map(bone => bone.quaternion.toArray()));
    const mixer = new AnimationMixer(animated); mixer.clipAction(clip).play(); mixer.update(clip.duration * .25);
    assert.notDeepEqual(skins.flatMap(mesh => mesh.skeleton.bones.map(bone => bone.quaternion.toArray())), before);
    // Neither a previous static instance nor the cache is mutated by reenabling.
    assert.ok(new Box3().setFromObject(instance, true).equals(staticBounds));
    assert.ok(new Box3().setFromObject(source, true).equals(originalBounds));
    mixer.stopAllAction(); mixer.uncacheRoot(animated);
  });
}
