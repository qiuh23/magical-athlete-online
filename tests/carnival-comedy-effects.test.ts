import assert from 'node:assert/strict';
import test from 'node:test';
import type { Racer } from '../src/shared/types.js';
import type { PresentationBeat, PresentationMotion } from '../src/client/presentation.js';
import { detectOvertakeBeat, findRaceLeaderIds } from '../src/client/scene/carnival/leader.js';
import { cheering, crowdTime } from '../src/client/scene/carnival/spectators.js';
import { evaluatePawnComicSquash } from '../src/client/scene/carnival/comic-motion.js';

function racer(id: string, position: number, extra: Partial<Racer> = {}): Racer {
  return { id, position, playerId: id, characterId: 'hare', tripped: false, finished: false, eliminated: false, flags: {}, ...extra };
}
function motion(racerId: string, from: number, to: number): PresentationMotion {
  return { racerId, from, to, path: [from, to] };
}
function beat(kind: PresentationBeat['kind'], ...motions: PresentationMotion[]): PresentationBeat {
  return { key: 'test', kind, events: [], targets: [], motions, durationMs: 900 };
}

test('crowns stay off both starting grids and ignore eliminated racers', () => {
  assert.deepEqual(findRaceLeaderIds([], 'mild'), []);
  assert.deepEqual(findRaceLeaderIds([racer('a', 0), racer('b', 0)], 'mild'), []);
  assert.deepEqual(findRaceLeaderIds([racer('a', 30)], 'twisty-twirl', true), []);
  const field = [racer('a', 2), racer('b', 7), racer('out', 20, { eliminated: true })];
  assert.deepEqual(findRaceLeaderIds(field, 'mild'), ['b']);
  assert.deepEqual(findRaceLeaderIds(field, 'twisty-twirl', true), ['a']);
});

test('leaders use branch distance and cap ties in roster order', () => {
  const field = [racer('a', 31), racer('b', 8), racer('c', 32), racer('d', 8)];
  const before = structuredClone(field);
  assert.deepEqual(findRaceLeaderIds(field, 'boardwalks'), ['b', 'c']);
  assert.deepEqual(findRaceLeaderIds([racer('a', 3), racer('b', 3)], 'mild'), ['a', 'b']);
  assert.deepEqual(field, before);
});

test('best finished rank wins even off the finish tile, with stable fallback for missing ranks', () => {
  const field = [racer('out', 30, { finished: true, eliminated: true, rank: 1 }),
    racer('a', 30), racer('b', 28, { finished: true, rank: 3 }), racer('c', 26, { finished: true, rank: 2 })];
  assert.deepEqual(findRaceLeaderIds(field, 'mild'), ['c']);
  assert.deepEqual(findRaceLeaderIds(field.map(r => ({ ...r, rank: undefined })), 'mild'), ['b', 'c']);
});

test('overtake requires a strict forward pass of another eligible racer', () => {
  const field = [racer('a', 2), racer('b', 5)];
  const pass = beat('move', motion('a', 2, 6));
  assert.ok(detectOvertakeBeat(pass, field, 'mild'));
  assert.ok(detectOvertakeBeat(beat('warp', motion('a', 2, 7)), field, 'mild'));
  assert.equal(detectOvertakeBeat(undefined, field, 'mild'), false);
  assert.equal(detectOvertakeBeat(pass, field.slice(0, 1), 'mild'), false);
  assert.equal(detectOvertakeBeat(beat('skill', ...pass.motions), field, 'mild'), false);
  assert.equal(detectOvertakeBeat(beat('move', motion('b', 5, 1)), field, 'mild'), false);
  for (const to of [3, 5]) assert.equal(detectOvertakeBeat(beat('move', motion('a', 2, to)), field, 'mild'), false);
  for (const status of [{ eliminated: true }, { finished: true }]) {
    assert.equal(detectOvertakeBeat(pass, [racer('a', 2, status), field[1]], 'mild'), false);
    assert.equal(detectOvertakeBeat(pass, [field[0], racer('b', 5, status)], 'mild'), false);
  }
});

test('passes compare both simultaneous destinations, direction, and branch distances', () => {
  const field = [racer('a', 2), racer('b', 5)];
  assert.ok(detectOvertakeBeat(beat('swap', motion('a', 2, 5), motion('b', 5, 2)), field, 'mild'));
  assert.equal(detectOvertakeBeat(beat('move', motion('a', 2, 6), motion('b', 5, 7)), field, 'mild'), false);
  assert.ok(detectOvertakeBeat(beat('warp', motion('b', 5, 1)), field, 'twisty-twirl', true));
  assert.equal(detectOvertakeBeat(beat('move', motion('a', 2, 6)), field, 'twisty-twirl', true), false);
  assert.ok(detectOvertakeBeat(beat('move', motion('a', 31, 33)), [racer('a', 31), racer('b', 8)], 'boardwalks'));
});

test('celebration cues share beat phase and stay still in demand, pause and reduced motion', () => {
  for (const kind of ['finish', 'score', 'skill'] as const) assert.ok(cheering({ beat: beat(kind) }));
  assert.ok(cheering({ beat: { ...beat('move'), events: [{ id: 1, type: 'finish', text: '' }] } }));
  const pass = beat('move', motion('a', 1, 4));
  const celebrating = detectOvertakeBeat(pass, [racer('a', 1), racer('b', 2)], 'mild');
  const cue = { beat: pass, celebrating, celebrationProgress: () => .3 };
  assert.ok(cheering(cue));
  assert.equal(crowdTime(cue, 'always', 15), .3);
  assert.equal(crowdTime(cue, 'demand', 15), undefined);
  assert.equal(crowdTime({ ...cue, paused: true }, 'always', 15), undefined);
  assert.equal(crowdTime({ ...cue, reducedMotion: true }, 'always', 15), undefined);
});

const rest = { scaleX: 1, scaleY: 1, scaleZ: 1, wobbleZ: 0 };
test('comic motion rests exactly at window boundaries and for unrelated beats', () => {
  for (const kind of ['move', 'warp', 'swap', 'trip'] as const) {
    for (const t of [-1, 0, ...(kind === 'trip' ? [.05, .85] : [.78]), 1, 2, NaN]) {
      assert.deepEqual(evaluatePawnComicSquash(kind, t, false), rest);
    }
  }
  for (const kind of [undefined, 'recover', 'score', 'finish', 'skill'] as const) {
    assert.deepEqual(evaluatePawnComicSquash(kind, .83, false), rest);
  }
});

test('landing compresses then stretches and trip recoil changes direction', () => {
  for (const kind of ['move', 'warp', 'swap'] as const) {
    const squash = evaluatePawnComicSquash(kind, .85, false);
    assert.equal(squash.scaleY, .86);
    assert.equal(squash.scaleX, 1 / Math.sqrt(.86));
    assert.equal(squash.scaleX.toFixed(2), '1.08');
    assert.equal(evaluatePawnComicSquash(kind, .93, false).scaleY, 1.06);
  }
  assert.ok(evaluatePawnComicSquash('trip', .13, false).wobbleZ > 0);
  assert.ok(evaluatePawnComicSquash('trip', .29, false).wobbleZ < 0);
});

test('every spring sample is finite, bounded, volume preserving and disabled under reduced motion', () => {
  for (const kind of ['move', 'warp', 'swap', 'trip'] as const) for (let i = 0; i <= 1000; i++) {
    const t = i / 1000;
    assert.deepEqual(evaluatePawnComicSquash(kind, t, true), rest);
    const { scaleX, scaleY, scaleZ, wobbleZ } = evaluatePawnComicSquash(kind, t, false);
    for (const scale of [scaleX, scaleY, scaleZ]) assert.ok(scale >= .82 && scale <= 1.15);
    assert.ok(Math.abs(scaleX * scaleY * scaleZ - 1) < 1e-12);
    assert.ok(Math.abs(wobbleZ) <= .18);
  }
});
