import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import test from 'node:test';
import { AnimationMixer, Box3, LoadingManager, Mesh, Raycaster, SkinnedMesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { characterModelUrl, expansionEconomyModels, expansionModels, originalModels, originalEconomyModels } from '../src/client/scene/expansion-models.js';

const originals = JSON.parse(await readFile(new URL('../public/models/original/manifest.json', import.meta.url), 'utf8'));
for (const suffix of ['', '-economy']) test('original' + suffix + ': all 36 rigs animate locally without moving their root', async () => {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  for (const { id, node, bones } of originals.models) {
    const bytes = await readFile(new URL('../public/models/original/' + id + suffix + '.glb', import.meta.url));
    const { scene, animations } = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
    const root = scene.getObjectByName(node)!;
    const mesh = root.getObjectByProperty('isSkinnedMesh', true);
    assert.ok(mesh instanceof SkinnedMesh);
    assert.equal(mesh.skeleton.bones.length, bones);
    const mixer = new AnimationMixer(root);
    mixer.clipAction(animations.find(c => c.name === 'move')!).play();
    mixer.setTime(.2);
    assert.deepEqual(root.position.toArray(), [0, 0, 0]);
    assert.deepEqual(root.scale.toArray(), [1, 1, 1]);
  }
});

for (const [pack, count] of [['extra-mile',31],['leaf',18]] as const) {
  const folder=new URL(`../public/models/${pack}/`,import.meta.url);
  const manifest=JSON.parse(await readFile(new URL('manifest.json',folder),'utf8'));
  test(`${pack} has ${count} unique authored model sources`,()=>{
    assert.equal(manifest.models.length,count); assert.equal(new Set(manifest.models.map((m:{id:string})=>m.id)).size,count);
    assert.equal(manifest.skeletalAnimation,true);
    assert.equal(manifest.totalBytes,manifest.models.reduce((sum:number,m:{bytes:number})=>sum+m.bytes,0));
  });
  for (const model of manifest.models) test(`${model.id}: complete 3D volume, independent joints, local animation and bounded demand loading`,async()=>{
    const bytes=await readFile(new URL(`${model.id}.glb`,folder)); assert.equal(bytes.byteLength,model.bytes); assert.ok(bytes.byteLength<100_000);
    assert.match(expansionModels[model.id]!,new RegExp(`/models/${pack}/`));
    assert.ok((await stat(new URL(`../${model.editableSource}`,import.meta.url))).size>50_000);
    const loader=new GLTFLoader(new LoadingManager().setURLModifier(url=>{throw Error(`External dependency ${url}`);})).setMeshoptDecoder(MeshoptDecoder);
    const gltf=await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
    const root=gltf.scene.getObjectByName(model.node)!; assert.ok(root);
    const bounds=new Box3().setFromObject(root,true),size=bounds.getSize(new Vector3());
    assert.ok(Math.abs(bounds.min.y)<.001); assert.ok(size.x<=.601&&size.z<=.601); assert.ok(size.y>.15&&size.y<.981); assert.ok(size.z>.1);
    if(model.id==='leaf-triangle-man') {
      assert.ok(size.y>.6&&size.z<.3,'the triangle must stand vertically, with complete side depth');
      root.updateWorldMatrix(true,true);root.traverse(o=>{if(o instanceof SkinnedMesh)o.skeleton.update();});
      const body:Mesh[]=[];root.traverse(o=>{if(o instanceof Mesh)body.push(o);});
      assert.ok(new Raycaster(new Vector3(0,size.y*.6,2),new Vector3(0,0,-1)).intersectObjects(body).length>0,'front face must be visible rather than culled by inward normals');
    }
    let triangles=0,draws=0,skins=0;
    root.traverse(object=>{if(object instanceof Mesh){draws++;triangles+=(object.geometry.index?.count??object.geometry.attributes.position.count)/3;} if(object instanceof SkinnedMesh){skins++;assert.equal(object.skeleton.bones.length,model.bones);assert.ok(model.bones>=5&&model.bones<=16);}});
    assert.equal(triangles,model.triangles); assert.ok(triangles<8_000); assert.equal(draws,model.draws); assert.ok(draws<=9); assert.equal(skins,draws);
    assert.deepEqual(gltf.animations.map(clip=>clip.name).sort(),['fall','idle','move','recover','skill']);
    const instance=clone(root), second=clone(root); let firstSkin:SkinnedMesh|undefined,secondSkin:SkinnedMesh|undefined;
    instance.traverse(o=>{if(o instanceof SkinnedMesh)firstSkin??=o;}); second.traverse(o=>{if(o instanceof SkinnedMesh)secondSkin??=o;});
    assert.notEqual(firstSkin!.skeleton.bones[0],secondSkin!.skeleton.bones[0],'different racers must not share pose state');
    const mixer=new AnimationMixer(instance); const clip=gltf.animations.find(c=>c.name==='move')!; mixer.clipAction(clip).play();
    const before=firstSkin!.skeleton.bones.map(b=>b.quaternion.toArray()); mixer.setTime(clip.duration*.25); instance.updateWorldMatrix(true,true);
    assert.notDeepEqual(firstSkin!.skeleton.bones.map(b=>b.quaternion.toArray()),before,'movement must animate joints, not just whole-root scale');
    assert.deepEqual(instance.position.toArray(),[0,0,0],'world position stays under gameplay authority');
    assert.deepEqual(instance.scale.toArray(),[1,1,1]); assert.deepEqual(secondSkin!.skeleton.bones.map(b=>b.quaternion.toArray()),before);
    assert.ok(model.referenceChecked&&model.recognition.length>30&&model.inferred.length>30);
  });
}

const economyReport = JSON.parse(await readFile(new URL('../docs/evidence/phase6/economy-decimation-report.json', import.meta.url), 'utf8'));
const economyRoster = [
  ['second-wind', 38], ['extra-mile', 31], ['leaf', 18], ['wurstii', 30],
] as const;
const expansionIds = new Set<string>();

for (const [pack, count] of economyRoster) {
  const folder = new URL(`../public/models/${pack}/`, import.meta.url);
  const manifest = JSON.parse(await readFile(new URL('manifest.json', folder), 'utf8'));
  const models = [...manifest.models, ...(manifest.variants ?? [])];
  test(`${pack} publishes both model tiers for ${count} logical forms`, () => {
    assert.equal(models.length, count);
    assert.equal(manifest.totalEconomyBytes, models.reduce((sum, model) => sum + model.economy.bytes, 0));
    assert.equal(manifest.totalEconomyTriangles, models.reduce((sum, model) => sum + model.economy.triangles, 0));
  });
  for (const model of models) {
    expansionIds.add(model.id);
    test(`${model.id}: both installed LODs decode and Economy reduces triangles by 40–60%`, async () => {
      const evidence = economyReport.models.find((row: { id: string }) => row.id === model.id);
      assert.ok(evidence);
      const loader = new GLTFLoader(new LoadingManager().setURLModifier(url => {
        throw new Error(`Unexpected dependency ${url}`);
      })).setMeshoptDecoder(MeshoptDecoder);
      const triangles: number[] = [];
      for (const economy of [false, true]) {
        const file = `${model.id}${economy ? '-economy' : ''}.glb`;
        const url = `/models/${pack}/${file}`;
        assert.equal(characterModelUrl(model.id, economy), `${url}?v=phase6-20261202`);
        const record = economy ? model.economy : model;
        if (economy) assert.equal(record.url, url);
        const bytes = await readFile(new URL(file, folder));
        assert.equal(bytes.length, record.bytes);
        assert.equal(createHash('sha256').update(bytes).digest('hex'), record.glbSha256);
        assert.equal(bytes.length, economy ? evidence.economyBytes : evidence.fullBytes);
        const gltf = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
        const json = gltf.parser.json;
        assert.ok(json.extensionsRequired.includes('EXT_meshopt_compression'));
        assert.ok(json.extensionsRequired.includes('KHR_mesh_quantization'));
        assert.equal(json.meshes.length, 1);
        assert.equal(json.meshes[0].primitives.length, 1);
        const root = gltf.scene.getObjectByName(model.node);
        assert.ok(root);
        const mesh = root.getObjectByProperty('isSkinnedMesh', true);
        assert.ok(mesh instanceof SkinnedMesh);
        const position = mesh.geometry.getAttribute('position');
        const tier = mesh.geometry.getAttribute('_mat_tier');
        assert.equal(tier.count, position.count);
        assert.deepEqual([...new Set(tier.array)].sort(), [0, .5, 1]);
        const count = (mesh.geometry.index?.count ?? position.count) / 3;
        assert.equal(count, record.triangles);
        assert.equal(count, economy ? evidence.economyTris : evidence.fullTris);
        triangles.push(count);

        const bounds = new Box3().setFromObject(root, true);
        const size = bounds.getSize(new Vector3());
        assert.ok(Math.abs(bounds.min.y) < .001);
        assert.ok(size.x <= .601 && size.z <= .601);
        assert.equal(bounds.min.y, economy ? evidence.minY : evidence.fullMinY);
        assert.equal(Math.max(size.x, size.z), economy ? evidence.maxXZ : evidence.fullMaxXZ);
        assert.deepEqual(gltf.animations.map(clip => clip.name).sort(), ['fall', 'idle', 'move', 'recover', 'skill']);
        for (const clip of gltf.animations) {
          assert.ok(clip.duration > 0 && Number.isFinite(clip.duration) && clip.validate());
          assert.ok(clip.tracks.every(track => track.times.every(Number.isFinite) && track.values.every(Number.isFinite)));
        }
      }
      const [full, economy] = triangles as [number, number];
      const reduction = 100 * (1 - economy / full);
      assert.ok(reduction >= 40 && reduction <= 60);
      assert.ok(economy < 4000);
      assert.equal(reduction, evidence.reductionPct);
    });
  }
}

test('model lookup covers every expansion form, both Original tiers and standalone Banana', () => {
  assert.equal(expansionIds.size, 117);
  assert.deepEqual(Object.keys(expansionModels).sort(), [...expansionIds].sort());
  assert.deepEqual(Object.keys(expansionEconomyModels).sort(), [...expansionIds].sort());
  for (const lowQuality of [false, true]) {
    const suffix = lowQuality ? '-economy' : '';
    const urls = lowQuality ? originalEconomyModels : originalModels;
    assert.equal(Object.keys(urls).length, 36);
    for (const { id } of originals.models) {
      assert.equal(urls[id], '/models/original/' + id + suffix + '.glb?v=phase6-20261202');
      if (id !== 'banana') assert.equal(characterModelUrl(id, lowQuality), urls[id]);
    }
    assert.equal(characterModelUrl('banana', lowQuality), `/models/banana/banana${suffix}.glb?v=phase6-20261202`);
  }
});
