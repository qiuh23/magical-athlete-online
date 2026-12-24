import assert from 'node:assert/strict';
import test from 'node:test';
import { MeshPhysicalMaterial, MeshStandardMaterial } from 'three';
import { ToyResourceCache } from '../src/client/scene/pawn-materials.js';

test('toy palette keeps character colours and uses shared, opaque material variants per quality tier', () => {
  const cache = new ToyResourceCache();
  const original = new MeshStandardMaterial({ color: '#f45b4c', name: 'toy-red', roughness: .4 });
  const satin = cache.characterMaterial(original, false);
  const matte = cache.characterMaterial(original, true);
  assert.ok(satin instanceof MeshPhysicalMaterial);
  assert.ok(!(matte instanceof MeshPhysicalMaterial), 'mobile tier must skip the clearcoat shader');
  assert.equal(cache.characterMaterial(original, false), satin);
  assert.equal(cache.characterMaterial(original, true), matte);
  assert.ok(satin.color.equals(original.color));
  assert.ok(matte.color.equals(original.color));
  assert.equal(original.roughness, .4, 'cached GLB sources may not be mutated');
  assert.equal(satin.clearcoat, .42);
  assert.equal(satin.clearcoatRoughness, .28);
  assert.equal(satin.specularIntensity, .52);
  for (const material of [satin, matte]) {
    assert.equal(material.transparent, false);
    assert.equal(material.metalness, 0);
    assert.equal(material.map, null);
    assert.ok(material.roughness >= .45);
  }
  const paper = cache.characterMaterial(new MeshStandardMaterial({ name: 'toy-paper', color: '#fff6dc' }), false);
  assert.ok(paper.roughness > satin.roughness, 'cream insets must read as a different, softer plastic');
  cache.dispose(); original.dispose();
});

test('rounded ownership base stays inside the shared-square footprint and mobile triangle budget', () => {
  const cache = new ToyResourceCache();
  for (const lowQuality of [false, true]) {
    const geometry = cache.baseGeometry(lowQuality);
    assert.equal(cache.baseGeometry(lowQuality), geometry);
    let triangles = 0;
    for (const part of [geometry.body, geometry.cap]) {
      part.computeBoundingBox();
      const bounds = part.boundingBox!;
      assert.ok(bounds.min.y >= 0 && bounds.max.y <= .163);
      assert.ok(bounds.min.x >= -.331 && bounds.max.x <= .331);
      assert.ok(bounds.min.z >= -.331 && bounds.max.z <= .331);
      triangles += part.index!.count / 3;
      const normals = part.attributes.normal;
      assert.ok(Array.from(normals.array).every(Number.isFinite));
    }
    assert.ok(triangles <= (lowQuality ? 360 : 720), 'rounding must not add expensive geometry');
  }
  assert.equal(cache.baseMaterial('#f45b4c', false), cache.baseMaterial('#f45b4c', false));
  assert.equal(cache.baseMaterial('#f45b4c', false, true), cache.baseMaterial('#5369dc', false, true), 'cream caps share one material across owners');
  cache.dispose();
});

test('cache disposal releases only owned GPU resources and can rebuild cleanly', () => {
  const cache = new ToyResourceCache();
  const original = new MeshStandardMaterial({ color: '#a7c967', name: 'toy-green' });
  const generated = cache.characterMaterial(original, false);
  const base = cache.baseGeometry(false);
  const ownership = cache.baseMaterial('#ffcf38', false);
  let sourcesDisposed = 0, generatedDisposed = 0, geometryDisposed = 0;
  original.addEventListener('dispose', () => sourcesDisposed++);
  generated.addEventListener('dispose', () => generatedDisposed++);
  ownership.addEventListener('dispose', () => generatedDisposed++);
  base.body.addEventListener('dispose', () => geometryDisposed++);
  base.cap.addEventListener('dispose', () => geometryDisposed++);
  cache.dispose(); cache.dispose();
  assert.equal(sourcesDisposed, 0);
  assert.equal(generatedDisposed, 2);
  assert.equal(geometryDisposed, 2);
  assert.notEqual(cache.characterMaterial(original, false), generated);
  assert.notEqual(cache.baseGeometry(false), base);
  cache.dispose(); original.dispose();
});

test('authored PBR channels and opacity survive both tiers without disposing shared textures', async () => {
  const {Texture,Vector2}=await import('three');const map=new Texture(),normalMap=new Texture(),roughnessMap=new Texture();
  const source=new MeshStandardMaterial({name:'sculpt-cloth',roughness:.82,map,normalMap,roughnessMap,vertexColors:true,transparent:true,opacity:.65,alphaTest:.12,normalScale:new Vector2(.4,.6)});
  const cache=new ToyResourceCache();let disposed=0;map.addEventListener('dispose',()=>disposed++);
  assert.equal(cache.characterMaterial(source, false).defines?.PHYSICAL, '',
    'copying standard channels must retain the high-quality physical shader');
  for(const low of [true,false]){const material=cache.characterMaterial(source,low);assert.equal(material.map,map);assert.equal(material.normalMap,normalMap);assert.equal(material.roughnessMap,roughnessMap);assert.ok(material.normalScale.equals(source.normalScale));assert.equal(material.opacity,.65);assert.equal(material.alphaTest,.12);assert.equal(material.transparent,true);assert.equal(material.roughness,.82);assert.equal(material.vertexColors,true);assert.notEqual(material,source)}
  cache.dispose();assert.equal(disposed,0);source.dispose();map.dispose();normalMap.dispose();roughnessMap.dispose();
});

test('tier-aware shader variants keep separate programs and skip clearcoat on standard materials', async () => {
  const { ShaderLib } = await import('three');
  const source = new MeshStandardMaterial({ name: 'toy-paper', vertexColors: true });
  const cache = new ToyResourceCache();
  const keys = new Set<string>();
  for (const lowQuality of [false, true]) {
    const tiered = cache.characterMaterial(source, lowQuality, true);
    assert.equal(tiered, cache.characterMaterial(source, lowQuality, true));
    assert.notEqual(tiered, cache.characterMaterial(source, lowQuality));
    keys.add(tiered.customProgramCacheKey());
    const program = { ...(lowQuality ? ShaderLib.standard : ShaderLib.physical) };
    // Execute the same hook Three calls before expanding shader chunks.
    Reflect.apply(tiered.onBeforeCompile, tiered, [program]);
    assert.match(program.vertexShader, /attribute float _mat_tier;/);
    assert.match(program.vertexShader, /vMatTier = _mat_tier;/);
    assert.match(program.fragmentShader, /roughnessFactor = vMatTier >= 0.70/);
    assert.equal(program.fragmentShader.includes('material.clearcoat = vMatTier'), !lowQuality);
  }
  assert.equal(keys.size, 2);
  cache.dispose();
  source.dispose();
});

test('dark ownership rim fits the base and releases each shared resource once', () => {
  const cache = new ToyResourceCache();
  let disposed = 0;
  for (const lowQuality of [false, true]) {
    const geometry = cache.baseOutlineGeometry(lowQuality);
    const ink = cache.baseOutlineMaterial(lowQuality);
    assert.equal(cache.baseOutlineGeometry(lowQuality), geometry);
    assert.equal(cache.baseOutlineMaterial(lowQuality), ink);
    assert.equal(ink.color.getHexString(), '1e242b');
    assert.equal(ink.roughness, .58);
    assert.equal(ink.metalness, .05);
    assert.equal(geometry.parameters.segments, lowQuality ? 12 : 24);
    for (const point of geometry.parameters.points) {
      assert.ok(point.x >= .324 && point.x <= .342 && point.y >= .002 && point.y <= .026);
    }
    for (const resource of [geometry, ink]) resource.addEventListener('dispose', () => disposed++);
  }
  cache.dispose();
  cache.dispose();
  assert.equal(disposed, 4);
});

test('warp opacity clones preserve tiered shader hooks and program cache keys', async () => {
  const { BoxGeometry, Mesh } = await import('three');
  const { PawnOpacity } = await import('../src/client/scene/mechanisms/pawn-opacity.js');
  const source = new MeshStandardMaterial({ name: 'toy-paper', vertexColors: true });
  const cache = new ToyResourceCache();
  for (const lowQuality of [false, true]) {
    const tiered = cache.characterMaterial(source, lowQuality, true);
    const mesh = new Mesh(new BoxGeometry(), tiered);
    const opacity = new PawnOpacity();
    opacity.apply(mesh, .5);
    const clone = mesh.material as MeshStandardMaterial;
    assert.notEqual(clone, tiered);
    assert.equal(clone.customProgramCacheKey(), tiered.customProgramCacheKey());
    assert.equal(clone.onBeforeCompile, tiered.onBeforeCompile);
    opacity.restore();
    assert.equal(mesh.material, tiered);
    mesh.geometry.dispose();
  }
  cache.dispose();
  source.dispose();
});

test('bind-pose grain, grounding and distinct program variants work with or without material tiers', async () => {
  const { ShaderLib } = await import('three');
  const cache = new ToyResourceCache(), keys = new Set<string>();
  for (const [name, coat, roughness] of [['toy-red', .42, .28], ['toy-sw-paper', .14, .52], ['toy-ink', .36, .26]] as const) {
    const source = new MeshStandardMaterial({ name });
    for (const low of [true, false]) for (const tiered of [true, false]) {
      const material = cache.characterMaterial(source, low, tiered);
      keys.add(material.customProgramCacheKey());
      const shader = { ...(low ? ShaderLib.standard : ShaderLib.physical) };
      Reflect.apply(material.onBeforeCompile, material, [shader]);
      const { vertexShader: vs, fragmentShader: fs } = shader;
      assert.match(vs, /vToyLocalPos = position;[\s\S]*#include <skinning_vertex>/);
      assert.equal(vs.includes('_mat_tier'), tiered);
      assert.equal(fs.includes('vMatTier'), tiered);
      assert.match(fs, /smoothstep\(0\.0, 0\.22, vToyLocalPos.y\)[\s\S]*diffuseColor.rgb \*= footAo/);
      if (low) {
        assert.doesNotMatch(fs, /toyValueNoise|toyGrain|dFdx|dFdy|toyRim|vToyLocalNormal/);
      } else {
        assert.ok(material instanceof MeshPhysicalMaterial);
        assert.deepEqual([material.clearcoat, material.clearcoatRoughness], [coat, roughness]);
        assert.match(vs, /vToyLocalNormal = normal;/);
        assert.match(fs, /toyValueNoise\(vToyLocalPos \* 26\.0\)[\s\S]*toyValueNoise\(vToyLocalPos \* 68\.0\)/);
        assert.match(fs, /#include <normal_fragment_maps>[\s\S]*dFdx\(toyGrain\), dFdy\(toyGrain\)/);
        assert.match(fs, /outgoingLight \+=[^;]*toyRim[^;]*toyLuma/);
        if (tiered) assert.match(fs, /0\.68 : vMatTier >= 0\.35 \? 0\.06 : 0\.42/);
      }
    }
    source.dispose();
  }
  assert.equal(keys.size, 12);
  for (const cap of [true, false]) {
    const base = cache.baseMaterial('#f45b4c', false, cap);
    assert.ok(base instanceof MeshPhysicalMaterial);
    assert.deepEqual([base.clearcoat, base.clearcoatRoughness], cap ? [.16, .48] : [.40, .24]);
  }
  cache.dispose();
});
