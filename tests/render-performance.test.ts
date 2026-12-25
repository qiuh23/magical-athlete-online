import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { computeBudgetedDpr, probeSupportedMsaaSamples, RENDER_TIERS, resolveQualityTier,
  selectSafeMsaaSamples } from '../src/client/scene/render-budget.js';
import { createComposerGraph, disposeComposerGraph, renderComposerFrame, resizeComposer,
  scheduleSceneWarmup } from '../src/client/scene/CinematicPostProcessing.js';
import { boardPoint, TILE } from '../src/client/scene/math.js';
import { stadiumTileAsset, type StadiumModels } from '../src/client/scene/stadium/models.js';
import { buildTrackTiles, tileGroups, type TileKit } from '../src/client/scene/stadium/track-tiles.js';
import { lightingFrameDelay } from '../src/client/scene/environment/lighting-demand.js';
import { markShadowDirty, shouldBakeShadows } from '../src/client/scene/shadow-cache.js';
import { getSharedStadiumPmrem, observeStadiumRenderer, releaseSharedStadiumPmrem } from '../src/client/scene/environment/stadium-pmrem.js';
import { fitStageCamera, placeStage } from '../src/client/scene/PersistentStageHost.js';
import { updateStage, type StageProps, type ActiveStage } from '../src/client/scene/persistent-stage-context.js';

test('DPR follows the viewport tier, native resolution and the hard physical area ceiling', () => {
  for (const [width, height, compact, tier] of [
    [360,640,true,'standard'], [390,844,true,'standard'], [844,390,false,'standard'],
    [1440,900,false,'cinematic'], [3840,2160,false,'cinematic'],
  ] as const) for (const devicePixelRatio of [.75, 1, 2, 3]) for (const lowQuality of [true, false]) {
    const view = { width, height, compact, devicePixelRatio, lowQuality };
    const expected = lowQuality ? 'smooth' : tier;
    const budget = lowQuality ? 1_200_000 : tier === 'standard' ? 1_800_000 : 2_800_000;
    assert.equal(resolveQualityTier(view), expected);
    assert.equal(RENDER_TIERS[expected].pixels, budget);
    const ratio = computeBudgetedDpr(view);
    assert.ok(width * ratio * height * ratio <= budget + 1e-8);
    assert.ok(ratio > 0 && ratio <= (lowQuality ? 1 : compact ? 1.25 : 1.5));
    if (width * height <= budget) assert.ok(ratio >= 1);
    if (width === 3840) assert.ok(ratio < 1);
    if (width === 390) assert.equal(ratio, lowQuality || devicePixelRatio <= 1 ? 1 : 1.25);
  }
});

function renderer(samples = [4, 2]) {
  const ctx = { getExtension: () => true, isContextLost: () => false, getInternalformatParameter: () => samples };
  let target: THREE.WebGLRenderTarget | null = null;
  const destinations: (typeof target | THREE.WebGLRenderTarget)[] = [];
  const gl = {
    capabilities: { isWebGL2: true }, getContext: () => ctx, getPixelRatio: () => 1,
    getRenderTarget: () => target, setRenderTarget: (rt: THREE.WebGLRenderTarget) => { target = rt; },
    info: { render: { calls: 0 } }, clear() {}, render() { destinations.push(target); gl.info.render.calls += 17; },
  };
  return { gl: gl as unknown as THREE.WebGLRenderer, destinations, ctx };
}

test('MSAA always chooses an advertised RGBA16F count at or below the per-tier threshold', () => {
  const { gl } = renderer([8, 0, 2, 4, 2, -1, 1.5]);
  assert.deepEqual(probeSupportedMsaaSamples(gl), [4, 2]);
  for (const [tier, threshold] of [['cinematic', 2_000_000], ['standard', 1_400_000]] as const) {
    assert.equal(selectSafeMsaaSamples(gl, threshold, tier), 4);
    assert.equal(selectSafeMsaaSamples(gl, threshold + 1, tier), 2);
    assert.equal(selectSafeMsaaSamples(renderer([8, 4]).gl, threshold + 1, tier), 0);
    assert.equal(selectSafeMsaaSamples(renderer([8]).gl, 1, tier), 0);
  }
  assert.equal(selectSafeMsaaSamples(gl, 1, 'smooth'), 0);
  assert.equal(createComposerGraph(gl, new THREE.Scene(), new THREE.PerspectiveCamera(), 'perspective', 'smooth', false, 1), null);
});

test('r186 renders beauty to RT1 on consecutive odd and even swap frames and only resizes once per tuple', t => {
  const { gl, destinations } = renderer();
  const scene = new THREE.Scene();
  scene.userData.__frameStats = { beauty: 0 };
  const clone = t.mock.method(THREE.WebGLRenderTarget.prototype, 'clone');
  const dispose = t.mock.method(THREE.WebGLRenderTarget.prototype, 'dispose');
  const { composer, bloom } = createComposerGraph(gl, scene, new THREE.OrthographicCamera(), 'orthographic', 'cinematic', false, 1_500_000)!;
  const { renderTarget1: a, renderTarget2: b } = composer;
  const abandoned = clone.mock.calls.find(call => call.this === a)!.result;
  assert.equal(dispose.mock.calls.filter(call => call.this === abandoned).length, 1);
  assert.deepEqual([a.samples, a.depthBuffer, b.samples, b.depthBuffer], [4, true, 0, false]);
  assert.equal(a.texture.type, THREE.HalfFloatType);
  assert.equal(b.texture.type, a.texture.type);
  const resize = t.mock.method(composer, 'setSize');
  for (let i = 0; i < 3; i++) resizeComposer(composer, 800, 600, 1.5);
  assert.equal(resize.mock.callCount(), 1);
  assert.deepEqual([bloom.renderTargetBright.width, bloom.renderTargetBright.height], [300, 225]);
  resizeComposer(composer, 801, 601, 1);
  assert.equal(resize.mock.callCount(), 2);
  assert.deepEqual([bloom.renderTargetsHorizontal[0].width, bloom.renderTargetsHorizontal[0].height], [200, 150]);
  resizeComposer(composer, 1, 1, 1);
  assert.equal(bloom.renderTargetBright.width, 1);
  const [beauty, ao, , grade, output] = composer.passes;
  // Keep the actual RenderPass and EffectComposer. Simulate only fullscreen GPU work.
  const dispatch = t.mock.method(beauty, 'render');
  const reads: THREE.WebGLRenderTarget[] = [];
  ao.render = (_gl, _write, read) => { reads.push(read); };
  bloom.render = grade.render = output.render = () => {};
  for (let i = 0; i < 6; i++) {
    grade.needsSwap = i % 2 === 0;
    renderComposerFrame(composer);
    assert.equal(dispatch.mock.calls[i].arguments[1], a);
    assert.equal(dispatch.mock.calls[i].arguments[2], b);
    assert.equal(destinations[i], a);
    assert.equal(reads[i], a);
    assert.equal(scene.userData.__frameStats.beauty, 17);
  }
  disposeComposerGraph(composer);
  assert.equal(dispose.mock.calls.filter(call => call.this === abandoned).length, 1);
});

test('GTAO and Poisson defines are explicitly set in every full-quality tier', () => {
  for (const [tier, compact, samples] of [['cinematic', false, 12], ['standard', false, 9], ['standard', true, 8]] as const) {
    const graph = createComposerGraph(renderer().gl, new THREE.Scene(), new THREE.OrthographicCamera(), 'orthographic', tier, compact, 2_100_000)!;
    const ao = graph.composer.passes[1];
    assert.ok(ao instanceof GTAOPass);
    assert.equal(ao.gtaoMaterial.defines.SAMPLES, samples);
    assert.equal(ao.pdMaterial.defines.SAMPLES, 8);
    assert.match(ao.gtaoMaterial.fragmentShader, /vec3 viewDir = vec3\(0.0, 0.0, 1.0\)/);
    assert.equal(graph.composer.renderTarget1.samples, 2);
    disposeComposerGraph(graph.composer);
  }
});

test('optional compile warmup defers, tolerates driver errors, cancels and skips a lost context', async () => {
  const { gl, ctx } = renderer();
  let count = 0;
  gl.compileAsync = async () => { count++; throw Error('unavailable'); };
  const schedule = () => scheduleSceneWarmup(gl, new THREE.Scene(), new THREE.PerspectiveCamera());
  schedule()();
  schedule();
  assert.equal(count, 0);
  await Promise.resolve();
  assert.equal(count, 1);
  ctx.isContextLost = () => true;
  schedule();
  await Promise.resolve();
  assert.equal(count, 1);
});

function tileKit(): TileKit {
  return {
    top: new THREE.BoxGeometry(), startTop: new THREE.BoxGeometry(), box: new THREE.BoxGeometry(),
    grain: new THREE.Texture(), trackRubber: { normal: new THREE.Texture() },
    gold: new THREE.MeshPhysicalMaterial({ clearcoat: .32, metalness: .78 }),
    ink: new THREE.MeshStandardMaterial(), mint: new THREE.MeshStandardMaterial(), coral: new THREE.MeshStandardMaterial(),
  };
}

test('all 31 shipping tile transforms, PBR albedos, trigger flags and cache ownership survive instancing', async () => {
  const models = {} as StadiumModels;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  let borrowedDisposals = 0;
  for (const asset of tileGroups('wild').keys()) {
    const bytes = await readFile(`public/models/stadium-v7/${asset}.glb`);
    const { scene } = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
    scene.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      node.geometry.addEventListener('dispose', () => borrowedDisposals++);
      node.material.addEventListener('dispose', () => borrowedDisposals++);
    });
    models[asset] = scene;
  }
  const kit = tileKit();
  for (const track of ['mild', 'wild'] as const) for (const reversed of [false, true]) {
    const batch = buildTrackTiles(kit, track, reversed, false, models);
    const triggered = new Set([0, 1, 5, 16, 30]);
    batch.setTriggered(triggered);
    batch.sample(.2);
    assert.equal(batch.pulse.value, .16 + Math.sin(1.6) * .09);
    assert.equal(batch.root.children.length, track === 'mild' ? 12 : 14);
    assert.equal(batch.surfaces.flatMap(s => s.indices).length, 31);
    assert.equal(new Set(batch.surfaces.flatMap(s => s.indices)).size, 31);
    let ownedDisposals = 0;
    for (const [asset, indices] of tileGroups(track)) {
      models[asset].traverse(node => {
        if (!(node instanceof THREE.Mesh)) return;
        const mesh = batch.root.children.find(child => child instanceof THREE.InstancedMesh
          && child.material.name === node.material.name && child.userData.tileIndices.includes(indices[0]));
        assert.ok(mesh instanceof THREE.InstancedMesh && mesh.castShadow && mesh.receiveShadow);
        assert.equal(mesh.count, mesh.userData.tileIndices.length);
        const hits: THREE.Intersection[] = [];
        mesh.raycast(new THREE.Raycaster(), hits);
        assert.equal(hits.length, 0);
        const surface = node.material.name.startsWith('tile_surface_');
        if (surface) {
          assert.notEqual(mesh.material, node.material);
          assert.equal(mesh.material.color.getHex(), 0xffffff);
          assert.notEqual(node.material.color.getHex(), 0xffffff);
          assert.equal(node.geometry.getAttribute('aTileTrigger'), undefined);
          assert.equal(mesh.material.normalMap, kit.trackRubber?.normal);
          assert.deepEqual(mesh.material.normalScale.toArray(), [.38, .38]);
          mesh.material.addEventListener('dispose', () => ownedDisposals++);
          mesh.geometry.addEventListener('dispose', () => ownedDisposals++);
          const shader = { ...THREE.ShaderLib.standard, uniforms: {} as Record<string, unknown> };
          mesh.material.onBeforeCompile(shader, renderer().gl);
          assert.equal(shader.uniforms.uTriggerPulse, batch.pulse);
          assert.match(shader.vertexShader, /instanceColor \* aTileTrigger/);
          assert.match(shader.fragmentShader, /totalEmissiveRadiance \+= vTileEmission \* uTriggerPulse/);
        } else {
          const pbr = (m: THREE.MeshStandardMaterial) => ({ ...m.toJSON(), uuid: undefined });
          assert.deepEqual(pbr(mesh.material), pbr(node.material));
          assert.deepEqual(mesh.geometry.index?.array, node.geometry.index?.array);
          assert.deepEqual(Object.keys(mesh.geometry.attributes), Object.keys(node.geometry.attributes));
          for (const key of Object.keys(node.geometry.attributes)) {
            const a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute = node.geometry.getAttribute(key);
            const b: THREE.BufferAttribute | THREE.InterleavedBufferAttribute = mesh.geometry.getAttribute(key);
            assert.deepEqual([a.count,a.itemSize,a.normalized], [b.count,b.itemSize,b.normalized]);
            for (let row = 0; row < a.count; row++) for (let col = 0; col < a.itemSize; col++) {
              assert.equal(a.getComponent(row, col), b.getComponent(row, col));
            }
          }
          assert.equal(mesh.instanceColor, null);
        }
        indices.forEach(index => {
          const i = mesh.userData.tileIndices.indexOf(index);
          assert.ok(i >= 0);
          assert.equal(stadiumTileAsset(index, track), asset);
          const [x,y,z] = boardPoint(index, false);
          const expected = new THREE.Matrix4().makeTranslation(x - (index ? 0 : TILE * 1.5), y - .195, z).multiply(node.matrixWorld);
          const actual = new THREE.Matrix4();
          mesh.getMatrixAt(i, actual);
          actual.elements.forEach((value, j) => assert.ok(Math.abs(value - expected.elements[j]) < 2e-6));
          if (!surface) return;
          const color = new THREE.Color();
          mesh.getColorAt(i, color);
          const wanted = index === 0 ? reversed ? 'ee785e' : '438674' : index === 30 ? reversed ? '438674' : 'ee785e'
            : track === 'wild' && (index === 16 || index === 24) ? 'b69bd1' : node.material.color.getHexString();
          assert.equal(color.getHexString(), wanted);
          assert.equal(mesh.geometry.getAttribute('aTileTrigger').getX(i), Number(triggered.has(index)));
        });
      });
    }
    batch.setTriggered(new Set());
    batch.sample(.3);
    assert.equal(batch.pulse.value, 0);
    assert.ok(batch.surfaces.every(s => s.trigger.array.every(v => v === 0)));
    batch.dispose();
    assert.equal(ownedDisposals, batch.surfaces.length * 2);
    assert.equal(borrowedDisposals, 0);
  }
});

test('procedural and economy tracks use two caps plus one special-bar draw only where needed', () => {
  for (const low of [true, false]) for (const track of ['mild', 'wild'] as const) {
    const kit = tileKit();
    const batch = buildTrackTiles(kit, track, true, low, low ? {} as StadiumModels : undefined);
    const meshes = batch.root.children as THREE.InstancedMesh[];
    assert.deepEqual(meshes.map(m => m.count), track === 'mild' ? [1,30] : [1,30,10]);
    const color = new THREE.Color();
    meshes[1].getColorAt(15, color);
    assert.equal(color.getHexString(), track === 'wild' ? 'b69bd1' : 'efd29c');
    batch.setTriggered(new Set([5]));
    assert.equal(batch.surfaces[1].trigger.getX(4), 1);
    assert.equal(kit.top.getAttribute('aTileTrigger'), undefined);
    batch.dispose();
  }
});

test('idle shadows accumulate sun motion from the last bake while continuous and dirty frames bypass the threshold', () => {
  assert.deepEqual([lightingFrameDelay(false), lightingFrameDelay(true)], [250, 500]);
  const scene = new THREE.Scene(), last = new THREE.Vector3(1,0,0);
  const moved = (r: number) => new THREE.Vector3(Math.cos(r), Math.sin(r), 0);
  assert.ok(!shouldBakeShadows(last, moved(.0039), false, false));
  assert.ok(shouldBakeShadows(last, moved(.0041), false, false));
  assert.ok(shouldBakeShadows(last, last, true, false));
  markShadowDirty(scene);
  assert.ok(shouldBakeShadows(last, last, false, scene.userData.__shadowDirty));
});

test('shared PMREM survives scene changes but is released exactly once on context loss or canvas disposal', t => {
  const capture = t.mock.method(THREE.PMREMGenerator.prototype, 'fromScene', () => new THREE.WebGLRenderTarget());
  function fake() {
    return { domElement: new EventTarget(), getRenderTarget: () => null, getActiveCubeFace: () => 0,
      getActiveMipmapLevel: () => 0, xr: { enabled: false } } as unknown as THREE.WebGLRenderer;
  }
  const gl = fake(), another = fake();
  const cleanup = observeStadiumRenderer(gl);
  const day = getSharedStadiumPmrem(gl, 'day'), night = getSharedStadiumPmrem(gl, 'night');
  assert.notEqual(day, night);
  assert.equal(getSharedStadiumPmrem(gl, 'day'), day);
  assert.notEqual(getSharedStadiumPmrem(another, 'day'), day);
  assert.equal(capture.mock.callCount(), 3);
  const before = [day, night].map(rt => t.mock.method(rt, 'dispose'));
  const lost = new Event('webglcontextlost', { cancelable: true });
  gl.domElement.dispatchEvent(lost);
  assert.ok(lost.defaultPrevented);
  const fresh = getSharedStadiumPmrem(gl, 'day');
  assert.notEqual(fresh, day);
  const release = t.mock.method(fresh, 'dispose');
  cleanup();
  releaseSharedStadiumPmrem(gl);
  releaseSharedStadiumPmrem(another);
  for (const dispose of [...before, release]) assert.equal(dispose.mock.callCount(), 1);
});

test('a single host moves between home, parking and the first board child with cached camera frusta', () => {
  const parent = () => {
    const element = { firstChild: null as HTMLElement | null, prepend(node: HTMLElement) { element.firstChild = node; } };
    return element as unknown as HTMLElement;
  };
  const home = parent(), race = parent(), parking = parent(), host = parent();
  for (const [mode, slot, className] of [['home', home, 'home-stage-canvas'], [null, parking, ''], ['race', race, 'board-webgl']] as const) {
    placeStage(host, parking, mode ? { slot, mode } as ActiveStage : null);
    assert.equal(host.className, className);
    assert.equal(slot.firstChild, host);
  }
  const perspective = new THREE.PerspectiveCamera(), ortho = new THREE.OrthographicCamera();
  ortho.zoom = 35;
  fitStageCamera(perspective, 390, 844);
  fitStageCamera(ortho, 1440, 900);
  assert.equal(perspective.aspect, 390/844);
  assert.deepEqual([ortho.left, ortho.right, ortho.top, ortho.bottom, ortho.zoom], [-720,720,450,-450,35]);
});

test('slot cleanup parks the renderer and only an explicit retry rotates its generation', () => {
  const Host = () => null, home = {} as HTMLElement, race = {} as HTMLElement;
  const props: StageProps = { mode: 'home', frameloop: 'demand', compact: false, lowQuality: false,
    children: 'home scene', onFailure() {}, retry() {} };
  const first = updateStage(undefined, Host, home, props)!;
  const parked = updateStage(first, Host, home, null)!;
  assert.equal(parked.active, null);
  assert.equal(parked.Host, first.Host);
  const board: StageProps = { ...props, mode: 'race', resetKey: 0, children: 'race scene' };
  const active = updateStage(parked, Host, race, board)!;
  assert.equal(active.generation, first.generation);
  assert.equal(active.active?.children, 'race scene');
  assert.equal(updateStage(active, Host, home, null), active);
  const resized = updateStage(active, Host, race, { ...board, compact: true, lowQuality: true })!;
  assert.equal(resized.generation, first.generation);
  const recovered = updateStage(resized, Host, race, { ...board, resetKey: 1 })!;
  assert.equal(recovered.generation, first.generation + 1);
  assert.equal(updateStage(recovered, Host, home, props)!.generation, recovered.generation);
});
