import test from 'node:test';
import assert from 'node:assert/strict';
import { actionableTurnKey, currentTurnEventId, liveActionableTurn, nextTurnCue } from '../src/client/turn-cue.js';
import type { GameEvent, RoomView } from '../src/shared/types.js';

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

test('a trimmed turn event does not replay the cue or prevent the next turn cue', () => {
  const first = 'ABC234:1:roll:a:1';
  const trimmed = nextTurnCue('ABC234:1:roll:a', first, false);
  assert.deepEqual(trimmed, { key: first, play: false });
  const next = 'ABC234:1:roll:a:135';
  assert.deepEqual(nextTurnCue(next, trimmed.key, false), { key: next, play: true });
});

test('A → B → A chimes for the second A while duplicates, pauses and reconnects are silent', () => {
  const turn = (id: number, source: string): GameEvent => ({ id, type: 'turn', source, text: '' });
  const aThenB = [turn(10, 'racer1'), turn(15, 'racer2')];
  const first = { ...room, logs: aThenB.slice(0, 1) };
  const other = { ...room, logs: aThenB, currentRacerId: 'racer2' };
  const again = { ...room, logs: aThenB, presentationEvents: [...aThenB, turn(22, 'racer1')] };
  const firstKey = actionableTurnKey(first, options);
  assert.equal(firstKey, 'ABC234:2:roll:racer1:10');
  let cue = nextTurnCue(firstKey, null, true);
  assert.equal(cue.play, false);
  for (const key of [
    actionableTurnKey({ ...first, version: 2 }, options),
    actionableTurnKey(first, { ...options, busy: true }),
    actionableTurnKey({ ...first, pause: {} as NonNullable<RoomView['pause']> }, options),
    actionableTurnKey(first, options),
    actionableTurnKey(other, options),
  ]) {
    cue = nextTurnCue(key, cue.key, false);
    assert.deepEqual(cue, { key: firstKey, play: false });
  }
  const nextKey = actionableTurnKey(again, options);
  assert.equal(nextKey, 'ABC234:2:roll:racer1:22');
  cue = nextTurnCue(nextKey, cue.key, false);
  assert.deepEqual(cue, { key: nextKey, play: true });
  assert.equal(nextTurnCue(nextKey, cue.key, false).play, false);
  const reconnect = nextTurnCue(nextKey, firstKey, true);
  assert.deepEqual(reconnect, { key: nextKey, play: false });
  assert.equal(nextTurnCue(nextKey, reconnect.key, false).play, false);
  for (const type of ['reveal', 'phase']) {
    assert.equal(currentTurnEventId({ ...first, logs: [...first.logs, { id: 11, type, text: '' }] }), null);
  }
});

test('playback can suppress the ready cue while the server already expects a roll or choice', () => {
  const blockedByPlayback = { ...options, playing: true, sameStage: false };
  const choice = { ...room, turnStage: 'choice' as const, pending: { id: 'route', playerId: 'self' } as RoomView['pending'] };
  assert.equal(actionableTurnKey(room, blockedByPlayback), null);
  assert.equal(actionableTurnKey(choice, blockedByPlayback), null);
  assert.deepEqual(liveActionableTurn(room, blockedByPlayback), { kind: 'roll', key: 'ABC234:2:roll:racer1' });
  assert.deepEqual(liveActionableTurn(choice, blockedByPlayback), { kind: 'choice', key: 'ABC234:2:choice:route' });
  assert.equal(liveActionableTurn(choice, { ...blockedByPlayback, online: false }), null);
  assert.equal(liveActionableTurn(room, { ...blockedByPlayback, busy: true }), null);
  assert.equal(liveActionableTurn({ ...choice, role: 'spectator' }, blockedByPlayback), null);
  assert.equal(liveActionableTurn({ ...room, pause: {} as NonNullable<RoomView['pause']> }, blockedByPlayback), null);
});
