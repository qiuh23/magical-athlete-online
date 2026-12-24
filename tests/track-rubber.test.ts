import assert from 'node:assert/strict';
import test from 'node:test';
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, NoColorSpace, RepeatWrapping } from 'three';
import { buildTileFinish, createTrackRubberTextures } from '../src/client/scene/environment/tile-finish.js';

test('rubber chips share CPU data and retain bounded roughness and unit normals', () => {
  const a = createTrackRubberTextures(), b = createTrackRubberTextures();
  for (const key of ['normal', 'roughness'] as const) {
    const t = a[key];
    assert.notEqual(t, b[key]);
    assert.equal(t.image.data, b[key].image.data);
    assert.deepEqual([t.image.width, t.image.height, t.colorSpace], [256, 256, NoColorSpace]);
    assert.deepEqual([t.wrapS, t.wrapT, ...t.repeat.toArray()], [RepeatWrapping, RepeatWrapping, 3, 3]);
    assert.deepEqual([t.minFilter, t.magFilter, t.generateMipmaps, t.anisotropy], [LinearMipmapLinearFilter, LinearFilter, true, 8]);
  }
  const n = a.normal.image.data, r = a.roughness.image.data;
  assert.ok(n instanceof Uint8Array && r instanceof Uint8Array);
  assert.equal(n.length, 256 * 256 * 4);
  assert.equal(r.length, n.length);
  let min = 1, max = 0, slopes = 0;
  for (let i = 0; i < n.length; i += 4) {
    const length = Math.hypot(n[i] - 127.5, n[i + 1] - 127.5, n[i + 2] - 127.5);
    assert.ok(Math.abs(length - 127.5) < 1 && n[i + 2] > 220);
    if (Math.abs(n[i] - 127.5) > 8) slopes++;
    min = Math.min(min, r[i + 1] / 255);
    max = Math.max(max, r[i + 1] / 255);
  }
  assert.ok(slopes > 256 * 256 / 2);
  assert.ok(min >= .82 && max <= .96 && max - min > .1);
  a.dispose();
  b.dispose();
});

test('each full course releases its maps and economy skips both maps', () => {
  for (const lowQuality of [true, false]) {
    const kit = buildTileFinish('boardwalks', lowQuality);
    const face = kit.root.getObjectByName('complete-running-surfaces'), rim = kit.root.getObjectByName('continuous-tile-rims');
    assert.ok(face instanceof Mesh && face.material instanceof MeshStandardMaterial);
    assert.ok(rim instanceof Mesh && rim.material instanceof MeshStandardMaterial);
    assert.deepEqual([rim.material.roughness, rim.material.metalness], [.42, .28]);
    let disposed = 0;
    for (const map of [face.material.normalMap, face.material.roughnessMap]) {
      if (lowQuality) assert.equal(map, null);
      else {
        assert.ok(map instanceof DataTexture);
        assert.deepEqual(face.material.normalScale.toArray(), [.42, .42]);
        map.addEventListener('dispose', () => disposed++);
      }
    }
    kit.dispose();
    assert.equal(disposed, lowQuality ? 0 : 2);
  }
});
