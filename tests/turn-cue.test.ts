import test from 'node:test';
import assert from 'node:assert/strict';
import { actionableTurnKey, nextTurnCue } from '../src/client/turn-cue.js';
import type { RoomView } from '../src/shared/types.js';

const options = { playing: false, sameStage: true, busy: false, online: true };
const room = {
  code: 'ABC234',
  phase: 'race',
  round: 2,
  role: 'player',
  selfId: 'self',
  turnStage: 'roll',
  currentRacerId: 'racer1',
  racers: [{ id: 'racer1', playerId: 'self' }, { id: 'racer2', playerId: 'other' }],
} as RoomView;

test('turn keys identify a local roll or the exact choice', () => {
  assert.equal(actionableTurnKey(room, options), 'ABC234:2:roll:racer1');
  const choice = { ...room, turnStage: 'choice' as const, pending: { id: 'route', playerId: 'self' } as RoomView['pending'] };
  assert.equal(actionableTurnKey(choice, options), 'ABC234:2:choice:route');
  assert.equal(actionableTurnKey({ ...room, currentRacerId: 'racer2' }, options), null);
  assert.equal(actionableTurnKey({ ...room, waitingFor: 'other' }, options), null);
  assert.equal(actionableTurnKey({ ...room, turnStage: 'starting' }, options), null);
  assert.equal(actionableTurnKey({ ...room, phase: 'results' }, options), null);
});

test('turn cue waits for a live, unpaused and synchronized seat', () => {
  assert.equal(actionableTurnKey(null, options), null);
  assert.equal(actionableTurnKey({ ...room, role: 'spectator' }, options), null);
  assert.equal(actionableTurnKey({ ...room, pause: {} as NonNullable<RoomView['pause']> }, options), null);
  for (const override of [{ online: false }, { playing: true }, { sameStage: false }, { busy: true }]) {
    assert.equal(actionableTurnKey(room, { ...options, ...override }), null);
  }
});

test('initial and repeated turns are silent, a different actionable turn sounds once', () => {
  const roll = actionableTurnKey(room, options);
  const initial = nextTurnCue(roll, null, true);
  assert.deepEqual(initial, { key: roll, play: false });
  const temporarilyBlocked = nextTurnCue(null, initial.key, false);
  assert.deepEqual(temporarilyBlocked, { key: roll, play: false });
  assert.equal(nextTurnCue(roll, temporarilyBlocked.key, false).play, false);
  const choice = 'ABC234:2:choice:route';
  const next = nextTurnCue(choice, roll, false);
  assert.deepEqual(next, { key: choice, play: true });
  assert.equal(nextTurnCue(choice, next.key, false).play, false);
  assert.equal(nextTurnCue(choice, null, true).play, false);
});
