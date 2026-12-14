import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { computeHudSafeArea, intersectHudViewport } from '../src/client/useRaceHudGeometry.js';
import { guardNextPointerClick } from '../src/client/race-menu-dismissal.js';
import { cameraFrame } from '../src/client/scene/camera.js';
import { RoomConfigFields, RoomConfigPanel } from '../src/client/RoomConfig.js';
import { TrackPreview } from '../src/client/TrackPreview.js';
import { characterTimingTags } from '../src/client/CharacterFilters.js';
import { filterRoundCategoryEvents } from '../src/client/EventLog.js';
import { presentedPlayers, type PresentationBeat } from '../src/client/presentation.js';
import { CHARACTERS } from '../src/shared/characters.js';
import { legacyRoomConfig } from '../src/shared/room-config.js';
import { presetCompetition } from '../src/shared/competition.js';
import type { GameEvent, RoomView } from '../src/shared/types.js';

const baseRoom = (patch: Partial<RoomView> = {}): RoomView => ({
  code: 'PHASE4', version: 1, hostId: 'p0', selfId: 'p0', maxPlayers: 4,
  timeoutSeconds: 120, deadline: null, phase: 'lobby', round: 1, track: 'whirly-world',
  rulesStatus: '',
  config: { ...legacyRoomConfig('original'), competition: presetCompetition('official') },
  players: [
    { id: 'p0', name: '房主甲', seat: 0, color: '#254de4', score: 8, connected: true, ready: true, handCount: 0, used: [], selected: false },
    { id: 'p1', name: '朋友乙', seat: 1, color: '#f44735', score: 3, connected: true, ready: true, handCount: 0, used: [], selected: false },
  ],
  racers: [
    { id: 'r0', playerId: 'p0', characterId: 'banana', position: 10, tripped: false, finished: false, eliminated: false, flags: {} },
    { id: 'r1', playerId: 'p1', characterId: 'hare', position: 6, tripped: false, finished: false, eliminated: false, flags: {} },
  ],
  results: [{
    round: 1,
    placements: [
      { racerId: 'r0', playerId: 'p0', characterId: 'banana', rank: 1, points: 5 },
      { racerId: 'r1', playerId: 'p1', characterId: 'hare', rank: 2, points: 3 },
    ],
    scores: [
      { playerId: 'p0', placement: 5, map: 2, skill: 1, event: 0, total: 8 },
      { playerId: 'p1', placement: 3, map: 0, skill: 0, event: 0, total: 3 },
    ],
  }],
  logs: [],
  ...patch,
});

test('Safe-Area HUD geometry computes real board viewport and drives cameraFrame margins', () => {
  const desktop = computeHudSafeArea({ viewportWidth: 1440, viewportHeight: 900, northBottom: 50, statusBottom: 44, southTop: 844 });
  assert.deepEqual(desktop, { top: 50, bottom: 56, left: 16, right: 16, width: 1408, height: 794 });
  const short = computeHudSafeArea({ viewportWidth: 568, viewportHeight: 320, northBottom: 80, statusBottom: 160, southTop: 182 });
  assert.deepEqual(short, { top: 51, bottom: 51, left: 8, right: 8, width: 552, height: 218 });
  const observer = readFileSync(new URL('../src/client/useRaceHudGeometry.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(observer, /querySelector[^\n]*board-minimap/);
  const tight = cameraFrame([], false, 1440, 900, true, undefined, false, 'mild', { top: 220, bottom: 220, left: 40, right: 40 });
  const roomy = cameraFrame([], false, 1440, 900, true, undefined, false, 'mild', { top: 64, bottom: 80, left: 20, right: 20 });
  assert.ok(roomy.zoom > tight.zoom, 'measured safe-area insets dynamically adjust camera framing');
});

test('landscape chat previews stay anchored to the trigger while the dock reserves their rail', () => {
  const dockCss = readFileSync(new URL('../src/client/choice-dock.css', import.meta.url), 'utf8');
  assert.doesNotMatch(dockCss, /left:\s*250px/);
  assert.match(dockCss, /@media \(width > 640px\) and \(max-width: 1024px\), \(orientation: landscape\) and \(max-height: 600px\)\s*\{\s*body:has\(> \.room-community\.in-race\.is-open, > \.room-community\.in-race \.chat-notice-region\) \.immersive-race \.floating-choice\.race-choice-dock\s*\{[^}]*left: calc\(var\(--chat-side\) \+ var\(--chat-width\) \+ 8px\)/);
  assert.doesNotMatch(dockCss, /body(?:\:has\([^\n]+\))?\s*>\s*\.room-community[^{}]*\{/);
  const communityCss = readFileSync(new URL('../src/client/community.css', import.meta.url), 'utf8');
  assert.match(communityCss, /body > \.room-community\.in-race \{ left: var\(--chat-side\); right: auto; \}/);
  assert.match(communityCss, /body > \.room-community\.in-race :is\(\.room-chat, \.chat-notice-region\) \{ left: 0; right: auto; \}/);
  const chatTsx = readFileSync(new URL('../src/client/RoomChat.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(chatTsx, /useRaceHudGeometry/, 'RoomChat must not duplicate HUD geometry measurement');
  assert.match(chatTsx, /suppressNotices/);
});

test('HUD safe area intersects the visual viewport with the stage and keeps visual clipping outside the camera cap', () => {
  const stage = { left: 10, top: 24, width: 375, height: 788 };
  const visual = { offsetLeft: 30, offsetTop: 80, width: 320, height: 280 };
  const viewport = intersectHudViewport(stage, visual);
  assert.deepEqual(viewport, { left: 20, top: 56, width: 320, height: 280 });
  assert.deepEqual(computeHudSafeArea({
    viewportLeft: viewport.left, viewportTop: viewport.top, viewportWidth: viewport.width, viewportHeight: viewport.height,
    stageWidth: stage.width, stageHeight: stage.height, northBottom: 48, statusBottom: 70, southTop: 260,
  }), { top: 70, bottom: 497, left: 28, right: 43, width: 304, height: 221 });
  assert.deepEqual(intersectHudViewport(stage, { ...visual, offsetLeft: 0, offsetTop: 0, width: 500, height: 900 }),
    { left: 0, top: 0, width: 375, height: 788 });
});

test('a stage popover click guard survives a long press, and does not swallow another gesture', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const doc = new EventTarget();
  const fire = (type: string, pointerId: number, detail = 1) => {
    const event = Object.assign(new Event(type, { cancelable: true }), { pointerId, detail });
    return !doc.dispatchEvent(event);
  };
  guardNextPointerClick(doc as Document, 1);
  t.mock.timers.tick(600);
  fire('pointerup', 1);
  assert.equal(fire('click', 2), false);
  assert.equal(fire('click', 1, 0), false);
  assert.equal(fire('click', 1), true);

  guardNextPointerClick(doc as Document, 2);
  fire('pointercancel', 2);
  t.mock.timers.tick(400);
  assert.equal(fire('click', 2), false);

  guardNextPointerClick(doc as Document, 3);
  fire('pointerdown', 4);
  assert.equal(fire('click', 3), false);
  const cleanup = guardNextPointerClick(doc as Document, 4);
  fire('pointerup', 4);
  cleanup();
  assert.equal(fire('click', 4), false);
});

test('tiered RoomConfigFields folds advanced maps/packs/events on first screen, and Lobby shows readable summary for non-host', () => {
  const config = { ...legacyRoomConfig('original'), competition: presetCompetition('official') };
  const tieredHtml = renderToStaticMarkup(createElement(RoomConfigFields, { config, onChange() {}, tiered: true, players: 4 }));
  assert.match(tieredHtml, /data-testid="config-advanced"/);
  assert.doesNotMatch(tieredHtml, /data-testid="config-advanced"[^>]*\bopen\b/);
  assert.match(tieredHtml, /高级规则与扩展/);

  // Non-host in lobby sees readable summary, never disabled form inputs.
  const guestHtml = renderToStaticMarkup(createElement(RoomConfigPanel, { room: baseRoom({ selfId: 'p1' }), busy: false, act() {} }));
  assert.match(guestHtml, /race-menu-config-summary/);
  assert.doesNotMatch(guestHtml, /<fieldset|<input|<select/);

  // Host in lobby defaults to summary with one-click edit button.
  const hostHtml = renderToStaticMarkup(createElement(RoomConfigPanel, { room: baseRoom({ selfId: 'p0' }), busy: false, act() {} }));
  assert.match(hostHtml, /race-menu-config-summary/);
  assert.match(hostHtml, /<summary>.*data-testid="edit-room-config"[^>]*>修改<\/button>/);
  assert.doesNotMatch(hostHtml, /<details[^>]*is-lobby-rules[^>]*\bopen=/);
  assert.doesNotMatch(guestHtml, /data-testid="edit-room-config"/);
});

test('TrackPreview renders compact single-row strip with portal pairs folded inside details', () => {
  const html = renderToStaticMarkup(createElement(TrackPreview, { room: { track: 'whirly-world', round: 2 } }));
  assert.match(html, /class="selection-track-bar"/);
  assert.match(html, /data-testid="selection-track-details"/);
  assert.doesNotMatch(html, /data-testid="selection-track-details"[^>]*\bopen\b/);
  assert.match(html, /传送配对/);
  assert.match(html, /portal-pair-list/);
});

test('character timing tags cover all characters and filterRoundCategoryEvents maps score chips to round events', () => {
  for (const card of CHARACTERS) {
    const tags = characterTimingTags(card);
    assert.ok(tags.length >= 1 && tags.every(tag => tag.label.length > 0), card.id);
  }
  const events: GameEvent[] = [
    { id: 1, type: 'reveal', text: '房主甲：香蕉，朋友乙：兔子' },
    { id: 2, type: 'score', source: 'r0', scoreDelta: 2, cause: 'track-star', text: '房主甲 +2分（赛道星格）' },
    { id: 3, type: 'score', source: 'r0', scoreDelta: 1, text: '房主甲 +1分（技能）' },
    { id: 4, type: 'finish', source: 'r0', text: '房主甲的香蕉获得第1名，+5分' },
  ];
  const room = baseRoom({ logs: events });
  assert.equal(filterRoundCategoryEvents(events, room, { round: 1, playerId: 'p0', playerName: '房主甲', category: 'map', label: '地图' }).matched.length, 1);
  assert.equal(filterRoundCategoryEvents(events, room, { round: 1, playerId: 'p0', playerName: '房主甲', category: 'skill', label: '技能' }).matched.length, 1);
  assert.equal(filterRoundCategoryEvents(events, room, { round: 1, playerId: 'p0', playerName: '房主甲', category: 'placement', label: '名次' }).matched.length, 1);
  assert.equal(filterRoundCategoryEvents(events, room, { round: 1, playerId: 'p1', playerName: '朋友乙', category: 'map', label: '地图' }).matched.length, 0);
});

test('Lobby pre-selects configured threePlayerMode and Results guards unsaved rematch drafts', () => {
  const lobby = readFileSync(new URL('../src/client/views/LobbyView.tsx', import.meta.url), 'utf8');
  const results = readFileSync(new URL('../src/client/views/ResultsView.tsx', import.meta.url), 'utf8');
  const shell = readFileSync(new URL('../src/client/chrome/RoomShell.tsx', import.meta.url), 'utf8');
  const selection = readFileSync(new URL('../src/client/views/SelectionViews.tsx', import.meta.url), 'utf8');
  assert.match(lobby, /const preferred = room\.config\?\.threePlayerMode \?\? 'single'/);
  assert.match(lobby, /useState<ThreePlayerMode>\(preferred\)/);
  assert.match(lobby, /setThreePlayerMode\(preferred\), \[room\.code, isHost, room\.players\.length, preferred\]/);
  assert.doesNotMatch(lobby, /setThreePlayerMode\(undefined\)|确认三人玩法|className="lobby-invite"/);
  assert.match(lobby, /threePlayers \? \{ type: 'start', threePlayerMode \}/);
  assert.match(results, /if \(configDraft\?\.dirty\) \{ setRematchConfirmOpen\(true\); return; \}\s*void act\(\{ type: 'rematch' \}\)/);
  assert.match(results, /rematchConfirmOpen && finished && !room\.continuation && <Modal/);
  assert.match(results, /下一局设置尚未保存/);
  assert.match(results, /onClick=\{saveAndRematch\}>保存新设置并重开/);
  assert.match(results, /onClick=\{rematchOnly\}>沿用已保存设置重开/);
  assert.match(shell, /vm\.resultsVisible && <>[\s\S]*?<div className="race-results-overlay">\s*\{props\.results\}/);
  assert.match(results, /className="result-row-totals"/);
  assert.match(results, /<details className="score-audit" name="result-details"><summary>查看明细<\/summary>.*renderBreakdownRow/);
  assert.match(selection, /className="sticky-action single-selection-action"/);
  assert.doesNotMatch(selection, /card-timing-badge/);
});

test('multi-hop ownership transfers credit/rewind the exact beneficiary and earlier rounds never leak current round logs', () => {
  const events: GameEvent[] = [
    { id: 1, type: 'reveal', text: '房主甲：香蕉，朋友乙：兔子' },
    { id: 2, type: 'control', source: 'r1', targets: ['r0'], text: '朋友乙接管香蕉', changes: [{ racerId: 'r0', playerId: 'p1' }] },
    { id: 3, type: 'score', source: 'r0', scoreDelta: 3, cause: 'track-star', text: '朋友乙 +3分（赛道星格）' },
    { id: 4, type: 'control', source: 'r0', targets: ['r0'], text: '房主甲取回香蕉', changes: [{ racerId: 'r0', playerId: 'p0' }] },
  ];
  const confirmed = baseRoom({
    round: 1,
    players: [
      { id: 'p0', name: '房主甲', seat: 0, color: '#254de4', score: 10, connected: true, ready: true, handCount: 0, used: [], selected: false },
      { id: 'p1', name: '朋友乙', seat: 1, color: '#f44735', score: 6, connected: true, ready: true, handCount: 0, used: [], selected: false },
    ],
    racers: [
      { id: 'r0', playerId: 'p0', identityPlayerId: 'p0', characterId: 'banana', position: 10, tripped: false, finished: false, eliminated: false, flags: {} },
      { id: 'r1', playerId: 'p1', identityPlayerId: 'p1', characterId: 'hare', position: 6, tripped: false, finished: false, eliminated: false, flags: {} },
    ],
    logs: events,
  });
  const queue: PresentationBeat[] = [
    { key: 'b1', kind: 'skill', events: [events[1]!], targets: ['r0'], motions: [], durationMs: 800 },
    { key: 'b2', kind: 'score', events: [events[2]!], source: 'r0', targets: ['r0'], motions: [], durationMs: 800 },
    { key: 'b3', kind: 'skill', events: [events[3]!], targets: ['r0'], motions: [], durationMs: 800 },
  ];
  const rewound = presentedPlayers(confirmed, queue, [
    { ...confirmed.racers[0]!, playerId: 'p0' },
    { ...confirmed.racers[1]!, playerId: 'p1' },
  ]);
  // The +3 belonged to p1 during transfer; rewinding must subtract from p1 (6 -> 3), leaving p0 at 10!
  assert.equal(rewound.find(p => p.id === 'p0')?.score, 10);
  assert.equal(rewound.find(p => p.id === 'p1')?.score, 3);

  // EventLog forward replay attributes event 3 to p1, NOT p0.
  assert.equal(filterRoundCategoryEvents(events, confirmed, { round: 1, playerId: 'p1', playerName: '朋友乙', category: 'map', label: '地图' }).matched.length, 1);
  assert.equal(filterRoundCategoryEvents(events, confirmed, { round: 1, playerId: 'p0', playerName: '房主甲', category: 'map', label: '地图' }).matched.length, 0);

  // When looking at round 1 from round 2 without round 1's reveal in the window, never leak round 2 events!
  const round2Window: GameEvent[] = [
    { id: 25, type: 'score', source: 'r0', scoreDelta: 1, cause: 'track-star', text: '房主甲 +1分（赛道星格）' },
  ];
  const leakCheck = filterRoundCategoryEvents(round2Window, baseRoom({ round: 2, logs: round2Window }), { round: 1, playerId: 'p0', playerName: '房主甲', category: 'map', label: '地图' });
  assert.equal(leakCheck.boundaryComplete, false);
  assert.equal(leakCheck.matched.length, 0);
});

test('CSS regression guards: tiered modal flex layout, practice tray flex basis, 44px result avatar targets and non-overlapping landscape chat rail', () => {
  const roomConfigCss = readFileSync(new URL('../src/client/room-config.css', import.meta.url), 'utf8');
  assert.match(roomConfigCss, /\.config-main > \.competition-settings/);
  assert.match(roomConfigCss, /\.room-config-fields\.is-tiered \{ display: flex; flex-direction: column;/);
  const stylesCss = readFileSync(new URL('../src/client/styles.css', import.meta.url), 'utf8');
  assert.match(stylesCss, /\.sticky-tray-meta > \.selected-tray \{ flex: 0 0 auto;/);
  const resultsCss = readFileSync(new URL('../src/client/results-panel.css', import.meta.url), 'utf8');
  assert.match(resultsCss, /\.result-racer > button \{[^}]*min-width: var\(--ui-touch-size\); min-height: var\(--ui-touch-size\)/);
  assert.doesNotMatch(resultsCss, /\.result-racer > button \{ width: (?:24|28)px/);
  const communityCss = readFileSync(new URL('../src/client/community.css', import.meta.url), 'utf8');
  assert.match(communityCss, /@media \(orientation: landscape\) and \(max-height: 600px\)\s*\{[^@]*?body:has\(> \.room-community\.in-race\):has\(\.race-choice-dock\) \{ --chat-width: 180px; \}/);
  assert.match(communityCss, /\.room-community\.in-race\.is-open \.room-chat\s*\{[^}]*width: var\(--chat-width\)/);
  assert.match(communityCss, /body > \.room-community\.in-race \.chat-notice-region\s*\{[^}]*width: var\(--chat-width\)/);
});
