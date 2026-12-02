import test from 'node:test';
import assert from 'node:assert/strict';
import { pendingPrompt, pendingActionLabel, pendingStatusPillText } from '../src/client/pending-prompt.js';
import type { RoomView } from '../src/shared/types.js';
test('out-of-turn public prompt uses stable controller ID and specific racer, with no need for private choice data',()=>{
  const room={selfId:'p1',role:'player',players:[{id:'p0',name:'同名',seat:0},{id:'p1',name:'同名1',seat:1}],racers:[{id:'own-second',playerId:'p1',characterId:'banana'}],waitingPrompt:{playerId:'p1',racerId:'own-second',kind:'duel-roll'}} as RoomView;
  assert.equal(pendingPrompt(room),'请你操作 · 2号 · 香蕉 · 掷对抗骰');
  assert.equal(pendingPrompt({...room,selfId:'p0'}),'等待 同名1 · 2号 · 香蕉 · 掷对抗骰');
  assert.equal(pendingPrompt({...room,role:'spectator'}),'等待 同名1 · 2号 · 香蕉 · 掷对抗骰');
  assert.match(pendingActionLabel('em-witch-allocation'),/分配/);assert.match(pendingActionLabel('em-fox'),/阻止/);assert.match(pendingActionLabel('em-gift-roll'),/送礼/);assert.match(pendingActionLabel('em-cletus-roll'),/Cletus.*对抗骰/);
});

test('status pill describes the public action and seat without reading private titles or options', () => {
  const room: RoomView = {
    code: 'PROMPT', version: 1, hostId: 'p0', selfId: 'p0', role: 'player', maxPlayers: 3, timeoutSeconds: 0, deadline: null,
    phase: 'race', round: 1, track: 'mild', logs: [], results: [], rulesStatus: 'test', racers: [],
    players: [0, 2].map(seat => ({ id: `p${seat}`, seat, name: `选手${seat + 1}`, color: '#000', ready: true, connected: true, score: 0, handCount: 0, used: [], selected: false })),
    waitingPrompt: { playerId: 'p2', racerId: 'r2', kind: 'reroll' },
  };
  const pending = {
    id: 'private', playerId: 'p0', racerId: 'r0', kind: 'flip-flop', optional: true,
    get title(): string { throw new Error('private title accessed'); },
    get options(): never { throw new Error('private options accessed'); },
  };
  assert.equal(pendingStatusPillText({ ...room, pending }), '等 3 号决定是否重掷');
  assert.equal(pendingStatusPillText({ ...room, waitingPrompt: undefined, pending }), '你来选 · 选择换位目标');
  assert.equal(pendingStatusPillText({ ...room, selfId: 'p2', role: 'spectator' }), '等 3 号决定是否重掷');
  assert.equal(pendingStatusPillText({ ...room, waitingPrompt: undefined }), undefined);
  for (const kind of ['critic', 'thirds-pay', 'track-branch', 'track-place', 'twist-swap', 'hypnotist', 'duelist', 'mastermind', 'copycat', 'twin', 'egg', 'third-wheel', 'em-mark', 'thirds-trampoline', 'suckerfish', 'thirds-fish', 'cheerleader', 'legs', 'mole', 'alchemist', 'em-echo', 'em-moneybags', 'leaf-race-car', 'leaf-toucan', 'genius', 'cheatah', 'cheatah-guess', 'thirds-guess', 'thirds-secret', 'em-scout', 'show-off', 'mr-dice-pick', 'mr-dice-reroll', 'em-bet-target', 'em-bet-amount', 'thirds-scooch', 'nemesis']) {
    assert.notEqual(pendingActionLabel(kind), pendingActionLabel('unknown'), kind);
  }
});
