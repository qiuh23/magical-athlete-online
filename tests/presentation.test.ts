import test from 'node:test';
import assert from 'node:assert/strict';
import { applyGameAction, createGame, enqueueMove, resolveTasks } from '../src/engine/index.js';
import type { GameEvent, GameState, Racer, RoomView } from '../src/shared/types.js';
import { beatCompletionTime, beatDuration, completeBeat, confirmedFace, createPlayback, diceResultReadMs, presentationActor, receiveRoom, skipPlayback, summarizeFastForward, summarizeSkippedBeats, trackPath, type PresentationBeat } from '../src/client/presentation.js';
import { shouldAutoCompleteIntroOnSceneFailure } from '../src/client/scene/intro-readiness.js';
import { visibleTwists } from '../src/client/TrackInfo.js';

function racer(id: string, position = 0): Racer { return { id, playerId: `p${id}`, characterId: 'coach', position, tripped: false, finished: false, eliminated: false, flags: {} }; }
function view(version = 1, logs: GameEvent[] = [], racers = [racer('a'), racer('b')]): RoomView {
  return { code: 'TEST', version, hostId: 'pa', selfId: 'pa', maxPlayers: 8, timeoutSeconds: 0, deadline: null, phase: 'race', round: 1, track: 'mild', players: [], racers, currentRacerId: 'a', logs, results: [], rulesStatus: 'test' };
}
function motion(id: number, targets: string[], before: number[], after: number[], detail: Partial<GameEvent> = {}): GameEvent {
  return { id, type: 'move', text: '已确认移动', source: targets[0], targets, before, after, group: `g${id}`, ...detail };
}
const die = (id: number, face: number): GameEvent => ({ id, type: 'die', source: 'a', text: `教练掷出${face}` });
const roll = (id: number, face: number): GameEvent => ({ id, type: 'roll', source: 'a', text: `教练最终骰面为${face}` });

test('queued unrelated beats accelerate once the live decision belongs to this player', () => {
  const racers = [racer('a'), racer('b'), racer('c'), racer('d')];
  const initial = { ...view(1, [], racers), currentRacerId: 'b' };
  const logs = [
    motion(1, ['b'], [0], [4]),
    { ...die(2, 5), source: 'c' },
    ...Array.from({ length: 10 }, (_, index) => motion(index + 3, ['c'], [index], [index + 4])),
    motion(13, ['a'], [0], [2]),
    { ...die(14, 4), source: 'b' },
    { ...motion(15, ['d'], [3], [6]), type: 'warp' },
  ];
  const waiting = receiveRoom(createPlayback(initial), { ...initial, version: 2, logs });
  const pending = { id: 'target', playerId: 'pa', racerId: 'b', title: '', kind: 'target', options: [{ id: 'd', label: '选择' }], optional: false };
  const actionable: RoomView = { ...waiting.confirmed, version: 3, pending };
  const state = receiveRoom(waiting, actionable);
  const [active, earlierDice] = state.queue;
  assert.equal(active, waiting.queue[0], 'an in-progress animation keeps its timing');
  assert.equal(earlierDice!.catchUpAccelerated, true);
  assert.equal(earlierDice!.durationMs, 1375);
  const acceleratedMoves = state.queue.slice(2, 12);
  assert.ok(acceleratedMoves.every(beat => beat.catchUpAccelerated && beatDuration(beat) === 620));
  assert.deepEqual(state.queue.slice(-3).map(beat => [beat.kind, beat.catchUpAccelerated, beat.durationMs]),
    waiting.queue.slice(-3).map(beat => [beat.kind, false, beat.durationMs]));
  assert.equal(beatCompletionTime(earlierDice!, 0, beatDuration(earlierDice!, { speed: 4 })), undefined);
  assert.equal(beatCompletionTime(earlierDice!, 0, beatDuration(earlierDice!, { speed: 4 }), 500), 1500);
  assert.deepEqual(receiveRoom(state, { ...actionable, version: 4, role: 'spectator' }).queue.slice(1).map(beat => beat.catchUpAccelerated), Array(state.queue.length - 1).fill(false));
  assert.deepEqual(skipPlayback(state, actionable).confirmed, actionable);
});

test('queued pace catches up to a roll while preserving the last die and the active roll target', () => {
  const initial = { ...view(), currentRacerId: 'b' };
  const logs = [motion(1, ['b'], [0], [2]), { ...die(2, 5), source: 'b' }, motion(3, ['a'], [0], [3])];
  const rollRoom: RoomView = { ...initial, version: 2, logs, currentRacerId: 'a', turnStage: 'roll' };
  const { queue } = receiveRoom(createPlayback(initial), rollRoom);
  assert.deepEqual(queue.map(beat => [beat.kind, beat.catchUpAccelerated, beat.durationMs]), [
    ['move', true, 400], ['dice', false, 2500], ['move', false, 1000],
  ]);
  assert.equal(beatDuration(queue[0]!, { speed: 4 }), 100);
});

test('catch-up preserves selectable opponents and hinted dice before unrelated trailing effects', () => {
  const racers = ['a', 'b', 'c', 'd', 'e'].map(id => racer(id));
  const logs = [
    motion(1, ['e'], [0], [2]),
    { ...die(2, 6), source: 'e' },
    { ...motion(3, ['b'], [2], [5]), type: 'warp' },
    { id: 4, type: 'duel-dice', source: 'd', targets: ['d', 'e'], faces: [2, 4], text: '决斗' },
    { ...die(5, 3), source: 'e' },
    { ...die(6, 4), source: 'e' },
    motion(7, ['c'], [3], [4]),
    { id: 8, type: 'score', source: 'e', text: '额外积分' },
  ];
  const pending = {
    id: 'opponent', playerId: 'pa', title: '', kind: 'target', optional: false,
    racerId: 'a', relatedRacerIds: ['c'], options: [{ id: 'target-b', racerId: 'b', label: '选择' }],
    diceHint: { racerId: 'd', faces: [6] },
  };
  const initial = createPlayback(view(1, [], racers));
  const confirmed = { ...view(2, logs, racers), pending };
  const state = receiveRoom(initial, confirmed);
  const normal = receiveRoom(initial, { ...confirmed, role: 'spectator' });
  assert.deepEqual(state.queue.map(beat => [beat.kind, beat.catchUpAccelerated]), [
    ['move', true], ['dice', false], ['warp', false], ['duel-dice', false],
    ['dice', true], ['dice', false], ['move', false], ['score', true],
  ]);
  assert.equal(state.queue[2]!.durationMs, normal.queue[2]!.durationMs);
  assert.equal(state.queue[1]!.durationMs, 2500);
});

test('intro playback speed applies to all eight racers and reduced motion stays at one second', () => {
  const intro: PresentationBeat = { key: 'intro', kind: 'intro', events: [], targets: [], motions: [], durationMs: 10800 };
  assert.equal(beatDuration(intro), 10800);
  assert.equal(beatDuration(intro, { speed: 2 }), 5400);
  assert.equal(beatDuration(intro, { speed: 4 }), 2700);
  assert.equal(beatDuration(intro, { speed: 4, reducedMotion: true }), 1000);
  assert.equal(beatDuration({ ...intro, naturalDurationMs: 10800, durationMs: 5400 }, { speed: 2 }), 5400);
  assert.equal(beatDuration({ ...intro, durationMs: 1350 }, { speed: 4 }), 1000);
});

test('a skipped chain preserves the last dice and salient state changes in causal order', () => {
  const logs = [
    { ...die(1, 2), source: 'b' },
    motion(2, ['b'], [0], [2]),
    { ...die(3, 5), source: 'b' },
    motion(4, ['b'], [2], [7]),
    { ...motion(5, ['a', 'b'], [0, 7], [7, 0]), type: 'warp', cause: 'flip-flop' },
    { ...motion(6, ['b', 'a'], [0, 7], [7, 0]), type: 'warp', cause: 'flip-flop' },
  ];
  const players = ['a', 'b'].map((id, index) => ({
    id: `p${id}`, name: id, seat: index + 1, color: '', ready: true, connected: true,
    score: 0, handCount: 0, selected: true, used: [],
  }));
  const pending = { id: 'route', playerId: 'pa', title: '', kind: 'route', options: [], optional: false };
  const confirmed = { ...view(2, logs), pending, players };
  const { queue } = receiveRoom(createPlayback(view()), confirmed);
  assert.equal(summarizeSkippedBeats(queue, confirmed), '3号掷出5 → 交换位置 → 轮到你选择');
  assert.equal(summarizeSkippedBeats(queue.slice(2), confirmed), '3号掷出5 → 交换位置 → 轮到你选择');
  assert.equal(summarizeSkippedBeats(queue.slice(3, 4), { ...confirmed, pending: undefined }), '前进至7格 → 轮到你掷骰');
  assert.equal(summarizeSkippedBeats(queue.slice(2, 3), { ...confirmed, pending: { ...pending, playerId: 'pb' } }), '3号掷出5 → 等待3号选择');
  assert.equal(summarizeSkippedBeats(queue.slice(2, 3), { ...confirmed, pending: undefined, phase: 'finished' }), '3号掷出5 → 本场已结算');
  assert.equal(summarizeSkippedBeats([], confirmed), null);
});

test('a failed or lost scene completes only an unpaused intro', () => {
  const healthy = { beatKind: 'intro', sceneFailed: false, lost: false, paused: false };
  assert.equal(shouldAutoCompleteIntroOnSceneFailure(healthy), false);
  assert.equal(shouldAutoCompleteIntroOnSceneFailure({ ...healthy, sceneFailed: true }), true);
  assert.equal(shouldAutoCompleteIntroOnSceneFailure({ ...healthy, lost: true }), true);
  assert.equal(shouldAutoCompleteIntroOnSceneFailure({ ...healthy, lost: true, paused: true }), false);
  assert.equal(shouldAutoCompleteIntroOnSceneFailure({ ...healthy, sceneFailed: true, beatKind: 'skill' }), false);
  assert.equal(shouldAutoCompleteIntroOnSceneFailure({ ...healthy, sceneFailed: true, beatKind: undefined }), false);
});

test('Twist cards appear after crossing and in draw order, while refresh restores already drawn cards', () => {
  const initial = { ...view(1, [], [racer('a', 12)]), track: 'twisty-twirl' as const };
  const final: RoomView = { ...initial, version: 2, racers: [racer('a', 1)], trackState: { reversed: false, twist: { triggered: true, drawn: ['fans', 'conveyor', 'bonkbug'] } }, logs: [
    motion(1, ['a'], [12], [14]),
    { id: 2, type: 'twist', text: '再抽两张', source: 'a', cause: 'fans' },
    { id: 3, type: 'twist', text: '传送带', source: 'a', cause: 'conveyor' },
    { ...motion(4, ['a'], [14], [1]), type: 'warp' },
    { id: 5, type: 'twist', text: '虫灾', source: 'a', cause: 'bonkbug' },
  ] };
  let state = receiveRoom(createPlayback(initial), final);
  assert.deepEqual(visibleTwists(final, state.queue), []);
  state = completeBeat(state); assert.deepEqual(visibleTwists(final, state.queue), ['fans']);
  state = completeBeat(state); assert.deepEqual(visibleTwists(final, state.queue), ['fans', 'conveyor']);
  state = completeBeat(state); assert.deepEqual(visibleTwists(final, state.queue), ['fans', 'conveyor']);
  state = completeBeat(state); assert.deepEqual(visibleTwists(final, state.queue), ['fans', 'conveyor', 'bonkbug']);
  assert.deepEqual(visibleTwists(final, createPlayback(final).queue), ['fans', 'conveyor', 'bonkbug']);
});

test('successive control, form and mount changes replay their event snapshots instead of jumping to the final state', () => {
  const racers = [racer('a'),racer('b')];
  const events: GameEvent[] = [
    {id:1,type:'control',text:'第一次交换',targets:['a','b'],changes:[{racerId:'a',playerId:'pb'},{racerId:'b',playerId:'pa'}]},
    {id:2,type:'transform',text:'变身',source:'a',changes:[{racerId:'a',form:'were-mouth'}]},
    {id:3,type:'mount',text:'骑上野猪',source:'a',changes:[{racerId:'a',mount:'hog'}]},
    {id:4,type:'mount',text:'转移坐骑',source:'b',changes:[{racerId:'a',mount:null},{racerId:'b',mount:'hog'}]},
    {id:5,type:'control',text:'交换回来',targets:['a','b'],changes:[{racerId:'a',playerId:'pa'},{racerId:'b',playerId:'pb'}]},
  ];
  const final=structuredClone(racers);final[0]!.flags.form='were-mouth';final[1]!.flags.hogOwnerId='hog';
  let state=receiveRoom(createPlayback(view(1,[],racers)),view(2,events,final));
  assert.equal(state.racers[0]!.playerId,'pa');
  state=completeBeat(state);assert.equal(state.racers[0]!.playerId,'pb');
  state=completeBeat(state);assert.equal(state.racers[0]!.flags.form,'were-mouth');assert.equal(state.racers[0]!.flags.hogOwnerId,undefined);
  state=completeBeat(state);assert.equal(state.racers[0]!.flags.hogOwnerId,'hog');assert.equal(state.racers[1]!.flags.hogOwnerId,undefined);
  state=completeBeat(state);assert.equal(state.racers[0]!.flags.hogOwnerId,undefined);assert.equal(state.racers[1]!.flags.hogOwnerId,'hog');
  state=completeBeat(state);assert.deepEqual(state.racers,final);
});

test('initial snapshots restore the confirmed board without replaying historical dice', () => {
  const room = view(9, [die(1, 6), roll(2, 6), motion(3, ['a'], [0], [6])], [racer('a', 6)]);
  const state = createPlayback(room);
  assert.equal(state.eventCursor, 3);
  assert.equal(state.queue.length, 0);
  assert.equal(state.racers[0]?.position, 6);
});

test('a throw settles once before every simultaneous target moves along the track', () => {
  const initial = view(1, [], [racer('a', 2), racer('b', 8)]);
  const events = [die(1, 6), roll(2, 6), motion(3, ['a', 'b'], [2, 8], [8, 2])];
  const confirmed = view(2, events, [racer('a', 8), racer('b', 2)]);
  let state = receiveRoom(createPlayback(initial), confirmed);
  assert.deepEqual(state.queue.map(beat => beat.kind), ['dice', 'move']);
  assert.equal(state.queue[0]?.face, 6);
  assert.equal(state.queue[0]?.durationMs, 2500);
  assert.deepEqual(state.racers.map(value => value.position), [2, 8]);
  state = completeBeat(state);
  assert.deepEqual(state.racers.map(value => value.position), [2, 8]);
  assert.deepEqual(state.queue[0]?.motions.map(value => value.path), [[2, 3, 4, 5, 6, 7, 8], [8, 7, 6, 5, 4, 3, 2]]);
  state = completeBeat(state);
  assert.deepEqual(state.racers.map(value => value.position), [8, 2]);
  assert.equal(state.queue.length, 0);
});

test('duplicate/reordered snapshots cannot replay a queued or completed event', () => {
  const initial = view();
  const next = view(2, [die(1, 2), roll(2, 2), motion(3, ['a'], [0], [2])], [racer('a', 2), racer('b')]);
  let state = receiveRoom(createPlayback(initial), next);
  const same = receiveRoom(state, structuredClone(next));
  assert.equal(same, state);
  assert.equal(receiveRoom(state, initial), state);
  while (state.queue.length) state = completeBeat(state);
  state = receiveRoom(state, { ...next, version: 3 });
  assert.equal(state.queue.length, 0);
  assert.equal(state.eventCursor, 3);
});

test('new confirmed actions append behind the current presentation without losing either move', () => {
  let state = receiveRoom(createPlayback(view()), view(2, [motion(1, ['a'], [0], [2])], [racer('a', 2), racer('b')]));
  state = receiveRoom(state, view(3, [motion(1, ['a'], [0], [2]), motion(2, ['a'], [2], [5])], [racer('a', 5), racer('b')]));
  assert.equal(state.queue.length, 2);
  assert.equal(state.racers[0]?.position, 0);
  state = completeBeat(state);
  assert.equal(state.racers[0]?.position, 2);
  state = completeBeat(state);
  assert.equal(state.racers[0]?.position, 5);
});

test('reroll choices across snapshots preserve real throws and suppress only their confirmation', () => {
  let state = receiveRoom(createPlayback(view()), view(2, [die(1, 4)]));
  state = completeBeat(state);
  state = receiveRoom(state, view(3, [die(1, 4), { id: 2, type: 'reroll', source: 'a', text: '教练舍弃4，选择重掷' }, die(3, 4), roll(4, 4), motion(5, ['a'], [0], [4])], [racer('a', 4), racer('b')]));
  assert.deepEqual(state.queue.map(beat => beat.kind), ['skill', 'dice', 'move']);
  assert.equal(state.queue.filter(beat => beat.kind === 'dice').length, 1);
  assert.equal(state.queue.find(beat => beat.kind === 'dice')?.events[0]?.id, 3);
  const keep = receiveRoom(completeBeat(receiveRoom(createPlayback(view()), view(2, [die(1, 4)]))), view(3, [die(1, 4), roll(2, 4), motion(3, ['a'], [0], [4])], [racer('a', 4), racer('b')]));
  assert.deepEqual(keep.queue.map(beat => beat.kind), ['move']);
  const restoredAtChoice = createPlayback(view(2, [die(1, 4)]));
  const restoredKeep = receiveRoom(restoredAtChoice, view(3, [die(1, 4), roll(2, 4), motion(3, ['a'], [0], [4])], [racer('a', 4), racer('b')]));
  assert.deepEqual(restoredKeep.queue.map(beat => beat.kind), ['move']);
});

test('real engine skill chains retain rule order and only apply trip after the movement beat', () => {
  const players = Array.from({ length: 3 }, (_, seat) => ({ id: `p${seat}`, name: `玩家${seat}`, seat, color: '#000', ready: true, connected: true, score: 0, hand: [], used: [], selection: [] }));
  const game = createGame(players, 8);
  game.phase = 'race'; game.round = 1; game.currentRacerId = 'r0';
  game.racers = ['centaur', 'banana', 'coach'].map((characterId, index) => ({ ...racer(`r${index}`, [2, 4, 6][index]), playerId: `p${index}`, characterId }));
  const project = (state: GameState, version: number) => view(version, structuredClone(state.logs), structuredClone(state.racers));
  const initial = project(game, 1);
  enqueueMove(game, 'r0', 6); resolveTasks(game);
  const confirmed = project(game, 2);
  let state = receiveRoom(createPlayback(initial), confirmed);
  assert.equal(state.queue[0]?.kind, 'move');
  assert.deepEqual(state.queue.flatMap(beat => beat.events.map(event => event.id)), game.logs.filter(event => ['move', 'warp', 'place', 'power', 'trip', 'score', 'finish', 'eliminate'].includes(event.type)).map(event => event.id));
  assert.equal(state.racers[0]?.tripped, false);
  state = completeBeat(state);
  assert.equal(state.racers[0]?.position, 8);
  assert.equal(state.racers[0]?.tripped, false);
  const observed: string[] = [];
  while (state.queue.length) { observed.push(state.queue[0]!.kind); state = completeBeat(state); }
  assert.ok(observed.includes('trip'));
  assert.deepEqual(state.racers, confirmed.racers);
});

test('teleports and swaps retain simultaneous destinations without walking intervening cells', () => {
  let state = receiveRoom(createPlayback(view(1, [], [racer('a', 2), racer('b', 18)])), view(2, [motion(1, ['a', 'b'], [2, 18], [18, 2], { type: 'warp', cause: 'flip-flop' })], [racer('a', 18), racer('b', 2)]));
  assert.equal(state.queue[0]?.kind, 'swap');
  assert.deepEqual(state.queue[0]?.motions.map(value => value.path), [[2, 18], [18, 2]]);
  state = completeBeat(state);
  assert.deepEqual(state.racers.map(value => value.position), [18, 2]);
});

test('reconnect, skipped animation, and missing event windows restore identical confirmed state', () => {
  const confirmed = view(20, [die(1, 6), roll(2, 6), motion(3, ['a'], [0], [6])], [racer('a', 6), racer('b')]);
  const queued = receiveRoom(createPlayback(view()), confirmed);
  for (const restored of [receiveRoom(queued, confirmed, { reconnect: true }), skipPlayback(queued), receiveRoom(createPlayback(view()), { ...confirmed, logs: [motion(3, ['a'], [0], [6])] }), receiveRoom(createPlayback(view()), { ...confirmed, logs: [die(1, 6), motion(3, ['a'], [0], [6])] })]) {
    assert.equal(restored.queue.length, 0);
    assert.deepEqual(restored.racers, confirmed.racers);
    assert.equal(restored.eventCursor, 3);
  }
  assert.equal(confirmed.racers[0]?.position, 6);
});

test('race reveal reconstructs the start; a new round waits for the current board to finish', () => {
  const selection = { ...view(1), phase: 'selection' as const, racers: [] };
  const raced = view(2, [{ id: 1, type: 'reveal', text: '运动员揭示' }, { id: 2, type: 'power', text: '技能发动', source: 'a' }, motion(3, ['a'], [0], [3])], [racer('a', 3), racer('b')]);
  let state = receiveRoom(createPlayback(selection), raced);
  assert.equal(state.racers[0]?.position, 0);
  assert.deepEqual(state.queue.map(beat => beat.kind), ['intro', 'skill', 'move']);
  state = receiveRoom(state, { ...raced, version: 3, round: 2, phase: 'selection' });
  assert.deepEqual(state.queue.map(beat => beat.kind), ['intro', 'skill', 'move']);
  assert.equal(state.round, 1);
  while (state.queue.length) state = completeBeat(state);
  assert.equal(state.queue.length, 0);
  assert.equal(state.round, 2);
  assert.equal(state.confirmed.phase, 'selection');
});

test('simultaneous groups remain one beat while later groups and abilities stay ordered', () => {
  const logs = [motion(1, ['a'], [0], [2], { group: 'g1' }), motion(2, ['b'], [0], [2], { group: 'g1' }), { id: 3, type: 'power', text: '连锁发动', source: 'a' }, motion(4, ['a'], [2], [4], { group: 'g2' })];
  const state = receiveRoom(createPlayback(view()), view(2, logs, [racer('a', 4), racer('b', 2)]));
  assert.deepEqual(state.queue.map(beat => beat.kind), ['move', 'skill', 'move']);
  assert.equal(state.queue[0]?.motions.length, 2);
  assert.deepEqual(state.queue[0]?.events.map(event => event.id), [1, 2]);
});

test('presentation speed and reduced motion only change durations, never final rule state', () => {
  const room = view(2, [die(1, 3), roll(2, 3), motion(3, ['a'], [0], [3])], [racer('a', 3), racer('b')]);
  const state = receiveRoom(createPlayback(view()), room);
  const diceBeat = state.queue[0]!;
  assert.equal(beatDuration(diceBeat), 2500);
  assert.equal(beatDuration(diceBeat, { speed: 2 }), 1250);
  assert.equal(beatDuration(diceBeat, { speed: 2, reducedMotion: true }), 1000);
  assert.equal(confirmedFace({ id: 1, type: 'die', text: '第6号运动员掷出2', source: 'a' }), 2);
  assert.equal(confirmedFace({ id: 2, type: 'die', text: '运动员掷出9', source: 'a' }), undefined);
  assert.deepEqual(trackPath(4, 1), [4, 3, 2, 1]);
  assert.deepEqual(trackPath(2, 2), [2]);
  assert.deepEqual(skipPlayback(state).racers, room.racers);
});

test('server turn boundaries keep movement and reaction chains together across snapshots', () => {
  const events: GameEvent[] = [{ id: 1, type: 'turn', text: '轮到a', source: 'a' }, motion(2, ['a'], [0], [4]), { id: 3, type: 'power', text: 'b反应', source: 'b' }, motion(4, ['b'], [0], [2])];
  let state = receiveRoom(createPlayback(view()), view(2, events, [racer('a', 4), racer('b', 2)]));
  assert.equal(new Set(state.queue.map(beat => beat.chainId)).size, 1);
  const chainId = state.queue[0]!.chainId;
  state = completeBeat(state);
  const next: GameEvent[] = [...events, { id: 5, type: 'turn', text: '轮到b', source: 'b' }, motion(6, ['b'], [2], [5])];
  state = receiveRoom(state, view(3, next, [racer('a', 4), racer('b', 5)]));
  assert.equal(state.queue[0]!.chainId, chainId);
  assert.notEqual(state.queue.at(-1)!.chainId, chainId);
});

test('long chains and incoming AI turns keep readable steps without discarding confirmed events', () => {
  const events: GameEvent[] = Array.from({ length: 40 }, (_, index) => motion(index + 1, ['a'], [index % 2 ? 8 : 0], [index % 2 ? 0 : 8]));
  let state = receiveRoom(createPlayback(view()), view(2, events));
  assert.equal(state.queue.length, 40);
  assert.ok(state.queue.every(beat=>beat.durationMs>=700));
  assert.ok(state.queue.every(beat=>beat.durationMs>=(beat.naturalDurationMs??0)*.7));
  assert.ok(state.queue.reduce((sum,beat)=>sum+beat.durationMs,0)>9000, 'a long chain takes the time its readable steps need');
  const activeDuration = state.queue[0]!.durationMs;
  const allEvents: GameEvent[] = [...events, ...Array.from({ length: 60 }, (_, index) => index % 2 ? motion(index + 41, ['b'], [0], [6]) : { id: index + 41, type: 'turn', text: 'AI行动', source: 'b' })];
  state = receiveRoom(state, { ...view(3, allEvents), currentRacerId: 'b' });
  assert.equal(state.queue[0]!.durationMs, activeDuration, 'arrival must never restart or retime a beat already playing');
  assert.ok(state.queue.every(beat=>beat.durationMs>=700));
  assert.ok(state.queue.every(beat=>beat.durationMs>=(beat.naturalDurationMs??0)*.7));
  assert.deepEqual(state.queue.flatMap(beat => beat.events.map(event => event.id)), allEvents.filter(event => event.type === 'move').map(event => event.id));
  while (state.queue.length) state = completeBeat(state);
  assert.deepEqual(state.racers, state.confirmed.racers);
});

test('my turn-start choice waits behind every other racer dice and movement beat', () => {
  const initial = view();
  const pending = { id: 'my-start', playerId: initial.selfId, racerId: 'a', kind: 'hypnotist', title: '选择召唤对象', optional: true, options: [{ id: 'b', label: '对手' }] };
  const events: GameEvent[] = [{ id: 1, type: 'die', source: 'b', text: '对手掷出6' }, motion(2, ['b'], [0], [6]), { id: 3, type: 'turn', source: 'a', text: '轮到我' }];
  const confirmed = { ...view(2, events, [racer('a', 2), { ...racer('b', 6), tripped: true }]), pending };
  let state = receiveRoom(createPlayback(initial), confirmed);
  assert.deepEqual(state.queue.map(beat => beat.kind), ['dice', 'move']);
  assert.deepEqual(state.racers.map(racer => racer.position), [0, 0]);
  assert.equal(state.confirmed.pending?.id, pending.id);
  state = completeBeat(state);
  assert.deepEqual(state.queue.map(beat => beat.kind), ['move']);
  assert.equal(state.racers[1]!.position, 0);
  state = completeBeat(state);
  assert.deepEqual(state.racers, confirmed.racers);
  assert.equal(state.confirmed.pending?.id, pending.id);
  assert.deepEqual(confirmed.logs, events, 'prioritizing a prompt cannot change server events');
});

test('my own die and every resulting skill finish before its choice is displayed', () => {
  const initial = view();
  const pending = { id: 'after-die', playerId: initial.selfId, racerId: 'a', kind: 'alchemist', title: '炼金加速？', optional: true, options: [{ id: 'use', label: '使用' }] };
  const confirmed = { ...view(2, [die(1, 2), { id: 2, type: 'power', source: 'b', text: '其他人的技能' }]), pending };
  let state = receiveRoom(createPlayback(initial), confirmed);
  assert.equal(state.queue[0]?.kind, 'dice');
  assert.equal(state.queue[0]?.durationMs, 2500);
  state = completeBeat(state);
  assert.deepEqual(state.queue.map(beat => beat.kind), ['skill']);
  state = completeBeat(state);
  assert.equal(state.queue.length, 0);
  assert.deepEqual(state.racers, confirmed.racers);
  assert.equal(state.confirmed.pending?.id, pending.id);
  const otherChoice = receiveRoom(createPlayback(initial), { ...confirmed, pending: { ...pending, playerId: 'pb', racerId: 'b' } });
  assert.equal(otherChoice.queue[0]?.kind, 'dice', 'another player choice never steals my presentation camera');
});


test('normal skill, movement and reactions leave enough time to read the cause and see the change',()=>{
  const events:GameEvent[]=[{id:1,type:'power',source:'a',cause:'centaur',text:'半人马发动后蹄踢击'},motion(2,['b'],[6],[4]),{id:3,type:'trip',source:'a',targets:['b'],text:'对手绊倒'},{id:4,type:'score',source:'a',text:'玩家+1分'},{id:5,type:'recover',source:'b',targets:['b'],text:'对手起身'}];
  const state=receiveRoom(createPlayback(view()),{...view(2,events),turnStage:'resolving'});
  assert.deepEqual(state.queue.map(beat=>[beat.kind,beat.durationMs]),[['skill',1800],['move',800],['trip',850],['score',850],['recover',850]]);
  assert(state.queue.every(beat=>beat.durationMs===beat.naturalDurationMs));
});

test('repeated incoming snapshots never compound gentle pacing or retime the current beat',()=>{
  const events:GameEvent[]=Array.from({length:100},(_,i)=>({id:i+1,type:'power',source:i%2?'b':'a',cause:i%2?'coach':'scoocher',text:`第${i+1}次技能发动`}));
  for (const currentRacerId of ['a', 'b']) {
    const snapshot = (version: number, logs: GameEvent[]) => ({ ...view(version, logs), currentRacerId });
    let state=receiveRoom(createPlayback(view()),snapshot(2,events));
    const active=state.queue[0]!,durations=state.queue.map(beat=>beat.durationMs),natural=state.queue.map(beat=>beat.naturalDurationMs);
    assert.equal(state.queue.length,100,'separate activations each retain a visible beat');
    assert(state.queue.every(beat=>beat.durationMs>=(beat.catchUpAccelerated ? 825 : 1500)));
    for(let version=3;version<=20;version++){
      state=receiveRoom(state,snapshot(version,events));
      assert.equal(state.queue[0],active,'unchanged active beat identity prevents a restarted timer');
      assert.deepEqual(state.queue.map(beat=>beat.durationMs),durations);
      assert.deepEqual(state.queue.map(beat=>beat.naturalDurationMs),natural);
    }
    const appended=[...events,motion(101,['b'],[0],[8])];
    state=receiveRoom(state,snapshot(21,appended));
    assert.equal(state.queue[0],active);
    assert(state.queue.every(beat=>beat.durationMs>=(beat.naturalDurationMs??0)*(beat.catchUpAccelerated ? .5 : .7)));
    assert.deepEqual(state.queue.flatMap(beat=>beat.events.map(event=>event.id)),appended.map(event=>event.id));
  }
});

test('a later simultaneous target can join an active movement without restarting its clock',()=>{
  let state=receiveRoom(createPlayback(view()),view(2,[motion(1,['a'],[0],[1],{group:'same'})]));
  const duration=state.queue[0]!.durationMs,key=state.queue[0]!.key;
  state=receiveRoom(state,view(3,[motion(1,['a'],[0],[1],{group:'same'}),motion(2,['b'],[0],[8],{group:'same'})]));
  assert.equal(state.queue.length,1);assert.equal(state.queue[0]!.key,key);assert.equal(state.queue[0]!.durationMs,duration);
  assert.deepEqual(state.queue[0]!.events.map(event=>event.id),[1,2]);
});

test('a real progressing Scoocher and Suckerfish chain preserves readable causes, every motion and its final rule state',()=>{
  const players=Array.from({length:4},(_,seat)=>({id:`p${seat}`,name:`玩家${seat}`,seat,color:'#000',ready:true,connected:true,score:0,hand:[],used:[],selection:[]}));
  const game=createGame(players,1234);game.phase='race';game.round=1;game.currentRacerId='r0';
  game.racers=['alchemist','gunk','scoocher','suckerfish'].map((characterId,i)=>({...racer(`r${i}`,[17,23,0,0][i]),playerId:`p${i}`,characterId}));
  const project=(version:number):RoomView=>({...view(version,structuredClone(game.logs),structuredClone(game.racers)),phase:game.phase,results:structuredClone(game.results)});
  const initial=project(1);game.flags.testDice=[3];game.queue.push({kind:'beginTurn',racerId:'r0'});resolveTasks(game);applyGameAction(game,'p0',{type:'roll'});
  let responses=0;
  while(game.pending&&game.phase==='race'){
    assert(++responses<40);const choice=game.pending;applyGameAction(game,choice.playerId,{type:'choose',choiceId:choice.id,optionId:'use'});
  }
  assert.equal(game.phase,'results');assert(responses>20);
  const confirmed=project(2),before=JSON.stringify(game);
  let state=receiveRoom(createPlayback(initial),confirmed);
  const expected=game.logs.filter(event=>['die','move','warp','place','power','copy','prediction','duel','cancel','reroll','skip','trip','recover','score','finish','eliminate'].includes(event.type));
  assert.deepEqual(state.queue.flatMap(beat=>beat.events.map(event=>event.id)),expected.map(event=>event.id));
  assert(state.queue.filter(beat=>beat.kind==='skill').every(beat=>beat.durationMs>=1500));
  assert(state.queue.filter(beat=>beat.kind==='move').every(beat=>beat.durationMs>=700));
  assert(state.queue.every(beat=>beat.durationMs>=(beat.naturalDurationMs??0)*.7));
  const skillCount=state.queue.filter(beat=>beat.kind==='skill').length,movementCount=state.queue.filter(beat=>beat.kind==='move').length;
  assert(state.queue.reduce((sum,beat)=>sum+beat.durationMs,0)>=skillCount*1500+movementCount*700);
  for(const options of [{},{speed:2},{speed:4},{speed:4,reducedMotion:true}]){
    let playback=state;
    while(playback.queue.length){assert(beatDuration(playback.queue[0]!,options)>0);playback=completeBeat(playback);}
    assert.deepEqual(playback.racers,confirmed.racers);assert.equal(JSON.stringify(game),before);
  }
  while(state.queue.length)state=completeBeat(state);
  assert.deepEqual(state.racers,confirmed.racers);assert.equal(JSON.stringify(game),before);
});


test('reduced motion retains skill reading time and explicit 2x or 4x only changes visual timing',()=>{
  const events:GameEvent[]=[die(1,3),roll(2,3),{id:3,type:'power',source:'a',text:'技能说明'},motion(4,['a'],[0],[3]),{id:5,type:'trip',source:'a',targets:['b'],text:'绊倒'},{id:6,type:'recover',source:'b',targets:['b'],text:'起身'},{id:7,type:'score',source:'a',text:'获得1分'},{id:8,type:'finish',source:'a',text:'冲线'}];
  const confirmed=view(2,events,[{...racer('a',30),finished:true,rank:1},racer('b')]);
  const state=receiveRoom(createPlayback(view()),confirmed),snapshot=JSON.stringify(confirmed);
  assert.deepEqual(state.queue.map(beat=>[beat.kind,beatDuration(beat,{reducedMotion:true})]),[['dice',1000],['skill',1800],['move',400],['trip',500],['recover',500],['score',500],['finish',650]]);
  const skill=state.queue.find(beat=>beat.kind==='skill')!;
  assert.equal(beatDuration(skill,{reducedMotion:true,speed:2}),1500);
  assert.equal(beatDuration(skill,{reducedMotion:true,speed:4}),1500);
  for(const speed of [1,2,4]){
    let playback=state;
    while(playback.queue.length){const beat=playback.queue[0]!;assert.equal(beatDuration(beat,{reducedMotion:true,speed}),Math.max(beat.kind==='skill'?1500:diceResultReadMs(beat),Math.round(beatDuration(beat,{reducedMotion:true})/speed)));playback=completeBeat(playback);}
    assert.deepEqual(playback.racers,confirmed.racers);assert.equal(JSON.stringify(confirmed),snapshot);
  }
});

test('AI turn-start choices never discard an earlier dice, ability, reaction or movement across snapshots', () => {
  const initial = view();
  const first: GameEvent[] = [{ ...die(1, 4), source: 'b' }, { id: 2, type: 'power', source: 'b', text: '发动技能' }, motion(3, ['b'], [0], [4])];
  let state = receiveRoom(createPlayback(initial), view(2, first, [racer('a'), racer('b', 4)]));
  const later: GameEvent[] = [...first, { id: 4, type: 'trip', source: 'b', targets: ['a'], text: '绊倒' }, { id: 5, type: 'turn', source: 'a', text: '轮到本人' }];
  state = receiveRoom(state, { ...view(3, later, [{ ...racer('a'), tripped: true }, racer('b', 4)]), pending: { id: 'choice', racerId: 'a', playerId: 'pa', kind: 'hypnotist', title: '召唤', options: [{ id: 'b', label: '对手' }], optional: true } });
  const shown: number[] = [];
  while (state.queue.length) {
    shown.push(...state.queue[0]!.events.map(event => event.id));
    state = completeBeat(state);
  }
  assert.deepEqual(shown, [1, 2, 3, 4]);
  assert.equal(state.confirmed.pending?.id, 'choice');
  assert.deepEqual(state.racers, state.confirmed.racers);
});

test('a batched next race preserves the preceding final motion and reconstructs both boards in order', () => {
  const initial = view(1, [], [racer('a', 27), racer('b', 28)]);
  const nextRacers = [{ ...racer('c', 3), characterId: 'cheerleader' }, racer('d')];
  const events: GameEvent[] = [motion(1, ['a'], [27], [30]), { id: 2, type: 'finish', source: 'a', text: '冲线' }, { id: 3, type: 'phase', text: '第1场结束' }, { id: 4, type: 'phase', text: '第2场选择' }, { id: 5, type: 'reveal', text: '新阵容' }, { id: 6, type: 'power', source: 'c', text: '加油' }, motion(7, ['c'], [0], [3])];
  const room: RoomView = { ...view(4, events, nextRacers), round: 2, track: 'wild', results: [{ round: 1, placements: [{ racerId: 'a', playerId: 'pa', characterId: 'coach', rank: 1, points: 3 }] }] };
  let state = receiveRoom(createPlayback(initial), room);
  assert.equal(state.round, 1);
  assert.deepEqual(state.queue.map(beat => beat.kind), ['move', 'finish']);
  assert.equal(state.racers[0]!.position, 27);
  state = completeBeat(state);
  assert.equal(state.racers[0]!.position, 30);
  state = completeBeat(state);
  assert.equal(state.round, 2);
  assert.equal(state.confirmed.track, 'wild');
  assert.deepEqual(state.queue.map(beat => beat.kind), ['intro', 'skill', 'move']);
  assert.equal(state.racers[0]!.position, 0);
  while (state.queue.length) state = completeBeat(state);
  assert.deepEqual(state.racers, nextRacers);
});

test('fast-forward across deferred rounds summarizes the destination dice and choice', () => {
  const firstEvents = [
    die(1, 2),
    { ...motion(2, ['b'], [0], [3]), type: 'warp' },
  ];
  const first = view(2, firstEvents);
  const queued = receiveRoom(createPlayback(view()), first);
  assert.match(summarizeFastForward(queued, first)!, /掷出2/);

  const secondDie = { ...die(5, 6), source: 'c' };
  const destination: RoomView = {
    ...view(3, [...firstEvents, { id: 3, type: 'phase', text: '下场选择' },
      { id: 4, type: 'reveal', text: '下场揭示' }, secondDie], [racer('c'), racer('d')]),
    round: 2, currentRacerId: 'c',
    pending: { id: 'second-choice', playerId: 'pa', title: '', kind: 'target', options: [], optional: false },
  };
  const deferred = receiveRoom(queued, destination);
  assert.equal(deferred.round, 1);
  assert.deepEqual(deferred.deferredRooms, [destination]);
  assert.equal(deferred.queue[0]?.face, 2);
  assert.equal(summarizeFastForward(deferred, destination), '教练掷出6 → 轮到你选择');
  assert.equal(summarizeFastForward(deferred, { ...destination, logs: [secondDie] }), '教练掷出6 → 轮到你选择');
  const nextSelection: RoomView = {
    ...view(3, [...firstEvents, { id: 3, type: 'phase', text: '第2场：请暗选角色' }], []),
    round: 2, phase: 'selection',
  };
  assert.equal(summarizeFastForward(receiveRoom(queued, nextSelection), nextSelection), '进入下一场选人');
});

test('a complete presentation event stream supplements the short 120-line UI log without gaps', () => {
  const events: GameEvent[] = Array.from({ length: 180 }, (_, index) => ({ id: index + 1, type: 'power', source: 'a', text: `技能${index + 1}` }));
  let state = receiveRoom(createPlayback(view()), { ...view(2, events.slice(-120)), presentationEvents: events });
  assert.equal(state.queue.length, 180);
  assert.deepEqual(state.queue.flatMap(beat => beat.events.map(event => event.id)), events.map(event => event.id));
  assert.ok(state.queue.every(beat => beatDuration(beat) >= 1500));
  for (const options of [{ speed: 4 }, { speed: 4, reducedMotion: true }]) assert.ok(state.queue.every(beat => beatDuration(beat, options) >= 1500));
  while (state.queue.length) state = completeBeat(state);
  assert.equal(state.eventCursor, 180);
});

test('an entire later race already at results still replays after the preceding board instead of resetting', () => {
  const events: GameEvent[] = [motion(1, ['a'], [0], [2])];
  let state = receiveRoom(createPlayback(view()), view(2, events, [racer('a', 2), racer('b')]));
  const later: GameEvent[] = [...events, { id: 2, type: 'phase', text: '下场选择' }, { id: 3, type: 'reveal', text: '下场揭示' }, { id: 4, type: 'power', source: 'c', text: '下场能力' }, motion(5, ['c'], [0], [30]), { id: 6, type: 'finish', source: 'c', text: '下场冲线' }];
  const next: RoomView = { ...view(4, later, [{ ...racer('c', 30), finished: true, rank: 1 }, racer('d')]), phase: 'results', round: 2, track: 'wild' };
  state = receiveRoom(state, next);
  assert.equal(state.round, 1);
  assert.deepEqual(state.queue.flatMap(beat => beat.events.map(event => event.id)), [1]);
  state = completeBeat(state);
  assert.equal(state.round, 2);
  assert.equal(state.racers[0]!.position, 0);
  assert.deepEqual(state.queue.flatMap(beat => beat.events.map(event => event.id)), [3, 4, 5, 6]);
  while (state.queue.length) state = completeBeat(state);
  assert.equal(state.confirmed.phase, 'results');
  assert.deepEqual(state.racers, next.racers);
});

test('paired duel dice reveal together, then the winner skill and movement follow', () => {
  const events: GameEvent[] = [{ id: 1, type: 'duel-dice', source: 'a', targets: ['a', 'b'], faces: [4, 4], text: '双方掷决斗骰' }, { id: 2, type: 'duel', source: 'a', targets: ['b'], text: '决斗家平手获胜' }, motion(3, ['a'], [2], [4])];
  let state = receiveRoom(createPlayback(view(1, [], [racer('a', 2), racer('b', 2)])), view(2, events, [racer('a', 4), racer('b', 2)]));
  assert.deepEqual(state.queue.map(beat => beat.kind), ['duel-dice', 'skill', 'move']);
  assert.deepEqual(state.queue[0]!.faces, [4, 4]);
  assert.equal(state.queue[0]!.durationMs, 3000);
  for (let index = 0; index < 2; index++) { state = completeBeat(state); assert.equal(state.racers[0]!.position, 2); }
  state = completeBeat(state);
  assert.equal(state.racers[0]!.position, 4);
});

test('a mastermind prediction becomes persistent only after its own reveal beat and survives later actions', () => {
  const initial = view();
  const predicted = racer('a'); predicted.flags.prediction = 'b';
  const events: GameEvent[] = [die(1, 2), { id: 2, type: 'prediction', source: 'a', targets: ['b'], text: '预测b夺冠' }, motion(3, ['b'], [0], [3])];
  let state = receiveRoom(createPlayback(initial), view(2, events, [predicted, racer('b', 3)]));
  assert.equal(state.racers[0]!.flags.prediction, undefined);
  state = completeBeat(state); assert.equal(state.racers[0]!.flags.prediction, undefined);
  state = completeBeat(state); assert.equal(state.racers[0]!.flags.prediction, 'b');
  state = completeBeat(state); assert.equal(state.racers[0]!.flags.prediction, 'b');
  const resumed = createPlayback(state.confirmed); assert.equal(resumed.racers[0]!.flags.prediction, 'b');
});


test('public ability dice and six-dice batches are shown before their effects to every viewer',()=>{
  const events:GameEvent[]=[{id:1,type:'ability-dice',source:'b',faces:[4],cause:'nemesis',text:'宿敌跟掷4'},motion(2,['b'],[0],[4]),{id:3,type:'multi-dice',source:'a',faces:[1,2,2,4,4,6],cause:'mr-dice-guy',text:'六颗主骰'},{id:4,type:'ability-dice',source:'b',faces:[3],cause:'the-hose',text:'水管范围3'},{id:5,type:'trip',source:'b',targets:['a'],text:'绊倒'}];
  for(const selfId of ['pa','pb','spectator']){
    const state=receiveRoom(createPlayback({...view(),selfId}),{...view(2,events),selfId,turnStage:'resolving'});
    assert.deepEqual(state.queue.map(beat=>beat.kind),['dice','move','dice','dice','trip']);
    assert.equal(state.queue[0]!.face,4);assert.deepEqual(state.queue[2]!.faces,[1,2,2,4,4,6]);assert.equal(state.queue[3]!.face,3);
    assert(beatDuration(state.queue[2]!,{speed:8,reducedMotion:true})>=1800);
    assert(beatDuration(state.queue[0]!,{speed:8})>=1800);
  }
  assert.equal(confirmedFace({id:1,type:'die',source:'a',faces:[5],cause:'show-off',text:'显摆精追加掷出5'}),5);
});

test('project cycle decisions receive a readable public skill beat before the result screen',()=>{
  for(const type of ['loop','cycle-draw']){
    const state=receiveRoom(createPlayback(view()),{...view(2,[{id:1,type,source:'b',cause:'forced-cycle',text:'循环按项目房规处理'}]),phase:'results'});
    assert.equal(state.queue[0]?.kind,'skill');assert(beatDuration(state.queue[0]!,{speed:8})>=1500);
  }
});

function diceReactionFixture(ids:string[],begin=true) {
  const players=ids.map((_,seat)=>({id:`p${seat}`,name:`玩家${seat}`,seat,color:'#000',ready:true,connected:true,score:0,hand:[],used:[],selection:[]}));
  const game=createGame(players,456);game.phase='race';game.round=1;game.currentRacerId='r0';
  game.config={version:'room-config-v1',characterPacks:{original:true,'second-wind':true,'extra-mile':true,'leaf-fan':true},optionalRules:[]};
  game.racers=ids.map((characterId,index)=>({...racer(`r${index}`,2+index*8),playerId:`p${index}`,characterId}));
  game.baseTurnOrder=game.racers.map(racer=>racer.id);game.flags.needsBegin=false;
  if(begin){game.queue=[{kind:'beginTurn',racerId:'r0'}];resolveTasks(game);}
  const snapshot=(version:number):RoomView=>({...view(version,structuredClone(game.logs),structuredClone(game.racers)),currentRacerId:game.currentRacerId,lastRoll:game.lastRoll&&{...game.lastRoll}});
  const choose=(optionId:string)=>{assert(game.pending);applyGameAction(game,game.pending.playerId,{type:'choose',choiceId:game.pending.id,optionId});};
  return {game,snapshot,choose};
}

test('a real main three settles before Triangle reacts, including a Stunner replacement',()=>{
  for(const stunner of [false,true]){
    const {game,snapshot}=diceReactionFixture(stunner?['banana','leaf-triangle-man','stunner','blimp']:['banana','leaf-triangle-man','blimp']);
    if(stunner)game.racers[2]!.position=2;
    const initial=snapshot(1);game.flags.testDice=[3];applyGameAction(game,'p0',{type:'roll'});
    let state=receiveRoom(createPlayback(initial),snapshot(2));
    assert.equal(state.queue[0]?.kind,'dice');assert.equal(state.queue[0]?.face,3);assert.equal(state.queue[0]?.source,'r0');
    const movement=state.queue.findIndex(beat=>beat.kind==='move'&&beat.cause==='leaf-triangle-man');assert(movement>0);
    assert.equal(state.queue.filter(beat=>beat.kind==='dice').length,1);
    assert.equal(game.lastRoll?.face,stunner?1:3);assert.deepEqual(game.randomLog.map(draw=>draw.value),[3]);
    while(state.queue[0]?.cause!=='leaf-triangle-man'||state.queue[0]?.kind!=='move'){assert(state.queue.length);assert.equal(state.racers[1]!.position,10);state=completeBeat(state);}
    assert.equal(state.racers[1]!.position,10);state=completeBeat(state);assert.equal(state.racers[1]!.position,11);
  }
});

test('a real skill raw three is public before its Triangle reaction, even when that reaction pauses the batch',()=>{
  const {game,snapshot,choose}=diceReactionFixture(['leaf-philanthropist','leaf-triangle-man','extra-mile-mr-fox','blimp']);
  const initial=snapshot(1);game.flags.testDice=[3,2];applyGameAction(game,'p0',{type:'roll'});
  choose('allow'); // Allow Philanthropist's roll; Fox can still pause Triangle.
  assert.equal(game.pending?.kind,'em-fox');
  assert.equal(game.logs.some(event=>event.type==='multi-dice'),false,'the later batch summary cannot explain a reaction that is already waiting for input');
  let state=receiveRoom(createPlayback(initial),snapshot(2));
  assert.equal(state.queue[0]?.kind,'dice');assert.equal(state.queue[0]?.source,'r0');assert.equal(state.queue[0]?.face,3);
  assert.equal(state.queue[0]?.events[0]?.type,'die-trigger');
  assert.deepEqual(game.randomLog.map(draw=>draw.value),[3]);
  choose('allow');state=receiveRoom(state,snapshot(3));
  assert(state.queue.findIndex(beat=>beat.kind==='move'&&beat.cause==='leaf-triangle-man')>0);
});

test('Mr Dice Guy choosing an existing result never throws again across live, completed or restored batch playback',()=>{
  for(const mode of ['queued','completed','restored'] as const){
    const {game,snapshot,choose}=diceReactionFixture(['mr-dice-guy','banana','blimp']);
    const initial=snapshot(1);game.flags.testDice=[2,2,4,4,5,6];choose('roll');
    assert.equal(game.pending?.kind,'mr-dice-pick');
    let state=mode==='restored'?createPlayback(snapshot(2)):receiveRoom(createPlayback(initial),snapshot(2));
    if(mode==='completed')while(state.queue.length)state=completeBeat(state);
    choose('4');state=receiveRoom(state,snapshot(3));
    assert.equal(game.randomLog.length,6);assert.equal(game.lastRoll?.face,4);assert.equal(game.racers[0]!.position,6);
    assert.equal(state.queue.filter(beat=>beat.kind==='dice').length,mode==='queued'?1:0);
    assert(state.queue.some(beat=>beat.kind==='move'&&beat.source==='r0'));
  }
});

test('a six-dice selection does not suppress another racer throw, a new-turn throw or an explicit whole-batch reroll',()=>{
  const batch:GameEvent={id:1,type:'multi-dice',source:'a',faces:[1,2,2,4,4,6],cause:'mr-dice-guy',text:'六颗主骰'};
  const initial=view(1,[batch]);
  const another=receiveRoom(createPlayback(initial),view(2,[batch,{...roll(2,4),source:'b'}]));assert.deepEqual(another.queue.map(beat=>beat.kind),['dice']);
  const nextTurn=receiveRoom(createPlayback(initial),view(2,[batch,{id:2,type:'turn',source:'a',text:'新回合'},roll(3,4)]));assert.deepEqual(nextTurn.queue.map(beat=>beat.kind),['dice']);
  const rerolled=receiveRoom(createPlayback(initial),view(2,[batch,{...batch,id:2,faces:[2,3,3,4,5,6]}]));assert.equal(rerolled.queue[0]?.kind,'dice');assert.deepEqual(rerolled.queue[0]?.faces,[2,3,3,4,5,6]);
});

test('Triangle reactions never publish a pending opponent contest die ahead of the paired reveal',()=>{
  const {game,choose}=diceReactionFixture(['duelist','banana','leaf-triangle-man','blimp'],false);
  game.racers[1]!.position=game.racers[0]!.position;game.queue=[{kind:'duelCheck',racerId:'r0'}];resolveTasks(game);choose('r1');
  game.flags.testDice=[3,2];choose('roll');
  assert.equal(game.pending?.kind,'duel-roll');assert.equal(game.pending?.playerId,'p1');
  assert.equal(game.racers[2]!.position,19);
  assert.equal(game.logs.some(event=>['die-trigger','die','ability-dice','duel-dice'].includes(event.type)),false);
  choose('roll');assert.deepEqual(game.logs.find(event=>event.type==='duel-dice')?.faces,[3,2]);
});

test('each real three in a six-dice batch precedes its own reaction and selection adds no extra die',()=>{
  const {game,snapshot,choose}=diceReactionFixture(['mr-dice-guy','leaf-triangle-man','blimp']);
  const initial=snapshot(1);game.flags.testDice=[3,3,4,4,5,6];choose('roll');
  const state=receiveRoom(createPlayback(initial),snapshot(2));
  const triggers=state.queue.filter(beat=>beat.events[0]?.type==='die-trigger');assert.equal(triggers.length,2);
  for(const trigger of triggers){const next=state.queue.slice(state.queue.indexOf(trigger)+1);assert.equal(trigger.face,3);assert.equal(trigger.source,'r0');assert.equal(next[0]?.kind,'skill');assert.equal(next[0]?.cause,'leaf-triangle-man');assert.equal(next[1]?.kind,'move');assert.equal(next[1]?.cause,'leaf-triangle-man');}
  assert.equal(state.queue.filter(beat=>beat.events[0]?.type==='multi-dice').length,1);
  choose('4');const selected=receiveRoom(state,snapshot(3));
  assert.equal(selected.queue.filter(beat=>beat.kind==='dice').length,3,'only the two real triggering threes and the one public batch are shown');
  assert.equal(game.racers[1]!.position,12);assert.equal(game.randomLog.length,6);
});

test('single skill dice confirm their trigger by rollId across paused, completed and restored playback without replaying the throw',()=>{
  for(const purpose of ['nemesis','the-hose','show-off'])for(const mode of ['queued','completed','restored'] as const){
    const {game,snapshot,choose}=diceReactionFixture([purpose,'leaf-triangle-man','extra-mile-mr-fox','blimp'],false);
    const initial=snapshot(1);
    game.flags.testDice=[3];game.queue=[{kind:'rollBatch',racerId:'r0',count:1,purpose,faces:[],context:{face:3,previous:2,total:2}}];resolveTasks(game);
    assert.equal(game.pending?.kind,'em-fox');assert.equal(game.logs.filter(event=>event.type==='die-trigger').length,1);
    const trigger=game.logs.find(event=>event.type==='die-trigger')!;
    let state=mode==='restored'?createPlayback(snapshot(2)):receiveRoom(createPlayback(initial),snapshot(2));
    if(mode==='completed')while(state.queue.length)state=completeBeat(state);
    Object.assign(game,JSON.parse(JSON.stringify(game))); // Restore the actual paused die continuation.
    let responses=0;while(game.pending?.kind==='em-fox'){assert(++responses<10);choose('allow');}
    const confirmation=game.logs.find(event=>event.type===(purpose==='show-off'?'die':'ability-dice')&&event.cause===purpose)!;
    assert(confirmation);assert.equal(confirmation.rollId,trigger.id);assert.equal(game.randomLog.length,1);
    state=receiveRoom(state,snapshot(3));
    assert.equal(state.queue.filter(beat=>beat.kind==='dice').length,mode==='queued'?1:0);
    assert.equal(state.queue.find(beat=>beat.events[0]?.id===confirmation.id)?.kind,'skill');
    while(state.queue.length)state=completeBeat(state);
    // A subsequent real three has a different public identity and still plays.
    game.flags.testDice=[3];
    if(purpose==='show-off')choose('roll');
    else {game.queue=[{kind:'rollBatch',racerId:'r0',count:1,purpose,faces:[],context:{face:3}}];resolveTasks(game);}
    responses=0;while(game.pending?.kind==='em-fox'){assert(++responses<10);choose('allow');}
    state=receiveRoom(state,snapshot(4));
    assert.equal(game.randomLog.length,2);assert.equal(state.queue.filter(beat=>beat.kind==='dice').length,1);
    const nextConfirmation=game.logs.findLast(event=>event.type===(purpose==='show-off'?'die':'ability-dice')&&event.cause===purpose)!;
    assert.notEqual(nextConfirmation.rollId,confirmation.rollId);
  }
});

test('Mr Dice Guy confirms its original batch when Toucan changes the selected repeated two to an unrolled six',()=>{
  const {game,snapshot,choose}=diceReactionFixture(['mr-dice-guy','banana','blimp']);
  game.racers[0]!.flags.acquiredPowers=['leaf-toucan'];
  const initial=snapshot(1);game.flags.testDice=[2,2,3,4,4,5];choose('roll');
  const batch=game.logs.find(event=>event.type==='multi-dice')!;
  let state=receiveRoom(createPlayback(initial),snapshot(2));while(state.queue.length)state=completeBeat(state);
  choose('2');assert.equal(game.pending?.kind,'leaf-toucan');state=receiveRoom(state,snapshot(3));
  choose('6');state=receiveRoom(state,snapshot(4));
  assert.equal(game.lastRoll?.face,6);assert.equal(game.randomLog.length,6);
  assert.equal(game.logs.findLast(event=>event.type==='roll')?.rollId,batch.id);
  assert.equal(state.queue.some(beat=>beat.kind==='dice'),false);
  assert(state.queue.some(beat=>beat.kind==='move'&&beat.source==='r0'));
});

test('an NPC raw three identifies the stage actor before Triangle reacts and confirms the same die without replay',()=>{
  const {game,snapshot}=diceReactionFixture(['banana','leaf-triangle-man','blimp'],false);
  game.flags.thirds={id:'mouth',round:1,held:{},extraCards:[],npc:{id:'mouth',position:30}};
  const initial=snapshot(1);game.flags.testDice=[3];game.queue=[{kind:'rollBatch',racerId:'r0',count:1,purpose:'thirds-npc',faces:[]}];resolveTasks(game);
  const trigger=game.logs.find(event=>event.type==='die-trigger')!;
  assert.equal(trigger.source,undefined);assert.deepEqual(trigger.actor,{name:'大嘴怪',characterId:'mouth'});assert.match(trigger.text,/^大嘴怪掷出3/);
  const confirmation=game.logs.find(event=>event.type==='ability-dice'&&event.cause==='thirds-npc')!;
  assert.equal(confirmation.rollId,trigger.id);assert.equal(confirmation.source,undefined);assert.deepEqual(confirmation.actor,trigger.actor);
  const state=receiveRoom(createPlayback(initial),snapshot(2));
  assert.equal(state.queue[0]?.kind,'dice');assert.equal(state.queue[0]?.source,undefined);assert.deepEqual(state.queue[0]?.actor,trigger.actor);
  assert.deepEqual(presentationActor(state.queue[0],state.racers),{name:'大嘴怪',characterId:'mouth',racerId:undefined});
  assert.equal(state.queue.filter(beat=>beat.kind==='dice').length,1);assert.equal(state.queue.find(beat=>beat.events[0]?.id===confirmation.id)?.kind,'skill');
  assert.equal(game.randomLog.length,1);assert.equal(game.racers[1]!.position,11);
});

test('Alchemy Lab dice identify the wandering monster or its transformed owner instead of the current racer',()=>{
  for(const transformed of [false,true]){
    const {game,snapshot}=diceReactionFixture(['banana','bite-mark','blimp'],false);
    game.track='twisty-twirl';game.flags.twist={triggered:true,deck:[],drawn:['alchemy-lab'],monster:{position:1,...(transformed?{racerId:'r1'}:{})}};
    const initial=snapshot(1);game.flags.testDice=[3];game.queue=[{kind:'twist',step:'monster',rollerId:'r0'}];resolveTasks(game);
    const state=receiveRoom(createPlayback(initial),snapshot(2));
    const die=state.queue.find(beat=>beat.kind==='dice')!;assert(die);assert.equal(die.face,3);
    const selected=presentationActor(die,state.racers);
    assert.notEqual(selected.racerId,game.currentRacerId);
    if(transformed){
      assert.equal(die.source,'r1');assert.equal(die.actor,undefined);assert.equal(selected.characterId,'bite-mark');assert.equal(selected.racerId,'r1');
    }else{
      assert.equal(die.source,undefined);assert.deepEqual(selected,{name:'游荡巨口',characterId:'mouth',racerId:undefined});
      const movement=state.queue.find(beat=>beat.events[0]?.type==='twist-monster')!;assert(movement);assert.deepEqual(movement.actor,die.actor);assert.equal(movement.source,undefined);
    }
    assert.equal(game.randomLog.length,1);
  }
});

test('dice completion waits for the actual result paint opportunity and preserves reading time after a stalled clock',()=>{
  const events:GameEvent[]=[die(1,3),{id:2,type:'multi-dice',source:'a',faces:[1,2,2,3,4,6],cause:'mr-dice-guy',text:'六骰'}, {id:3,type:'duel-dice',source:'a',targets:['a','b'],faces:[3,2],text:'决斗'},motion(4,['a'],[0],[3])];
  const state=receiveRoom(createPlayback(view()),view(2,events));
  assert.deepEqual(state.queue.map(diceResultReadMs),[1000,1800,1500,0]);
  for(const beat of state.queue.slice(0,3))for(const options of [{},{speed:8},{reducedMotion:true,speed:8}]){
    const durationMs=beatDuration(beat,options),readMs=diceResultReadMs(beat);
    assert(durationMs>=readMs);
    assert.equal(beatCompletionTime(beat,100,durationMs),undefined,'a wall-clock deadline cannot hide an unconfirmed result');
    const lateResultAt=100+durationMs+3000;
    assert.equal(beatCompletionTime(beat,100,durationMs,lateResultAt),lateResultAt+readMs,'a delayed result receives its full readable interval');
    assert.equal(beatCompletionTime(beat,100,durationMs,100),100+durationMs,'an immediately visible result still respects the ordinary beat deadline');
  }
  const movement=state.queue[3]!;
  assert.equal(beatCompletionTime(movement,100,800),900,'movement keeps its existing independent visual clock');
});
