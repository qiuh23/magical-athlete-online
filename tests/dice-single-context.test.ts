import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { diceStageViewport } from '../src/client/scene/dice-stage-bridge.js';
import { spotlight } from './helpers/dice-spotlight-harness.js';

test('the board owns one Canvas and the shared DOM spotlight publishes only a slot', () => {
  const board = readFileSync('src/client/scene/Board3D.tsx', 'utf8');
  const host = readFileSync('src/client/scene/PersistentStageHost.tsx', 'utf8');
  assert.equal(host.match(/<Canvas\b/g)?.length, 1);
  assert.doesNotMatch(board, /<Canvas\b/);
  assert.equal(board.match(/<StageSlot\b/g)?.length, 1);
  assert.match(board, /<StageSlot\b[\s\S]+<BoardDiceLayer bridge=\{diceStage\}[\s\S]+<\/StageSlot>/);
  assert.match(board, /<DiceSpotlight sharedStage=\{diceStage\}/);
  const h = spotlight({ shared: true });
  assert.equal(h.canvas(), undefined);
  assert.equal(h.hasSlot(), true);
  assert.equal(h.tree().props['data-dice-renderer'], 'shared-board-context');
  assert.match(h.tree().props.className, /is-shared-stage/);
  h.unmount();
});

test('the foreground viewport uses bottom-left logical pixels and clips only its scissor', () => {
  const canvas = { left: 30, top: 50, width: 800, height: 600 };
  assert.deepEqual(diceStageViewport({ left: 90, top: 150, width: 300, height: 180 }, canvas), {
    viewport: [60, 320, 300, 180], scissor: [60, 320, 300, 180],
  });
  assert.deepEqual(diceStageViewport({ left: 10, top: 550, width: 200, height: 200 }, canvas, 400, 300), {
    viewport: [-10, -50, 100, 100], scissor: [0, 0, 90, 50],
  });
  for (const slot of [{ left: 0, top: 0, width: 0, height: 0 }, { left: 1000, top: 50, width: 50, height: 50 }]) {
    assert.equal(diceStageViewport(slot, canvas), undefined);
  }
});

test('one renderer draws the board then dice and restores its render state after the scissored pass', () => {
  const h = spotlight({ shared: true });
  const before = h.rendererState();
  h.frame();
  assert.deepEqual(h.paints.map(paint => paint.foreground), [false, true]);
  assert.deepEqual(h.paints[1], {
    foreground: true, viewport: [60, 320, 300, 180], scissor: [60, 320, 300, 180],
    scissorTest: true, autoClear: false, exposure: 1, aspect: 300 / 180,
  });
  assert.deepEqual(h.rendererState(), before);
  assert.equal(h.depthClears(), 1);
  h.props.active = false;
  h.render();
  h.frame();
  assert.equal(h.bridge?.read(), null);
  assert.deepEqual(h.paints.map(paint => paint.foreground), [false, true, false]);
  assert.equal(h.depthClears(), 1);
  h.unmount();
});

for (const scenario of [{ count: 1 }, { count: 6 }, { paired: true }]) {
  test(`shared dice settle after a drawn terminal frame and acknowledge once (${JSON.stringify(scenario)})`, () => {
    const h = spotlight({ ...scenario, shared: true });
    const throwMs = h.props.durationMs - h.props.resultReadMs;
    assert.equal(h.bridge?.isRolling(), true);
    h.frame();
    h.frame(throwMs - 1);
    assert.equal(h.bridge?.isRolling(), true);
    assert.deepEqual(h.announced, []);
    h.frame(1);
    assert.equal(h.bridge?.isRolling(), false);
    for (const die of h.dieTrees()) assert.equal(die.props.ref.current.position.y, .44);
    h.raf();
    assert.deepEqual(h.announced, []);
    h.raf();
    h.raf();
    assert.deepEqual(h.announced, ['roll:1']);
    h.props.beatKey = 'roll:2';
    h.props.startedAt = h.now();
    h.render();
    assert.equal(h.bridge?.isRolling(), true);
    h.frame();
    h.frame(throwMs);
    h.raf();
    h.raf();
    assert.deepEqual(h.announced, ['roll:1', 'roll:2']);
    h.unmount();
  });
}

test('shared playback pauses without consuming the throw and reduced motion reveals immediately', () => {
  const h = spotlight({ shared: true });
  h.frame();
  h.frame(500);
  const before = h.dieTrees()[0].props.ref.current.position.clone();
  h.clock.setPaused(true);
  h.props.paused = true;
  h.render();
  h.frame(4000);
  assert.equal(h.bridge?.isRolling(), false);
  assert.ok(before.equals(h.dieTrees()[0].props.ref.current.position));
  assert.equal(h.tree().props['data-up-face'], '');
  h.clock.setPaused(false);
  h.props.paused = false;
  h.render();
  h.frame(1000);
  assert.equal(h.tree().props['data-up-face'], 5);
  h.unmount();

  const reduced = spotlight({ shared: true, reduced: true });
  assert.equal(reduced.tree().props['data-up-face'], 5);
  assert.equal(reduced.bridge?.isRolling(), false);
  reduced.frame();
  assert.equal(reduced.dieTrees()[0].props.ref.current.position.y, .44);
  reduced.raf();
  reduced.raf();
  assert.deepEqual(reduced.announced, ['roll:1']);
  reduced.unmount();
});

test('context loss, an invisible slot, and a foreground render error fall back to the confirmed result', () => {
  for (const failure of ['lost', 'no-slot', 'draw-error']) {
    const h = spotlight({ shared: true });
    const before = h.rendererState();
    if (failure === 'lost') h.loseContext();
    if (failure === 'no-slot') h.slotRect.height = 0;
    if (failure === 'draw-error') h.failForeground();
    h.frame();
    h.tick(4000);
    assert.equal(h.tree().props['data-up-face'], 5, failure);
    assert.equal(h.bridge?.read(), null);
    assert.equal(h.canvas(), undefined);
    assert.deepEqual(h.rendererState(), before);
    assert.equal(h.paints.some(paint => paint.foreground), false);
    h.raf();
    h.raf();
    assert.deepEqual(h.announced, ['roll:1']);
    h.unmount();
  }
});

test('the next roll draws after a zero-height slot timed out on the previous roll', () => {
  const h = spotlight({ shared: true });
  h.slotRect.height = 0;
  h.frame();
  h.tick(4000);
  assert.match(h.tree().props.className, /is-unavailable/);
  assert.equal(h.bridge?.read(), null);

  h.slotRect.height = 180;
  h.props.beatKey = 'roll:2';
  h.props.startedAt = h.now();
  h.render();
  assert.doesNotMatch(h.tree().props.className, /is-unavailable/);
  assert.equal(h.bridge?.isRolling(), true);
  h.frame();
  assert.equal(h.paints.at(-1)?.foreground, true);
  h.frame(h.props.durationMs - h.props.resultReadMs);
  h.raf();
  h.raf();
  assert.equal(h.announced.at(-1), 'roll:2');
  h.unmount();
});

test('retry restarts only the shared foreground unless the board context was lost', () => {
  const h = spotlight({ shared: true });
  assert.ok(h.bridge);
  let rebuilds = 0;
  h.props.onRetryRenderer = () => { rebuilds++; };
  h.render();
  const firstPlayback = h.bridge.read()?.playback;
  h.slotRect.height = 0;
  h.tick(4000);
  assert.match(h.tree().props.className, /is-unavailable/);

  h.slotRect.height = 180;
  h.retryRenderer();
  assert.equal(rebuilds, 0);
  assert.ok(h.bridge.read());
  assert.notEqual(h.bridge.read()?.playback, firstPlayback);
  assert.doesNotMatch(h.tree().props.className, /is-unavailable/);
  h.frame();
  assert.equal(h.paints.at(-1)?.foreground, true);

  h.loseContext();
  h.retryRenderer();
  assert.equal(rebuilds, 1);
  assert.equal(h.bridge.read(), null);
  assert.match(h.tree().props.className, /is-unavailable/);
  h.unmount();
});

test('responsive styles give the shared dice slot positive height and keep the skip button inside the pill', () => {
  const race = readFileSync('src/client/race-ui.css', 'utf8');
  const scene = readFileSync('src/client/scene/scene.css', 'utf8');
  assert.match(scene, /\.dice-spotlight\.is-shared-stage \.dice-stage-slot\s*\{[^}]*min-height: 148px/);
  assert.match(race, /@media \(max-width: 640px\)(?:(?!@media)[\s\S])*?\.dice-spotlight\.is-shared-stage \.dice-stage-slot\s*\{[^}]*min-height: clamp\(132px, 20dvh, 172px\)/);
  assert.match(race, /\.race-status-pill > button, \.fast-forward-summary > button\s*\{[^}]*height: 26px; min-height: 0/);
  assert.doesNotMatch(race + scene, /\.skip-animation\s*\{[^}]*min-height:\s*38px/);
});
