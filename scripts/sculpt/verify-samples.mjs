import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { AnimationMixer, Box3, Raycaster, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const stage = new URL('../../tmp/sculpt-stage/', import.meta.url);
const registry = JSON.parse(await fs.readFile(new URL('character-registry.json', import.meta.url)));
const states = ['fall', 'idle', 'move', 'recover', 'skill'];
const requireVisibleMotion = process.argv.includes('--visible-motion');
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

async function measure(entry, quality) {
  const id = entry.id;
  const bytes = await fs.readFile(new URL(id + quality + '.glb', stage));
  const gltf = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
  const json = gltf.parser.json;
  assert.ok(json.extensionsRequired.includes('EXT_meshopt_compression'), id);
  assert.ok(json.extensionsRequired.includes('KHR_mesh_quantization'), id);
  assert.equal(json.meshes.length, 1, id);
  assert.equal(json.meshes[0].primitives.length, 1, id);
  const root = gltf.scene.getObjectByName('toy_' + id);
  const mesh = root.getObjectByProperty('isSkinnedMesh', true);
  const tier = mesh.geometry.attributes._mat_tier;
  assert.ok(tier && tier.itemSize === 1 && tier.count === mesh.geometry.attributes.position.count, id);
  const tierVertexCounts = {};
  for (let i = 0; i < tier.count; i++) {
    const value = tier.getX(i);
    tierVertexCounts[value] = (tierVertexCounts[value] ?? 0) + 1;
  }
  const tiers = Object.keys(tierVertexCounts).map(Number).sort((a,b) => a-b);
  assert.deepEqual(tiers, [0, .5, 1], id);
  const bounds = new Box3().setFromObject(root, true);
  const size = bounds.getSize(new Vector3()).toArray();
  const minY = bounds.min.y;
  let leftHeightAdvantage;
  let headGap;
  const priorityPair = id === 'copycat' || id === 'doppelgangster';
  if (priorityPair || id === 'twin' || id === 'wurstii-chip-n-dale') {
    const peaks = [-Infinity,-Infinity];
    const nearCenter = [Infinity, Infinity];
    const point = new Vector3();
    for (let i = 0; i < tier.count; i++) {
      mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
      const side = Number(point.x > 0);
      peaks[side] = Math.max(peaks[side],point.y);
      if (point.y - minY > size[1]*.66) {
        nearCenter[side] = Math.min(nearCenter[side], Math.abs(point.x));
      }
    }
    leftHeightAdvantage = peaks[0]-peaks[1];
    assert.ok(leftHeightAdvantage >= .070 && leftHeightAdvantage <= .105, id+' paired heights '+leftHeightAdvantage);
    if (priorityPair) {
      assert.ok(nearCenter.every(Number.isFinite));
      headGap = nearCenter[0]+nearCenter[1];
      assert.ok(headGap > .025, id+' projected head gap '+headGap);
    }
  }
  assert.ok(Math.abs(minY) < .001 && size[0] <= .601 && size[2] <= .601, id + ' bounds ' + [minY, ...size]);
  assert.ok(size[1] > .30 && size[1] < 1.016, id + ' height ' + size[1]);
  if (id === 'blimp' || id === 'leaf-race-car') {
    assert.ok(Math.max(size[0],size[2]) <= .59 && Math.min(size[0],size[2]) > .25, id);
    assert.ok(Math.abs(size[1]-entry.heightTarget) <= .021, id + ' silhouette ' + size);
    if (id === 'blimp') assert.ok(Math.max(size[0],size[2]) > .55);
  }
  if (id === 'wurstii-frogger') {
    assert.ok(size[1] >= .46 && size[1] <= .50, id+' height '+size[1]);
  }
  let frontRayHitZ;
  if (id === 'leaf-triangle-man') {
    assert.ok(size[1] > .6 && size[2] > .1 && size[2] < .3, id+' volume '+size);
    root.updateWorldMatrix(true, true);
    mesh.skeleton.update();
    const hit = new Raycaster(new Vector3(0,size[1]*.6,2), new Vector3(0,0,-1)).intersectObject(mesh)[0];
    assert.ok(hit && hit.point.z > 0, id+' front-face raycast');
    frontRayHitZ = hit.point.z;
  }
  const triangles = (mesh.geometry.index?.count ?? tier.count)/3;
  assert.ok(triangles <= 8000, id+' triangle budget '+triangles);
  const prefix = entry.edition === 'original' ? id + '-' : '';
  assert.deepEqual(gltf.animations.map(c => c.name).sort(), states.map(s => prefix + s), id);
  const mixer = new AnimationMixer(root);
  const clipVertexMotion = {};
  for (const clip of gltf.animations) {
    assert.ok(clip.duration > 0 && Number.isFinite(clip.duration) && clip.validate(), id + ' ' + clip.name);
    assert.ok(clip.tracks.some(t => t.values.some((v,i) => Math.abs(v-t.values[i%t.getValueSize()]) > 1e-5)), clip.name+' has no motion');
    for (const track of clip.tracks) {
      assert.ok(track.times.every(Number.isFinite) && track.values.every(Number.isFinite), track.name);
    }
    mixer.clipAction(clip).play();
    const sampleVertices = Array.from({length: 64}, (_, i) => Math.floor(i*tier.count/64));
    const firstPose = sampleVertices.map(() => new Vector3());
    const point = new Vector3();
    let motion = 0;
    for (let i = 0; i <= 16; i++) {
      mixer.setTime(clip.duration * i / 16);
      const pose = new Box3().setFromObject(root,true);
      assert.ok([...pose.min.toArray(), ...pose.max.toArray()].every(Number.isFinite), clip.name);
      for (const [j,index] of sampleVertices.entries()) {
        mesh.getVertexPosition(index,point).applyMatrix4(mesh.matrixWorld);
        if (i === 0) firstPose[j].copy(point);
        else motion = Math.max(motion, point.distanceTo(firstPose[j]));
      }
    }
    if (requireVisibleMotion) assert.ok(motion > .001, id+' '+clip.name+' skinned vertex motion '+motion);
    clipVertexMotion[clip.name] = motion;
    mixer.stopAllAction();
  }
  return {
    file: `tmp/sculpt-stage/${id}${quality}.glb`, primitives: json.meshes[0].primitives.length,
    triangles, bones: mesh.skeleton.bones.length, size, minY, leftHeightAdvantage, headGap, frontRayHitZ,
    tiers, tierVertexCounts, clipVertexMotion, clips: gltf.animations.map(c=>c.name), bytes: bytes.length,
  };
}

const args = process.argv.slice(2);
const reportPath = args.find(arg => arg.startsWith('--report='))?.slice('--report='.length)
  ?? new URL('sample-verification.json', stage);
const ids = args.filter(arg => arg !== '--visible-motion' && !arg.startsWith('--report='))
  .flatMap(arg => arg.startsWith('--ids=') ? arg.slice(6).split(',') : [arg]);
assert.ok(ids.length, 'Supply at least one staged character ID');
const results = [];
const failures = [];
for (const id of ids) {
  const entry = registry.find(row => row.id === id);
  assert.ok(entry, `Unknown sculpt ID ${id}`);
  try {
    const full = await measure(entry, '');
    const economy = await measure(entry, '-economy');
    const reduction = 1 - economy.triangles / full.triangles;
    assert.ok(reduction >= .4 && reduction <= .6, id);
    assert.ok(economy.triangles < 4000, id);
    if (entry.edition === 'original') assert.ok(economy.triangles <= 2140 && full.triangles < 4000, id);
    results.push({id, edition: entry.edition, full, economy, reduction});
  } catch (error) {
    failures.push(id);
    console.error(id, error);
  }
}
if (failures.length) throw Error(`Rejected ${failures.length} sculpts: ${failures.join(', ')}`);
await fs.writeFile(reportPath, JSON.stringify(results,null,2) + '\n');
console.table(results.map(({id, full, economy, reduction}) => ({
  id, full: full.triangles, economy: economy.triangles, reduction, size: full.size.join(', '), minY: full.minY,
})));
