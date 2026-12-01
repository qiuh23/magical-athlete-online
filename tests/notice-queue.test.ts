import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { NoticeQueue, isEventNoticeObscured, createEventQueue, createToastQueue, type EventNotice } from '../src/client/notice-queue.js';

function clock(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  return { tick: (ms: number) => t.mock.timers.tick(ms), now: () => Date.now() };
}

test('toast deduplicates trimmed current and pending text and runs FIFO for 3600 ms each', t => {
  const { tick, now } = clock(t);
  const shown: Array<string | null> = [];
  const toasts = createToastQueue(text => shown.push(text), now);
  toasts.push('已复制房间码');
  toasts.push(' 已复制房间码 ');
  tick(0);
  toasts.push('已复制房间码 ');
  toasts.push('已复制邀请链接');
  toasts.push(' 已复制邀请链接');
  tick(3599);
  assert.deepEqual(shown, ['已复制房间码']);
  tick(1);
  assert.deepEqual(shown, ['已复制房间码', '已复制邀请链接']);
  tick(3600);
  assert.deepEqual(shown, ['已复制房间码', '已复制邀请链接', null]);
});

test('events deduplicate by ID and seed initial and reconnect history', t => {
  const { tick, now } = clock(t);
  const shown: Array<EventNotice | null> = [];
  const events = createEventQueue(event => shown.push(event), now);
  const event = (id: number) => ({ id, text: '相同文本' });
  events.seedSeen([event(1), event(2)]);
  for (const id of [1, 2, 3, 3]) events.push(event(id));
  tick(180);
  assert.deepEqual(shown, [{ ...event(3), extraCount: 0 }]);
  events.clear();
  events.seedSeen([event(2), event(3), event(4)]);
  for (const id of [2, 3, 4, 5]) events.push(event(id));
  tick(180);
  assert.deepEqual(shown.at(-1), { ...event(5), extraCount: 0 });
});

test('rematch resets seen IDs while still seeding the new match snapshot', t => {
  const { tick, now } = clock(t);
  const shown: Array<EventNotice | null> = [];
  const events = createEventQueue(event => shown.push(event), now);
  events.seedSeen([{ id: 1 }, { id: 2 }, { id: 3 }]);
  events.reset();
  events.seedSeen([{ id: 1 }]);
  events.push({ id: 1, text: '新一局的初始事件' });
  events.push({ id: 2, text: '新的公开赛况' });
  tick(180);
  assert.deepEqual(shown, [{ id: 2, text: '新的公开赛况', extraCount: 0 }]);
});

test('events merge the waiting batch and include entries omitted beyond the 40-item cap', t => {
  const { tick, now } = clock(t);
  const shown: Array<EventNotice | null> = [];
  const events = createEventQueue(event => shown.push(event), now);
  const event = (id: number) => ({ id, text: `事件 ${id}` });
  events.push(event(1));
  tick(179);
  assert.equal(shown.length, 0);
  tick(1);
  for (let id = 2; id <= 45; id++) events.push(event(id));
  events.push(event(2)); // Already counted even though it fell out of pending.
  tick(3599);
  assert.deepEqual(shown, [{ ...event(1), extraCount: 0 }]);
  tick(1);
  assert.deepEqual(shown.at(-1), { ...event(45), extraCount: 43 });
});

test('pausing freezes batch and visible lifetimes while toasts keep playing', t => {
  const { tick, now } = clock(t);
  const shown: Array<EventNotice | null> = [];
  const toasts: Array<string | null> = [];
  const events = createEventQueue(event => shown.push(event), now);
  const toast = createToastQueue(text => toasts.push(text), now);
  events.push({ id: 1, text: '发令' });
  tick(100);
  events.pause(true);
  toast.push('已复制房间码');
  tick(0);
  tick(3600);
  assert.equal(shown.length, 0);
  assert.deepEqual(toasts, ['已复制房间码', null]);

  events.pause(false);
  tick(79);
  assert.equal(shown.length, 0);
  tick(1);
  assert.equal(shown[0]?.text, '发令');
  tick(1300);
  events.pause(true);
  tick(10_000);
  events.pause(false);
  tick(2299);
  assert.equal(shown.length, 1);
  tick(1);
  assert.deepEqual(shown, [{ id: 1, text: '发令', extraCount: 0 }, null]);
});

test('clear invalidates a scheduled callback and destroy stops future notifications', t => {
  const { tick, now } = clock(t);
  const shown: Array<string | null> = [];
  const queue = new NoticeQueue<string>({ key: text => text, duration: () => 300, delay: 100, show: text => shown.push(text), now });
  queue.push('已取消');
  tick(60);
  queue.clear();
  queue.push('新的');
  tick(40);
  assert.equal(shown.length, 0);
  tick(60);
  assert.deepEqual(shown, ['新的']);
  queue.destroy();
  queue.push('已销毁');
  tick(400);
  assert.deepEqual(shown, ['新的', null]);
});

test('dice, duel dice, ability reveals and race moments obscure the event notice', () => {
  const beat = { key: 'test', targets: [], motions: [], events: [], durationMs: 500 };
  const silent = () => false;
  assert.equal(isEventNoticeObscured(undefined, silent), false);
  assert.equal(isEventNoticeObscured({ ...beat, kind: 'intro' }, silent), false);
  for (const kind of ['dice', 'duel-dice'] as const) {
    assert.equal(isEventNoticeObscured({ ...beat, kind }, silent), true);
  }
  const abilityReveal = { eventId: 1, recipient: '选手', title: '技能', powers: [], source: '', duration: '' };
  assert.equal(isEventNoticeObscured({ ...beat, kind: 'skill', abilityReveal }, silent), true);
  assert.equal(isEventNoticeObscured({ ...beat, kind: 'move' }, value => value.kind === 'move'), true);
});
