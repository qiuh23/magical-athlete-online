import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { NoticeQueue, evaluateEventNoticeVisibility, isEventNoticeObscured, createEventQueue, createToastQueue, type EventNotice, type EventNoticeVisibilityInput } from '../src/client/notice-queue.js';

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

test('a round transition clears both paused notices and queued notices while retaining seen IDs', t => {
  const { tick, now } = clock(t);
  const shown: Array<EventNotice | null> = [];
  const events = createEventQueue(notice => shown.push(notice), now);
  const first = { id: 1, text: '第一场正在播报' };
  const pending = { id: 2, text: '第一场待播报' };
  const results = { id: 3, text: '第一场结算' };
  const next = { id: 4, text: '第二场开始' };
  events.push(first);
  tick(180);
  tick(600);
  events.pause(true);
  events.push(pending);

  events.clear();
  events.seedSeen([results]);
  tick(3600);
  assert.deepEqual(shown, [{ ...first, extraCount: 0 }, null]);

  for (const event of [first, pending, results, next]) events.push(event);
  events.pause(false);
  tick(180);
  assert.deepEqual(shown, [{ ...first, extraCount: 0 }, null, { ...next, extraCount: 0 }]);
  tick(3600);
  assert.equal(shown.at(-1), null);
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

const visibleRace: EventNoticeVisibilityInput = {
  immersive: true, phase: 'race', online: true, pageVisible: true, modalCount: 0,
  settingsOpen: false, chatKeyboardOpen: false, beatObscured: false, ownChoiceExpanded: false,
};

test('all notice visibility blockers also pause playback of the event queue', () => {
  assert.deepEqual(evaluateEventNoticeVisibility(visibleRace), { visible: true, paused: false, deferToLogBadge: false });
  for (const blocker of [
    { immersive: false }, { phase: 'results' }, { online: false }, { pageVisible: false },
    { modalCount: 1 }, { settingsOpen: true }, { chatKeyboardOpen: true },
    { beatObscured: true }, { ownChoiceExpanded: true },
  ]) {
    const result = evaluateEventNoticeVisibility({ ...visibleRace, ...blocker });
    assert.deepEqual(result, {
      visible: false, paused: true, deferToLogBadge: 'ownChoiceExpanded' in blocker,
    });
  }
  const choice = { ...visibleRace, ownChoiceExpanded: true };
  assert.equal(evaluateEventNoticeVisibility({ ...choice, pageVisible: false, chatKeyboardOpen: true, beatObscured: true }).deferToLogBadge, true);
  for (const blocker of [{ modalCount: 1 }, { online: false }, { settingsOpen: true }]) {
    assert.equal(evaluateEventNoticeVisibility({ ...choice, ...blocker }).deferToLogBadge, false);
  }
});

test('short landscape defers events while the local choice is expanded and resumes the full notice lifetime', t => {
  const { now, tick } = clock(t);
  const shown: (EventNotice | null)[] = [];
  let held = 0;
  const events = createEventQueue(value => shown.push(value), now, count => { held = count; });
  // The same visibility rule applies in short landscape, with no viewport-specific timer.
  const expanded = evaluateEventNoticeVisibility({ ...visibleRace, ownChoiceExpanded: true });
  events.pause(expanded.paused);
  events.push({ id: 1, text: '选手落地' });
  events.push({ id: 2, text: '选手绊倒' });
  tick(8000);
  assert.equal(expanded.deferToLogBadge, true);
  assert.equal(held, 2);
  assert.deepEqual(shown, []);

  events.pause(evaluateEventNoticeVisibility(visibleRace).paused);
  tick(180);
  assert.deepEqual(shown, [{ id: 2, text: '选手绊倒', extraCount: 1 }]);
  assert.equal(held, 0);
  tick(500);
  events.pause(expanded.paused);
  tick(5000);
  assert.equal(shown.length, 1);
  events.pause(false);
  tick(3099);
  assert.equal(shown.length, 1);
  tick(1);
  assert.equal(shown.at(-1), null);

  events.pause(expanded.paused);
  events.push({ id: 3, text: '下一条播报' });
  assert.equal(held, 1);
  events.clear(); // Opening the Event Log acknowledges held notices.
  assert.equal(held, 0);
  events.push({ id: 3, text: '下一条播报' });
  assert.equal(held, 0, 'opening the log does not reset event deduplication');
});
