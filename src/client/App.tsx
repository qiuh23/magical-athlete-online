import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { GameAction, RoomView } from '../shared/types.js';
import { matchRaceCount } from '../shared/competition.js';
import { TRACKS } from '../shared/tracks.js';
import { currentBackendId, getBackend, roomEntryUrl } from './backends.js';
import { DiscardUnsavedModal, EndRoomModal, KickPlayerModal, LeaveRoomModal, LobbyReturnModal, TransferHostModal } from './chrome/ConfirmModals.js';
import { RoomMenuDrawer } from './chrome/RoomMenuDrawer.js';
import { RoomShell, RoomSessionNote, SelectionStageBar, type RenderSelectionBar } from './chrome/RoomShell.js';
import { ToastHost } from './chrome/ToastHost.js';
import { EventLog, PublicEventConnection, type EventLogFocusFilter } from './EventLog.js';
import { gameLobbyURL } from './game-lobby.js';
import { Icon } from './Icons.js';
import { Modal } from './Modal.js';
import { BROWSER_HOST_MODE, readPendingCreation } from './network.js';
import { createToastQueue } from './notice-queue.js';
import { PredictionHud, PublicDiceSummary } from './RaceMenuBoardInfo.js';
import { RoomChat, RenameForm } from './RoomChat.js';
import { RoomContinuationNotice } from './RoomContinuation.js';
import { RoomPauseNotice } from './RoomPause.js';
import { RulesContent } from './RulesContent.js';
import { useRaceIntroReset } from './scene/useRaceIntro.js';
import { prepareSceneEntry } from './scene-entry.js';
import { ScreenDirection } from './ScreenDirection.js';
import { IS_CN_SITE } from './site-edition.js';
import { TrackDetails } from './TrackInfo.js';
import { actionableTurnKey, nextTurnCue, playTurnCueSound } from './turn-cue.js';
import { OverlayProvider, useOverlay, type ModalEntry } from './ui/overlay-manager.js';
import { projectConnection, projectUiViewModel } from './ui/ui-viewmodel.js';
import { usePresentation } from './usePresentation.js';
import { useRaceHudGeometry } from './useRaceHudGeometry.js';
import { useRacetrackPreload } from './useRacetrackPreload.js';
import { useRoomSession } from './useRoomSession.js';
import { useSceneLightingClock } from './useSceneLightingClock.js';
import { useUiPreferences } from './useUiPreferences.js';
import { PersistentStageProvider } from './scene/persistent-stage-context.js';
import { HomeView } from './views/HomeView.js';
import { LobbyView } from './views/LobbyView.js';
import { RaceView } from './views/RaceView.js';
import { Button, CharacterModal, LandscapeControl, MyTeam, ProjectLinks, Scoreboard, multiplayerModeLabel,
  phaseLabels, type EntryConnection, type ShowCharacter } from './views/RoomSubpanels.js';
import { DraftView, PracticeTeamView, SelectionView } from './views/SelectionViews.js';
import './screen-direction.css';
import './room-management.css';
import './choice-dock.css';
import './character-details.css';

prepareSceneEntry();

function useAppState() {
  const { preferences, sound, soundRef } = useUiPreferences();
  const { muted, animationSpeed, reduceMotion, lowQuality } = preferences;
  const session = useRoomSession(sound);
  const { room, identity, turnBaseline, socket } = session;
  const { online } = projectConnection(session);
  const [entryBackend, setEntryBackend] = useState(currentBackendId);
  useRaceIntroReset(room);
  useRacetrackPreload(room, lowQuality);
  const presentation = usePresentation(room, { speed: animationSpeed, reducedMotion: reduceMotion, reconnect: !online });
  const vm = projectUiViewModel({ ...session, presentation });
  const { immersive, isSelecting, externalCode, connectionState } = vm;
  const { turnKey } = vm.turnAuthority;
  const lighting = useSceneLightingClock(room, presentation.clock, online, identity?.backendId ?? entryBackend);
  const lobbyURL = gameLobbyURL(identity?.backendId ?? room?.backendId ?? entryBackend);
  const hudSafeArea = useRaceHudGeometry(immersive, room?.round);
  const cursor = presentation.state?.eventCursor;
  useEffect(() => { if (cursor !== undefined) socket.current?.acknowledgeEvents?.(cursor); }, [cursor, socket]);

  const [toast, setToast] = useState<string | null>(null);
  const [toastQueue] = useState(() => createToastQueue(setToast));
  const cueState = useRef<{ baseline: RoomView | null; key: string | null }>({ baseline: null, key: null });
  useEffect(() => () => toastQueue.clear(), [toastQueue]);
  useEffect(() => {
    if (!turnBaseline || !online) return;
    if (cueState.current.baseline !== turnBaseline) {
      const initialKey = actionableTurnKey(turnBaseline, { playing: false, sameStage: true, busy: false, online: true });
      cueState.current = { baseline: turnBaseline, key: nextTurnCue(initialKey, null, true).key };
    }
    const next = nextTurnCue(turnKey, cueState.current.key, false);
    cueState.current.key = next.key;
    if (next.play) playTurnCueSound(soundRef, muted);
  }, [muted, online, turnBaseline, turnKey, soundRef]);
  useEffect(() => { document.body.dataset.gameTheme = 'athlete'; return () => { delete document.body.dataset.gameTheme; }; }, []);
  useEffect(() => { const direction = new ScreenDirection(); return () => direction.destroy(); }, []);
  useEffect(() => { document.documentElement.dataset.matchPaused = String(!!room?.pause); return () => { delete document.documentElement.dataset.matchPaused; }; }, [!!room?.pause]);
  useLayoutEffect(() => { document.documentElement.dataset.view = immersive ? 'race' : isSelecting ? 'selection' : 'page'; return () => { delete document.documentElement.dataset.view; }; }, [immersive, isSelecting]);
  useEffect(() => {
    document.title = connectionState.expired ? '房间已到期 | 胡闹运动会'
      : connectionState.kicked ? '已退出房间 | 胡闹运动会'
      : connectionState.closed ? '房间已关闭 | 胡闹运动会'
      : room ? `${externalCode} · ${phaseLabels[room.phase]} | 胡闹运动会` : '胡闹运动会 · 好友联机';
  }, [connectionState.expired, connectionState.kicked, connectionState.closed, room?.phase, externalCode]);
  return { session, vm, preferences, presentation, lighting, hudSafeArea, lobbyURL, setEntryBackend, toast, toastQueue };
}

type AppState = ReturnType<typeof useAppState>;

export function App() {
  const app = useAppState();
  const { vm, session } = app;
  const roomKey = vm.connectionState.closed ? 'terminal' : session.identity ? vm.externalCode : null;
  return <PublicEventConnection value={session.socket.current}>
    <OverlayProvider roomKey={roomKey}
      ownChoice={vm.decisionContract ? { choiceId: vm.decisionContract.choiceId, label: vm.decisionContract.title } : null}
      renderModal={(entry, close) => <AppModal app={app} entry={entry} close={close} />}>
      <PersistentStageProvider><AppViews app={app} /></PersistentStageProvider>
    </OverlayProvider>
  </PublicEventConnection>;
}

function useShowCharacter(app: AppState): ShowCharacter {
  const { openModal } = useOverlay();
  const room = app.vm.clockAlignment.showingRoom;
  return (id, racerId) => openModal({ kind: 'character-detail', id, racerId, roomCode: room?.code, round: room?.round });
}

function AppViews({ app }: { app: AppState }) {
  const { vm, session, preferences, presentation, lighting, hudSafeArea, lobbyURL, toast, toastQueue } = app;
  const { room, identity, busy, act, reconnect, error, setError, unreadLogs, markLogsRead } = session;
  const { immersive, isSelecting, stageMode, externalCode } = vm;
  const { closed, online } = vm.connectionState;
  const { showingRoom } = vm.clockAlignment;
  const overlay = useOverlay();
  const { openModal, modalDepth, modalStack } = overlay;
  const logOpen = modalStack.some(entry => entry.kind === 'event-log');
  useLayoutEffect(() => markLogsRead(logOpen), [markLogsRead, logOpen]);
  const confirming = modalStack.some(entry => entry.kind.startsWith('confirm-'));
  const onDetail = useShowCharacter(app);
  const onRules = () => openModal({ kind: 'rules' });
  const onRename = () => openModal({ kind: 'rename' });
  const requestConfirmation = (entry: ModalEntry) => { setError(''); openModal(entry); };
  const onRequestLobby = () => { if (!busy && !readPendingCreation()) requestConfirmation({ kind: 'confirm-lobby-return' }); };
  const onLeave = () => requestConfirmation({ kind: 'confirm-leave-room' });
  const onEnd = () => requestConfirmation({ kind: 'confirm-end-room' });
  const onOpenLog = (focus?: EventLogFocusFilter | null) => openModal({ kind: 'event-log', focus });
  const copy = async (value: string, label: string) => {
    try { await navigator.clipboard.writeText(value); toastQueue.push(`已复制${label}`); }
    catch { openModal({ kind: 'manual-copy', value }); }
  };
  const onCopyCode = (code: string) => void copy(code, '房间码');
  const onInvite = () => {
    if (room) void copy(roomEntryUrl(getBackend(identity?.backendId ?? room.backendId ?? 'cloudflare'), room.code, vm.roleState.isSpectator), '邀请链接');
  };
  const roomBar = room && !closed ? { room, act, leavingBusy: busy, onCopyCode, onInvite, onLeave, onEnd } : undefined;
  const menu = roomBar && showingRoom ? {
    ...roomBar, ...preferences, vm, showingRoom, busy: busy || !online || vm.pauseState.paused || vm.continuationState.isVoting,
    presentationPaused: presentation.paused, unreadLogs, onDetail, onRename, onRules, onOpenLog,
    onOpenTrack: () => openModal({ kind: 'track-details' }), onOpenScores: () => openModal({ kind: 'scores' }),
    onClose: () => {},
  } : undefined;
  const renderBar: RenderSelectionBar = content => room && <SelectionStageBar {...content}
    vm={vm} room={room} act={act} leavingBusy={busy} lobbyURL={lobbyURL} onRequestLobby={onRequestLobby} />;
  const [entryBusy, setEntryBusy] = useState(false);
  const [entryConnection, setEntryConnection] = useState<EntryConnection>('checking');
  const [homeSettingsOpen, setHomeSettingsOpen] = useState(false);
  const [pageVisible, setPageVisible] = useState(() => document.visibilityState === 'visible');
  useEffect(() => {
    const update = () => setPageVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);
  useEffect(() => { if (stageMode !== 'home') setHomeSettingsOpen(false); }, [stageMode]);
  const { beat } = presentation;
  const isCinematicReveal = presentation.playing && (beat?.kind === 'dice' || beat?.kind === 'duel-dice'
    || beat?.kind === 'intro' || !!beat?.abilityReveal);
  const header = { lobbyURL, busy: busy || entryBusy, onRequestLobby, entryConnection, muted: preferences.muted,
    setMuted: preferences.setMuted, onRules, onSettings: () => setHomeSettingsOpen(true) };
  const selection = showingRoom && { room: showingRoom, vm, act, onDetail, renderBar };
  const game = room && menu && !closed && <>
    {!immersive && !isSelecting && <RoomPauseNotice room={room} busy={busy || !online} act={act} />}
    {!immersive && !online && <div className="connection-banner" role="status">
      {vm.connectionState.error || '连接暂时中断，恢复后会自动同步。'}<button onClick={reconnect}>立即重连</button>
    </div>}
    {!immersive && error && !confirming && <div className="error-banner" role="alert">
      <span>{error}</span><button onClick={() => setError('')} aria-label="关闭错误提示">×</button>
    </div>}
    <main className={`game-shell phase-${menu.showingRoom.phase}`} data-room-version={room.version} data-room-paused={String(!!room.pause)}>
      {!immersive && !isSelecting && <PageHeading room={room} />}
      {stageMode === 'lobby' && <LobbyView room={room} busy={menu.busy} act={act}
        onRequestKick={(playerId, playerName) => requestConfirmation({ kind: 'confirm-kick-player', playerId, playerName })}
        onRequestTransfer={(playerId, playerName) => requestConfirmation({ kind: 'confirm-transfer-host', playerId, playerName })} />}
      {selection && stageMode === 'draft' && <DraftView {...selection} />}
      {selection && stageMode === 'practiceTeam' && <PracticeTeamView key={externalCode} {...selection} />}
      {selection && stageMode === 'selection' && <SelectionView {...selection} />}
      {immersive && <RaceView menu={menu} presentation={presentation} hudSafeArea={hudSafeArea} lobbyURL={lobbyURL}
        lightingClock={lighting.clock} lightingRunning={lighting.running} onRequestLobby={onRequestLobby}
        onSaveAndRematch={session.saveAndRematch} reconnect={reconnect} onOpenEventLog={onOpenLog} />}
      {stageMode === 'paused' &&
        <div className="paper-panel"><h2>比赛已保存</h2><p>需要处理规则状态后继续，当前对局与所有分数均已保留。</p>
          <p>{room.rulesStatus}</p><Button secondary onClick={reconnect}>重新同步</Button></div>}
      {(stageMode === 'lobby' || stageMode === 'paused') && <>
        <div className="below-game"><Scoreboard room={room} /><EventLog room={room} /></div>
        <MyTeam room={room} onDetail={onDetail} />
      </>}
      {!immersive && !isSelecting && <details className="room-details"><summary>房间设置与扩展说明</summary>
        <p>最多 {room.maxPlayers} 人 · 操作时限 {room.timeoutSeconds === 0 ? '不限时' : `${room.timeoutSeconds} 秒`}。超时会自动代选，可选技能默认放弃。</p>
        <button className="text-button" onClick={onRules}>查看规则与操作说明</button><LandscapeControl className="text-button" />
      </details>}
    </main>
  </>;
  return <>
    {immersive ? game : <RoomShell vm={vm} header={header} roomBar={roomBar}
      drawer={isSelecting && menu && <RoomMenuDrawer {...menu} mode="selection" onReturnToChoice={() => {}} />}>
      {stageMode === 'home' ? <HomeView code={session.code} onBackend={app.setEntryBackend} onBusy={setEntryBusy}
        onConnection={setEntryConnection} onEnter={session.enter} onResume={session.resume} onHome={session.home}
        onDetail={onDetail} paused={modalDepth > 0 || !pageVisible} settingsOpen={homeSettingsOpen}
        onCloseSettings={() => setHomeSettingsOpen(false)} preferences={preferences} />
        : closed || !room ? <RoomRecovery app={app} /> : game}
      {room && vm.continuationState.active && !(isSelecting && vm.continuationState.isVoting) &&
        <RoomContinuationNotice key={room.continuation?.id} room={room} busy={busy || !online} modalCount={modalDepth} resultsVisible={false} act={act} />}
      {stageMode !== 'home' && !isSelecting && <footer className="footer"><ProjectLinks /></footer>}
    </RoomShell>}
    {!IS_CN_SITE && room && !closed && <RoomChat key={externalCode} room={room} community={session.community}
      connection={session.socket.current} immersive={immersive} onRename={onRename}
      suppressNotices={overlay.modalDepth > 0 || isCinematicReveal} />}
    <ToastHost toast={toast} actionError={immersive && !confirming ? error : null} onDismissError={() => setError('')} />
  </>;
}

function PageHeading({ room }: { room: RoomView }) {
  const hostName = room?.players.find(player => player.id === room.authorityId)?.name ?? '创建者';
  const authorityText = room?.authorityId === room?.selfId ? '请保持负责计算的原浏览器标签页打开。对局存档保存在这个浏览器中。' : '计算房主页面在线时对局继续；关闭后等待其用原浏览器返回。';
  return <>
    <RoomSessionNote room={room} />
    {room.hosting === 'browser' && <div className="authority-notice"><strong>计算房主：{hostName}</strong><span>{authorityText}</span></div>}
    <div className="stage-heading"><div>
      <p className="stage-kicker">{room.phase === 'lobby' ? '候场' : `第 ${Math.max(1, room.round)} / ${matchRaceCount(room)} 场 · ${TRACKS[room.track].name}`}</p>
      <h1>{phaseLabels[room.phase]}</h1>
    </div><span className="mode-tag">{room.mode === 'practice' ? '单人练习' : room.mode === 'ai' ? '人机对战' : multiplayerModeLabel(room)}</span></div>
  </>;
}

function RoomRecovery({ app }: { app: AppState }) {
  const { kicked, closed, expired, awayClosed, raw, error } = app.vm.connectionState;
  const { home, reconnect, retryEntry, busy, leave } = app.session;
  if (kicked) return <main className="restore-screen" data-testid="room-kicked">
    <h1>你已被房主踢出房间</h1><p>原席位和准备状态已清除，原身份不能继续操作或重连占位。<br />可返回首页重新加入房间。</p>
    <Button onClick={home}>返回首页</Button>
  </main>;
  if (closed) return <main className="restore-screen room-closed" data-room-closed="true">
    <div className="large-dice"><Icon kind="flag" size={68} /></div>
    <h1>{expired ? '房间已到期' : awayClosed ? '房间已关闭' : '房间已解散'}</h1>
    <p>{expired || awayClosed ? <>房主最后一个有效连接离线后，个人练习保留 10 分钟，人机与普通好友房保留 30 分钟，主动暂停的好友房最多保留 4 小时。<br />返回首页即可创建或加入新的房间。</>
      : <>此房间已关闭，所有玩家和观战者已退出。<br />此房间不能恢复。</>}</p>
    <Button onClick={home}>返回首页</Button>
  </main>;
  return <main className="restore-screen">
    <div className="large-dice"><Icon kind="dice" size={68} /></div>
    <h1>{error.includes('计算房主网页离线') ? '等待计算房主返回' : '正在回到赛场…'}</h1>
    <p>{error || '正在恢复你的座位与对局进度。'}</p>
    {raw === 'offline' && <Button secondary onClick={reconnect}>重新同步</Button>}
    {raw === 'error' && <><Button onClick={reconnect}>重新连接</Button>
      <Button secondary onClick={retryEntry}>{IS_CN_SITE ? '返回首页' : '重新输入昵称'}</Button></>}
    <Button secondary disabled={busy} onClick={leave}>退出房间</Button>
  </main>;
}

function AppModal({ app, entry, close }: { app: AppState; entry: ModalEntry; close: () => void }) {
  const { vm, session, presentation, lobbyURL, toastQueue } = app;
  const { busy, room, community, socket, act, error, setError } = session;
  const { showingRoom: showing } = vm.clockAlignment;
  const { openModal, closeModal } = useOverlay();
  const onDetail = useShowCharacter(app);
  if (entry.kind === 'rules') return <Modal title="玩法规则" onClose={close}><RulesContent browser={BROWSER_HOST_MODE} /></Modal>;
  if (entry.kind === 'character-detail') return <CharacterModal id={entry.id} racerId={entry.racerId}
    room={showing && entry.roomCode === showing.code && entry.round === showing.round ? showing : undefined} onDetail={onDetail} onClose={close} />;
  if (entry.kind === 'manual-copy') return <Modal title="手动复制" onClose={close}>
    <div className="manual-copy"><p>长按或选中下方内容，复制后发给朋友。</p>
      <input aria-label="待复制内容" value={entry.value} readOnly onFocus={event => event.target.select()} />
      <Button secondary onClick={close}>完成</Button>
    </div>
  </Modal>;
  if (entry.kind === 'confirm-lobby-return') return <LobbyReturnModal lobbyURL={lobbyURL} busy={busy}
    isComputeHost={vm.roleState.isComputeHost} onClose={close} />;
  if (!room || !showing || vm.connectionState.closed) return null;
  const confirmProps = { busy, error, onClose: () => { setError(''); close(); } };
  const submit = async (action: GameAction) => { if (await act(action)) close(); };
  switch (entry.kind) {
    case 'confirm-discard-unsaved': return <DiscardUnsavedModal title={entry.title} message={entry.message}
      busy={busy} onConfirm={entry.onConfirm} onClose={close} />;
    case 'rename': return !IS_CN_SITE && !vm.roleState.isSpectator && <Modal title="修改昵称" onClose={close}
      onUnsavedDismiss={() => openModal({ kind: 'confirm-discard-unsaved', onConfirm: () => { closeModal(); closeModal(); } })}>
      <RenameForm room={room} community={community} connection={socket.current}
        onSuccess={name => { close(); toastQueue.push(`昵称已更新为 ${name}`); }} />
    </Modal>;
    case 'confirm-leave-room': return <LeaveRoomModal {...confirmProps} room={room} roleState={vm.roleState}
      onConfirm={session.leave} onEnd={() => { setError(''); openModal({ kind: 'confirm-end-room' }); }} />;
    case 'confirm-end-room': return <EndRoomModal {...confirmProps} canCloseRoom={vm.roleState.canCloseRoom}
      onConfirm={() => submit({ type: 'close' })} />;
    case 'confirm-kick-player': return <KickPlayerModal {...confirmProps} playerName={entry.playerName}
      onConfirm={() => submit({ type: 'kick', playerId: entry.playerId })} />;
    case 'confirm-transfer-host': return <TransferHostModal {...confirmProps} playerName={entry.playerName}
      onConfirm={() => submit({ type: 'transfer', playerId: entry.playerId })} />;
    case 'scores': return <Modal title="累计积分" onClose={close}><div className="race-detail-content"><Scoreboard room={showing} /></div></Modal>;
    case 'event-log': return <Modal title="事件记录" onClose={close}><div className="race-detail-content">
      <EventLog room={room} focusFilter={entry.focus ?? null} onClearFocus={() => openModal({ kind: 'event-log' })} />
    </div></Modal>;
    case 'track-details': return <Modal title="本场赛事与地图" onClose={close}><div className="race-detail-content">
      <PredictionHud room={showing} racers={showing.racers} onDetail={onDetail} />
      {!presentation.playing && <PublicDiceSummary room={showing} racers={showing.racers} onDetail={onDetail} />}
      <TrackDetails room={showing} queue={presentation.state?.queue} />
    </div></Modal>;
    default: return null;
  }
}
