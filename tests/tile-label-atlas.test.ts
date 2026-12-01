import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { type TestContext } from 'node:test';
import { CanvasTexture, LinearFilter, type BufferGeometry, type Mesh, type MeshBasicMaterial } from 'three';
import { buildClassicTileLabels } from '../src/client/scene/DioramaStadium.js';
import { buildTopologyTileLabels, buildTopologyTiles } from '../src/client/scene/TopologyStadium.js';
import { buildTileFinish, buildTileLabels, createTileLabelAtlas, tileLabelAtlasCellSize } from '../src/client/scene/environment/tile-finish.js';
import { boardPoint, TILE } from '../src/client/scene/math.js';
import { buildTileOverlay, drawSpecialTile } from '../src/client/scene/tile-art.js';

function captureCanvases(t: TestContext) {
  type Rect = [left: number, top: number, right: number, bottom: number];
  const canvases: Array<{ width: number; height: number; painted: Rect[]; clips: Rect[] }> = [];
  const scales: number[][] = [];
  const translations: number[][] = [];
  let saved = 0;
  function drawingContext(painted: Rect[], clips: Rect[]) {
    let state = { x: 0, y: 0, sx: 1, sy: 1, clip: [-Infinity, -Infinity, Infinity, Infinity] as Rect };
    const stack: typeof state[] = [];
    let path: Rect | undefined;
    const bounds = (x: number, y: number, w: number, h: number): Rect => [
      state.x + x * state.sx, state.y + y * state.sy,
      state.x + (x + w) * state.sx, state.y + (y + h) * state.sy,
    ];
    const intersect = ([l, t, r, b]: Rect, [x0, y0, x1, y1]: Rect): Rect =>
      [Math.max(l, x0), Math.max(t, y0), Math.min(r, x1), Math.min(b, y1)];
    return new Proxy({
      save() { stack.push({ ...state }); saved++; },
      restore() { assert.ok(stack.length); state = stack.pop()!; saved--; },
      scale(x: number, y: number) { scales.push([x, y]); state.sx *= x; state.sy *= y; },
      translate(x: number, y: number) { translations.push([x, y]); state.x += x * state.sx; state.y += y * state.sy; },
      beginPath() { path = undefined; },
      rect(x: number, y: number, w: number, h: number) { path = bounds(x, y, w, h); },
      clip() { if (path) { state.clip = intersect(state.clip, path); clips.push(state.clip); } },
      fillRect(x: number, y: number, w: number, h: number) { painted.push(intersect(state.clip, bounds(x, y, w, h))); },
    }, { get(target, key) { return Reflect.get(target, key) ?? (() => {}); } });
  }
  const original = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      createElement(name: string) {
        assert.equal(name, 'canvas');
        const painted: Rect[] = [], clips: Rect[] = [];
        const context = drawingContext(painted, clips);
        const canvas = { width: 0, height: 0, painted, clips, getContext: () => context };
        canvases.push(canvas);
        return canvas;
      },
    },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'document', original);
    else Reflect.deleteProperty(globalThis, 'document');
    assert.equal(saved, 0);
  });
  return { canvases, scales, translations };
}

function checkOverlay(mesh: Mesh<BufferGeometry, MeshBasicMaterial>, width: number, height: number, quads: number) {
  assert.ok(mesh.material.map instanceof CanvasTexture);
  assert.deepEqual([mesh.material.map.image.width, mesh.material.map.image.height], [width, height]);
  assert.equal(mesh.material.map.generateMipmaps, false);
  assert.equal(mesh.material.map.minFilter, LinearFilter);
  assert.equal(mesh.material.map.magFilter, LinearFilter);
  assert.equal(mesh.material.transparent, true);
  assert.equal(mesh.material.toneMapped, false);
  assert.equal(mesh.material.depthWrite, false);
  assert.equal(mesh.geometry.index?.count, quads * 6);
  const uv = mesh.geometry.getAttribute('uv');
  assert.equal(uv.count, quads * 4);
  assert.ok(uv.array.every(value => value >= 0 && value <= 1));
  return mesh.material.map;
}

function trackDisposal(resource: BufferGeometry | CanvasTexture | MeshBasicMaterial) {
  let count = 0;
  resource.addEventListener('dispose', () => count++);
  return () => assert.equal(count, 1);
}

for (const [quality, lowQuality, compact, size] of [
  ['full', false, false, 256],
  ['economy', true, false, 128],
  ['compact', false, true, 128],
] as const) {
  test(`${quality}: Mild uses two label textures for 31 tiles and releases both overlays`, t => {
    const { canvases } = captureCanvases(t);
    const labels = buildClassicTileLabels('mild', false, lowQuality, compact);
    const atlas = checkOverlay(labels.atlas, 8 * size, 4 * size, 30);
    const start = checkOverlay(labels.start, 4 * size, size, 1);
    assert.equal(canvases.length, 2);
    assert.notEqual(atlas, start);
    for (const mesh of [labels.atlas, labels.start]) {
      assert.equal(mesh.material.polygonOffset, true);
      assert.equal(mesh.material.polygonOffsetFactor, -1);
      assert.equal(mesh.material.polygonOffsetUnits, -4);
    }
    const [x, y, z] = boardPoint(0, false);
    assert.deepEqual(labels.start.position.toArray(), [x - TILE * 1.5, y + .012, z]);
    const checks = [labels.atlas.geometry, labels.atlas.material, atlas, labels.start.geometry, labels.start.material, start].map(trackDisposal);
    labels.dispose();
    checks.forEach(check => check());
  });

  test(`${quality}: Boardwalks allocates one label atlas for 59 nodes and shares base geometries by size`, t => {
    const { canvases } = captureCanvases(t);
    const kit = buildTopologyTiles('boardwalks');
    const labels = buildTopologyTileLabels('boardwalks', kit.tiles, lowQuality, compact);
    const atlas = checkOverlay(labels.mesh, 8 * size, 8 * size, 59);
    assert.equal(canvases.length, 1);
    const sizes = new Set(kit.tiles.map(tile => tile.size));
    const geometries = new Set(kit.tiles.map(tile => tile.geometry));
    assert.equal(geometries.size, sizes.size);
    assert.ok(geometries.size < 59);
    const positions = labels.mesh.geometry.getAttribute('position');
    kit.tiles.forEach(({ point, size }, i) => {
      assert.ok(Math.abs(positions.getY(i * 4) - (point[1] + .01)) < 1e-6);
      assert.ok(Math.abs(positions.getX(i * 4 + 1) - positions.getX(i * 4) - size * .92) < 1e-5);
    });
    const checks = [labels.mesh.geometry, labels.mesh.material, atlas, ...geometries].map(trackDisposal);
    labels.dispose();
    kit.dispose();
    checks.forEach(check => check());
  });

  test(`${quality}: the raised Boardwalks deck scales its 256-space artwork to the atlas cell`, t => {
    const { canvases, scales, translations } = captureCanvases(t);
    const kit = buildTileFinish('boardwalks');
    const texture = createTileLabelAtlas(kit.labels, { lowQuality, compact });
    const labels = buildTileLabels(kit.labels, texture);
    assert.equal(tileLabelAtlasCellSize(lowQuality, compact), size);
    assert.equal(checkOverlay(labels.mesh, 8 * size, 8 * size, 59), texture);
    assert.equal(canvases.length, 1);
    assert.equal(texture.anisotropy, lowQuality ? 2 : 4);
    assert.equal(scales.length, 59);
    assert.ok(scales.every(([x, y]) => x === (size - 4) / 256 && y === (size - 4) / 256));
    assert.ok(translations.some(([x, y]) => x === size * 7 + 2 && y === size + 2));
    assert.deepEqual(canvases[0].clips[0], [2, 2, size - 2, size - 2]);
    const checks = [labels.mesh.geometry, labels.mesh.material, texture].map(trackDisposal);
    labels.dispose();
    texture.dispose();
    kit.dispose();
    checks.forEach(check => check());
  });
}

test('compact homepage labels allocate 2.25 MiB with the board kept horizontal', t => {
  const homeStage = readFileSync('src/client/scene/HomeStage3D.tsx', 'utf8');
  assert.match(homeStage, /<DioramaStadium\b[^>]*compact=\{false\}[^>]*labelCompact=\{compact\}/);
  const diorama = readFileSync('src/client/scene/DioramaStadium.tsx', 'utf8');
  assert.match(diorama, /<ClassicTileLabels\b[^>]*compact=\{labelCompact \?\? compact\}/);
  const { canvases } = captureCanvases(t);
  const labels = buildClassicTileLabels('mild', false, false, true);
  assert.deepEqual(canvases.map(({ width, height }) => [width, height]), [[1024, 512], [512, 128]]);
  assert.equal(canvases.reduce((bytes, { width, height }) => bytes + width * height * 4, 0), 2.25 * 1024 ** 2);
  labels.dispose();
});

test('atlas gutters isolate a fully opaque special label beside a transparent normal label', t => {
  const { canvases } = captureCanvases(t);
  const overlay = buildTileOverlay([
    { center: [0, 0, 0], size: 1, draw(context, size) {
      drawSpecialTile(context, size, 'star', undefined, 1, 0);
      context.fillRect(-4, -4, size + 8, size + 8);
    } },
    { center: [1, 0, 0], size: 1, draw() {} },
  ], 128, false);
  checkOverlay(overlay.mesh, 1024, 128, 2);
  const [canvas] = canvases;
  const alpha = (x: number, y: number) =>
    Number(canvas.painted.some(([l, top, r, b]) => x + .5 >= l && x + .5 < r && y + .5 >= top && y + .5 < b));
  const uv = overlay.mesh.geometry.getAttribute('uv');
  const texelX = (u: number) => u * canvas.width - .5;
  const texelY = (v: number) => (1 - v) * canvas.height - .5;
  function linearAlpha(u: number, v: number) {
    const x = texelX(u), y = texelY(v), i = Math.floor(x), j = Math.floor(y);
    const dx = x - i, dy = y - j;
    return (alpha(i, j) * (1 - dx) + alpha(i + 1, j) * dx) * (1 - dy)
      + (alpha(i, j + 1) * (1 - dx) + alpha(i + 1, j + 1) * dx) * dy;
  }
  for (const [cell, expectedAlpha] of [[0, 1], [1, 0]] as const) {
    const start = cell * 4;
    const left = texelX(uv.getX(start)), right = texelX(uv.getX(start + 1));
    const top = texelY(uv.getY(start + 2)), bottom = texelY(uv.getY(start));
    assert.deepEqual([left, top, right, bottom], [cell * 128 + 2, 2, cell * 128 + 125, 125]);
    for (let y = top - 2; y <= bottom + 2; y++) {
      for (let x = left - 2; x <= right + 2; x++) {
        if (x < left || x > right || y < top || y > bottom) assert.equal(alpha(x, y), 0);
      }
    }
    for (let i = start; i < start + 4; i++) {
      assert.equal(linearAlpha(uv.getX(i), uv.getY(i)), expectedAlpha);
    }
  }
  const raised = createTileLabelAtlas([
    { node: 1, caption: '!', p: [0, 0, 0], special: { kind: 'trip' }, angle: 0 },
    { node: 2, caption: '', p: [1, 0, 0], angle: 0 },
  ], { cellSize: 128 });
  const raisedLabels = buildTileLabels([
    { node: 1, caption: '!', p: [0, 0, 0], angle: 0 },
    { node: 2, caption: '', p: [1, 0, 0], angle: 0 },
  ], raised);
  checkOverlay(raisedLabels.mesh, 1024, 128, 2);
  assert.deepEqual(canvases[1].clips, [[2, 2, 126, 126], [130, 2, 254, 126]]);
  assert.deepEqual(raisedLabels.mesh.geometry.getAttribute('uv').array, uv.array);
  raisedLabels.dispose();
  raised.dispose();
  overlay.dispose();
});
