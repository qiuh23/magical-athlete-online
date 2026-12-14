import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { advanceChatNotices, appendChatNotices, CHAT_NOTICE_CONFIG, pauseChatNotices, resumeChatNotices } from '../src/client/chat-notices.js';
import { ChoiceDock } from '../src/client/ChoiceDock.js';
import { DiscardUnsavedModal, EndRoomModal, KickPlayerModal, LeaveRoomModal, LobbyReturnModal, TransferHostModal } from '../src/client/chrome/ConfirmModals.js';
import { TRACKS } from '../src/shared/tracks.js';
import type { PendingChoiceView, RoomView } from '../src/shared/types.js';
import { buildDecisionContract, classifyOptionCommitMode } from '../src/client/ui/decision-contract.js';
import { projectUiViewModel, type UiViewModelInput } from '../src/client/ui/ui-viewmodel.js';
import { guardDrawerExit, initialOverlayState, overlayReducer, OverlayProvider, type OverlayAction } from '../src/client/ui/overlay-manager.js';

const room: RoomView = {
  code: 'ABC234', version: 2, hostId: 'p0', selfId: 'p0', role: 'player', maxPlayers: 3, timeoutSeconds: 0,
  deadline: 1000, phase: 'race', round: 1, track: 'mild', logs: [], results: [], rulesStatus: 'test',
  players: [0, 1, 2].map(seat => ({
    id: `p${seat}`, name: `玩家${seat + 1}`, seat, color: '#abc', score: 0, handCount: 0,
    used: [], selected: false, connected: true, ready: true,
  })),
  currentRacerId: 'r0',
  racers: ['banana', 'coach', 'cheerleader'].map((characterId, index) => ({
    id: `r${index}`, playerId: `p${index}`, characterId, position: index + 1,
    tripped: false, finished: false, eliminated: false, flags: {},
  })),
};
const pending: PendingChoiceView = {
  id: 'branch', playerId: 'p0', racerId: 'r0', kind: 'track-branch', title: '私有题目', optional: false,
  options: [{ id: '2', label: '进入第2格', targetNode: 2, remainingSteps: 8 }],
};
const pause = { at: 1, playerId: 'p0', remainingMs: 100 };
const continuation = { id: 'vote', stage: 'voting' as const, round: 1, voters: ['p0'], accepted: [], deadline: 200, seen: [] };
const presentation = { displayRoom: null, playing: false, paused: false };
function project(snapshot: RoomView | null, overrides: Partial<UiViewModelInput> = {}) {
  return projectUiViewModel({
    room: snapshot, presentation, connection: 'online', connectionError: '', code: '', busy: false,
    identity: { roomCode: room.code, playerId: room.selfId, token: '' }, turnBaseline: snapshot, canCloseRoom: true,
    ...overrides,
  });
}

test('route and roll overrides precede target and cost confirmation', () => {
  const contract = buildDecisionContract({ ...room, pending }, room.racers, true)!;
  assert.equal(contract.commitModeSummary, 'instant-route');
  assert.equal(contract.commitModeBadge, '即点即走');
  assert.equal(contract.optionById.get('2')?.confirmText, undefined);
  assert.equal(contract.options[0].consequenceSummary, '去第2格 · 剩8步');
  assert.deepEqual([...contract.boardHighlightNodes], [2]);
  const highImpact = { id: 'use', label: '选择', pointCost: 1, targetNode: 0 };
  const classify = (kind: string, id = 'use') => classifyOptionCommitMode({ ...pending, kind }, { ...highImpact, id }, room.racers, room.track);
  for (const kind of ['track-branch', 'duel-roll', 'reroll']) assert.equal(classify(kind), 'instant');
  for (const id of ['no', 'pass', 'keep', 'roll']) assert.equal(classify('flip-flop', id), 'instant');
  assert.equal(classify('track-place'), 'preview-confirm');
});

test('private target contracts remain inspectable when blocked and refer to displayed positions', () => {
  const swap = { ...pending, kind: 'flip-flop', options: [{ id: 'r1', label: '换位' }, { id: 'skip', label: '放弃' }] };
  const racers = room.racers.map(racer => racer.id === 'r1' ? { ...racer, position: 19 } : racer);
  const contract = buildDecisionContract({ ...room, pending: swap }, racers, false)!;
  assert.equal(contract.commitModeBadge, '预选后确认');
  assert.deepEqual(contract.options.map(o => [o.category, o.commitMode, o.actionable]), [
    ['swap', 'preview-confirm', false], ['pass', 'instant', false],
  ]);
  assert.equal(contract.optionById.get('r1'), contract.options[0]);
  assert.match(contract.options[0].confirmText!, /2号19格/);
  assert.deepEqual([...contract.boardHighlightRacerIds], ['r1']);
  assert.equal(buildDecisionContract({ ...room, pending: swap, role: 'spectator' }, racers, true), null);
  assert.equal(buildDecisionContract({ ...room, pending: swap, selfId: 'p1' }, racers, true), null);
});

test('selection authority requires the eligible seat and every connectivity and playback gate', () => {
  const draft = { batch: 0, cursor: 0, market: [], order: ['p0', 'p1'] };
  const stages: [RoomView, string, string][] = [
    [{ ...room, phase: 'draft', draft }, 'draft', 'draft'],
    [{ ...room, phase: 'draft', mode: 'practice' }, 'practiceTeam', 'practice-team'],
    [{ ...room, phase: 'selection' }, 'selection', 'select'],
  ];
  for (const [snapshot, stage, kind] of stages) {
    const vm = project(snapshot);
    assert.equal(vm.stageMode, stage);
    assert.equal(vm.chromeMode, 'selection');
    assert.equal(vm.turnAuthority.actionKind, kind);
    assert.equal(vm.turnAuthority.canActInSelection, true);
    for (const blocked of [
      project(snapshot, { busy: true }), project(snapshot, { connection: 'offline' }), project(snapshot, { turnBaseline: null }),
      project({ ...snapshot, authorityOnline: false }), project({ ...snapshot, pause }), project({ ...snapshot, continuation }),
      project({ ...snapshot, role: 'spectator' }), project({ ...snapshot, closedAt: 5 }),
      project(snapshot, { presentation: { ...presentation, playing: true } }),
      project(snapshot, { presentation: { ...presentation, displayRoom: room } }),
    ]) {
      assert.equal(blocked.turnAuthority.isMyActionableTurn, false);
      assert.equal(blocked.turnAuthority.canActInSelection, false);
      assert.ok(blocked.turnAuthority.blockedLabel);
    }
  }
  assert.equal(project({ ...room, phase: 'draft', draft: { ...draft, cursor: 1 } }).turnAuthority.canActInSelection, false);
  const players = room.players.map(p => ({ ...p, selected: true }));
  assert.equal(project({ ...room, phase: 'selection', players }).turnAuthority.canActInSelection, false);
});

test('a live decision cannot leak into a beat or through a lagging event cursor', () => {
  const live = { ...room, pending, waitingPrompt: pending, logs: [{ id: 3, type: 'turn', text: '' }] };
  const vm = project(live, { presentation: {
    ...presentation, displayRoom: live, playing: true,
    beat: { key: 'earlier', kind: 'dice', source: 'r1', targets: [], motions: [], events: [], durationMs: 500 },
  } });
  assert.equal(vm.turnAuthority.isMyLiveTurn, true);
  assert.equal(vm.turnAuthority.isMyActionableTurn, false);
  assert.equal(vm.turnAuthority.blockedReason, 'replaying');
  assert.equal(vm.clockAlignment.activeDisplayRacerId, 'r1');
  assert.deepEqual(vm.turnAuthority.publicStatus, {
    shortText: '正在掷骰', fullText: '正在掷骰', portraitId: 'coach', isPlayback: true, isWaitingPrompt: false,
  });
  const lag = project(live, { presentation: { ...presentation, state: { version: room.version, eventCursor: 2 } } });
  for (const blocked of [lag, vm]) {
    assert.equal(blocked.turnAuthority.ownChoiceKey, null);
    assert.equal(blocked.turnAuthority.turnKey, null);
    assert.equal(blocked.turnAuthority.publicStatus.isWaitingPrompt, false);
    assert.equal(blocked.decisionContract, null);
  }
  const current = project(live);
  assert.equal(current.turnAuthority.publicStatus.shortText, '你来选 · 选择路线');
  assert.equal(current.turnAuthority.turnKey, 'ABC234:1:choice:branch');
  assert.equal(current.decisionContract?.options[0].actionable, true);
  assert.equal(project({ ...live, pause }).decisionContract?.options[0].actionable, false);
});

test('public status shows the action verb and operator without private choice text', () => {
  assert.equal(project(room).turnAuthority.publicStatus.shortText, '1号 · 香蕉行动');
  assert.equal(project(room).turnAuthority.canRoll, true);
  for (const [playerId, kind, label] of [['p2', 'flip-flop', '等 3 号选择换位目标'], ['p1', 'cheerleader', '等 2 号助威']]) {
    const { turnAuthority } = project({ ...room, waitingPrompt: { playerId, kind } });
    assert.equal(turnAuthority.publicStatus.shortText, label);
    assert.match(turnAuthority.publicStatus.fullText, /等待 玩家/);
    assert.equal(turnAuthority.canRoll, false);
  }
});

test('room lifecycle preserves result controls and limits host actions during continuation', () => {
  assert.equal(project(null, { identity: null }).stageMode, 'home');
  assert.equal(project(null).stageMode, 'restoring');
  assert.equal(project(room, { connection: 'kicked' }).stageMode, 'terminal');
  const results = { ...room, phase: 'results' as const, backendId: 'aliyun' as const };
  const paused = project({ ...results, pause });
  assert.equal(paused.externalCode, 'A-ABC234');
  assert.equal(paused.chromeMode, 'results');
  assert.equal(paused.pauseState.canResume, true);
  const vote = project({ ...results, pause, continuation });
  assert.equal(vote.turnAuthority.blockedReason, 'voting');
  assert.equal(vote.roleState.canResume, false);
  assert.equal(vote.roleState.canCloseRoom, true);
  const completed = project({ ...results, continuation: { ...continuation, stage: 'results' } });
  assert.equal(completed.continuationState.resultsVisibleForContinuation, true);
  assert.equal(completed.turnAuthority.isMyActionableTurn, false);
});

test('the overlay stack replaces only matching tops and reset clears room state', () => {
  const actions: OverlayAction[] = [
    { type: 'OPEN_MODAL', modal: { kind: 'rules' } },
    { type: 'OPEN_MODAL', modal: { kind: 'character-detail', id: 'banana' } },
    { type: 'OPEN_MODAL', modal: { kind: 'character-detail', id: 'coach' } },
    { type: 'OPEN_BOARD_POPOVER', popover: 'minimap' },
    { type: 'OPEN_BOARD_POPOVER', popover: 'order' },
  ];
  const state = actions.reduce(overlayReducer, initialOverlayState);
  assert.equal(state.boardPopover, 'order');
  assert.equal(state.modalDepth, 2);
  assert.deepEqual(state.modalStack.at(-1), { kind: 'character-detail', id: 'coach' });
  assert.equal(overlayReducer(state, { type: 'CLOSE_MODAL' }).modalDepth, 1);
  assert.deepEqual(overlayReducer(state, { type: 'RESET_FOR_ROOM' }), initialOverlayState);
});

test('a choice alerts the open drawer and guarded navigation waits for explicit discard', () => {
  let state = overlayReducer(initialOverlayState, { type: 'OPEN_BOARD_POPOVER', popover: 'order' });
  const dispatch = (action: OverlayAction) => { state = overlayReducer(state, action); };
  dispatch({ type: 'OPEN_DRAWER', drawer: 'room-menu' });
  const alert = { choiceId: pending.id, label: '轮到你了' };
  dispatch({ type: 'SET_MENU_YIELD_ALERT', alert });
  assert.equal(state.boardPopover, null);
  assert.equal(state.drawer, 'room-menu');
  assert.equal(state.menuYieldAlert, alert);
  assert.equal(overlayReducer(state, { type: 'SET_MENU_YIELD_ALERT', alert: null }).menuYieldAlert, null);
  let submitting = true;
  const panel = { querySelector: (selector: string) => selector.includes('unsaved') || submitting ? {} : null } as unknown as HTMLElement;
  const navigate = () => dispatch({ type: 'OPEN_BOARD_POPOVER', popover: 'minimap' });
  assert.equal(guardDrawerExit(panel, dispatch, navigate), false);
  assert.equal(state.modalDepth, 0);
  submitting = false;
  assert.equal(guardDrawerExit(panel, dispatch, navigate), false);
  assert.equal(state.drawer, 'room-menu');
  assert.equal(state.menuYieldAlert, alert);
  const confirm = state.modalStack.at(-1);
  assert.ok(confirm?.kind === 'confirm-discard-unsaved');
  confirm.onConfirm();
  assert.equal(state.modalDepth, 0);
  assert.equal(state.drawer, null);
  assert.equal(state.menuYieldAlert, null);
  assert.equal(state.boardPopover, 'minimap');
});

const clientSource = (path: string) => readFileSync(new URL('../src/client/' + path, import.meta.url), 'utf8');
const noop = () => {};

// Node SSR reads the same Markdown as Vite and skips stylesheets.
async function loadWithViteAssets<T>(load: () => Promise<T>): Promise<T> {
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier.startsWith('.') && context.parentURL) {
        if (specifier.endsWith('.css')) return { url: 'data:text/javascript,export%20{}', shortCircuit: true };
        if (specifier.endsWith('.md?raw')) {
          const url = new URL(specifier.slice(0, -4), context.parentURL);
          const source = 'export default ' + JSON.stringify(readFileSync(url, 'utf8'));
          return { url: 'data:text/javascript,' + encodeURIComponent(source), shortCircuit: true };
        }
      }
      return nextResolve(specifier, context);
    },
  });
  try {
    return await load();
  } finally {
    hooks.deregister();
  }
}

test('paused results and finished chrome retain navigation and allow only the host to resume', async () => {
  const { ResultsChromeBar } = await loadWithViteAssets(() => import('../src/client/chrome/RoomShell.js'));
  for (const phase of ['results', 'finished'] as const) {
    const paused = { ...room, phase, pause, backendId: 'aliyun' as const };
    for (const viewer of [
      paused,
      { ...paused, selfId: 'p1' },
      { ...paused, role: 'spectator' as const },
    ]) {
      const vm = project(viewer);
      const chrome = createElement(ResultsChromeBar, {
        vm, room: viewer, lobbyURL: '/lobby/', leavingBusy: false, unreadLogs: 0,
        onRequestLobby: noop, onCopyCode: noop, reconnect: noop, act: async () => true,
      });
      const markup = renderToStaticMarkup(createElement(OverlayProvider, { roomKey: room.code, children: chrome }));
      assert.match(markup, /data-testid="results-chrome-bar"/);
      assert.match(markup, /<a[^>]*class="lobby-return-chip[^"]*"[^>]*href="\/lobby\/"[^>]*aria-label="返回游戏大厅"/);
      assert.match(markup, /<button[^>]*class="room-code-chip[^"]*"[^>]*aria-label="复制房间码"[^>]*><span>A-ABC234<\/span>/);
      assert.match(markup, /<button[^>]*data-testid="presentation-settings"/);
      assert.match(markup, /data-testid="room-pause-notice"[^>]*>.*<span>已暂停<\/span>/);
      const resume = /<button\b[^>]*>继续<\/button>/;
      if (viewer === paused) {
        assert.match(markup, resume, phase + ' host');
        assert.doesNotMatch(markup, /<button\b[^>]*\bdisabled\b[^>]*>继续<\/button>/);
      } else {
        assert.doesNotMatch(markup, resume, phase + ' ' + viewer.role);
      }
    }
  }
});

test('rules show fixed nicknames domestically and one pausable chat preview overseas', async () => {
  const { RulesContent } = await loadWithViteAssets(() => import('../src/client/RulesContent.js'));
  const domestic = renderToStaticMarkup(createElement(RulesContent, { cnSite: true }));
  assert.match(domestic, /固定体育词库随机生成昵称/);
  assert.match(domestic, /入场后昵称固定/);
  assert.doesNotMatch(domestic, /聊天|房间交流|修改(?:一次|个人)?昵称|改名|重命名|举报|昵称和房间号/);
  const overseas = renderToStaticMarkup(createElement(RulesContent, { cnSite: false }));
  assert.match(overseas, /最新\s*1\s*条可点击预览，约\s*8\s*秒后消退/);
  assert.match(overseas, /悬停或聚焦时暂停计时/);
  assert.match(overseas, /点击预览或聊天按钮即可展开完整聊天记录/);
  assert.doesNotMatch(overseas, /电脑最多|手机最多|固定体育词库|入场后昵称固定/);
});

test('pausing a chat preview preserves its remaining lifetime past the old deadline', () => {
  const now = 1_000;
  const message = { id: 1, senderId: 'p1', senderName: '玩家2', text: '你好', sentAt: now, kind: 'player' as const };
  const active = appendChatNotices([], [message], room.selfId, now, 1);
  assert.equal(active[0].expiresAt, now + 8_000);
  const hovered = pauseChatNotices(active, now + 2_750);
  assert.equal(hovered[0].remainingMs, 5_250);
  assert.equal(active[0].remainingMs, undefined);
  const held = advanceChatNotices(pauseChatNotices(hovered, 25_000), 25_000, 1);
  assert.deepEqual(held, hovered);

  const resumed = resumeChatNotices(held, 26_000);
  const expiry = 31_250;
  assert.equal(resumed[0].expiresAt, expiry);
  assert.equal(Object.hasOwn(resumed[0], 'remainingMs'), false);
  assert.deepEqual(resumeChatNotices(resumed, 27_000), resumed);
  assert.equal(advanceChatNotices(resumed, expiry - 1, 1)[0].leaving, false);
  const leaving = advanceChatNotices(resumed, expiry, 1);
  assert.equal(leaving[0].leaving, true);
  assert.deepEqual(pauseChatNotices(leaving, expiry + 1), leaving);
  assert.deepEqual(advanceChatNotices(leaving, expiry + CHAT_NOTICE_CONFIG.exitMs, 1), []);
});

test('room chat keeps its toggle mounted and fades only closed race chat during exploration', () => {
  const chat = clientSource('RoomChat.tsx');
  assert.equal((chat.match(/className="chat-toggle"/g) ?? []).length, 1);
  assert.match(chat, /return createPortal\(<aside[^\n]*data-chat-open=\{open \? 'true' : 'false'\}[^\n]*>\s*<button ref=\{toggle\} type="button" className="chat-toggle"[^>]*aria-expanded=\{open\}[^>]*onClick=\{\(\) => setOpen\(value => !value\)\}/);
  assert.match(chat, /\{open && <section[^>]*id="room-chat-panel"/);
  assert.match(chat, /const paused = hovering \|\| focused \|\| hidden/);
  assert.match(chat, /onPointerEnter=\{\(\) => setHovering\(true\)\} onPointerLeave=\{\(\) => setHovering\(false\)\}/);
  assert.match(chat, /onFocus=\{\(\) => setFocused\(true\)\} onBlur=\{[^\n]*setFocused\(false\)/);
  assert.match(chat, /paused \? pauseChatNotices\(current, now\) : resumeChatNotices\(current, now\)/);
  assert.match(chat, /appendChatNotices\(previous, fresh, room\.selfId, now, 1\)/);
  assert.match(clientSource('community.css'), /html\[data-stage-exploring="true"\] body > \.room-community\.in-race\[data-chat-open="false"\]\s*\{[^}]*opacity:\s*0\.12;/);
});

const confirmProps = { onClose: noop, onConfirm: noop };

test('room confirmations render native, labelled dialogs with their own actions', () => {
  const memberRoom = { ...room, selfId: 'p1' };
  const cases = [
    { element: createElement(KickPlayerModal, { ...confirmProps, playerName: '玩家2' }), title: '踢出玩家？', action: '确认踢出', copy: /确认将「玩家2」踢出房间/ },
    { element: createElement(TransferHostModal, { ...confirmProps, playerName: '玩家2' }), title: '转交房主？', action: '确认转交', copy: /确认将房主转交给「玩家2」/ },
    { element: createElement(LeaveRoomModal, { ...confirmProps, room: memberRoom, roleState: project(memberRoom).roleState, onEnd: noop }), title: '退出房间？', action: '确认退出房间', copy: /退出房间后将离开当前席位/, forbidden: />解散房间<\/button>/ },
    { element: createElement(LeaveRoomModal, { ...confirmProps, room, roleState: project(room).roleState, onEnd: noop }), title: '退出房间？', action: '解散房间', copy: /退出，保留房间[\s\S]*解散，立即关闭/, extraAction: />确认退出房间<\/button>/ },
    { element: createElement(EndRoomModal, { ...confirmProps, canCloseRoom: true }), title: '解散房间？', action: '解散房间', copy: /所有玩家都会退出/ },
    { element: createElement(LobbyReturnModal, { lobbyURL: '/lobby/', busy: false, isComputeHost: false, onClose: noop }), title: '返回游戏大厅？', action: '确认返回游戏大厅', copy: /当前房间与座位保留/ },
    { element: createElement(DiscardUnsavedModal, confirmProps), title: '放弃未保存的修改？', action: '放弃修改', copy: /本次修改将不会保存/ },
  ];
  for (const { element, title, action, copy, forbidden, extraAction } of cases) {
    const html = renderToStaticMarkup(element);
    const dialog = html.match(/<dialog\b[^>]*aria-labelledby="([^"]+)"[^>]*aria-describedby="([^"]+)"/);
    assert.ok(dialog, title);
    assert.equal((html.match(/<dialog\b/g) ?? []).length, 1);
    assert.ok(html.includes('<h2 id="' + dialog[1] + '">' + title + '</h2>'));
    assert.ok(html.includes('<p id="' + dialog[2] + '">'));
    assert.match(html, copy, title);
    assert.match(html, new RegExp('<button\\b[^>]*>' + action + '</button>'), title);
    if (forbidden) assert.doesNotMatch(html, forbidden);
    if (extraAction) assert.match(html, extraAction);
  }
});

test('room UI uses native confirmation components without window.confirm', () => {
  for (const file of ['App.tsx', 'views/LobbyView.tsx', 'chrome/RoomMenuDrawer.tsx', 'chrome/ConfirmModals.tsx', 'views/ResultsView.tsx']) {
    assert.doesNotMatch(clientSource(file), /\bwindow\s*(?:\.\s*confirm\b|\[\s*['"]confirm['"]\s*\])/, file);
  }
});

test('choice dock renders instant routes and explicit preselection for targets, costs and swaps', () => {
  const branch = Object.values(TRACKS.boardwalks.edges!).find(targets => targets.length > 1);
  assert.ok(branch);
  const routeRoom = {
    ...room, track: 'boardwalks' as const,
    pending: { ...pending, options: branch.map(node => ({ id: String(node), label: '进入第' + node + '格', targetNode: node })) },
  };
  const renderDock = (view: RoomView, selectedOptionId?: string) => renderToStaticMarkup(createElement(ChoiceDock, {
    room: view, busy: false, isMyTurn: true, act: noop, onDetail: noop, selectedOptionId,
  }));
  const route = renderDock(routeRoom);
  assert.match(route, /data-testid="skill-choice"[^>]*data-commit-mode="instant-route"/);
  assert.match(route, />即点即走<\/span>/);
  assert.equal((route.match(/<button[^>]*data-commit-mode="instant"[^>]*class="[^"]*choice-dock-route/g) ?? []).length, branch.length);
  assert.doesNotMatch(route, /class="choice-dock-confirm-submit"/);

  const cases: { kind: string; option: PendingChoiceView['options'][number] }[] = [
    { kind: 'track-place', option: { id: '9', label: '选择第9格', targetNode: 9 } },
    { kind: 'thirds-pay', option: { id: 'use', label: '支付1分', pointCost: 1 } },
    { kind: 'flip-flop', option: { id: 'r1', label: '换位', targetRacerId: 'r1' } },
  ];
  for (const { kind, option } of cases) {
    const view = { ...room, pending: { ...pending, kind, options: [option] } };
    const markup = renderDock(view);
    assert.match(markup, /data-testid="skill-choice"[^>]*data-commit-mode="mixed-confirm"/, kind);
    assert.match(markup, />预选后确认<\/span>/, kind);
    assert.match(markup, /<button[^>]*data-commit-mode="preview-confirm"/, kind);
    assert.doesNotMatch(markup, /class="choice-dock-confirm-submit"/, kind);
    assert.match(renderDock(view, option.id), /<button[^>]*class="choice-dock-confirm-submit"/, kind);
  }
});

test('room shell, drawer, lobby and confirmations never mount legacy server choices', () => {
  for (const file of ['App.tsx', 'chrome/RoomMenuDrawer.tsx', 'views/LobbyView.tsx', 'chrome/ConfirmModals.tsx', 'chrome/RoomShell.tsx']) {
    assert.doesNotMatch(clientSource(file), /\bServerChoices\b/, file);
  }
});
