import { test, expect, type Page } from '@playwright/test';
import { createApplication } from '../../src/server/index.js';
import { TRACKS } from '../../src/shared/tracks.js';
import type { Identity, PendingChoice, Room } from '../../src/shared/types.js';

const HOST_NAME = '房主';
const GUEST_NAME = '来宾';
const originalEdition = process.env.SITE_EDITION;
const originalBackend = process.env.BACKEND_ID;
let application: ReturnType<typeof createApplication>;
let url: string;

test.use({ viewport: { width: 1440, height: 1000 } });

test.beforeAll(async () => {
  process.env.SITE_EDITION = 'global';
  process.env.BACKEND_ID = 'cloudflare';
  application = createApplication(':memory:');
  await new Promise<void>(resolve => application.http.listen(0, '127.0.0.1', resolve));
  const address = application.http.address();
  if (!address || typeof address === 'string') throw new Error('Missing test server address');
  url = `http://127.0.0.1:${address.port}`;
});

test.afterAll(async () => {
  try {
    await application?.close();
  } finally {
    if (originalEdition === undefined) delete process.env.SITE_EDITION;
    else process.env.SITE_EDITION = originalEdition;
    if (originalBackend === undefined) delete process.env.BACKEND_ID;
    else process.env.BACKEND_ID = originalBackend;
  }
});

function publish(room: Room) {
  room.version++;
  room.updatedAt = Date.now();
  application.store.save(room);
  application.rooms.rooms.set(room.code, room);
  // Pending options are private, so each socket needs its own projected snapshot.
  for (const socket of application.io.sockets.sockets.values()) {
    const identity = socket.data.identity;
    if (identity?.roomCode === room.code) {
      socket.emit('snapshot', application.rooms.view(room, identity.playerId));
    }
  }
}

function createRoom(phase: 'lobby' | 'race' | 'results' | 'finished') {
  const { identity: host } = application.rooms.create(HOST_NAME, 2, 0);
  const code = host.roomCode;
  const { identity: guest } = application.rooms.join(code, GUEST_NAME);
  const settling = phase === 'results' || phase === 'finished';
  const spectator = settling ? application.rooms.join(code, '观众', 'spectator').identity : undefined;
  if (phase !== 'lobby') {
    const room = structuredClone(application.rooms.get(code));
    const game = room.game;
    game.phase = phase;
    game.round = 1;
    game.track = 'boardwalks';
    game.racers = game.players.map((player, index) => ({
      id: `r${index}`, playerId: player.id, characterId: 'coach',
      position: settling ? TRACKS[game.track].finish : 8 + index,
      tripped: false, finished: settling, eliminated: false, flags: {},
      rank: settling ? index + 1 : undefined,
    }));
    game.baseTurnOrder = game.racers.map(racer => racer.id);
    game.currentRacerId = settling ? undefined : 'r0';
    if (settling) {
      const placements = game.racers.map(({ id, playerId, characterId }, index) => ({
        racerId: id, playerId, characterId, rank: index + 1, points: 2 - index,
      }));
      game.results = [{ round: game.round, placements }];
      game.players.forEach((player, index) => { player.score = placements[index]!.points; });
      room.pause = { playerId: host.playerId, at: Date.now(), remainingMs: null };
    }
    publish(room);
  }
  return { code, host, guest, spectator };
}

async function openRoom(page: Page, identity: Identity) {
  await page.addInitScript(identity => {
    const key = `magical-athlete:identity:cloudflare:${identity.roomCode}`;
    localStorage.setItem(key, JSON.stringify({ ...identity, backendId: 'cloudflare' }));
    localStorage.setItem('magical-athlete:low-quality', 'true');
    localStorage.setItem('magical-athlete:reduced-motion', 'true');
    localStorage.setItem('magical-athlete:muted', 'true');
  }, identity);
  const query = identity.role === 'spectator' ? '?spectate=1' : '';
  await page.goto(`${url}/room/C-${identity.roomCode}${query}`);
}

function setPending(code: string, pending: PendingChoice) {
  const room = structuredClone(application.rooms.get(code));
  room.game.pending = pending;
  publish(room);
}

function coachChoice(playerId: string, racerId: string, targetId: string): PendingChoice {
  return {
    id: `coach-${racerId}`, playerId, racerId, kind: 'coach',
    title: '教练：选择协助选手', optional: false, context: {},
    options: [{ id: targetId, label: '选择协助选手' }],
  };
}

for (const phase of ['results', 'finished'] as const) {
  test(`${phase} keeps settlement chrome available to the host and spectator`, async ({ browser, page }) => {
    const { code, host, spectator } = createRoom(phase);
    const spectatorContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    try {
      const watcher = await spectatorContext.newPage();
      await openRoom(watcher, spectator!);
      const spectatorChrome = watcher.getByTestId('results-chrome-bar');
      await expect(spectatorChrome).toBeVisible();
      await expect(spectatorChrome.getByTestId('room-pause-notice')).toBeVisible();
      await expect(spectatorChrome.getByRole('button', { name: '继续', exact: true })).toHaveCount(0);

      await openRoom(page, host);
      const chrome = page.getByTestId('results-chrome-bar');
      await expect(chrome).toBeVisible();
      const resume = chrome.getByRole('button', { name: '继续', exact: true });
      await expect(resume).toBeVisible();
      await resume.click();
      await expect.poll(() => application.rooms.get(code).pause).toBeUndefined();
      await expect(chrome.getByTestId('room-pause-notice')).toBeHidden();
      await expect(spectatorChrome.getByTestId('room-pause-notice')).toBeHidden();

      await chrome.getByTestId('presentation-settings').click();
      const menu = page.locator('#presentation-settings-panel');
      await expect(menu.getByRole('heading', { name: '比赛菜单', exact: true })).toBeVisible();
      await menu.getByText('更多操作', { exact: true }).click();
      await expect(menu.getByRole('button', { name: '退出房间', exact: true })).toBeVisible();
      await expect(menu.getByRole('button', { name: '返回游戏大厅', exact: true })).toHaveCount(0);
      await menu.getByRole('button', { name: '关闭比赛菜单', exact: true }).click();

      const roomURL = page.url();
      await chrome.getByRole('link', { name: '返回游戏大厅', exact: true }).click();
      await expect(page.getByRole('dialog', { name: '返回游戏大厅？', exact: true })).toBeVisible();
      await expect(page).toHaveURL(roomURL);
      const room = application.rooms.get(code);
      expect(room.game.phase).toBe(phase);
      expect(room.game.players.find(player => player.id === host.playerId)?.connected).toBe(true);
    } finally {
      await spectatorContext.close();
    }
  });
}

test('the race menu stays open and offers to yield when a host choice arrives', async ({ page }) => {
  const { code, host } = createRoom('race');
  await openRoom(page, host);
  await expect(page.getByTestId('animation-phase')).toBeVisible();
  await page.getByTestId('presentation-settings').click();
  const menu = page.locator('#presentation-settings-panel');
  await expect(menu.getByRole('heading', { name: '比赛菜单', exact: true })).toBeVisible();
  const openedMenu = await menu.elementHandle();

  setPending(code, coachChoice(host.playerId, 'r0', 'r1'));
  const alert = menu.getByTestId('menu-yield-alert');
  await expect(alert).toBeVisible();
  expect(await openedMenu.evaluate(element => element.isConnected)).toBe(true);
  await alert.getByTestId('menu-yield-return').click();
  await expect(menu).toBeHidden();

  const dock = page.getByTestId('skill-choice');
  await expect(dock).toBeVisible();
  await expect(dock.getByRole('button', { name: '选择协助选手', exact: true }))
    .toHaveAttribute('data-commit-mode', 'preview-confirm');

  setPending(code, {
    id: 'boardwalks-fork', playerId: host.playerId, racerId: 'r0', kind: 'track-branch',
    title: '在第8格前进：选择路线', optional: false, context: {},
    options: [{ id: '9', label: '进入第9格' }, { id: '31', label: '进入第31格' }],
  });
  await expect(dock).toHaveAttribute('data-choice-id', 'boardwalks-fork');
  for (const label of ['进入第9格', '进入第31格']) {
    const option = dock.getByRole('button', { name: label, exact: true });
    await expect(option).toBeVisible();
    await expect(option).toHaveAttribute('data-commit-mode', 'instant');
  }
});

test('the race status gives public choice context and collapsing the dock restores race order', async ({ page }) => {
  const { code, host, guest } = createRoom('race');
  await openRoom(page, host);
  const status = page.getByTestId('animation-phase').locator('.race-status-copy');
  const order = page.getByTestId('race-order-toggle');
  const dock = page.getByTestId('skill-choice');
  await expect(status).toBeVisible();

  setPending(code, coachChoice(guest.playerId, 'r1', 'r0'));
  await expect(status).toHaveText('等 2 号选择技能目标或选项', { useInnerText: true });
  await expect(dock).toBeHidden();
  await expect(order).toBeVisible();

  setPending(code, coachChoice(host.playerId, 'r0', 'r1'));
  await expect(dock).toBeVisible();
  const collapse = dock.getByRole('button', { name: '暂收看盘面', exact: true });
  await expect(collapse).toHaveAttribute('aria-expanded', 'true');
  await expect(order).toBeHidden();
  await collapse.click();
  await expect(dock.getByRole('button', { name: '继续选择', exact: true })).toHaveAttribute('aria-expanded', 'false');
  await expect(order).toBeVisible();
});

test('kicking a guest uses an HTML dialog and waits for confirmation', async ({ page }) => {
  const { code, host, guest } = createRoom('lobby');
  const browserDialogs: string[] = [];
  page.on('dialog', async dialog => {
    browserDialogs.push(`${dialog.type()}: ${dialog.message()}`);
    await dialog.dismiss();
  });
  await openRoom(page, host);
  await expect(page.locator('.room-bar .connection.is-online')).toBeVisible();
  await page.getByRole('button', { name: `踢出 ${GUEST_NAME}`, exact: true }).click();
  expect(browserDialogs).toEqual([]);
  const confirm = page.getByRole('dialog', { name: '踢出玩家？', exact: true }).and(page.locator('dialog[open]'));
  await expect(confirm).toBeVisible();
  expect(application.rooms.get(code).game.players.some(player => player.id === guest.playerId)).toBe(true);
  await confirm.getByRole('button', { name: '确认踢出', exact: true }).click();
  await expect.poll(() => application.rooms.get(code).game.players.map(player => player.id)).toEqual([host.playerId]);
  await expect(confirm).toBeHidden();
  expect(browserDialogs).toEqual([]);
});

test('overseas race chat preserves its trigger, restores focus and fades during stage exploration', async ({ page }) => {
  const { host } = createRoom('race');
  await openRoom(page, host);
  const community = page.getByTestId('room-community');
  const toggle = community.locator('.chat-toggle');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  const closedToggle = await toggle.elementHandle();
  await toggle.click();
  await expect(community).toHaveAttribute('data-chat-open', 'true');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  expect(await closedToggle.evaluate(element => element.isConnected)).toBe(true);

  const chat = community.getByTestId('room-chat');
  await chat.getByRole('button', { name: '收起聊天', exact: true }).click();
  await expect(chat).toBeHidden();
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(community).toHaveAttribute('data-chat-open', 'false');
  await expect(community).toHaveCSS('opacity', '1');

  await page.evaluate(() => { document.documentElement.dataset.stageExploring = 'true'; });
  await expect.poll(() => community.evaluate(element => Number(getComputedStyle(element).opacity)))
    .toBeLessThanOrEqual(0.15);
  await expect(community).toHaveCSS('opacity', '0.12');
});
