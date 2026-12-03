import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RaceOrder } from '../src/client/RaceOrder.js';
import { createPlayback, presentedPlayers, receiveRoom, completeBeat } from '../src/client/presentation.js';
import type { RoomView } from '../src/shared/types.js';

const fixture = (): RoomView => ({
  code: 'POINTS', version: 1, hostId: 'p0', selfId: 'p0', maxPlayers: 2,
  timeoutSeconds: 0, deadline: null, phase: 'race', round: 2, track: 'mild', rulesStatus: '',
  players: [0, 1].map(i => ({ id: `p${i}`, name: `玩家${i}`, seat: i, color: '#315961', score: i ? 7 : 0, connected: true, ready: true, handCount: 0, used: [], selected: true })),
  racers: ['egg', 'hare', 'coach', 'legs'].map((characterId, i) => ({ id: `r${i}`, playerId: `p${Math.floor(i / 2)}`, characterId, position: 20 - i, tripped: false, finished: false, eliminated: false, flags: {} })),
  // Deliberately different from current totals, which include skill/event scores.
  results: [{ round: 1, placements: [{ racerId: 'old', playerId: 'p0', characterId: 'banana', rank: 1, points: 5 }] }], logs: [],
});
const render = (room: RoomView, racers = room.racers, defaultOpen = true) => renderToStaticMarkup(createElement(RaceOrder, { room, racers, order: ['r2', 'r0', 'r3', 'r1'], activeId: 'r0', defaultOpen, onDetail() {} }));
const totals = (html: string) => [...html.matchAll(/<span>(-?\d+)<small>分<\/small><\/span>/g)].map(match => Number(match[1]));

test('duo player totals are deduplicated per player rather than repeated under each pawn', () => {
  const room = fixture();
  const initial = render(room);
  assert.deepEqual(totals(initial), [0, 7]);
  assert.match(initial, /floating-avatar-ring is-self/);
  assert.doesNotMatch(initial, /racer-seat|racer-state|<i>你<\/i>/);
  assert.match(initial, /data-racer-id="r3" data-next="true"/);
  room.players[0]!.score = 9;
  assert.deepEqual(totals(render(room)), [9, 7]);
  room.players[0]!.score = -2;
  assert.deepEqual(totals(render(room)), [-2, 7]);
});

test('confirmed controllers win over stale playback ownership and original identity', () => {
  const room = fixture(), before = structuredClone(room.racers);
  room.racers[0]!.identityPlayerId = 'p0';
  room.racers[0]!.playerId = 'p1';
  room.racers[2]!.playerId = 'p0';
  const html = render(room, before);
  assert.deepEqual(totals(html), [0, 7]);
  assert.match(html, /蛋，基础顺序2，2号玩家1，累计7分/);
  assert.match(html, /data-racer-id="r0"/);
});

test('finishing, elimination, spectating and the next race retain deduplicated totals and order', () => {
  const room = fixture();
  room.racers[0]!.finished = true; room.racers[0]!.rank = 1;
  room.racers[1]!.eliminated = true; room.racers[2]!.tripped = true;
  room.selfId = 'spectator'; room.role = 'spectator';
  const html = render(room);
  assert.deepEqual(totals(html), [0, 7]);
  assert.match(html, /累计0分，当前行动，第1名/); assert.match(html, /累计0分，出局/);
  assert.match(html, /累计7分，绊倒/); assert.doesNotMatch(html, /is-self|\d+格/);
  assert.deepEqual([...html.matchAll(/data-racer-id="([^"]+)"/g)].map(match => match[1]), ['r2', 'r0', 'r3', 'r1']);
  room.round++; room.racers.forEach(racer => { racer.position = 0; racer.finished = racer.eliminated = false; });
  assert.deepEqual(totals(render(room)), [0, 7]);
});

test('playback-bound scores never spoil star-tile or finish bonuses while pawns are still moving', () => {
  const before = fixture();
  const after: RoomView = {
    ...before,
    version: 2,
    players: [
      { ...before.players[0]!, score: 7 }, // +2 star + 5 finish
      before.players[1]!,
    ],
    racers: before.racers.map(r => r.id === 'r0' ? { ...r, position: 30, finished: true, rank: 1 } : r),
    logs: [
      { id: 1, type: 'move', source: 'r0', targets: ['r0'], before: [20], after: [25], text: '蛋前进到25格' },
      { id: 2, type: 'score', source: 'r0', scoreDelta: 2, cause: 'track-star', text: '玩家0 +2分（赛道星格）' },
      { id: 3, type: 'finish', source: 'r0', text: '玩家0的蛋获得第1名，+5分' },
    ],
  };
  let playback = receiveRoom(createPlayback(before), after);
  // While the move beat is active, neither the star tile (+2) nor finish (+5) has scored yet.
  assert.equal(presentedPlayers(playback.confirmed, playback.queue)[0]!.score, 0);
  playback = completeBeat(playback); // finish move -> now on score beat
  assert.equal(presentedPlayers(playback.confirmed, playback.queue)[0]!.score, 0);
  playback = completeBeat(playback); // finish score beat -> star +2 applied, finish +5 still queued
  assert.equal(presentedPlayers(playback.confirmed, playback.queue)[0]!.score, 2);
  playback = completeBeat(playback); // finish finish beat -> full 7 points shown
  assert.equal(presentedPlayers(playback.confirmed, playback.queue)[0]!.score, 7);
});

test('folded order has both current and next portraits and a complete accessible sequence', () => {
  const room = fixture();
  const html = render(room, room.racers, false);
  assert.match(html, /data-testid="race-order-toggle" aria-expanded="false"/);
  assert.match(html, /基础顺序2，1号你，累计0分，当前行动/);
  assert.match(html, /基础顺序3，2号玩家1，累计7分，下一位/);
  assert.equal((html.match(/class="floating-avatar-ring/g) ?? []).length, 2);
  assert.doesNotMatch(html, /race-order-scores|is-popover/);
  room.racers.filter(racer => racer.id !== 'r0').forEach(racer => { racer.finished = true; });
  assert.equal((render(room, room.racers, false).match(/class="floating-avatar-ring/g) ?? []).length, 1);
});
