import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame, resolveTasks, applyGameAction } from '../src/engine/index.js';
import { projectChoice } from '../src/shared/choice-preview.js';
import { projectRoom } from '../src/shared/room-core.js';
import { TRACKS } from '../src/shared/tracks.js';
import type { PendingChoice, Player, Room } from '../src/shared/types.js';

function fixture(): Room {
  const players: Player[] = ['甲', '乙'].map((name, seat) => ({ id: `p${seat}`, name, seat, color: '#000', ready: true, connected: true, score: 0, hand: [], used: [], selection: [] }));
  const game = createGame(players, 73, 'multiplayer', 'mixed');
  game.phase = 'race'; game.round = 1; game.currentRacerId = 'r0';
  game.racers = ['coach', 'legs', 'blimp', 'banana'].map((characterId, i) => ({ id: `r${i}`, playerId: `p${Math.floor(i / 2)}`, characterId, position: i * 4, tripped: false, finished: false, eliminated: false, flags: {} }));
  game.baseTurnOrder = game.racers.map(racer => racer.id);
  return { code: 'ABC234', hostId: 'p0', version: 1, createdAt: 1, updatedAt: 1, maxPlayers: 2, timeoutSeconds: 0, deadline: null, game, spectators: [{ id: 'spectator', name: '观众', connected: true }] };
}

test('card and racer choices carry explicit hints while unknown numeric choices remain plain', () => {
  const { game } = fixture();
  const choice = { id: 'choice', playerId: 'p0', title: '选择', optional: true, kind: 'target', context: { secret: 'NEVER_PROJECT' }, options: [{ id: 'genius', label: '天才' }, { id: 'target:r1', label: '大长腿' }, { id: 'skip', label: '放弃' }, { id: '4', label: '4' }] };
  const before = JSON.stringify(choice), projected = projectChoice(game, choice);
  assert.deepEqual(projected.options, [{ id: 'genius', label: '天才', characterId: 'genius' }, { id: 'target:r1', label: '大长腿', characterId: 'legs', racerId: 'r1', targetRacerId: 'r1' }, { id: 'skip', label: '放弃', isPass: true }, { id: '4', label: '4' }]);
  assert.deepEqual(projected.relatedRacerIds, ['r1']);
  assert.equal(JSON.stringify(choice), before);
  assert(!JSON.stringify(projected).includes('NEVER_PROJECT'));
});

test('node choices project validated destinations and graph or directional remaining steps', () => {
  const { game } = fixture();
  const choice: PendingChoice = {
    id: 'fork', playerId: 'p0', title: '选择路线', optional: false, kind: 'track-branch',
    context: { privateOffer: 'sisyphus' }, options: [{ id: '31', label: '进入第31格' }, { id: 'old', label: '第 9 格' }, { id: '999', label: '未知格' }],
  };
  game.track = 'boardwalks';
  assert.deepEqual(projectChoice(game, choice).options.map(option => [option.targetNode, option.remainingSteps]), [
    [31, TRACKS.boardwalks.remaining?.[31]], [9, TRACKS.boardwalks.remaining?.[9]], [undefined, undefined],
  ]);
  game.track = 'mild';
  assert.equal(projectChoice(game, choice).options[1]?.remainingSteps, 21);
  game.flags.reversed = true;
  assert.equal(projectChoice(game, { ...choice, kind: 'track-place' }).options[1]?.remainingSteps, 9);
  const toNearest = { ...choice, kind: 'third-wheel', context: { position: 0, secret: 'PRIVATE' }, options: [{ id: 'yes', label: '使用' }, { id: 'no', label: '不用' }], optional: true };
  const projected = projectChoice(game, toNearest);
  assert.deepEqual(projected.options, [{ id: 'yes', label: '使用', targetNode: 0 }, { id: 'no', label: '不用', isPass: true }]);
  assert.doesNotMatch(JSON.stringify(projected), /context|PRIVATE/);
});

test('known costs, signed movement, and pass actions use authority fields with wording fallbacks', () => {
  const { game } = fixture();
  const projected = (kind: string, id: string, label = '使用技能', context: PendingChoice['context'] = {}) =>
    projectChoice(game, { id: 'c', playerId: 'p0', title: '选择', optional: true, kind, context, options: [{ id, label }] }).options[0]!;
  for (const [kind, id, expected] of [
    ['em-moneybags', '4', { pointCost: 1, moveDelta: 4 }],
    ['thirds-pay', 'use', { pointCost: 1 }],
    ['leaf-race-car', 'yes', { pointCost: 1, moveDelta: 3 }],
    ['leaf-race-car', 'use', { pointCost: 1, moveDelta: 3 }],
    ['em-bet-amount', '2', { pointCost: 2 }],
    ['em-witch-self', '0', { moveDelta: 0 }],
    ['em-scout', 'back', { moveDelta: -1 }],
    ['legs', 'yes', { moveDelta: 5 }],
    ['mole', 'use', { moveDelta: 6 }],
    ['alchemist', 'yes', { moveDelta: 4 }],
    ['thirds-secret', '6', { moveDelta: 6 }],
    ['em-moneybags', 'skip', { isPass: true }],
    ['unknown', 'allow', { isPass: true }],
  ] as const) assert.deepEqual(projected(kind, id), { id, label: '使用技能', ...expected });
  assert.equal(projected('em-echo', 'yes', '使用', { distance: -3, secret: 'PRIVATE' }).moveDelta, -3);
  assert.equal(projected('em-echo', 'yes', '使用', { distance: Infinity }).moveDelta, undefined);
  assert.deepEqual(projected('unknown', 'different', '花2分，向后传送3格'), { id: 'different', label: '花2分，向后传送3格', pointCost: 2, moveDelta: -3 });
});

test('Swap Meet exposes only the current offer and target hints, including after restore and private commitment', () => {
  const room = fixture(), game = room.game;
  game.flags.twist = { triggered: true, deck: [], drawn: ['swap-meet'], swap: [{ playerId: 'p0', cardId: 'sisyphus', decided: false }, { playerId: 'p1', cardId: 'hypnotist', decided: false }] };
  game.queue = [{ kind: 'twist', step: 'swap-prompt' }]; resolveTasks(game);
  assert.equal(game.pending?.kind, 'twist-swap');
  const view = (id: string, value = room) => projectRoom(value, id, { authorityId: 'p0', authorityOnline: true });
  const before = JSON.stringify(game), owner = view('p0');
  assert.equal(owner.pending?.offeredCharacterId, 'sisyphus');
  assert.deepEqual(owner.pending?.options.map(option => [option.id, option.characterId, option.racerId]), [['keep', undefined, undefined], ['swap:r0', 'coach', 'r0'], ['swap:r1', 'legs', 'r1']]);
  for (const viewer of ['p0', 'p1', 'spectator']) {
    const result = view(viewer); assert(!JSON.stringify(result).includes('hypnotist'));
    if (viewer !== 'p0') { assert.equal(result.pending, undefined); assert(!JSON.stringify(result).includes('sisyphus')); }
  }
  assert.equal(JSON.stringify(game), before);
  assert.deepEqual(view('p0', JSON.parse(JSON.stringify(room))).pending, owner.pending);
  applyGameAction(game, 'p0', { type: 'choose', choiceId: game.pending!.id, optionId: 'swap:r1' });
  assert.equal(game.racers[1]!.characterId, 'legs', 'the committed replacement stays hidden until all players answer');
  assert.equal(view('p1').pending?.offeredCharacterId, 'hypnotist');
  assert.equal(view('p0').pending, undefined);
});

test('Twin previews the actual copied champion power, including repeated historical character IDs', () => {
  const { game } = fixture();
  const choice = { id: 'twin-choice', playerId: 'p0', title: '选择冠军', optional: true, kind: 'twin', context: { champions: { 'egg:race:1:old': { characterId: 'egg', power: 'genius' }, egg: { characterId: 'egg', power: 'legs' } }, secret: ['hypnotist'] }, options: [{ id: 'egg:race:1:old', label: '蛋（第1场：天才）' }, { id: 'egg', label: '蛋' }, { id: 'skip', label: '不复制' }] };
  const projected = projectChoice(game, choice);
  assert.deepEqual(projected.options.map(option => option.characterId), ['genius', 'legs', undefined]);
  assert(!JSON.stringify(projected).includes('hypnotist'));
});

test('thirds-swap-second projects the first chosen racer as swap origin without copying context', () => {
  const { game } = fixture();
  const projected = projectChoice(game, {
    id: 'swap2', playerId: 'p0', racerId: 'r0', title: '选择第二名选手', optional: false,
    kind: 'thirds-swap-second', context: { first: 'r2', secret: 'HIDDEN_SWAP' },
    options: [{ id: 'r1', label: '大长腿' }, { id: 'r3', label: '香蕉' }],
  });
  assert.equal(projected.originRacerId, 'r2');
  assert(projected.relatedRacerIds?.includes('r2'));
  assert(!JSON.stringify(projected).includes('HIDDEN_SWAP'));
});
