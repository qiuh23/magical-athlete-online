import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Box3, CanvasTexture, Vector3 } from 'three';
import { CHARACTERS } from '../src/shared/characters.js';
import { standeeLayout, standeePortraitUrl } from '../src/client/scene/loading-standee.js';
import { ToyResourceCache } from '../src/client/scene/pawn-materials.js';

test('standee resolves every playable portrait and reuses rider portraits for both modular states', async () => {
  for (const { id, edition } of CHARACTERS) {
    const url = standeePortraitUrl(id);
    assert.equal(url, `/avatars/${edition}/${id}.svg`);
    assert.match(await readFile(new URL(`../public${url}`, import.meta.url), 'utf8'), /^<svg\b/);
  }
  assert.equal(standeePortraitUrl('bite-mark-were'), '/avatars/second-wind/bite-mark.svg');
  assert.equal(standeePortraitUrl('hog-knight-hog'), '/avatars/second-wind/hog-knight.svg');
  assert.equal(standeePortraitUrl('unknown-racer'), undefined);
});

test('standee geometry rests at zero with an ivory plaque, owner trim and two clear portrait planes', () => {
  const cache = new ToyResourceCache();
  const { geometry, paper, trim, portrait } = cache.standee('banana', '#bf382f');
  const bounds = new Box3();
  for (const [geometryKey, positionKey, size] of [
    ['foot', 'foot', [.34, .055, .11]],
    ['plaque', 'plaque', [.48, .54, .044]],
    ['rim', 'rim', [.51, .57, .028]],
    ['portrait', 'front', [.42, .42, 0]],
    ['portrait', 'back', [.42, .42, 0]],
  ] as const) {
    const part = geometry[geometryKey];
    part.computeBoundingBox();
    const box = part.boundingBox!.clone().translate(new Vector3(...standeeLayout[positionKey]));
    assert.ok(box.getSize(new Vector3()).distanceTo(new Vector3(...size)) < 1e-6);
    bounds.union(box);
    if (positionKey === 'foot') assert.ok(Math.abs(box.min.y) < 1e-6);
    if (positionKey === 'rim') assert.ok(Math.abs(box.min.y - .055) < 1e-6);
    if (positionKey === 'front' || positionKey === 'back') assert.ok(Math.abs(box.min.z) > .022);
  }
  assert.ok(Math.abs(bounds.max.y - .625) < 1e-6);
  assert.equal(paper.color.getHexString(), 'fff8ea');
  assert.equal(paper.roughness, .72);
  assert.equal(trim.foot.color.getHexString(), 'bf382f');
  assert.equal(trim.rim.color.getHexString(), 'bf382f');
  assert.equal(trim.foot.roughness, .50);
  assert.equal(trim.rim.roughness, .48);
  assert.equal(portrait.material.map, null, 'Node can show the plaque without a canvas');
  cache.dispose();
});

test('portrait crest is ready synchronously, then the centered SVG invalidates the shared canvas texture', t => {
  const labels: string[] = [];
  const drawings: number[][] = [];
  const context = {
    beginPath() {}, arc() {}, fill() {}, stroke() {}, clearRect() {},
    fillText(label: string) { labels.push(label); },
    drawImage(_image: object, ...bounds: number[]) { drawings.push(bounds); },
  };
  const canvases: { width: number; height: number }[] = [];
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {
    createElement() {
      const canvas = { width: 0, height: 0, getContext: () => context };
      canvases.push(canvas);
      return canvas;
    },
  } });
  const requests: TestImage[] = [];
  class TestImage {
    src = '';
    naturalWidth = 120;
    naturalHeight = 60;
    onload: (() => void) | null = null;
    constructor() { requests.push(this); }
  }
  Object.defineProperty(globalThis, 'Image', { configurable: true, value: TestImage });
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'document');
    Reflect.deleteProperty(globalThis, 'Image');
  });
  const cache = new ToyResourceCache();
  const first = cache.standee('banana', '#bf382f');
  const differentOwner = cache.standee('banana', '#0055ab');
  const differentRacer = cache.standee('coach', '#bf382f');
  const texture = first.portrait.material.map;
  assert.ok(texture instanceof CanvasTexture);
  assert.deepEqual([canvases[0]?.width, canvases[0]?.height], [256, 256]);
  assert.deepEqual(labels, ['香蕉', '教练']);
  assert.deepEqual(drawings, []);
  assert.equal(first.geometry, differentOwner.geometry);
  assert.equal(first.trim, differentRacer.trim);
  assert.equal(first.portrait, differentOwner.portrait);
  assert.notEqual(first.portrait, differentRacer.portrait);
  assert.equal(requests[0]?.src, '/avatars/original/banana.svg');

  let invalidations = 0;
  const unsubscribe = first.portrait.subscribe(() => invalidations++);
  const version = texture.version;
  requests[0]?.onload?.();
  assert.equal(texture.version, version + 1);
  assert.deepEqual(drawings, [[8, 68, 240, 120]]);
  assert.equal(invalidations, 1);
  unsubscribe();

  const resources = [texture, first.paper, first.trim.rim, first.trim.foot, first.portrait.material, ...Object.values(first.geometry)];
  const disposed = resources.map(() => 0);
  resources.forEach((resource, index) => resource.addEventListener('dispose', () => { disposed[index]!++; }));
  cache.dispose();
  cache.dispose();
  assert.deepEqual(disposed, resources.map(() => 1));
  assert.equal(requests[0]?.onload, null);
  assert.equal(requests[1]?.onload, null);
  assert.notEqual(cache.standee('banana', '#bf382f').portrait, first.portrait);
  cache.dispose();
});
