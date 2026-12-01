import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { canAutoAcknowledgeResults } from '../src/client/RoomContinuation.js';
import { prepareChatSubmission, settleChatSubmission } from '../src/client/chat-draft.js';
import { rankPlayersByScore } from '../src/client/standings.js';
import { createBrowserRoom, eligibleHostTransferTargets, isEligibleHostTransferTarget, reduceRoomAction } from '../src/shared/room-core.js';

test('results auto-acknowledgement requires visible, unobstructed and unseen results for a player', () => {
  const eligible = {
    stage: 'results', resultsVisible: true, busy: false, role: 'player', seen: false,
    documentHidden: false, modalCount: 0, hasOpenDialog: false,
  } as const;
  assert.equal(canAutoAcknowledgeResults(eligible), true);
  const blockers: Partial<Parameters<typeof canAutoAcknowledgeResults>[0]>[] = [
    { modalCount: 1 }, { hasOpenDialog: true }, { documentHidden: true }, { busy: true },
    { resultsVisible: false }, { seen: true }, { stage: 'playing' }, { role: 'spectator' },
  ];
  for (const blocker of blockers) assert.equal(canAutoAcknowledgeResults({ ...eligible, ...blocker }), false);
});

test('a successful delayed chat receipt preserves the draft entered after submission', async () => {
  const submission = prepareChatSubmission({ draft: ' first ', retry: null, composing: false }, () => 'first-id');
  assert.deepEqual(submission, { request: { text: 'first', clientMessageId: 'first-id' }, draft: '' });
  assert.ok(submission);
  let draft = submission.draft;
  const receipt = Promise.resolve({ ok: true });
  const pending = receipt.then(({ ok }) => settleChatSubmission(draft, submission.request, ok));
  draft = 'second draft';
  assert.deepEqual(await pending, { draft: 'second draft', retry: null });
});

test('a failed chat receipt restores only an empty draft and retries use the original request ID', () => {
  const request = { text: 'first', clientMessageId: 'first-id' };
  const restored = settleChatSubmission(' ', request, false);
  assert.deepEqual(restored, { draft: 'first', retry: request });
  const unusedId = () => assert.fail('retry should reuse the existing ID');
  assert.deepEqual(prepareChatSubmission({ ...restored, composing: false }, unusedId), { request, draft: '' });
  const preserved = settleChatSubmission('second draft', request, false);
  assert.deepEqual(preserved, { draft: 'second draft', retry: request });
  assert.deepEqual(prepareChatSubmission({ ...preserved, composing: false, resend: true }, unusedId), { request, draft: 'second draft' });
  assert.equal(prepareChatSubmission({ ...preserved, composing: true }, unusedId), null);
  assert.equal(prepareChatSubmission({ ...preserved, composing: true, resend: true }, unusedId), null);
});

test('host transfer targets are connected humans other than the current host', () => {
  const players = [
    { id: 'host', connected: true },
    { id: 'offline', connected: false },
    { id: 'ai', connected: true, isAI: true },
    { id: 'human', connected: true },
  ];
  assert.deepEqual(eligibleHostTransferTargets({ players, hostId: 'host' }), [players[3]]);
  assert.deepEqual(eligibleHostTransferTargets({ players: players.slice(0, 3), hostId: 'host' }), []);
});

test('the room reducer still accepts an online host as a target and rejects offline or AI targets', () => {
  const members = [
    { id: 'host', name: '房主', seat: 0, connected: true },
    { id: 'offline', name: '离线', seat: 1, connected: false },
    { id: 'ai', name: '电脑', seat: 2, connected: true, isAI: true },
    { id: 'human', name: '选手', seat: 3, connected: true },
  ];
  const room = createBrowserRoom({
    code: 'ABC234', createdAt: 1000, authorityId: 'host', adminHostId: 'host',
    maxPlayers: 4, timeoutSeconds: 120, phase: 'lobby', members,
  }, 123, 2000);
  const transfer = (playerId: string, actor = 'host') => reduceRoomAction(room, actor, { type: 'transfer', playerId }, { now: 3000, rematchSeed: 0 });
  assert.deepEqual(members.map(isEligibleHostTransferTarget), [true, false, false, true]);
  assert.deepEqual(eligibleHostTransferTargets({ players: room.game.players, hostId: room.hostId }).map(player => player.id), ['human']);
  assert.equal(transfer('host').version, room.version + 1);
  assert.equal(transfer('human').ownerId, 'human');
  for (const playerId of ['offline', 'ai', 'missing']) assert.throws(() => transfer(playerId), { message: '请选择在线玩家。' });
  assert.throws(() => transfer('host', 'human'), { message: '只有房主能移交管理权。' });
});

test('the mobile notice slot anchors below the lower measured race HUD element', () => {
  const theme = readFileSync(new URL('../src/client/ui-theme.css', import.meta.url), 'utf8');
  const mobileBlocks = [...theme.matchAll(/@media \(max-width: 640px\) \{([\s\S]*?)\n\}/g)];
  const slot = mobileBlocks.map(block => block[1]!.match(/\.race-top-banner-slot \{([^}]+)\}/)?.[1]).find(Boolean);
  assert.ok(slot);
  assert.match(slot, /top: calc\(max\(var\(--race-minimap-bottom, 176px\), var\(--race-status-bottom, 176px\)\) \+ 8px\);/);
  assert.doesNotMatch(slot, /(?:bottom|inset):/);
});

test('competition ranking shares tied positions, skips the occupied ranks and preserves equal-score order', () => {
  const players = [12, 12, 9, 9].map((score, index) => ({ score, id: index }));
  const ranked = rankPlayersByScore(players);
  assert.deepEqual(ranked.map(entry => entry.rank), [1, 1, 3, 3]);
  assert.deepEqual(ranked.map(entry => entry.isLeader), [true, true, false, false]);
  assert.deepEqual(ranked.map(entry => entry.tied), [true, true, true, true]);
  assert.deepEqual(ranked.map(entry => entry.player), players);
  const unsorted = [8, 5, 10, 8].map((score, index) => ({ score, id: index }));
  const other = rankPlayersByScore(unsorted);
  assert.deepEqual(other.map(entry => entry.rank), [1, 2, 2, 4]);
  assert.deepEqual(other.map(entry => entry.player.id), [2, 0, 3, 1]);
  assert.deepEqual(other.map(entry => entry.tied), [false, true, true, false]);
});
