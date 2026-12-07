import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement, act, StrictMode, useEffect } from 'react';
import { createRoot, extend } from '@react-three/fiber';
import { require as load } from 'tsx/cjs/api';
import { useFullCoverageLoad } from '../src/client/scene/environment/use-full-coverage-load.js';
import type { InstancedMesh, WebGLRenderer } from 'three';
import type { PresentationBeat } from '../src/client/presentation.js';
import { wallPresentationClock } from '../src/client/presentation-clock.js';
import type { FullCoverageProps } from '../src/client/scene/environment/FullCoverageMechanismLayer.js';
import type { SceneAssetState } from '../src/client/scene/environment/scene-readiness.js';

// Node selects Drei's CommonJS entry. Use the same Three constructors for the
// GLTF loader and the mounted scene, as Vite does in the browser.
const { useGLTF }: typeof import('@react-three/drei') = load('@react-three/drei', import.meta.url);
const { preloadRacetrackGroup }: typeof import('../src/client/scene/preload-racetrack-assets.js') =
  load('../src/client/scene/preload-racetrack-assets.ts', import.meta.url);
const THREE: typeof import('three') = load('three', import.meta.url);
const { FullCoverageMechanismLayer, clearFullCoverageCache }: typeof import('../src/client/scene/environment/FullCoverageMechanismLayer.js') =
  load('../src/client/scene/environment/FullCoverageMechanismLayer.tsx', import.meta.url);
const { createDisplayBatch, DISPLAY_URLS, fullCoveragePlacements }: typeof import('../src/client/scene/environment/full-coverage.js') =
  load('../src/client/scene/environment/full-coverage.ts', import.meta.url);
const variants = [...new Set(fullCoveragePlacements('wild').map(p => p.variant))];

async function createCoverageScene(t: TestContext, network = { onLine: true }) {
  const win = Object.assign(new EventTarget(), { location: { search: '?environment=1&mechanisms=1' } });
  const reportedErrors: unknown[] = [];
  const globals = {
    reportError: (error: unknown) => reportedErrors.push(error), window: win, navigator: network,
    ProgressEvent: Event, IS_REACT_ACT_ENVIRONMENT: true,
  };
  const restoreGlobals: (() => void)[] = [];
  for (const [name, value] of Object.entries(globals)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    restoreGlobals.push(() => { if (old) Object.defineProperty(globalThis, name, old); else Reflect.deleteProperty(globalThis, name); });
  }
  // Node's Request requires an absolute URL. Drei's logical cache keys stay relative.
  THREE.DefaultLoadingManager.setURLModifier(url => new URL(url, 'https://track.invalid').href);
  const { Group, Mesh, BoxGeometry, MeshStandardMaterial } = THREE;
  extend({ Group, Mesh, BoxGeometry, MeshStandardMaterial });
  const scene = new THREE.Scene();
  const root = createRoot({} as HTMLCanvasElement);
  const gl = { render() {}, setPixelRatio() {}, setSize() {} } as unknown as WebGLRenderer;
  await root.configure({ scene, gl, frameloop: 'never', dpr: 1, size: { width: 320, height: 240, top: 0, left: 0 } });
  t.after(async () => {
    await act(async () => root.unmount());
    clearFullCoverageCache('wild');
    THREE.DefaultLoadingManager.setURLModifier(url => url);
    restoreGlobals.forEach(restore => restore());
  });
  return { root, scene, win, reportedErrors };
}

async function preloadWildCoverage() {
  for (const variant of variants) preloadRacetrackGroup(DISPLAY_URLS[variant]);
  // Let the actual preloaded entries settle before the foreground mount.
  await Promise.all(variants.map(async variant => {
    try { useGLTF(DISPLAY_URLS[variant]); }
    catch (pending) {
      assert.equal(typeof (pending as Promise<void>).then, 'function');
      await pending;
    }
  }));
}

for (const [fault, title] of [
  ['503', 'Wild punch preload recovers both mounted gloves after a 503 without reloading tile 26'],
  ['offline', 'a rejected punch preload waits for online and restores the mounted models'],
  ['missing joint', 'a decoded rig missing a punch joint stays degraded until a targeted manual retry'],
] as const) test(title, async t => {
  const network = { onLine: fault !== 'offline' };
  const { root, scene, win, reportedErrors } = await createCoverageScene(t, network);
  const punch = DISPLAY_URLS['punch-r1'], trip = DISPLAY_URLS['telescopic-trip'];
  assert.ok(punch.endsWith('/punch-rebuild-r1.glb'));
  assert.ok(trip.endsWith('/trip_telescopic_v1.2f331432.glb'));
  const requests = new Map<string, number>();
  t.mock.method(globalThis, 'fetch', async (request: Request) => {
    const url = new URL(request.url).pathname;
    const count = (requests.get(url) ?? 0) + 1;
    requests.set(url, count);
    if (url === punch && count === 1 && fault !== 'missing joint') return new Response(null, { status: 503 });
    const file = url === punch && count === 1 ? trip : url;
    return new Response(new Uint8Array(readFileSync('public' + file)));
  });
  const clear = t.mock.method(useGLTF, 'clear');

  const warnings = t.mock.method(console, 'warn', () => {});
  const history: SceneAssetState[] = [];
  let retryVariants: Iterable<keyof typeof DISPLAY_URLS> = [];
  function BoardMechanisms() {
    const coverage = useFullCoverageLoad('wild', 0);
    useEffect(() => { history.push(coverage.load); }, [coverage.load]);
    useEffect(() => { retryVariants = coverage.retryVariants; }, [coverage.retryVariants]);
    return createElement(FullCoverageMechanismLayer, {
      track: 'wild', lowQuality: false, compact: false, racers: [], clock: wallPresentationClock,
      startedAt: 0, durationMs: 1, paused: false, reducedMotion: true,
      physicalVisible: () => false, onVariantState: coverage.report,
    });
  }
  async function waitFor(check: () => boolean) {
    const deadline = Date.now() + 5000;
    while (!check() && Date.now() < deadline) await act(() => new Promise<void>(resolve => setTimeout(resolve, 20)));
    assert.ok(check(), 'mechanism state history: ' + history.join(', '));
  }
  await preloadWildCoverage();
  if (fault !== 'missing joint') assert.throws(() => useGLTF(punch), /503/);
  const tripAsset = useGLTF(trip);
  await act(async () => { root.render(createElement(BoardMechanisms)); });
  await waitFor(() => history.includes('failed') && !!scene.getObjectByName('display-foundation:wild:26'));
  const outline = scene.getObjectByName('hardware-loading-outline')!;
  assert.equal(outline.children.length, 2);
  for (const holder of outline.children) assert.deepEqual(holder.children[0]!.position.toArray(), [-.58, -.65, 1.90]);
  const tripFoundation = scene.getObjectByName('display-foundation:wild:26');
  if (fault === 'offline') {
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 450)); });
    assert.equal(requests.get(punch), 1);
    assert.equal(history.at(-1), 'failed');
    network.onLine = true;
    await act(async () => { win.dispatchEvent(new Event('online')); });
  }
  if (fault === 'missing joint') {
    assert.ok(warnings.mock.calls.some(call => /punch-r1.*Missing .* joint/.test(String(call.arguments[0]))));
    await act(async () => {
      win.dispatchEvent(new Event('online'));
      await new Promise(resolve => setTimeout(resolve, 450));
    });
    assert.equal(history.at(-1), 'failed');
    assert.equal(requests.get(punch), 1);
    assert.deepEqual([...retryVariants], ['punch-r1']);
    await act(async () => { clearFullCoverageCache('wild', retryVariants); });
  }
  await waitFor(() => history.at(-1) === 'ready');
  const punchRoot = scene.getObjectByName('display-foundation:wild:23')?.parent;
  const glove = punchRoot?.getObjectByName('coverage-idle:PUNCH_SLIDER_X__coral_fixed_batch') as InstancedMesh;
  assert.ok(glove?.isInstancedMesh && glove.geometry.getAttribute('position').count > 0);
  assert.equal(glove.count, 2);
  for (const node of [23, 24]) assert.equal(scene.getObjectByName('display-foundation:wild:' + node)?.parent, glove.parent);
  assert.equal(glove.geometry, (useGLTF(punch).scene.getObjectByName('PUNCH_SLIDER_X__coral_fixed_batch') as InstancedMesh).geometry);
  assert.equal(useGLTF(trip), tripAsset);
  assert.deepEqual(reportedErrors, []);
  assert.equal(scene.getObjectByName('hardware-loading-outline'), undefined);
  assert.equal(scene.getObjectByName('display-foundation:wild:26'), tripFoundation);
  assert.deepEqual(clear.mock.calls.map(call => call.arguments), [[punch]]);
  for (const variant of variants) assert.equal(requests.get(DISPLAY_URLS[variant]), variant === 'punch-r1' ? 2 : 1);
});

test('an instanced display batch keeps its own morph influences after disposal', t => {
  const geometry = new THREE.BoxGeometry();
  geometry.morphAttributes.position = [geometry.getAttribute('position').clone()];
  const material = new THREE.MeshStandardMaterial();
  t.after(() => { geometry.dispose(); material.dispose(); });
  const source = new THREE.Mesh(geometry, material);
  assert.ok(source.morphTargetInfluences);
  source.morphTargetInfluences[0] = 0.25;

  const batch = createDisplayBatch(source, 2);
  assert.ok(batch instanceof THREE.InstancedMesh);
  assert.ok(batch.morphTexture);
  const influences = batch.morphTargetInfluences;
  batch.dispose();

  assert.deepEqual(influences, [0.25]);
  assert.notEqual(influences, source.morphTargetInfluences);
  assert.equal(batch.morphTexture, null);
  assert.ok(Array.isArray(batch.morphTargetInfluences));
  assert.equal(batch.morphTargetInfluences.length, 1);
});

test('the punch spring leaves the scene before disposal on beat change and unmount', async t => {
  const { root, scene, reportedErrors } = await createCoverageScene(t);
  t.mock.method(globalThis, 'fetch', async (request: Request) =>
    new Response(new Uint8Array(readFileSync('public' + new URL(request.url).pathname))));
  await preloadWildCoverage();

  const props: Omit<FullCoverageProps, 'beat'> = {
    track: 'wild', lowQuality: false, compact: false, racers: [], clock: wallPresentationClock,
    startedAt: 0, durationMs: 1, paused: false, reducedMotion: true, physicalVisible: () => false,
  };
  const firstBeat: PresentationBeat = { key: 'first', kind: 'dice', events: [], targets: [], motions: [], durationMs: 1 };
  function renderBeat(beat: PresentationBeat) {
    root.render(createElement(StrictMode, null, createElement(FullCoverageMechanismLayer, { ...props, beat })));
  }
  function mountedSpring() {
    const spring = scene.getObjectByName('coverage-idle:PUNCH_SPRING');
    assert.ok(spring instanceof THREE.InstancedMesh);
    assert.ok(spring.morphTexture);
    return spring;
  }
  function watchDisposal(spring: InstancedMesh) {
    const kitRoot = spring.parent;
    assert.ok(kitRoot?.visible && kitRoot.parent);
    const dispose = spring.dispose.bind(spring);
    const states: { visible: boolean; attached: boolean; inScene: boolean; textureDisposed: boolean }[] = [];
    t.mock.method(spring, 'dispose', () => {
      const { visible, parent } = kitRoot;
      dispose();
      states.push({
        visible,
        attached: parent !== null,
        inScene: scene.getObjectById(spring.id) !== undefined,
        textureDisposed: spring.morphTexture === null,
      });
    });
    return () => assert.deepEqual(states, [{ visible: false, attached: false, inScene: false, textureDisposed: true }]);
  }

  await act(async () => { renderBeat(firstBeat); });
  const firstSpring = mountedSpring();
  const firstRoot = firstSpring.parent;
  const checkBeatDisposal = watchDisposal(firstSpring);

  await act(async () => { renderBeat({ ...firstBeat, key: 'next' }); });
  checkBeatDisposal();
  const nextSpring = mountedSpring();
  assert.notEqual(nextSpring.parent, firstRoot);
  const checkUnmountDisposal = watchDisposal(nextSpring);

  await act(async () => { root.render(null); });
  checkUnmountDisposal();
  assert.equal(scene.getObjectByName('coverage-idle:PUNCH_SPRING'), undefined);
  assert.deepEqual(reportedErrors, []);
});
