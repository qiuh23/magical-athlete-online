import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {LobbyReturnChip, RoomCodeChip} from '../src/client/FamilyChrome.js';
import {Modal} from '../src/client/Modal.js';
import {RaceMenuPanel} from '../src/client/RaceMenuPanel.js';
import {installRaceMenuDismissal} from '../src/client/race-menu-dismissal.js';

test('ordinary match menu has no modal backdrop or modal semantics',()=>{
 const html=renderToStaticMarkup(createElement(RaceMenuPanel,{onClose(){},children:'设置'}));
 assert.match(html,/<aside[^>]*id="presentation-settings-panel"/);assert.match(html,/aria-labelledby="race-menu-title"/);assert.match(html,/aria-label="关闭比赛菜单"/);
 assert.doesNotMatch(html,/aria-modal|modal-backdrop|role="dialog"/);
 const app=readFileSync(new URL('../src/client/App.tsx',import.meta.url),'utf8');assert.match(app,/settingsOpen && <RaceMenuPanel/);assert.match(app,/endRoom &&[^\n]*<Modal title="解散房间？"/);assert.match(app,/leaving &&[^\n]*<Modal title="退出房间？"/);
 assert.match(app,/setRacePanel\(previous => previous === 'menu' \? undefined : previous\), \[pendingChoice\?\.id, room.code, room.phase\]/);
 const css=readFileSync(new URL('../src/client/ui-theme.css',import.meta.url),'utf8');assert.match(css,/\.race-menu-panel-scroll \{[^}]*overflow:auto/);assert.match(css,/\.race-menu-panel-header \.close-button \{[^}]*width:44px;height:44px/);
});
test('menu dismissal allows normal tabbing, preserves outside input and yields to modal confirmations',()=>{
 const handlers=new Map<string,EventListener>();const inside={},triggerTarget={},outside={};let modal=false,allowed=true;const reasons:string[]=[];
 const doc={querySelector(){return modal?{}:null;},addEventListener(name:string,handler:EventListener){handlers.set(name,handler);},removeEventListener(name:string){handlers.delete(name);}} as unknown as Document;
 const panel={contains(target:unknown){return target===inside;}} as HTMLElement;
 const trigger={contains(target:unknown){return target===triggerTarget;}} as HTMLElement;
 const remove=installRaceMenuDismissal(panel,trigger,reason=>{reasons.push(reason);return allowed;},doc);
 const event=(target:unknown,key='')=>({target,key,defaultPrevented:false,prevented:false,stopped:false,preventDefault(){this.prevented=true;},stopPropagation(){this.stopped=true;},stopImmediatePropagation(){this.stopped=true;}});
 const fire=(name:string,e:ReturnType<typeof event>)=>handlers.get(name)!(e as unknown as Event);
 for(const target of [inside,triggerTarget])fire('pointerdown',event(target));assert.deepEqual(reasons,[]);
 const tab=event(inside,'Tab');fire('keydown',tab);assert.equal(tab.prevented,false);assert.deepEqual(reasons,[]);
 const click=event(outside);fire('pointerdown',click);assert.deepEqual(reasons,['outside']);assert.equal(click.prevented,false);
 const escape=event(inside,'Escape');fire('keydown',escape);assert.equal(escape.prevented,true);assert.equal(reasons.at(-1),'keyboard');
 modal=true;const count=reasons.length;fire('keydown',event(inside,'Escape'));fire('pointerdown',event(outside));assert.equal(reasons.length,count);
 modal=false;allowed=false;const rejected=event(outside);fire('pointerdown',rejected);assert.equal(rejected.prevented,true);assert.equal(rejected.stopped,true);
 remove();assert.equal(handlers.size,0);
});

test('all menu exits keep unsaved settings on cancel and block a submitting form',async()=>{
 const {canDismissRaceMenu}=await import('../src/client/race-menu-dismissal.js');
 let unsaved=false,submitting=false,asked=0;
 const panel={querySelector(selector:string){return selector.includes('submitting')?submitting?{}:null:unsaved?{}:null;}} as unknown as HTMLElement;
 const confirm=()=>{asked++;return false;};
 assert.equal(canDismissRaceMenu(null,confirm),true);assert.equal(canDismissRaceMenu(panel,confirm),true);assert.equal(asked,0);
 unsaved=true;assert.equal(canDismissRaceMenu(panel,confirm),false);assert.equal(asked,1);
 assert.equal(canDismissRaceMenu(panel,()=>true),true);
 submitting=true;assert.equal(canDismissRaceMenu(panel,confirm),false);assert.equal(asked,1);
 const app=readFileSync(new URL('../src/client/App.tsx',import.meta.url),'utf8');
 const menu=app.slice(app.indexOf('{settingsOpen && <RaceMenuPanel'),app.indexOf('</div></RaceMenuPanel>}'));
 assert.doesNotMatch(menu.slice(menu.indexOf('<div className="race-menu-content">')),/setSettingsOpen\(false\)/);
 for(const label of ['onRules','onRename','onLeave','onEnd'])assert.ok(menu.includes(`leaveMenu(${label})`));
});

test('menu groups are initially folded and house quick info & utility controls',()=>{
 const app=readFileSync(new URL('../src/client/App.tsx',import.meta.url),'utf8');
 const menu=app.slice(app.indexOf('{settingsOpen && <RaceMenuPanel'),app.indexOf('</div></RaceMenuPanel>}'));
 assert.equal((menu.match(/name="race-menu-sections"/g)??[]).length,3);
 assert.doesNotMatch(menu,/<details[^>]*\bopen\b/);
 const quick=menu.slice(menu.indexOf('<nav'),menu.indexOf('</nav>'));
 assert.equal((quick.match(/<Button /g)??[]).length,5);
 for(const label of ['累计积分','本场赛事与地图','玩法规则'])assert.ok(quick.includes(`aria-label="${label}"`));
 assert.match(quick,/事件记录/);
 assert.match(quick,/提示音/);
 assert.match(quick,/<RoomPauseControl/);
 // Top-left HUD bar is slimmed down: no trophy/rules/sound/pause buttons in race-hud-buttons.
 const hud=app.slice(app.indexOf('<nav className="race-hud-buttons"'),app.indexOf('</nav>',app.indexOf('<nav className="race-hud-buttons"')));
 assert.doesNotMatch(hud,/icon="trophy"|icon="rules"|icon=\{muted|<RoomPauseControl/);
 assert.match(menu,/<RoomConfigPanel[^>]*compact/);
 const config=readFileSync(new URL('../src/client/RoomConfig.tsx',import.meta.url),'utf8');
 assert.match(config,/open=\{compact\|\|results\?undefined:true\}/);
 const css=readFileSync(new URL('../src/client/ui-theme.css',import.meta.url),'utf8');
 assert.match(css,/\.race-menu-panel :is\(\.preset-options,\.map-options\)[^}]*repeat\(2,minmax\(0,1fr\)\)/);
});

test('host end-room action is a direct menu item, never nested in more actions',()=>{
 const app=readFileSync(new URL('../src/client/App.tsx',import.meta.url),'utf8');
 const menu=app.slice(app.indexOf('{settingsOpen && <RaceMenuPanel'),app.indexOf('</div></RaceMenuPanel>}'));
 const end=menu.indexOf('className="race-menu-danger"');
 assert.ok(end>menu.lastIndexOf('</details>'));
 assert.doesNotMatch(menu, /返回游戏大厅/);
 assert.match(app, /className="race-hud-buttons"[^>]*>\s*<LobbyReturnChip/);
 assert.match(app, /title="解散房间？".*'解散房间'/);
 assert.equal((menu.match(/>解散房间<\/button>/g)??[]).length,1);
 assert.match(menu,/!spectator && room.hostId === room.selfId && <div className="race-menu-danger"><button className="end-room-button" disabled=\{leavingBusy \|\| !canClose\} onClick=\{\(\) => leaveMenu\(onEnd\)\}/);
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
 const app=readFileSync(new URL('../src/client/App.tsx',import.meta.url),'utf8');
 assert.match(app,/onClick=\{start\}><Icon kind="flag" \/>开始游戏<\/Button>/);
 assert.match(app,/className="three-player-actions".*取消<\/Button>.*>开始游戏<\/Button>/);
 assert.match(app,/room.mode!=='practice'&&room.config\?\.quickMode===true/);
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
