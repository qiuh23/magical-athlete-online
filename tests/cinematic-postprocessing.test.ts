import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as THREE from 'three';
import * as renderBudget from '../src/client/scene/render-budget.js';
import { markShadowDirty } from '../src/client/scene/shadow-cache.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOShader } from 'three/addons/shaders/GTAOShader.js';
import { applyHalfResGtaoSetSize, disposeComposerGraph, patchOrthographicGtaoShader,
  probeSafeMsaaSamples, shouldExcludeFromGtao } from '../src/client/scene/CinematicPostProcessing.js';
import { diceStageViewport } from '../src/client/scene/dice-stage-bridge.js';
import { createStadiumPmrem } from '../src/client/scene/environment/stadium-pmrem.js';
import { createFloodlightBeams, createStadiumAirMotes } from '../src/client/scene/environment/floodlight-beams.js';
import * as venueState from '../src/client/scene/environment/venue-lighting-state.js';
import { SKY_SOURCE_DIRECTIONS, createSkyEnvironment } from '../src/client/scene/sky-environment.mjs';

// @types/three omits r186's internal normal/depth target.
function normalTarget(pass: GTAOPass) {
  return (pass as GTAOPass & { normalRenderTarget: THREE.WebGLRenderTarget }).normalRenderTarget;
}

test('the installed r186 GTAO shader has exactly one patched view direction, guarded for perspective', () => {
  const original = GTAOShader.fragmentShader;
  const patched = patchOrthographicGtaoShader(original);
  const branch = /#if PERSPECTIVE_CAMERA == 1\s+vec3 viewDir = normalize\(-viewPos.xyz\);\s+#else\s+vec3 viewDir = vec3\(0.0, 0.0, 1.0\);\s+#endif/;
  assert.match(patched, branch);
  assert.doesNotMatch(patched.replace(branch, ''), /normalize\(-viewPos.xyz\)/);
  assert.equal(GTAOShader.fragmentShader, original);
  assert.throws(() => patchOrthographicGtaoShader('void main() {}'), /viewDir/);
  assert.throws(() => patchOrthographicGtaoShader(original + original), /viewDir/);
});

test('real composer addition, DPR, odd resizes and tiny buffers all preserve half-resolution GTAO', () => {
  const renderer = { getPixelRatio: () => 1 } as THREE.WebGLRenderer;
  const target = new THREE.WebGLRenderTarget(1920, 1080);
  const composer = new EffectComposer(renderer, target);
  const ao = new GTAOPass(new THREE.Scene(), new THREE.OrthographicCamera());
  applyHalfResGtaoSetSize(ao);
  composer.addPass(ao);
  function check(w: number, h: number) {
    for (const buffer of [ao.gtaoRenderTarget, normalTarget(ao), ao.pdRenderTarget]) {
      assert.deepEqual([buffer.width, buffer.height], [w, h]);
    }
    assert.deepEqual(ao.gtaoMaterial.uniforms.resolution.value.toArray(), [w, h]);
  }
  check(960, 540);
  composer.setSize(801, 601);
  check(400, 300);
  composer.setPixelRatio(1.5);
  check(600, 450);
  composer.setSize(1, 0);
  check(1, 1);
  disposeComposerGraph(composer, target);
});

test('GTAO keeps opaque and mixed meshes, excludes sky, effects, contact patches and decals', () => {
  const object = new THREE.Object3D();
  for (const name of ['PawnContact', 'floodlight-soft-beams']) {
    object.name = name;
    assert.ok(shouldExcludeFromGtao(object));
  }
  object.name = 'V8AtmosphericBackground';
  object.userData.skyEnvironment = true;
  assert.ok(shouldExcludeFromGtao(object));
  object.userData = { gtaoExclude: true };
  assert.ok(shouldExcludeFromGtao(object));
  const paper = new THREE.MeshStandardMaterial(), decal = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(), paper as THREE.Material | THREE.Material[]);
  assert.equal(shouldExcludeFromGtao(mesh), false);
  mesh.material = [decal, paper];
  assert.equal(shouldExcludeFromGtao(mesh), false);
  mesh.material = [decal, decal];
  assert.ok(shouldExcludeFromGtao(mesh));
  mesh.material = decal;
  assert.ok(shouldExcludeFromGtao(mesh));
  decal.depthWrite = true;
  assert.equal(shouldExcludeFromGtao(mesh), false);
  paper.dispose(); decal.dispose(); mesh.geometry.dispose();
});

function context() {
  return {
    RENDERBUFFER: 36161, RGBA16F: 34842, SAMPLES: 32937,
    getExtension: (name: string): boolean => name === 'EXT_color_buffer_half_float',
    getInternalformatParameter: (...args: number[]) => {
      assert.deepEqual(args, [36161, 34842, 32937]);
      return new Int32Array([2, 8, 4]);
    },
    isContextLost: () => false,
  };
}

test('RGBA16F MSAA is capped and unsupported or failing probes safely return zero', () => {
  const ctx = context(), capabilities = { isWebGL2: true };
  const gl = { getContext: () => ctx, capabilities } as unknown as THREE.WebGLRenderer;
  assert.equal(probeSafeMsaaSamples(gl), 4);
  ctx.getInternalformatParameter = () => new Int32Array([2]);
  assert.equal(probeSafeMsaaSamples(gl), 2);
  capabilities.isWebGL2 = false;
  assert.equal(probeSafeMsaaSamples(gl), 0);
  capabilities.isWebGL2 = true;
  ctx.getExtension = () => false;
  assert.equal(probeSafeMsaaSamples(gl), 0);
  ctx.getExtension = name => name === 'EXT_color_buffer_float';
  ctx.getInternalformatParameter = () => { throw Error('unsupported format'); };
  assert.equal(probeSafeMsaaSamples(gl), 0);
});

function watchDisposal(resource: THREE.Material | THREE.BufferGeometry | THREE.WebGLRenderTarget) {
  let count = 0;
  resource.addEventListener('dispose', () => count++);
  return () => count;
}

test('composer, both buffers, every pass and all four GTAO materials are released exactly once', t => {
  const target = new THREE.WebGLRenderTarget(64, 64);
  const composer = new EffectComposer({ getPixelRatio: () => 1 } as THREE.WebGLRenderer, target);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const ao = new GTAOPass(scene, camera), bloom = new UnrealBloomPass(new THREE.Vector2(64, 64), .17, .45, 1.08);
  for (const pass of [new RenderPass(scene, camera), ao, bloom, new OutputPass()]) composer.addPass(pass);
  const releases = [target, composer.renderTarget2, ao.gtaoMaterial, ao.blendMaterial, ao.pdMaterial,
    ao.normalMaterial, normalTarget(ao), bloom.materialHighPassFilter].map(watchDisposal);
  const calls = [composer, ...composer.passes].map(pass => t.mock.method(pass, 'dispose'));
  disposeComposerGraph(composer, target);
  for (const fn of calls) assert.equal(fn.mock.callCount(), 1);
  for (const count of releases) assert.equal(count(), 1);
});

test('both stadium domes release temporary assets and generators even on PMREM failure', t => {
  const generatorDispose = t.mock.method(THREE.PMREMGenerator.prototype, 'dispose');
  const releases: (() => number)[] = [];
  const scenes = new Set<THREE.Scene>();
  const initial = new THREE.WebGLRenderTarget();
  let active: THREE.WebGLRenderTarget | null = initial;
  let fail = false, disposed = () => -1;
  const renderer = {
    xr: { enabled: true }, toneMapping: THREE.AgXToneMapping, autoClear: true,
    state: { buffers: { depth: { getReversed: () => false } } },
    getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    getRenderTarget: () => active, setRenderTarget: (target: typeof active) => { active = target; },
    getClearColor: (v: THREE.Color) => v.set(0),
    render(object: THREE.Object3D) {
      if (!(object instanceof THREE.Scene) || scenes.has(object)) return;
      scenes.add(object);
      for (const child of object.children) {
        assert.ok(child instanceof THREE.Mesh);
        releases.push(watchDisposal(child.geometry), watchDisposal(child.material));
      }
      assert.ok(active && active !== initial);
      disposed = watchDisposal(active);
      if (fail) throw Error('capture failed');
    },
  };
  const gl = renderer as unknown as THREE.WebGLRenderer;
  for (const variant of ['day', 'night'] as const) {
    const target = createStadiumPmrem(gl, variant);
    const panels = [...scenes].at(-1)!.children.filter((m): m is THREE.Mesh => m instanceof THREE.Mesh && m.geometry instanceof THREE.PlaneGeometry);
    const expected = new THREE.Color(variant === 'day' ? '#fff0d2' : '#eef5ff').multiplyScalar(variant === 'day' ? 3.6 : 5.2);
    const lights = panels.filter(mesh => mesh.material instanceof THREE.MeshBasicMaterial && mesh.material.color.equals(expected));
    assert.equal(lights.length, variant === 'day' ? 1 : 4);
    if (variant === 'day') assert.ok(lights[0].position.clone().normalize().distanceTo(
      new THREE.Vector3().fromArray(Array.from(SKY_SOURCE_DIRECTIONS.athlete.day)).normalize()) < 1e-6);
    assert.equal(disposed(), 0);
    target.dispose();
    assert.equal(disposed(), 1);
  }
  fail = true;
  assert.throws(() => createStadiumPmrem(gl, 'night'), /capture failed/);
  assert.equal(disposed(), 1);
  assert.equal(active, initial);
  assert.equal(renderer.xr.enabled, true);
  assert.equal(renderer.toneMapping, THREE.AgXToneMapping);
  assert.equal(renderer.autoClear, true);
  initial.dispose();
  assert.equal(generatorDispose.mock.callCount(), 3);
  assert.ok(releases.length > 0);
  releases.forEach(count => assert.equal(count(), 1));
});

test('beams and 110 soft motes share the fixture volume and never enter GTAO', () => {
  const lamps = [{ receiver: new THREE.Vector3(0, 9, 0), target: new THREE.Vector3() }];
  const beams = createFloodlightBeams(lamps), motes = createStadiumAirMotes(lamps);
  beams.setTime(12.5);
  assert.equal(beams.mesh.material.uniforms.uTime.value, 12.5);
  assert.ok(shouldExcludeFromGtao(beams.mesh) && shouldExcludeFromGtao(motes.points));
  assert.equal(motes.points.geometry.getAttribute('position').count, 110);
  assert.equal(motes.points.material.depthWrite, false);
  assert.equal(motes.points.material.blending, THREE.AdditiveBlending);
  motes.update(.15, 12);
  assert.equal(motes.points.visible, false);
  motes.update(.6, 13);
  assert.equal(motes.points.visible, true);
  assert.equal(motes.points.material.uniforms.uTime.value, 13);
  const releases = [beams.mesh.geometry, beams.mesh.material, motes.points.geometry, motes.points.material].map(watchDisposal);
  beams.dispose(); motes.dispose();
  releases.forEach(count => assert.equal(count(), 1));
});

// Execute both shipping useFrame subscriptions with real Three.js passes. Only
// the React lifecycle, R3F scheduler and GPU-facing renderer are simulated.
function stage(options: { telemetry?: boolean; standalone?: boolean; lowQuality?: boolean; perspective?: boolean; compact?: boolean;
  reducedMotion?: boolean; failNormals?: boolean; noHdr?: boolean; lost?: boolean; failSetup?: boolean; failResize?: boolean } = {}) {
  const scene = new THREE.Scene(), overlay = new THREE.Group(), hidden = new THREE.Group();
  overlay.userData.gtaoExclude = hidden.userData.gtaoExclude = true;
  hidden.visible = false;
  scene.add(overlay, hidden);
  const draws: string[] = [], warnings: string[] = [], clears: boolean[][] = [];
  const visibility: boolean[][] = [];
  const ctx = context();
  ctx.isContextLost = () => !!options.lost;
  if (options.noHdr) ctx.getExtension = () => false;
  if (options.failSetup) ctx.getExtension = () => { throw Error('extension probe failed'); };
  const size = { width: 800, height: 600, left: 0, top: 0 };
  const viewport = new THREE.Vector4(0, 0, 800, 600), scissor = viewport.clone();
  const color = new THREE.Color('#253050');
  let scissorTest = false, alpha = .8, invalidations = 0;
  let target: THREE.WebGLRenderTarget | null = null;
  let composer: EffectComposer | undefined;
  const dataset: Record<string,string> = {};
  const info = {
    autoReset: true, render: { calls: 0, triangles: 0 }, memory: { geometries: 5, textures: 7 }, programs: [{}],
    reset() { this.render.calls = this.render.triangles = 0; },
  };
  const gl = {
    info, capabilities: { isWebGL2: true }, getContext: () => ctx, getPixelRatio: () => 1.5,
    toneMapping: THREE.AgXToneMapping, outputColorSpace: THREE.SRGBColorSpace,
    autoClear: true, toneMappingExposure: 1.06, shadowMap: { autoUpdate: true },
    domElement: Object.assign(new EventTarget(), { getBoundingClientRect: () => size }),
    getSize: (v: THREE.Vector2) => v.set(800, 600),
    getRenderTarget: () => target, setRenderTarget: (next: typeof target) => { target = next; },
    getClearColor: (v: THREE.Color) => v.copy(color), getClearAlpha: () => alpha,
    setClearColor: (c: THREE.ColorRepresentation, a = 1) => { color.set(c); alpha = a; },
    setClearAlpha: (a: number) => { alpha = a; },
    getViewport: (v: THREE.Vector4) => v.copy(viewport), getScissor: (v: THREE.Vector4) => v.copy(scissor),
    setViewport: (v: THREE.Vector4 | number, ...rest: number[]) => typeof v === 'number' ? viewport.fromArray([v, ...rest]) : viewport.copy(v),
    setScissor: (v: THREE.Vector4 | number, ...rest: number[]) => typeof v === 'number' ? scissor.fromArray([v, ...rest]) : scissor.copy(v),
    getScissorTest: () => scissorTest, setScissorTest: (value: boolean) => { scissorTest = value; },
    clear: (...flags: boolean[]) => { if (scissorTest && !target) clears.push(flags); },
    render(object: THREE.Object3D) {
      if (info.autoReset) info.reset();
      info.render.calls++;
      info.render.triangles += object === scene ? 100 : object instanceof THREE.Scene ? 20 : 2;
      if (object === scene) {
        visibility.push([overlay.visible, hidden.visible]);
        if (scene.overrideMaterial) {
          draws.push('normals');
          if (options.failNormals) throw Error('GPU error');
        } else draws.push(target ? 'beauty' : 'direct');
      } else if (object instanceof THREE.Scene) {
        draws.push(!target && scissorTest ? 'dice' : 'wrong dice target');
      } else if (!target) draws.push('output');
    },
  };
  const state = { gl, scene, size, viewport: { dpr: 1.5 }, invalidate: () => invalidations++,
    camera: options.perspective ? new THREE.PerspectiveCamera() : new THREE.OrthographicCamera() };
  const frames: { priority: number; run: (s: typeof state) => void }[] = [];
  const cleanup: (() => void)[] = [];
  const dependencies: Record<string, unknown> = {
    three: THREE,
    './render-budget.js': renderBudget,
    react: {
      useRef: (current: unknown) => ({ current }), useMemo: (fn: Function) => fn(),
      useEffect: (effect: () => void | (() => void)) => { const done = effect(); if (done) cleanup.push(done); },
      useLayoutEffect: (effect: () => void | (() => void)) => { const done = effect(); if (done) cleanup.push(done); },
    },
    '@react-three/fiber': {
      useThree: () => state, createPortal: () => null,
      useFrame: (run: (s: typeof state) => void, priority: number) => frames.push({ priority, run }),
    },
    './dice-stage-bridge.js': { diceStageViewport },
    'three/addons/postprocessing/EffectComposer.js': {
      EffectComposer: class extends EffectComposer {
        constructor(...args: ConstructorParameters<typeof EffectComposer>) { super(...args); composer = this; }
        override setSize(w: number, h: number) {
          if (options.failResize) throw Error('resize failed');
          super.setSize(w, h);
        }
      },
    },
  };
  for (const pass of [GTAOPass, RenderPass, ShaderPass, UnrealBloomPass, OutputPass]) {
    dependencies[`three/addons/postprocessing/${pass.name}.js`] = { [pass.name]: pass };
  }
  function load(file: string, extra = '') {
    const source = readFileSync(`src/client/scene/${file}.tsx`, 'utf8') + extra;
    const code = ts.transpileModule(source, { compilerOptions: {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
    } }).outputText;
    const exports: Record<string, Function> = {};
    vm.runInNewContext(code, { exports, require: (name: string) => dependencies[name] ?? {},
      console: { warn: (message: string) => warnings.push(message) } });
    return exports;
  }
  if (options.telemetry) {
    const board = readFileSync('src/client/scene/Board3D.tsx', 'utf8');
    const probe = board.slice(board.indexOf('function PerformanceProbe('), board.indexOf('function Pawn('));
    const code = ts.transpileModule(probe + '\nPerformanceProbe({ root: { current: { dataset } } });', {
      compilerOptions: { target: ts.ScriptTarget.ES2022 },
    }).outputText;
    vm.runInNewContext(code, { ...dependencies.react as object, ...dependencies['@react-three/fiber'] as object,
      dataset, setInterval: () => 1, clearInterval: () => {} });
  }
  // Intentionally mount in reverse order to verify scheduler priority.
  load('BoardDiceLayer', '\nexport { DiceForeground };').DiceForeground({
    bridge: { slotRef: { current: { getBoundingClientRect: () => ({ left: 60, top: 100, width: 300, height: 180 }) } } },
    frame: { paused: true, onFailure: () => assert.fail('dice draw failed') },
  });
  if (!options.standalone) load('CinematicPostProcessing').CinematicPostProcessing({
    ...options, cameraMode: options.perspective ? 'perspective' : 'orthographic',
  });
  frames.sort((a, b) => a.priority - b.priority);
  const snapshot = () => [viewport.toArray(), scissor.toArray(), scissorTest, gl.autoClear, gl.toneMappingExposure,
    color.getHex(), alpha, target, gl.shadowMap.autoUpdate, scene.overrideMaterial, overlay.visible, hidden.visible, invalidations];
  return {
    dataset, draws, scene, visibility, warnings, clears, snapshot, gl, composer: () => composer!,
    priorities: frames.map(f => f.priority), frame: () => frames.forEach(f => f.run(state)),
    unmount: () => cleanup.reverse().forEach(done => done()),
  };
}

test('priority 1 draws one beauty frame through GTAO, bloom, grade and output before the priority 2 dice', () => {
  const h = stage(), before = h.snapshot();
  assert.equal(h.scene.userData.__mainRenderAuthority, true);
  assert.deepEqual(h.priorities, [-1, 1, 2]);
  const [beauty, ao, bloom, grade, output] = h.composer().passes;
  assert.ok(beauty instanceof RenderPass && ao instanceof GTAOPass && bloom instanceof UnrealBloomPass &&
    grade instanceof ShaderPass && output instanceof OutputPass);
  assert.equal(h.composer().renderTarget1.samples, 4);
  assert.deepEqual([ao.width, ao.height], [600, 450]);
  assert.match(ao.gtaoMaterial.fragmentShader, /vec3 viewDir = vec3\(0.0, 0.0, 1.0\)/);
  h.frame();
  assert.deepEqual(h.warnings, []);
  assert.deepEqual(h.draws, ['beauty', 'normals', 'output', 'dice']);
  assert.deepEqual(h.visibility, [[true, false], [false, false]]);
  assert.deepEqual(h.clears, [[true, true, false]]);
  assert.deepEqual([bloom.strength, bloom.threshold, bloom.radius], [.05, 2.25, .30]);
  assert.equal(grade.uniforms.uTilt.value, true);
  h.scene.userData.__venueNightFactor = 1;
  h.frame();
  assert.equal(bloom.strength, .13);
  assert.equal(bloom.threshold, 1.65);
  assert.equal(grade.uniforms.uNightFactor.value, 1);
  assert.deepEqual(h.snapshot(), before);
  h.unmount();
  assert.equal('__mainRenderAuthority' in h.scene.userData, false);
});

test('perspective keeps stock GTAO and disables tilt on compact or reduced motion layouts', () => {
  for (const flags of [{ compact: true }, { reducedMotion: true }]) {
    const h = stage({ perspective: true, ...flags });
    h.frame();
    assert.deepEqual(h.warnings, []);
    assert.equal((h.composer().passes[1] as GTAOPass).gtaoMaterial.fragmentShader, GTAOShader.fragmentShader);
    assert.equal((h.composer().passes[3] as ShaderPass).uniforms.uTilt.value, false);
    h.unmount();
  }
});

test('standalone dice, economy, missing HDR and lost context all retain a direct main frame', () => {
  for (const flags of [{ standalone: true }, { lowQuality: true }, { noHdr: true }, { lost: true }]) {
    const h = stage(flags), before = h.snapshot();
    h.frame();
    assert.deepEqual(h.draws, flags.lost ? ['direct'] : ['direct', 'dice']);
    assert.deepEqual(h.snapshot(), before);
    h.unmount();
  }
});

test('setup and resize failures retain one direct frame followed by dice without retrying per frame', () => {
  for (const flags of [{ failSetup: true }, { failResize: true }]) {
    const h = stage(flags);
    h.frame();
    h.frame();
    assert.equal(h.warnings.length, 1);
    assert.deepEqual(h.draws, ['direct', 'dice', 'direct', 'dice']);
    h.unmount();
  }
});

test('G-buffer failure restores exact visibility, clear state and target before direct fallback', () => {
  const h = stage({ failNormals: true }), before = h.snapshot();
  h.frame();
  h.frame();
  assert.deepEqual(h.draws, ['beauty', 'normals', 'direct', 'dice', 'direct', 'dice']);
  assert.deepEqual(h.visibility, [[true, false], [false, false], [true, false], [true, false]]);
  assert.equal(h.warnings.length, 1);
  assert.deepEqual(h.snapshot(), before);
  h.unmount();
});

test('dice bind the default framebuffer then restore a previously bound target', () => {
  const h = stage();
  const target = new THREE.WebGLRenderTarget(16, 16);
  h.gl.setRenderTarget(target);
  const before = h.snapshot();
  h.frame();
  assert.deepEqual(h.draws, ['beauty', 'normals', 'output', 'dice']);
  assert.deepEqual(h.snapshot(), before);
  h.unmount();
  target.dispose();
});

test('venue switches cached domes at the fixture threshold and restores both scene and renderer on cleanup', () => {
  const code = ts.transpileModule(readFileSync('src/client/scene/environment/VenueLighting.tsx', 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  for (const lowQuality of [false, true]) {
    const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera();
    const original = new THREE.Texture();
    scene.environment = original;
    const gl = { domElement: new EventTarget(), toneMapping: THREE.NoToneMapping, toneMappingExposure: .9, shadowMap: { type: THREE.BasicShadowMap } };
    const targets: Record<string, THREE.WebGLRenderTarget> = {};
    const releases: (() => number)[] = [], cleanup: (() => void)[] = [];
    let phase = 0, step!: (s: object, delta: number) => void;
    const exports: Record<string, Function> = {};
    const deps: Record<string, unknown> = {
      three: THREE,
      react: {
        Component: class {}, useState: () => [true, () => {}], useRef: (current: unknown) => ({ current }),
        useMemo: (fn: Function) => fn(), useCallback: (fn: Function) => fn,
        useEffect: (fn: () => void | (() => void)) => { const done = fn(); if (done) cleanup.push(done); },
      },
      'react/jsx-runtime': { jsx: () => null, jsxs: () => null },
      '@react-three/fiber': { useThree: () => ({ gl, scene, camera, frameloop: 'always', invalidate: () => {} }),
        useFrame: (fn: typeof step) => { step = fn; } },
      './floodlights.js': { FLOODLIGHT_ASSETS: [], floodlightUrl: () => '' },
      '../sky-environment.mjs': { SKY_SOURCE_DIRECTIONS, createSkyEnvironment },
      '../../scene-lighting-clock.js': { automaticLightPhase: () => phase },
      './venue-lighting-state.js': venueState,
      '../shadow-cache.js': { markShadowDirty, useShadowCache: () => ({ current: new THREE.Vector3() }) },
      './stadium-pmrem.js': { getSharedStadiumPmrem: (_gl: unknown, mode: string) => {
        assert.ok(!targets[mode], 'no PMREM regeneration');
        const target = new THREE.WebGLRenderTarget();
        releases.push(watchDisposal(target));
        return targets[mode] = target;
      } },
    };
    vm.runInNewContext(code, { exports, require: (name: string) => deps[name] ?? {} });
    exports.VenueLighting({ lowQuality, mode: 'auto', lightingRunning: true, lightingClock: { now: () => 0 },
      fixturesEnabled: true, boardExtent: { width: 18, depth: 16 }, track: 'mild' });
    assert.equal(gl.toneMapping, THREE.AgXToneMapping);
    assert.equal(releases.length, lowQuality ? 0 : 2);
    for (phase of [0, 2, 0, 2]) {
      for (let i = 0; i < 30; i++) {
        step({}, .05);
        const mode = scene.userData.__venueNightFactor >= .45 ? 'night' : 'day';
        assert.equal(scene.environment, lowQuality ? null : targets[mode].texture);
      }
      assert.equal(scene.userData.__venueNightFactor, phase / 2);
      assert.equal(scene.environmentIntensity, lowQuality ? 0 : phase ? .28 : .50);
    }
    cleanup.reverse().forEach(done => done());
    assert.equal(scene.environment, original);
    assert.equal(scene.environmentIntensity, 1);
    assert.equal(gl.toneMapping, THREE.NoToneMapping);
    assert.equal(gl.toneMappingExposure, .9);
    assert.equal('__venueNightFactor' in scene.userData, false);
    releases.forEach(count => assert.equal(count(), 0, 'borrowed domes survive scene cleanup'));
    Object.values(targets).forEach(target => target.dispose());
    releases.forEach(count => assert.equal(count(), 1));
    original.dispose();
  }
});

test('restoring WebGL replaces both composer targets once and removes the listener on cleanup', () => {
  const h = stage();
  const original = h.composer();
  const disposed = [original.renderTarget1, original.renderTarget2].map(watchDisposal);
  h.gl.domElement.dispatchEvent(new Event('webglcontextrestored'));
  const restored = h.composer();
  assert.notEqual(restored, original);
  assert.deepEqual(disposed.map(count => count()), [1, 1]);
  assert.equal(restored.renderTarget1.width, 1200);
  h.frame();
  assert.deepEqual(h.draws, ['beauty', 'normals', 'output', 'dice']);
  h.unmount();
  h.gl.domElement.dispatchEvent(new Event('webglcontextrestored'));
  assert.equal(h.composer(), restored);
});

test('QA counters reset once before the board, capture beauty separately and include the priority-2 dice', () => {
  for (const lowQuality of [false, true]) {
    const h = stage({ telemetry: true, lowQuality });
    assert.deepEqual(h.priorities, [-3,-1,1,2,3]);
    for (let frame = 1; frame <= 2; frame++) {
      h.frame();
      const { calls, triangles } = h.gl.info.render;
      assert.equal(h.gl.info.autoReset, false);
      assert.equal(h.dataset.renderFrameCount, String(frame));
      assert.equal(h.dataset.beautyDrawCalls, '1');
      assert.equal(h.dataset.drawCalls, String(calls));
      assert.equal(h.dataset.triangles, String(triangles));
      if (lowQuality) assert.deepEqual([calls, triangles], [2,120]);
      else {
        assert.ok(calls > 3);
        assert.equal(triangles, 220 + 2 * (calls - 3));
      }
      assert.deepEqual([h.dataset.geometries, h.dataset.textures, h.dataset.programs], ['5','7','1']);
    }
    h.unmount();
    assert.equal(h.gl.info.autoReset, true);
    assert.equal(h.scene.userData.__frameStats, undefined);
  }
});
