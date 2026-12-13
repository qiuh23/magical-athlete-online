import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ORIGINAL_CHARACTERS } from '../src/shared/characters.js';
import { evaluateHomeShowcase, pickNextShowcaseSquad, SHOWCASE_ROSTER, SHOWCASE_SQUADS, STATIC_FRAME_SECONDS } from '../src/client/scene/home-showcase.js';

import { PerspectiveCamera, Vector3 } from 'three';
import { showcaseFitDistance, showcaseFraming, type ShowcaseLayout } from '../src/client/scene/home-showcase-camera.js';

const classic = SHOWCASE_SQUADS[0];
const frameAt = (seconds: number) => evaluateHomeShowcase(seconds, classic);

test('six curated squads cycle through the entire base box and standalone economy models exactly once', () => {
  const manifest = JSON.parse(readFileSync(new URL('../public/models/original/manifest.json', import.meta.url), 'utf8'));
  const ids = new Set(SHOWCASE_ROSTER.map(card => card.id));
  assert.equal(ids.size, 36);
  assert.deepEqual(ids, new Set(ORIGINAL_CHARACTERS.map(card => card.id)));
  assert.deepEqual(ids, new Set(manifest.models.map((model: { id: string }) => model.id)));
  assert.deepEqual(classic, ['centaur', 'banana', 'blimp', 'alchemist', 'baba-yaga', 'cheerleader']);
  for (const model of manifest.models) assert.equal(model.economy.url, '/models/original/' + model.id + '-economy.glb');
  const seen = new Set<string>();
  let index = 0;
  for (let turn = 0; turn < SHOWCASE_SQUADS.length; turn++) {
    const squad = SHOWCASE_SQUADS[index];
    assert.equal(squad.length, 6);
    for (const id of squad) {
      assert.ok(!seen.has(id));
      seen.add(id);
    }
    const next = pickNextShowcaseSquad(index);
    assert.notEqual(next, index);
    index = next;
  }
  assert.deepEqual(seen, ids);
  assert.equal(index, 0);
});

test('the pack advances through the race, stalls on the bend, changes leader and crosses the finish', () => {
  for (const t of [0, 4, 8, 12, 16]) {
    const start = frameAt(t), end = frameAt(t + 4);
    assert.ok(end.racers.every((racer, i) => racer.tileProgress > start.racers[i].tileProgress));
  }
  const still = frameAt(STATIC_FRAME_SECONDS);
  assert.equal(still.staticFrameSeconds, STATIC_FRAME_SECONDS);
  assert.equal(still.racers[1].animation, 'fall');
  assert.ok(still.racers[1].fallen && Math.abs(still.racers[1].roll) > 1);
  assert.ok(still.racers.some(r => r.tileProgress < 12) && still.racers.some(r => r.tileProgress > 12));
  assert.equal(frameAt(10.5).racers[1].animation, 'recover');
  assert.equal(frameAt(4).racers.find(r => r.leading)?.characterId, classic[0]);
  assert.ok(frameAt(16).racers[2].sprinting);
  assert.equal(frameAt(19.99).celebrating, false);
  const finish = frameAt(20);
  assert.equal(finish.celebrating, true);
  assert.equal(finish.racers.find(r => r.leading)?.characterId, finish.spotlightCharacterId);
  assert.equal(finish.racers[2].tileProgress, 30);
  assert.match(finish.tickerText, /撞线/);
});

test('poses, camera target and selected commentary stay finite and repeat continuously across the seam', () => {
  for (const squad of SHOWCASE_SQUADS) {
    let previous = evaluateHomeShowcase(0, squad);
    for (let tick = 1; tick <= 24 * 20; tick++) {
      const frame = evaluateHomeShowcase(tick / 20, squad);
      assert.ok(frame.focusPoint.every(Number.isFinite));
      const speaker = SHOWCASE_ROSTER.find(card => card.id === frame.spotlightCharacterId)!;
      assert.ok(frame.tickerText.includes(speaker.nameZh));
      frame.racers.forEach((racer, i) => {
        assert.equal(racer.characterId, squad[i]);
        assert.ok([racer.pitch, racer.yaw, racer.roll, racer.hopY, ...racer.position].every(Number.isFinite));
        assert.ok(racer.tileProgress >= 0 && racer.tileProgress <= 30);
        // The turned bases have a radius of .33, including on the return loop.
        for (const other of frame.racers.slice(0, i)) {
          assert.ok(Math.hypot(other.position[0] - racer.position[0], other.position[2] - racer.position[2]) > .66);
        }
        const last = previous.racers[i];
        assert.ok(Math.hypot(...racer.position.map((p, axis) => p - last.position[axis])) < .6);
        assert.ok(Math.cos(racer.yaw - last.yaw) > .9);
      });
      previous = frame;
    }
    assert.deepEqual(previous, evaluateHomeShowcase(0, squad));
    assert.deepEqual(evaluateHomeShowcase(-1, squad), evaluateHomeShowcase(23, squad));
  }
});

test('perspective fit keeps the moving toys inside the clear area across five stage sizes', () => {
  const sizes: [ShowcaseLayout, number, number][] = [
    ['wide', 1440, 844], ['compact', 390, 788], ['compact', 360, 584],
    ['landscape', 568, 264], ['landscape', 844, 334],
  ];
  for (const [layout, w, h] of sizes) {
    const lens = showcaseFraming(layout, w, h);
    const camera = new PerspectiveCamera(lens.fov, w / h, .2, 160);
    camera.setViewOffset(w, h, lens.offsetX, lens.offsetY, w, h);
    const target = new Vector3(), point = new Vector3();
    for (let tick = 0; tick < 240; tick++) {
      const frame = frameAt(tick / 10);
      target.lerp(point.fromArray(frame.focusPoint), tick ? 1 - Math.exp(-.6) : 1);
      const yaw = .34 + .055 * Math.sin(tick * Math.PI / 120), elevation = .61;
      const distance = Math.max(lens.restDistance, showcaseFitDistance(frame.racers, target, yaw, elevation, lens));
      camera.position.set(Math.cos(elevation) * Math.sin(yaw), Math.sin(elevation), Math.cos(elevation) * Math.cos(yaw))
        .multiplyScalar(distance).add(target);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      for (const racer of frame.racers) for (const y of [0, 1.5]) {
        point.fromArray(racer.position);
        point.y += y;
        point.project(camera);
        const px = (point.x + 1) * w / 2, py = (1 - point.y) * h / 2;
        assert.ok(px > 0 && px < (layout === 'landscape' ? w / 2 : w));
        assert.ok(py > (layout === 'landscape' ? 84 : 120));
        assert.ok(py < h - (layout === 'landscape' ? 52 : 186));
      }
    }
  }
});
