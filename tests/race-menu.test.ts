import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {LobbyReturnChip, RoomCodeChip} from '../src/client/FamilyChrome.js';
import {Modal} from '../src/client/Modal.js';
import {RaceMenuPanel} from '../src/client/RaceMenuPanel.js';
import {installRaceMenuDismissal,isProtectedRaceActionTarget,PROTECTED_MENU_OUTSIDE_SELECTOR} from '../src/client/race-menu-dismissal.js';

import {guardDrawerExit, initialOverlayState, overlayReducer, type OverlayAction} from '../src/client/ui/overlay-manager.js';

const clientSource = (path: string) => readFileSync(new URL('../src/client/' + path, import.meta.url), 'utf8');

test('ordinary match menu has no modal backdrop or modal semantics',()=>{
 const html=renderToStaticMarkup(createElement(RaceMenuPanel,{onClose(){},children:'设置'}));
 assert.match(html,/<aside[^>]*id="presentation-settings-panel"/);assert.match(html,/aria-labelledby="race-menu-title"/);assert.match(html,/aria-label="关闭比赛菜单"/);
 assert.doesNotMatch(html,/aria-modal|modal-backdrop|role="dialog"/);
 const drawer = clientSource('chrome/RoomMenuDrawer.tsx');
 const app = clientSource('App.tsx');
 const modals = clientSource('chrome/ConfirmModals.tsx');
 const overlay = clientSource('ui/overlay-manager.tsx');
 assert.match(drawer, /if \(overlay\.drawer !== 'room-menu'\) return null;[\s\S]*?return <RaceMenuPanel\b/);
 assert.match(app, /case 'confirm-end-room': return <EndRoomModal\b/);
 assert.match(app, /case 'confirm-leave-room': return <LeaveRoomModal\b/);
 assert.match(modals, /<Modal title="解散房间？"/);
 assert.match(modals, /<Modal title="退出房间？"/);
 assert.match(app, /ownChoice=\{vm\.decisionContract \?/);
 assert.match(overlay, /setMenuYieldAlert\(choiceId !== undefined && label !== undefined \? \{ choiceId, label \} : null\)/);
 assert.match(drawer, /menuYieldAlert && <div[^>]*role="status"/);
 const css=readFileSync(new URL('../src/client/ui-theme.css',import.meta.url),'utf8');assert.match(css,/\.race-menu-panel-scroll \{[^}]*overflow:auto/);assert.match(css,/\.race-menu-panel-header \.close-button \{[^}]*width:44px;height:44px/);
});
test('menu dismissal allows normal tabbing, preserves outside input and yields to modal confirmations',()=>{
 const handlers=new Map<string,EventListener>();const inside={},triggerTarget={},outside={};let modal=false,allowed=true;const reasons:string[]=[];
 const doc={querySelector(){return modal?{}:null;},addEventListener(name:string,handler:EventListener){handlers.set(name,handler);},removeEventListener(name:string){handlers.delete(name);}} as unknown as Document;
 const panel={contains(target:unknown){return target===inside;}} as HTMLElement;
 const trigger={contains(target:unknown){return target===triggerTarget;}} as HTMLElement;
 const remove=installRaceMenuDismissal(panel,trigger,reason=>{reasons.push(reason);return allowed;},doc);
 const event=(target:unknown,key='',overrides:Partial<KeyboardEvent>={})=>({target,key,defaultPrevented:false,prevented:false,stopped:false,preventDefault(){this.prevented=true;},stopPropagation(){this.stopped=true;},stopImmediatePropagation(){this.stopped=true;},...overrides});
 const fire=(name:string,e:ReturnType<typeof event>)=>handlers.get(name)!(e as unknown as Event);
 for(const target of [inside,triggerTarget])fire('pointerdown',event(target));assert.deepEqual(reasons,[]);
 const tab=event(inside,'Tab');fire('keydown',tab);assert.equal(tab.prevented,false);assert.deepEqual(reasons,[]);
 const click=event(outside);fire('pointerdown',click);assert.deepEqual(reasons,['outside']);assert.equal(click.prevented,false);
 for (const modifier of [{isComposing:true},{keyCode:229},{metaKey:true},{ctrlKey:true},{altKey:true},{shiftKey:true}]) {
   const modifiedEscape=event(inside,'Escape',modifier);fire('keydown',modifiedEscape);
   assert.equal(modifiedEscape.prevented,false);assert.equal(modifiedEscape.stopped,false);
 }
 assert.deepEqual(reasons,['outside']);
 const escape=event(inside,'Escape');fire('keydown',escape);assert.equal(escape.prevented,true);assert.equal(reasons.at(-1),'keyboard');
 modal=true;const count=reasons.length;fire('keydown',event(inside,'Escape'));fire('pointerdown',event(outside));assert.equal(reasons.length,count);
 modal=false;allowed=false;const rejected=event(outside);fire('pointerdown',rejected);assert.equal(rejected.prevented,true);assert.equal(rejected.stopped,true);
 remove();assert.equal(handlers.size,0);
});

test('a protected dismissal guards a long press through release and expires 400 ms after release', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const handlers = new Map<string, Set<EventListener>>();
  const doc = {
    querySelector: () => null,
    addEventListener(name: string, handler: EventListener) {
      const listeners = handlers.get(name) ?? new Set();
      listeners.add(handler);
      handlers.set(name, listeners);
    },
    removeEventListener(name: string, handler: EventListener) {
      const listeners = handlers.get(name);
      listeners?.delete(handler);
      if (!listeners?.size) handlers.delete(name);
    },
  } as unknown as Document;
  const panel = { contains: () => false } as unknown as HTMLElement;
  const protectedTarget = {
    closest(selector: string) {
      assert.equal(selector, PROTECTED_MENU_OUTSIDE_SELECTOR);
      return selector.includes('[data-choice-target]') ? this : null;
    },
  } as unknown as EventTarget;
  assert.equal(isProtectedRaceActionTarget(null), false);
  assert.equal(isProtectedRaceActionTarget(protectedTarget), true);
  assert.ok(PROTECTED_MENU_OUTSIDE_SELECTOR.includes('[data-board-choice-active="true"] canvas'));
  let dismissed = 0;
  const mount = () => installRaceMenuDismissal(panel, null, () => { dismissed++; return true; }, doc);
  const tap = (type: string, target: EventTarget | null, pointerId?: number) => {
    const event = {
      target, pointerId, prevented: false, stopped: false,
      preventDefault() { this.prevented = true; },
      stopImmediatePropagation() { this.stopped = true; },
    };
    for (const handler of [...handlers.get(type) ?? []]) {
      if (event.stopped) break;
      if (handlers.get(type)?.has(handler)) handler(event as unknown as Event);
    }
    return event;
  };
  const remove = mount();
  const down = tap('pointerdown', protectedTarget, 1);
  assert.equal(dismissed, 1);
  assert.equal(down.prevented && down.stopped, true);
  remove();
  tap('pointerup', protectedTarget, 2);
  t.mock.timers.tick(600);
  tap('pointerup', protectedTarget, 1);
  assert.equal(tap('click', protectedTarget, 2).prevented, false);
  const click = tap('click', protectedTarget, 1);
  assert.equal(click.prevented && click.stopped, true);
  assert.equal(tap('click', protectedTarget).prevented, false);
  const arm = (pointerId?: number) => {
    const removeMenu = mount();
    tap('pointerdown', protectedTarget, pointerId);
    removeMenu();
  };
  arm();
  t.mock.timers.tick(600);
  tap('pointercancel', protectedTarget, 3);
  t.mock.timers.tick(399);
  assert.equal(handlers.has('click'), true);
  t.mock.timers.tick(1);
  assert.equal(tap('click', protectedTarget, 3).prevented, false);
  arm(4);
  assert.equal(tap('pointerdown', protectedTarget, 5).prevented, false);
  assert.equal(tap('click', protectedTarget, 5).prevented, false);
  assert.equal(handlers.size, 0);
});

test('all menu exits keep unsaved settings on cancel and block a submitting form', () => {
 let unsaved = false, submitting = false, exits = 0;
 const panel = { querySelector: (selector: string) => (selector.includes('submitting') ? submitting : unsaved) ? {} : null } as unknown as HTMLElement;
 const opened = overlayReducer(initialOverlayState, { type: 'OPEN_DRAWER', drawer: 'room-menu' });
 let state = opened;
 const dispatch = (action: OverlayAction) => { state = overlayReducer(state, action); };
 const exit = () => guardDrawerExit(panel, dispatch, () => { exits++; });
 assert.equal(exit(), true);
 assert.equal(state.drawer, null);
 assert.equal(exits, 1);
 state = opened;
 submitting = true;
 assert.equal(exit(), false);
 assert.equal(state, opened);
 submitting = false;
 unsaved = true;
 assert.equal(exit(), false);
 assert.equal(state.modalStack.at(-1)?.kind, 'confirm-discard-unsaved');
 dispatch({ type: 'CLOSE_MODAL' });
 assert.deepEqual(state, opened);
 assert.equal(exits, 1);
 assert.equal(exit(), false);
 const confirm = state.modalStack.at(-1);
 assert.ok(confirm?.kind === 'confirm-discard-unsaved');
 confirm.onConfirm();
 assert.equal(state.drawer, null);
 assert.equal(exits, 2);

 const menu = clientSource('chrome/RoomMenuDrawer.tsx');
 assert.match(menu, /return overlay\.requestCloseDrawer\(panel, next\)/);
 assert.match(menu, /requestClose=\{overlay\.requestCloseDrawer\}/);
 const panelSource = clientSource('RaceMenuPanel.tsx');
 assert.match(panelSource, /if \(requestClose\) return requestClose\(panel\.current, finish\)/);
 for (const action of ['onRules', 'onRename', 'onLeave', 'onEnd']) {
  assert.ok(menu.includes('leaveMenu(' + action + ')'));
 }
});

test('menu groups are initially folded and house quick info & utility controls',()=>{
 const menu = clientSource('chrome/RoomMenuDrawer.tsx');
 assert.match(menu, /const group = selecting \? 'selection-menu-sections' : 'race-menu-sections'/);
 assert.equal((menu.match(/<details[^>]*name=\{group\}/g) ?? []).length, 4);
 assert.doesNotMatch(menu, /<details[^>]*\bopen\b/);
 const quick = menu.slice(menu.indexOf('<nav'), menu.indexOf('</nav>'));
 assert.equal((quick.match(/<Button /g) ?? []).length, 4);
 for (const label of ['累计积分', '本场赛事与地图', '玩法规则']) assert.ok(quick.includes('aria-label="' + label + '"'));
 assert.match(quick, /事件记录/);
 assert.match(menu, /提示音/);
 assert.match(menu, /<div className="race-menu-pause-slot">\s*<RoomPauseControl/);
 const roomBar = menu.slice(menu.indexOf('<div className="race-menu-room-bar">'), menu.indexOf('<nav'));
 assert.match(roomBar, /<RoomCodeChip compact code=\{vm.externalCode\} onCopy=\{code => leaveMenu\(\(\) => onCopyCode\(code\)\)\}/);
 assert.match(menu, /第 .*\/.* 场 · .*TRACKS/);
 assert.match(roomBar, /race-match-dot/);
 assert.match(quick, /unreadLogs/);
 assert.match(menu, /checked=\{autoWatch\} onChange=\{event => applySetting\(setAutoWatch, event.target.checked\)\}/);
 assert.match(clientSource('useUiPreferences.ts'), /localStorage\.setItem\('magical-athlete:auto-watch', String\(autoWatch\)\)/);
 assert.match(clientSource('views/RaceView.tsx'), /<Board3D\b[^>]*autoWatch=\{autoWatch\}/);
 assert.match(menu, /<RaceMenuConfigSummary room=\{showingRoom\} config=\{config\}/);
 assert.doesNotMatch(menu, /<RoomConfigPanel\b/);
 assert.match(clientSource('views/ResultsView.tsx'), /<RoomConfigPanel\b[^>]*onDraftChange=\{setConfigDraft\}/);
 assert.match(clientSource('RoomConfig.tsx'), /open=\{lobbyView && showEditor \? true : undefined\}/);
});

test('host end-room action is a direct menu item, never nested in more actions',()=>{
 const menu = clientSource('chrome/RoomMenuDrawer.tsx');
 const end = menu.indexOf('className="race-menu-danger"');
 assert.ok(menu.lastIndexOf('</details>') > 0 && end > menu.lastIndexOf('</details>'));
 assert.doesNotMatch(menu, /返回游戏大厅/);
 assert.match(clientSource('views/RaceView.tsx'), /className="race-corner-tl"[^>]*>\s*<LobbyReturnChip inRoom compact/);
 const modals = clientSource('chrome/ConfirmModals.tsx');
 assert.match(modals, /title="解散房间？"[\s\S]*?'正在解散…' : '解散房间'/);
 assert.equal((menu.match(/>解散房间<\/button>/g) ?? []).length, 1);
 assert.match(menu, /\{isHost && <div className="race-menu-danger">\s*<button[^>]*disabled=\{leavingBusy \|\| !canCloseRoom\} onClick=\{\(\) => leaveMenu\(onEnd\)\}/);
 const vm = clientSource('ui/ui-viewmodel.ts');
 assert.match(vm, /const isPlayer = !!room && role === 'player'/);
 assert.match(vm, /const isHost = isPlayer && room\.hostId === room\.selfId/);
});

test('quick mode is a non-practice editable config field and updates lobby start descriptions',()=>{
 const config=readFileSync(new URL('../src/client/RoomConfig.tsx',import.meta.url),'utf8');
 assert.match(config,/!practice&&<label className="quick-mode-toggle"/);
 assert.match(config,/checked=\{config.quickMode===true\}/);
 assert.match(config,/onChange=\{event=>onChange\(\{\.\.\.config,quickMode:event.target.checked\}\)\}/);
 assert.match(config,/跳过选秀，系统分配队伍；每场赛前自行选择上场选手/);
 const playerSettings=config.slice(config.indexOf('<fieldset className="player-settings"'),config.indexOf('<SpecialEventFields'));
 assert.match(playerSettings,/disabled=\{disabled\}/);assert.match(playerSettings,/quick-mode-toggle/);
 assert.match(config,/config.quickMode \? '快速模式' : '选秀模式'/);
 const lobby = clientSource('views/LobbyView.tsx');
 assert.match(lobby, /onClick=\{start\}><Icon kind="flag" \/>开始游戏<\/Button>/);
 assert.match(lobby, /\{threePlayers && <div className="three-player-mode">[\s\S]*?\{self && <div className="lobby-actions">/);
 assert.match(lobby, /room\.config\?\.quickMode \? '快速模式下，系统分配队伍，再由玩家选择上场选手。'/);
});

test('family chrome supplies accessible navigation, code copying and a native modal shell', () => {
 const returnChip=renderToStaticMarkup(createElement(LobbyReturnChip,{href:'/lobby/',disabled:true,inRoom:true}));
 assert.match(returnChip,/<a class="lobby-return-chip" href="\/lobby\/" aria-label="返回游戏大厅"[^>]*aria-disabled="true"/);
 assert.equal((returnChip.match(/rx="1.2"/g)??[]).length,4);
 const ticket=renderToStaticMarkup(createElement(RoomCodeChip,{code:'C-ABC234',compact:true,onCopy(){}}));
 assert.match(ticket,/<button type="button" class="room-code-chip is-compact" aria-label="复制房间码"[^>]*><span>C-ABC234<\/span>/);
 const dialog=renderToStaticMarkup(createElement(Modal,{title:'加入房间',descriptionId:'join-description',fitVisualViewport:true,children:'房间码'}));
 assert.match(dialog,/<dialog[^>]*closedby="any"[^>]*aria-labelledby="([^"]+)"[^>]*aria-describedby="join-description"[^>]*>.*<h2 id="\1">加入房间<\/h2>/);
 assert.match(dialog,/aria-label="关闭"/);
 assert.doesNotMatch(dialog,/aria-modal|role="dialog"|<dialog[^>]*\sopen[\s=>]/);
});
