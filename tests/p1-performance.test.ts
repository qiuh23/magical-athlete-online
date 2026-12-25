import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Color, MeshStandardMaterial } from 'three';
import { build } from 'vite';
import { publicAssetPlugin } from '../scripts/public-assets.js';
import { createVenueLightingState, stepVenueLighting } from '../src/client/scene/environment/venue-lighting-state.js';
import { GltfLruCache } from '../src/client/scene/gltf-lru.js';
import { ToyResourceCache } from '../src/client/scene/pawn-materials.js';
import { ATHLETE_LIGHT_PRESETS } from '../src/client/scene/StudioLightingV7.js';
import { stadiumTileAsset, STADIUM_CORE_ASSET_NAMES, STADIUM_CORE_URLS, STADIUM_DECOR_URLS, STADIUM_PLACEMENTS, STADIUM_URLS } from '../src/client/scene/stadium/models.js';
import { TRACKS, type TrackId } from '../src/shared/tracks.js';

const fixedMedia = ['/favicon.svg', '/fonts/zcool-qingke-huangyou-display.woff', '/fonts/zcool-qingke-huangyou-display.woff2'];
const publicMetadata = ['/asset-cache-sw.js', '/backends.json', '/_headers'];
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

function installPortraitDom(t: TestContext) {
  const images: TestImage[] = [];
  class TestImage {
    src = '';
    onload: (() => void) | null = null;
    constructor() { images.push(this); }
  }
  const noop = () => {};
  const context = { beginPath: noop, arc: noop, fill: noop, stroke: noop, fillText: noop };
  const document = { createElement: () => ({ getContext: () => context }) };
  for (const [name, value] of [['document', document], ['Image', TestImage]] as const) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else Reflect.deleteProperty(globalThis, name);
    });
  }
  return images;
}

test('Vite emits one hashed copy of media, preserves fixed paths and loads a standee from its hash', async t => {
  const root = mkdtempSync(join(tmpdir(), 'athlete-p1-assets-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const portrait = '/avatars/original/banana.svg';
  const model = '/models/kit/nested/model.glb';
  const image = '/models/kit/preview.png';
  const rules = '/rules/wild.md';
  const files = new Map([...fixedMedia, ...publicMetadata, portrait, model, image, rules].map(path => [path, path]));
  files.set('/avatars/alias/banana.svg', files.get(portrait)!);
  for (const [path, bytes] of files) {
    const target = join(root, 'public', path.slice(1));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, bytes);
  }
  const source = fileURLToPath(new URL('../src/client/scene/loading-standee.ts', import.meta.url));
  writeFileSync(join(root, 'entry.ts'), `export { createStandeePortrait, standeePortraitUrl } from ${JSON.stringify(source)};`);
  const outDir = 'release/browser';
  await build({
    root, configFile: false, logLevel: 'silent', plugins: [publicAssetPlugin()],
    build: { outDir, lib: { entry: 'entry.ts', formats: ['es'], fileName: () => 'standee.mjs' } },
  });

  const directory = join(root, outDir);
  const urls: Record<string, string> = JSON.parse(readFileSync(join(directory, 'asset-manifest.json'), 'utf8')).urls;
  for (const path of [portrait, model, image]) {
    assert.equal(existsSync(join(directory, path.slice(1))), false, path);
    assert.equal(readFileSync(join(directory, urls[path]!.slice(1)), 'utf8'), files.get(path));
  }
  assert.equal(urls[portrait], urls['/avatars/alias/banana.svg']);
  assert.deepEqual(readdirSync(join(directory, 'game-assets')).sort(), [...new Set(Object.values(urls).map(path => path.split('/').at(-1)))].sort());
  assert.equal(existsSync(join(directory, 'avatars')), false);
  assert.equal(existsSync(join(directory, 'models')), false);
  for (const path of [...fixedMedia, ...publicMetadata, rules]) {
    assert.equal(readFileSync(join(directory, path.slice(1)), 'utf8'), files.get(path));
  }

  const images = installPortraitDom(t);
  const standee = await import(pathToFileURL(join(directory, 'standee.mjs')).href) as typeof import('../src/client/scene/loading-standee.js');
  assert.equal(standee.standeePortraitUrl('banana'), portrait);
  const resource = standee.createStandeePortrait('banana');
  assert.equal(images[0]?.src, urls[portrait]);
  resource.dispose();
});

test('both release outputs contain only hashed models and PNGs, with valid asset hashes and fixed URLs', {
  skip: process.env.VERIFY_P1_DIST !== '1' && 'run after building both editions with VERIFY_P1_DIST=1',
}, () => {
  const rules = readdirSync('public/rules').filter(file => file.endsWith('.md'));
  for (const directory of ['dist/client', 'dist/browser']) {
    const urls: Record<string, string> = JSON.parse(readFileSync(join(directory, 'asset-manifest.json'), 'utf8')).urls;
    const modelHashes = new Set<string>();
    for (const file of readdirSync(directory, { recursive: true, withFileTypes: true })) {
      if (!file.isFile() || !/\.(?:glb|png)$/i.test(file.name)) continue;
      assert.equal(resolve(file.parentPath), resolve(directory, 'game-assets'), file.name);
      assert.equal(modelHashes.has(file.name), false, file.name);
      modelHashes.add(file.name);
    }
    assert.ok(modelHashes.size > 100);
    for (const [logical, hashed] of Object.entries(urls)) {
      const target = join(directory, hashed.slice(1));
      assert.equal(hash(readFileSync(target)), /\/([\da-f]{64})\./.exec(hashed)?.[1], logical);
      if (!fixedMedia.includes(logical)) assert.equal(existsSync(join(directory, logical.slice(1))), false, logical);
    }
    for (const path of [...fixedMedia, ...publicMetadata, ...rules.map(rule => `/rules/${rule}`)]) {
      assert.ok(readFileSync(join(directory, path.slice(1))).length, path);
    }
    assert.equal(Object.keys(urls).some(path => path.startsWith('/demo/') || /^\/avatars\/wurstii\/.*\.png$/.test(path)), false);
  }
});

test('stadium keeps seven core assets and twelve unique decor assets with full coverage', () => {
  const root = '/models/stadium-v7/';
  const core = ['start_platform', 'tile_coral', 'tile_gold', 'tile_mint', 'tile_neutral', 'start_gate', 'finish_gate'];
  assert.deepEqual(STADIUM_CORE_URLS, core.map(name => `${root}athlete_${name}.glb`));
  assert.equal(STADIUM_DECOR_URLS.length, 12);
  const all = new Set([...STADIUM_CORE_URLS, ...STADIUM_DECOR_URLS]);
  assert.equal(all.size, 19);
  assert.deepEqual(all, new Set(STADIUM_URLS));
  assert.deepEqual(all, new Set(readdirSync('public/models/stadium-v7').filter(file => file.endsWith('.glb')).map(file => root + file)));
  for (const { asset } of STADIUM_PLACEMENTS) assert.ok(STADIUM_DECOR_URLS.includes(root + asset), asset);
  const coreNames = new Set<string>(STADIUM_CORE_ASSET_NAMES);
  for (const track of Object.keys(TRACKS) as TrackId[]) {
    for (let index = 0; index <= 30; index++) assert.ok(coreNames.has(stadiumTileAsset(index, track)));
  }
});

test('venue lighting reuses each state’s colors across frames and accepts cloned state', t => {
  const keys = { skyColor: 'sky', ground: 'ground', key: 'key', fill: 'fill' } as const;
  const state = createVenueLightingState('day');
  const first = stepVenueLighting(state, 'day', false, 0);
  const copied = structuredClone(state);
  assert.deepEqual(copied, { phase: 0, venue: 0, nightFactor: 0 });
  const copyOutput = stepVenueLighting(copied, 'day', false, 0);
  for (const output of Object.keys(keys) as (keyof typeof keys)[]) {
    assert.notEqual(first[output], copyOutput[output]);
    assert.ok(first[output].equals(copyOutput[output]));
  }
  const set = t.mock.method(Color.prototype, 'set');
  for (let i = 0; i < 30; i++) {
    set.mock.resetCalls();
    const next = stepVenueLighting(state, 'night', true, .05);
    assert.equal(set.mock.callCount(), 0, 'Color construction calls set even without arguments');
    const { from, to, mix } = next.sky;
    for (const [output, preset] of Object.entries(keys) as [keyof typeof keys, (typeof keys)[keyof typeof keys]][]) {
      assert.equal(next[output], first[output]);
      const expected = new Color(ATHLETE_LIGHT_PRESETS[from][preset]).lerp(new Color(ATHLETE_LIGHT_PRESETS[to][preset]), mix);
      assert.ok(next[output].equals(expected));
    }
  }
  assert.equal(copied.phase, 0);
});

test('GLTF LRU refreshes preloaded entries and protects each live reference', () => {
  const evicted: string[] = [];
  const cache = new GltfLruCache(3, url => evicted.push(url));
  cache.touch('a');
  cache.touch('b');
  cache.acquire('active');
  cache.acquire('active');
  cache.touch('a');
  cache.touch('c');
  cache.release('active');
  cache.touch('d');
  assert.deepEqual(evicted, ['b', 'a']);
  cache.release('active');
  cache.touch('c');
  cache.touch('e');
  cache.touch('f');
  assert.deepEqual(evicted, ['b', 'a', 'd', 'active']);

  const inUse = new GltfLruCache(1, url => evicted.push(url));
  inUse.acquire('x');
  inUse.acquire('y');
  inUse.release('y');
  inUse.release('missing');
  assert.equal(evicted.at(-1), 'y');
  inUse.release('x');
  inUse.touch('z');
  assert.equal(evicted.at(-1), 'x');
});

test('toy LRU bounds portraits, materials and ownership without disposing mounted or borrowed resources', t => {
  const images = installPortraitDom(t);
  const cache = new ToyResourceCache({ maxPortraits: 2, maxMaterials: 2 });
  const disposed: string[] = [];
  const releases: (() => void)[] = [];
  const banana = cache.standee('banana', '#123456', releases);
  const coach = cache.standee('coach', '#123456');
  coach.portrait.material.map!.addEventListener('dispose', () => disposed.push('coach texture'));
  banana.portrait.material.addEventListener('dispose', () => disposed.push('banana'));
  cache.standee('hare', '#123456');
  assert.deepEqual(disposed, ['coach texture']);
  assert.equal(images[1]?.onload, null);
  assert.equal(cache.standee('banana', '#123456').portrait, banana.portrait);

  const source = new MeshStandardMaterial();
  source.addEventListener('dispose', () => disposed.push('source'));
  const satin = cache.characterMaterial(source, false, false, releases);
  satin.addEventListener('dispose', () => disposed.push('satin'));
  const matte = cache.characterMaterial(source, true);
  matte.addEventListener('dispose', () => disposed.push('matte'));
  cache.characterMaterial(source, false, true);
  assert.deepEqual(disposed, ['coach texture', 'matte']);
  assert.equal(cache.characterMaterial(source, false), satin);
  assert.notEqual(cache.characterMaterial(source, true), matte);

  const ownership = cache.baseMaterial('#123456', false, false, releases);
  ownership.addEventListener('dispose', () => disposed.push('mounted ownership'));
  const unused = cache.baseMaterial('#000000', false);
  unused.addEventListener('dispose', () => disposed.push('unused ownership'));
  for (let color = 1; color <= 25; color++) cache.baseMaterial(`#${color.toString(16).padStart(6, '0')}`, false);
  assert.deepEqual(disposed, ['coach texture', 'matte', 'unused ownership']);
  assert.equal(cache.baseMaterial('#123456', false), ownership);
  releases.forEach(release => release());
  cache.dispose();
  cache.dispose();
  assert.deepEqual(disposed.sort(), ['banana', 'coach texture', 'matte', 'mounted ownership', 'satin', 'unused ownership']);
  assert.notEqual(cache.standee('banana', '#123456').portrait, banana.portrait);
  cache.dispose();
  source.dispose();
});
