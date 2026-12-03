import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { NoticeQueue, createToastQueue, createUnreadLogTracker } from '../src/client/notice-queue.js';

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

test('unread logs count new entries across overlapping, repeated and trimmed snapshots', () => {
  const tracker = createUnreadLogTracker();
  const logs = (...ids: number[]) => ids.map(id => ({ id }));
  assert.equal(tracker.sync(logs(1, 2)), 0);
  assert.equal(tracker.update(logs(1, 2, 3, 3)), 1);
  assert.equal(tracker.update(logs(3, 7, 9)), 3, 'gaps in event IDs are not unread logs');
  assert.equal(tracker.markRead(), 0);
  assert.equal(tracker.update(logs(7, 9)), 0);
  assert.equal(tracker.update(logs(9, 10)), 1);
});

test('reconnect, round changes and rematches sync the log baseline without replaying history', () => {
  const tracker = createUnreadLogTracker();
  const logs = (...ids: number[]) => ids.map(id => ({ id }));
  assert.equal(tracker.sync(logs(30, 31)), 0);
  assert.equal(tracker.update(logs(31, 32)), 1);
  assert.equal(tracker.sync(logs(32, 33, 34)), 0, 'reconnect');
  assert.equal(tracker.update(logs(33, 34, 35)), 1);
  assert.equal(tracker.sync(logs(35, 36)), 0, 'next round');
  assert.equal(tracker.sync(logs(1)), 0, 'rematch resets IDs');
  assert.equal(tracker.update(logs(1, 2)), 1);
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
