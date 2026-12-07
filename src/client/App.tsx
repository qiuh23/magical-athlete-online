import { RaceMenuPanel } from './RaceMenuPanel.js';
import { canDismissRaceMenu } from './race-menu-dismissal.js';
import { handleRaceKeyDown } from './race-keyboard.js';
import { useRacetrackPreload } from './useRacetrackPreload.js';
import {useSceneLightingClock} from './useSceneLightingClock.js';
import type {RoomLightingClock} from './scene-lighting-clock.js';
import { useRaceHudGeometry, type RaceHudSafeArea } from './useRaceHudGeometry.js';
import { useQualitySuggestion } from './QualitySuggestion.js';
import { IS_CN_SITE, SITE_BACKEND_ID, FOREIGN_INVITATION_ERROR, randomNickname } from './site-edition.js';
import { randomId } from './random-id.js';
import { TRACKS } from '../shared/tracks.js';
import { trackMovementDistance } from './scene/math.js';
import { ScreenDirection } from './ScreenDirection.js';
import './screen-direction.css';
import { TrackInfo, TrackDetails } from './TrackInfo.js';
import { TrackPreview } from './TrackPreview.js';
import { lazy, Suspense, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { GameAction, Identity, PlayerView, Racer, RoomRole, RoomSummary, RoomView } from '../shared/types.js';
import { RoomChat, RenameForm } from './RoomChat.js';
import { STATIONMASTER_CONTACT } from '../shared/security.js';
import { RoomContinuationNotice, type RaceVoteChip } from './RoomContinuation.js';
import { RoomPauseControl, RoomPauseNotice } from './RoomPause.js';
import './room-management.css';
import { ownerAwayLabel } from '../shared/room-lifecycle.js';
import { eligibleHostTransferTargets } from '../shared/room-core.js';
import { actionAllowedWhilePaused } from '../shared/room-pause.js';
import type { CommunityState } from './community.js';
import { EditionBadge, characterTimingTags, useCharacterFilter } from './CharacterFilters.js';
import { CHARACTERS } from '../shared/characters.js';
import { COPY_ABILITY_PROJECT_NOTES } from '../shared/character-info.js';
import { enabledCharacterIds, legacyRoomConfig, legacyPoolForConfig, racersPerPlayer, roomConfigError, type RoomConfig, type ThreePlayerMode } from '../shared/room-config.js';
import { RoomConfigFields, RoomConfigPanel, type RoomConfigDraftState } from './RoomConfig.js';
import type { CustomCompetitionDraft } from './CompetitionFields.js';
import { competitionConfig, expandedSchedule, matchRaceCount, PRESETS, presetCompetition } from '../shared/competition.js';
import { MAPS_RULES_VERSION, SCHEDULE_RULES_VERSION, FAN_V3_RULES_VERSION } from '../shared/rules-versions.js';
import { SECOND_WIND_PROJECT_NOTES } from '../shared/second-wind.js';
import { Avatar } from './avatars.js';
import { Icon, IconButton } from './Icons.js';
import { LobbyReturnChip, RoomCodeChip } from './FamilyChrome.js';
import { Modal, ModalCount } from './Modal.js';
import { createToastQueue, createUnreadLogTracker } from './notice-queue.js';
import { actionableTurnKey, liveActionableTurn, nextTurnCue, playTurnCueSound } from './turn-cue.js';
import { PortraitScene, portraitStyle } from './PortraitScene.js';
import { CharacterOwnership, StepdadTarget, characterContext, currentController } from './character-context.js';
import { RaceOrder } from './RaceOrder.js';
import { RaceMinimap } from './RaceMinimap.js';
import { RaceStatusSlot } from './RaceStatusSlot.js';
import { Countdown } from './Countdown.js';
import { PredictionHud, PublicDiceSummary } from './RaceMenuBoardInfo.js';
import type { BoardControls, BoardHudState } from './scene/Board3D.js';
import { EggAbility, EffectiveAbilities } from './CharacterAbilities.js';
import { ChoiceDock, type ChoiceDockControls } from './ChoiceDock.js';
import { choiceAction } from './choice-dock.js';
import './choice-dock.css';
import { AbilityReveal } from './AbilityReveal.js';
import './character-details.css';
import { RulesContent } from './RulesContent.js';
import { EventLog, PublicEventConnection, type EventLogFocusFilter, type ScoreCategory } from './EventLog.js';
import { pendingPrompt } from './pending-prompt.js';
import { FAN_CHARACTERS } from '../shared/fan-expansions.js';
import { BROWSER_HOST_MODE, checkOwnedRoom, connectRoom, enterRoom, forgetClosedRoom, forgetIdentity, leaveRoom, listRoomDirectory, ownedRoomSnapshots, OWNED_ROOMS_CHANGED, readClosedRoom, readIdentity, readPendingCreation, readRouteIdentity, rememberOwnedRoom, saveIdentity, sendAction, type ConnectionState, type RoomConnection } from './network.js';
import { applyOwnedRoomProbeResults, hasUnverifiedOwnedRooms, seedOwnedRoomEntries, type OwnedRoomEntry, type OwnedRoomProbeResult } from './owned-room-state.js';
import { rankPlayersByScore } from './standings.js';
import { usePresentation, type UsePresentationResult } from './usePresentation.js';
import { useRaceIntroReset } from './scene/useRaceIntro.js';
import { BackendSelector, ServerChoices, backendLabel, useBackendSelection } from './BackendSelector.js';
import { gameLobbyURL } from './game-lobby.js';
import { backendEntryUrl, currentBackendId, formatRoomCode, getBackend, parseRoomCode, roomEntryUrl, spectatorInvite, type BackendId } from './backends.js';
import { SCENE_APPEARANCES, sceneAppearance } from './scene-appearance.js';
import { prepareSceneEntry, sceneEntryPath } from './scene-entry.js';
import { SceneBoundary } from './scene/SceneBoundary.js';
import { SHOWCASE_SQUADS, pickNextShowcaseSquad } from './scene/home-showcase.js';
import type { ShowcaseTicker } from './scene/HomeStage3D.js';

prepareSceneEntry();

const HomeStage3D = lazy(() => import('./scene/HomeStage3D.js'));
const Board3D = lazy(() => import('./scene/Board3D.js').then(module => ({ default: module.Board3D })));

const characters = CHARACTERS;
const findCharacter = (id: string) => characters.find((character) => character.id === id);
const characterName = (id: string) => findCharacter(id)?.nameZh ?? id;
const multiplayerModeLabel = (room:RoomView) => room.players.length >= 7 ? '7～8 人扩展规则' : room.players.length === 2 ? '两人双角色模式' : room.players.length === 3 ? racersPerPlayer(3,room.config) === 2 ? '三人双角色模式' : '三人单角色模式' : '标准模式';
const timingLabels: Record<string,string> = {
  'main-roll-final':'主移动骰最终确定后', 'main-roll':'掷主移动骰时', 'other-main-roll':'其他选手掷主移动骰时',
  'main-move':'主移动时', 'main-modifier':'计算主移动距离时', 'main-replacement':'代替正常主移动',
  'main-allocation':'分配主移动距离时', 'main-stop':'主移动结束并停下时', 'next-main':'下一次主移动时',
  'before-main':'主移动前', 'before-main-roll':'掷主移动骰前', 'before-move':'开始移动前',
  'after-main-move':'主移动完成后', 'movement-step':'移动途中逐格处理', move:'移动时', warp:'传送时',
  passed:'发生越过时', pass:'越过其他选手时', stop:'停在格子上', 'before-stop':'即将停在格子上时',
  'shared-space':'与其他选手同格时', 'leader-change':'领跑选手变化时', continuous:'持续生效',
  'turn-start':'回合开始', 'first-turn-start':'自己的首次回合开始', 'turn-end':'回合结束',
  'before-race':'赛前', 'race-end':'比赛结束', draft:'选秀时',
  'before-first-finish':'首名选手冲线结算前', 'first-finish':'首名选手冲线时',
  'action-complete':'一个动作及其效果完成后', 'power-complete':'能力结算完成后',
  'power-done':'能力结算完成后', 'ability-complete':'能力结算完成后', reaction:'其他能力生效前',
  'reroll-window':'可以决定是否重掷时', 'any-roll':'任意掷骰时', 'raw-die':'骰子最初点数出现时',
  'contest-roll':'掷对抗骰时', 'ability-roll':'掷技能骰时', 'recovery-roll':'掷恢复骰时',
  'push-your-luck':'追加掷骰时', 'choose-die':'选择骰子时', 'adjust-die':'调整骰子点数时',
  'secret-guess':'猜测秘密点数时', 'secret-choice':'秘密选择时', 'choose-target':'选择目标时',
  trip:'绊倒时', 'trip-immunity':'受到绊倒效果时', recovery:'起身阶段', recover:'从绊倒起身时',
  score:'获得积分时', copy:'复制能力时', discard:'弃牌时',
};
type ShowCharacter = (id: string, racerId?: string) => void;
interface CharacterDetail { id: string; racerId?: string; roomCode?: string; round?: number; }
const phaseLabels = { lobby: '赛前集合', draft: '组建你的队伍', selection: '秘密选择运动员', race: '比赛进行中', results: '单场成绩', finished: '总成绩', paused: '比赛已暂停' };
function currentCode() { return /^\/room\/([a-z0-9-]+)/i.exec(location.pathname)?.[1]?.toUpperCase() ?? ''; }
function routeClosedStatus(code: string) {
  const identity = readRouteIdentity(code);
  // A bare legacy code without credentials can refer to either server.
  if (!parseRoomCode(code)?.backendId && !identity) return null;
  return readClosedRoom(code,identity?.backendId);
}
const setting = (key: string, fallback: boolean) => { try { const value = localStorage.getItem(`magical-athlete:${key}`); return value === null ? fallback : value === 'true'; } catch { return fallback; } };
function Button({ children, secondary = false, className = '', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { secondary?: boolean }) {
  return <button className={`button ${secondary ? 'button-secondary' : ''} ${className}`} {...props}>{children}</button>;
}
function LandscapeControl({ className }: { className: string }) {
  return <span className="landscape-control" data-landscape-control><button type="button" className={className} data-screen-direction aria-pressed="false">横屏</button><small className="landscape-help" data-landscape-help role="status" aria-live="polite" hidden /></span>;
}
function ProjectLinks({ settings = false }: { settings?: boolean }) {
  return <><span>非官方同好项目</span><a href="https://www.cmyk.games/products/magical-athlete" target="_blank" rel="noreferrer">认识 CMYK 原作 ↗</a>{(settings || !IS_CN_SITE) && <details><summary>隐私与举报</summary><p>{IS_CN_SITE ? '本站使用固定随机昵称，不提供玩家聊天、快捷短句或表情交流。' : '昵称和最近100条聊天用于房间互动，随房间业务存档清理；不为六个月网络日志保存全部聊天。'}网络连接来源、时间、房间/成员编号和安全操作记录用于运行安全，保留至少六个日历月；站长处置及指定证据默认90天，依法保全可延长。站长可隐藏消息、处理昵称、限制聊天改名或关闭房间。请勿发布违法信息或他人个人资料。</p><p>举报请发送服务器、房间码、消息编号、时间和原因至 <a href={`mailto:${STATIONMASTER_CONTACT}`}>{STATIONMASTER_CONTACT}</a>。不要提供密码、令牌或证件。身份核验等适用要求仍待属地确认，当前浏览器重连凭据并非实名核验。</p></details>}</>;
}

type EntryConnection = 'checking' | 'ready' | 'error';
type RacePanel = 'menu' | 'scores' | 'log' | 'track';
type RenderSelectionBar = (props: { label: string; yourTurn?: boolean; deadline?: RoomView['deadline']; status?: ReactNode; filterToggle?: ReactNode; filters?: ReactNode }) => ReactNode;
type SelectionPhaseProps = { room: RoomView; busy: boolean; act: (action: GameAction) => void; onDetail: ShowCharacter; renderBar: RenderSelectionBar };
const INITIAL_BOARD_HUD: BoardHudState = { cameraMode: 'self', manualCamera: false, cameraUnavailable: true, assetIssue: null };

export function App() {
  useEffect(() => { document.body.dataset.gameTheme = 'athlete'; return () => { delete document.body.dataset.gameTheme; }; }, []);
  useEffect(() => { const direction = new ScreenDirection(); return () => direction.destroy(); }, []);
  const [code, setCode] = useState(currentCode);
  const [entryBackend, setEntryBackend] = useState(currentBackendId);
  const [entryBusy, setEntryBusy] = useState(false);
  const [entryConnection, setEntryConnection] = useState<EntryConnection>('checking');
  const [homeSettingsOpen, setHomeSettingsOpen] = useState(false);
  const [modalCount, setModalCount] = useState(0);
  const countModal = useCallback((delta: number) => setModalCount(count => count + delta), []);
  const [racePanel, setRacePanel] = useState<RacePanel>();
  const [selectionMenuOpen, setSelectionMenuOpen] = useState(false);
  const [selectionModal, setSelectionModal] = useState<'scores' | 'log'>();
  const [eventLogFocus, setEventLogFocus] = useState<EventLogFocusFilter | null>(null);
  const [pageVisible, setPageVisible] = useState(() => document.visibilityState === 'visible');
  useEffect(() => {
    const update = () => setPageVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);
  const [identity, setIdentity] = useState<Identity | null>(() => readRouteIdentity(currentCode()));
  const [room, setRoom] = useState<RoomView | null>(null);
  useRaceIntroReset(room);
  useEffect(() => { window.scrollTo(0, 0); }, [room?.code]);
  const [endRoom, setEndRoom] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [lobbyNavigation, setLobbyNavigation] = useState<'return' | BackendId | null>(null);
  const [connection, setConnection] = useState<ConnectionState>(()=>routeClosedStatus(currentCode())??'connecting');
  const [connectionError, setConnectionError] = useState('');
  const [error, setError] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [toastQueue] = useState(() => createToastQueue(setToast));
  const [unreadLogs, setUnreadLogs] = useState(0);
  const unreadLogTracker = useMemo(createUnreadLogTracker, [identity]);
  const logOpen = useRef(false);
  useLayoutEffect(() => { logOpen.current = racePanel === 'log' || selectionModal === 'log'; }, [racePanel, selectionModal]);
  // Silence the actionable turn contained in the first authoritative snapshot.
  const [turnBaseline, setTurnBaseline] = useState<RoomView | null>(null);
  const cueState = useRef<{ baseline: RoomView | null; key: string | null }>({ baseline: null, key: null });
  useEffect(() => () => toastQueue.clear(), [toastQueue]);
  const [busy, setBusy] = useState(false);
  useEffect(() => setRacePanel(undefined), [identity]);
  const busyRef = useRef(false);
  const socket = useRef<RoomConnection | null>(null);
  const [detail, setDetail] = useState<CharacterDetail | null>(null);
  const showCharacter: ShowCharacter = (id, racerId) => setDetail({ id, racerId, roomCode: room?.code, round: room?.round });
  const [rules, setRules] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [community, setCommunity] = useState<CommunityState>({messages: [], latestId: 0, connected: false});
  const [copyFallback, setCopyFallback] = useState<string | null>(null);
  const [muted, setMutedPreference] = useState(() => setting('muted', true));
  const [reduceMotion, setReduceMotion] = useState(() => setting('reduced-motion', matchMedia('(prefers-reduced-motion: reduce)').matches));
  const [lowQuality, setLowQuality] = useState(() => setting('low-quality', false));
  useRacetrackPreload(room, lowQuality);
  const [animationSpeed, setAnimationSpeed] = useState(() => { try { return [1, 2, 4].includes(Number(localStorage.getItem('magical-athlete:animation-speed'))) ? Number(localStorage.getItem('magical-athlete:animation-speed')) : 1; } catch { return 1; } });
  useEffect(() => { try { localStorage.setItem('magical-athlete:low-quality', String(lowQuality)); localStorage.setItem('magical-athlete:animation-speed', String(animationSpeed)); } catch { /* Optional local preferences. */ } }, [lowQuality, animationSpeed]);
  const soundRef = useRef<AudioContext | null>(null);
  const setMuted = (value: boolean) => {
    if (!value) {
      // Unlock audio from the user's button or checkbox gesture.
      try {
        const ctx = soundRef.current ??= new AudioContext();
        void ctx.resume().catch(() => {});
      } catch { /* The visual turn cue also works without Web Audio. */ }
    }
    setMutedPreference(value);
  };
  const sound = useCallback(() => {
    if (muted) return;
    try {
      const ctx = soundRef.current ??= new AudioContext();
      void ctx.resume().catch(() => {});
      const oscillator = ctx.createOscillator(); const gain = ctx.createGain();
      oscillator.type = 'sine'; oscillator.frequency.setValueAtTime(480, ctx.currentTime); oscillator.frequency.exponentialRampToValueAtTime(700, ctx.currentTime + .08);
      gain.gain.setValueAtTime(.04, ctx.currentTime); gain.gain.exponentialRampToValueAtTime(.001, ctx.currentTime + .14);
      oscillator.connect(gain).connect(ctx.destination); oscillator.start(); oscillator.stop(ctx.currentTime + .15);
    } catch { /* Browser audio may be unavailable; play never depends on sound. */ }
  }, [muted]);
  useEffect(() => { document.documentElement.dataset.motion = reduceMotion ? 'reduce' : 'full'; try { localStorage.setItem('magical-athlete:reduced-motion', String(reduceMotion)); localStorage.setItem('magical-athlete:muted', String(muted)); } catch { /* Preferences are optional. */ } }, [reduceMotion, muted]);
  useEffect(() => { const pop = () => { prepareSceneEntry(); const next = currentCode(); setCode(next); setIdentity(readRouteIdentity(next)); setRoom(null); setError(''); setEndRoom(false); setLobbyNavigation(null); setConnection(routeClosedStatus(next)??'connecting'); }; addEventListener('popstate', pop); return () => removeEventListener('popstate', pop); }, []);
  useEffect(() => {
    setTurnBaseline(null);
    if (!identity) return;
    saveIdentity(identity);
    setConnection('connecting'); setConnectionError('');
    let firstSnapshot = true;
    let needsSeed = true;
    let lastStatus: ConnectionState = 'connecting';
    let accepted: RoomView | undefined;
    const client = connectRoom(identity, next => {
      if (accepted && ((next.contentRevision ?? 0) < (accepted.contentRevision ?? 0)
        || (accepted.version > next.version && (next.contentRevision ?? 0) <= (accepted.contentRevision ?? 0)))) return;
      const seed = needsSeed || next.authorityOnline === false;
      const trackLogs = next.phase === 'race' || next.phase === 'results' || next.phase === 'finished';
      const resetLogs = seed || !trackLogs || next.round !== accepted?.round
        || (next.phase === 'race' && accepted?.phase !== 'race')
        || (next.logs.at(-1)?.id ?? 0) < (accepted.logs.at(-1)?.id ?? 0);
      if (resetLogs || logOpen.current) setUnreadLogs(unreadLogTracker.sync(next.logs));
      else setUnreadLogs(unreadLogTracker.update(next.logs));
      accepted = next;
      rememberOwnedRoom(next, identity, firstSnapshot);
      firstSnapshot = false;
      if (seed && next.authorityOnline !== false) {
        needsSeed = false;
        setTurnBaseline(next);
      }
      setRoom(next);
      if (snapshotWaiterRef.current && next.version >= snapshotWaiterRef.current.minVersion) {
        const resolve = snapshotWaiterRef.current.resolve;
        snapshotWaiterRef.current = null;
        resolve(next);
      }
    }, (state, message) => {
      if (state !== 'online' && lastStatus === 'online') {
        needsSeed = true;
        setTurnBaseline(null);
      }
      lastStatus = state;
      if (state === 'closed' || state === 'expired') forgetClosedRoom(identity.roomCode, state, identity.backendId);
      if (state === 'kicked') forgetIdentity(identity.roomCode, identity);
      setConnection(state); setConnectionError(message ?? '');
    });
    socket.current = client;
    const unsubscribeCommunity = IS_CN_SITE ? undefined : client.subscribeCommunity?.(setCommunity);
    const sync = () => { if (document.visibilityState === 'visible' && client.connected) client.emit('sync'); };
    document.addEventListener('visibilitychange', sync); addEventListener('focus', sync); addEventListener('online', sync); addEventListener('pageshow', sync);
    return () => {
      unsubscribeCommunity?.();
      client.disconnect();
      socket.current = null;
      setCommunity({messages: [], latestId: 0, connected: false});
      document.removeEventListener('visibilitychange', sync); removeEventListener('focus', sync); removeEventListener('online', sync); removeEventListener('pageshow', sync);
    };
  }, [identity, unreadLogTracker]);
  useEffect(() => { if (connection === 'expired') document.title = '房间已到期 | 胡闹运动会'; else if (connection === 'closed' || room?.closedAt) document.title = '房间已关闭 | 胡闹运动会'; else if (room) document.title = `${formatRoomCode(room.code,room.backendId??'cloudflare')} · ${phaseLabels[room.phase]} | 胡闹运动会`; else document.title = '胡闹运动会 · 好友联机'; }, [room, connection]);
  const act = useCallback(async (action: GameAction) => {
    const client = socket.current;
    if (!room || room.role === 'spectator' || room.closedAt || !client || !(client.connected || (action.type === 'close' && client.canClose)) || busyRef.current) return false;
    if (room.pause && !actionAllowedWhilePaused(action)) return false;
    if (room.continuation?.stage === 'voting' && action.type !== 'continue-vote' && action.type !== 'close') return false;
    busyRef.current = true; setBusy(true); setError('');
    try { const reply = await sendAction(client, room, action); if (!reply.ok) { setError(reply.error ?? '此时无法进行这个操作。'); client.emit('sync'); } else sound(); return reply.ok; }
    catch (cause) { setError(cause instanceof Error ? cause.message : '操作未确认，请重新同步。'); return false; }
    finally { busyRef.current = false; setBusy(false); }
  }, [room, sound]);
  const snapshotWaiterRef = useRef<{ minVersion: number; resolve: (view: RoomView) => void } | null>(null);
  const saveAndRematch = useCallback(async (config: RoomConfig) => {
    const client = socket.current;
    if (!room || room.role === 'spectator' || room.closedAt || !client || !client.connected || busyRef.current) return false;
    if (room.pause || room.continuation?.stage === 'voting') return false;
    busyRef.current = true; setBusy(true); setError('');
    try {
      const saved = await sendAction(client, room, { type: 'configure', config });
      if (!saved.ok) { setError(saved.error ?? '保存新设置失败，请检查配置。'); client.emit('sync'); return false; }
      let nextRoom: RoomView | null = saved.version !== undefined ? { ...room, version: saved.version } : null;
      if (!nextRoom) {
        nextRoom = await new Promise<RoomView | null>(resolve => {
          const timer = setTimeout(() => { snapshotWaiterRef.current = null; resolve(null); }, 3000);
          snapshotWaiterRef.current = { minVersion: room.version + 1, resolve: view => { clearTimeout(timer); resolve(view); } };
          client.emit('sync');
        });
        if (!nextRoom) { setError('设置已保存，但未能同步最新房间版本，请稍后重试。'); return false; }
      }
      const restarted = await sendAction(client, nextRoom, { type: 'rematch' });
      if (!restarted.ok) { setError(restarted.error ?? '设置已保存，但重新开局失败，请重试。'); client.emit('sync'); return false; }
      sound();
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '操作未确认，请重新同步。');
      return false;
    } finally {
      busyRef.current = false; setBusy(false);
    }
  }, [room, sound]);
  const enter = (next: { identity: Identity; room: RoomView }) => { const route = formatRoomCode(next.room.code,next.identity.backendId??'cloudflare'); history.pushState({}, '', sceneEntryPath(`/room/${route}${next.identity.role==='spectator'?'?spectate=1':''}`, location.search)); setCode(route); setRoom(next.room); setIdentity(next.identity); setError(''); setConnection('connecting'); };
  const resume = (saved: Identity) => { saveIdentity(saved); const route = formatRoomCode(saved.roomCode,saved.backendId??'cloudflare'); history.pushState({}, '', sceneEntryPath(`/room/${route}${saved.role==='spectator'?'?spectate=1':''}`, location.search)); setCode(route); setRoom(null); setIdentity(saved); setError(''); setConnection('connecting'); };
  const copy = async (value: string, label: string) => { try { await navigator.clipboard.writeText(value); toastQueue.push(`已复制${label}`); } catch { setCopyFallback(value); } };
  const copyCode = (value: string) => void copy(value, '房间码');
  const home = () => { setHomeSettingsOpen(false); history.pushState({}, '', sceneEntryPath('/', location.search)); setCode(''); setIdentity(null); setRoom(null); setError(''); setEndRoom(false); setLeaving(false); setLobbyNavigation(null); setConnection('connecting'); setConnectionError(''); };
  const leave = async () => {
    if (!identity || busyRef.current) return;
    busyRef.current = true; setBusy(true); setError('');
    try {
      // An owner exit leaves this tab only. Other owner tabs still have
      // valid connections, so the service starts its timer after the last one.
      if (room && room.mode !== 'practice' && room.mode !== 'ai' && (room.ownerId ?? room.hostId) !== room.selfId) await leaveRoom(identity);
      socket.current?.disconnect(); home();
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : '暂时无法退出，请重试。'); }
    finally { busyRef.current = false; setBusy(false); }
  };
  const requestLeave = () => { if ((!!room && (room.ownerId ?? room.hostId) === room.selfId) || (room?.hosting === 'browser' && room.authorityId === room.selfId)) setLeaving(true); else void leave(); };
  const online = connection === 'online' && turnBaseline !== null && room?.authorityOnline !== false;
  const reconnect = () => { socket.current?.connect(); socket.current?.emit('sync'); };
  const canCloseRoom = !!(socket.current?.connected || socket.current?.canClose);
  const presentation = usePresentation(room, { speed: animationSpeed, reducedMotion: reduceMotion, reconnect: !online });
  useEffect(()=>{const cursor=presentation.state?.eventCursor;if(cursor!==undefined)socket.current?.acknowledgeEvents?.(cursor);},[presentation.state?.eventCursor]);
  const lighting=useSceneLightingClock(room,presentation.clock,online,identity?.backendId??entryBackend??currentBackendId());
  const visibleRoom = presentation.displayRoom ?? room;
  const expired = connection === 'expired';
  const kicked = connection === 'kicked';
  const closed = kicked || expired || connection === 'closed' || !!room?.closedAt;
  const awayClosed = room?.closeReason === 'host-away' || connectionError.includes('保留期限');
  const spectator = room?.role === 'spectator';
  const externalCode = room ? formatRoomCode(room.code,identity?.backendId??room.backendId??'cloudflare') : code;
  const invite = room ? roomEntryUrl(getBackend(identity?.backendId??room.backendId??'cloudflare'),room.code,room.role==='spectator') : '';
  const showingRoom = visibleRoom ?? room;
  const visiblePhase = showingRoom?.phase;
  const immersive = !closed && !!room && !!visiblePhase && ['race', 'results', 'finished'].includes(visiblePhase);
  const isSelecting = !!room && !closed && !kicked && (visiblePhase === 'draft' || visiblePhase === 'selection');
  useLayoutEffect(() => { if (!immersive) setRacePanel(undefined); }, [immersive]);
  useLayoutEffect(() => {
    setSelectionMenuOpen(false);
    setSelectionModal(undefined);
  }, [isSelecting, visiblePhase, externalCode]);
  const homePage = !identity && !closed;
  const latestEventId = (room?.presentationEvents ?? room?.logs)?.at(-1)?.id ?? 0;
  const sameStage = !!room && visibleRoom?.phase === room.phase && visibleRoom?.round === room.round
    && (!presentation.state || (presentation.state.version === room.version && presentation.state.eventCursor >= latestEventId));
  const voting = room?.continuation?.stage === 'voting';
  const playBusy = busy || !online || voting;
  const turnKey = actionableTurnKey(room, { playing: presentation.playing, sameStage, busy: playBusy, online: online && !closed });
  const turnPending = !!room?.pending && room.pending.playerId === room.selfId;
  const canRoll = !!turnKey && !turnPending;
  const ownChoiceKey = turnPending && !spectator && !presentation.playing && sameStage && room?.pending
    ? `${room.code}:${room.round}:${room.pending.id}` : null;
  const openEventLog = (focus?: EventLogFocusFilter | null) => {
    logOpen.current = true;
    setUnreadLogs(unreadLogTracker.markRead());
    setEventLogFocus(focus ?? null);
    setRacePanel('log');
  };
  useEffect(() => {
    if (!turnBaseline || !online) return;
    if (cueState.current.baseline !== turnBaseline) {
      const initialKey = actionableTurnKey(turnBaseline, { playing: false, sameStage: true, busy: false, online: true });
      cueState.current = { baseline: turnBaseline, key: nextTurnCue(initialKey, null, true).key };
    }
    const next = nextTurnCue(turnKey, cueState.current.key, false);
    cueState.current.key = next.key;
    if (next.play) playTurnCueSound(soundRef, muted);
  }, [muted, online, turnBaseline, turnKey]);
  const hudSafeArea = useRaceHudGeometry(immersive, room?.round);
  useEffect(() => { document.documentElement.dataset.matchPaused = String(!!room?.pause); return () => { delete document.documentElement.dataset.matchPaused; }; }, [!!room?.pause]);
  useLayoutEffect(() => { document.documentElement.dataset.view = immersive ? 'race' : isSelecting ? 'selection' : 'page'; return () => { delete document.documentElement.dataset.view; }; }, [immersive, isSelecting]);
  const lobbyURL = gameLobbyURL(identity?.backendId ?? room?.backendId ?? entryBackend);
  const currentServer = identity?.backendId ?? room?.backendId ?? entryBackend ?? currentBackendId();
  const requestLobby = () => { if (!busyRef.current && !readPendingCreation()) setLobbyNavigation('return'); };
  const requestServer = (target: BackendId) => { if (!busyRef.current && !readPendingCreation() && target !== currentServer && backendEntryUrl(getBackend(target))) setLobbyNavigation(target); };
  const switchingServer = lobbyNavigation && lobbyNavigation !== 'return' ? lobbyNavigation : null;
  const renderContinuation = (raceChip?: RaceVoteChip) => room?.continuation && !closed && <RoomContinuationNotice
    key={`${room.code}:${room.continuation.id}`}
    room={room} busy={busy || !online} modalCount={modalCount} raceChip={raceChip}
    resultsVisible={!!visiblePhase && ['results', 'finished'].includes(visiblePhase) && visibleRoom?.round === room.continuation.round && !presentation.playing}
    act={act}
  />;
  const editionStatus = homePage ? entryConnection : online ? 'ready' : connection === 'connecting' ? 'checking' : 'error';
  const hostName = room?.players.find(player => player.id === room.authorityId)?.name ?? '创建者';
  const authorityText = room?.authorityId === room?.selfId ? '请保持负责计算的原浏览器标签页打开。对局存档保存在这个浏览器中。' : '计算房主页面在线时对局继续；关闭后等待其用原浏览器返回。';
  const authorityNotice = !immersive && !isSelecting && room?.hosting === 'browser' && <div className="authority-notice"><strong>计算房主：{hostName}</strong><span>{authorityText}</span></div>;
  const sessionNote = !immersive && room && <div className={`room-session-note ${spectator ? 'is-spectating' : ''}`}>{spectator && <strong>你正在观战 · 可查看公开赛况，不参与选人和操作</strong>}<span aria-label={`${room.spectators?.filter(spectator => spectator.connected).length ?? 0} 人观战`}><Icon kind="eye" size={18} />{room.spectators?.filter(spectator => spectator.connected).length ?? 0}{!!room.expiresAt && room.expiresAt !== Number.MAX_SAFE_INTEGER && <> · <RoomLifetime expiresAt={room.expiresAt} mode={room.mode} /></>}</span></div>;
  const stageHeading = !immersive && !isSelecting && room && <div className="stage-heading"><div>
    <p className="stage-kicker">{room.phase === 'lobby' ? '候场' : `第 ${Math.max(1, room.round)} / ${matchRaceCount(room)} 场 · ${TRACKS[room.track].name}`}</p>
    <h1>{phaseLabels[visibleRoom?.phase ?? room.phase]}</h1>
  </div><span className="mode-tag">{room.mode === 'practice' ? '单人练习' : room.mode === 'ai' ? '人机对战' : multiplayerModeLabel(room)}</span></div>;
  const selectionStageLabel = showingRoom && (visiblePhase === 'draft'
    ? showingRoom.mode === 'practice' ? '单人练习' : `第 ${(showingRoom.draft?.batch ?? 0) + 1} 次选秀`
    : `第 ${Math.max(1, showingRoom.round)}/${matchRaceCount(showingRoom)} 场 · ${TRACKS[showingRoom.track].name}`);
  const closeSelectionMenu = () => { setSelectionMenuOpen(false); setSelectionModal(undefined); };
  const connectionLabel = online ? '已连接' : connection === 'connecting' ? '连接中' : '重连中';
  const renderSelectionBar: RenderSelectionBar = ({ label, yourTurn, deadline, status, filterToggle, filters }) => <>
    <div className="selection-stage-bar">
      <LobbyReturnChip inRoom compact href={lobbyURL} disabled={busy || !!readPendingCreation()} onConfirmRequest={requestLobby} />
      <div className={`selection-turn-pill${yourTurn ? ' your-turn' : ''}`}>
        <span title={label}>{label}</span>{deadline != null && <Countdown deadline={deadline} />}
      </div>
      <div className="selection-stage-status">{status}</div>
      <div className="selection-stage-tools">
        <span className={`connection ${online ? 'is-online' : ''}`} role="img" aria-label={connectionLabel} title={online ? '已连接' : '重连中'}><i /></span>
        {filterToggle}
        <button type="button" className="race-menu-toggle selection-menu-toggle" data-testid="selection-menu-toggle" aria-label="房间菜单" title="房间菜单"
          aria-expanded={selectionMenuOpen} aria-controls="presentation-settings-panel" onClick={() => selectionMenuOpen ? closeSelectionMenu() : setSelectionMenuOpen(true)}><Icon kind="menu" size={18} /></button>
      </div>
      {filters && <div className="selection-filter-popover">{filters}</div>}
    </div>
    {spectator && sessionNote}
    {voting && renderContinuation()}
  </>;
  return <ModalCount.Provider value={countModal}><PublicEventConnection value={socket.current}>
    {!immersive && !isSelecting && <header className="site-header">
      <div className="site-header-start">
        <LobbyReturnChip href={lobbyURL} inRoom={!!identity && !closed} disabled={busy || entryBusy || !!readPendingCreation()} onConfirmRequest={requestLobby} />
        <span className="wordmark"><span className="logo-dice"><Icon kind="dice" size={28} /></span><span>胡闹运动会</span></span>
        <span className="site-edition-meta" title={editionStatus === 'ready' ? '已连接' : editionStatus === 'error' ? '连接失败' : '连接中'}><i className={`site-edition-dot is-${editionStatus}`} aria-hidden="true" />{IS_CN_SITE ? '国内站' : '海外站'}</span>
      </div>
      <nav aria-label="页面工具">
        <button type="button" className="header-link header-icon" aria-label="玩法规则" title="玩法规则" onClick={() => setRules(true)}><Icon kind="rules" /></button>
        <button type="button" className="sound-toggle" onClick={() => setMuted(!muted)} aria-label={muted ? '开启提示音' : '关闭提示音'} title={muted ? '开启提示音' : '关闭提示音'} aria-pressed={!muted}><Icon kind={muted ? 'mute' : 'sound'} /></button>
        {homePage && <button type="button" className="header-link header-icon" aria-label="设置" title="设置" aria-haspopup="dialog" onClick={() => setHomeSettingsOpen(true)}><Icon kind="settings" /></button>}
      </nav>
    </header>}
    {kicked ? <main className="restore-screen" data-testid="room-kicked"><h1>你已被房主踢出房间</h1><p>原席位和准备状态已清除，原身份不能继续操作或重连占位。<br />可返回首页重新加入房间。</p><Button onClick={home}>返回首页</Button></main> : closed ? <main className="restore-screen room-closed" data-room-closed="true"><div className="large-dice"><Icon kind="flag" size={68} /></div><h1>{expired ? '房间已到期' : awayClosed ? '房间已关闭' : '房间已解散'}</h1><p>{expired || awayClosed ? <>房主最后一个有效连接离线后，个人练习保留 10 分钟，人机与普通好友房保留 30 分钟，主动暂停的好友房最多保留 4 小时。<br />返回首页即可创建或加入新的房间。</> : <>此房间已关闭，所有玩家和观战者已退出。<br />此房间不能恢复。</>}</p><Button onClick={home}>返回首页</Button></main> : !identity ? <Home code={code} onBackend={setEntryBackend} onBusy={setEntryBusy} onConnection={setEntryConnection} onEnter={enter} onResume={resume} onHome={home} onDetail={showCharacter} paused={modalCount > 0 || !pageVisible} settingsOpen={homeSettingsOpen} onCloseSettings={() => setHomeSettingsOpen(false)} preferences={{ lowQuality, setLowQuality, reduceMotion, setReduceMotion, muted, setMuted }} /> : !room ? <main className="restore-screen"><div className="large-dice"><Icon kind="dice" size={68} /></div><h1>{connectionError.includes('计算房主网页离线') ? '等待计算房主返回' : '正在回到赛场…'}</h1><p>{connectionError || '正在恢复你的座位与对局进度。'}</p>{connection === 'offline' && <Button secondary onClick={() => socket.current?.connect()}>重新同步</Button>}{connection === 'error' && <><Button onClick={() => socket.current?.connect()}>重新连接</Button><Button secondary onClick={() => { forgetIdentity(code,identity); setIdentity(null); }}>{IS_CN_SITE ? '返回首页' : '重新输入昵称'}</Button></>}<Button secondary disabled={busy} onClick={requestLeave}>退出房间</Button>{error && <p className="form-error" role="alert">{error}</p>}</main> : <>
      {!immersive && !isSelecting && <div className="room-bar"><div className="room-label"><RoomCodeChip code={externalCode} onCopy={copyCode} />{spectator && <span className="spectator-badge">正在观战</span>}<span className={`connection ${online ? 'is-online' : ''}`}><i />{connectionLabel}</span></div><div className="room-actions"><RoomPauseControl room={room} busy={busy || !online} act={act} compact /><button className="invite-button" onClick={() => void copy(invite, '邀请链接')}><Icon kind="copy" size={17} />邀请朋友</button><button className="leave-room-button" disabled={busy} onClick={requestLeave}>退出房间</button>{!spectator && room.hostId === room.selfId && <button className="end-room-button" disabled={busy || !canCloseRoom} onClick={() => setEndRoom(true)}>解散房间</button>}</div></div>}
      {!immersive && <RoomPauseNotice room={room} />}
      {!immersive && !online && <div className="connection-banner" role="status">{connectionError || '连接暂时中断，恢复后会自动同步。'}<button onClick={reconnect}>立即重连</button></div>}
      {!immersive && error && !endRoom && <div className="error-banner" role="alert"><span>{error}</span><button onClick={() => setError('')} aria-label="关闭错误提示">×</button></div>}
      <main className={`game-shell phase-${visibleRoom?.phase ?? room.phase}`} data-room-version={room.version} data-room-paused={String(!!room.pause)}>
        {!isSelecting && sessionNote}
        {authorityNotice}
        {!immersive && !isSelecting && voting && renderContinuation()}
        {stageHeading}
        {visiblePhase === 'lobby' ? <Lobby room={room} busy={busy || !online} act={act} copy={copy} copyCode={copyCode} /> : <>
          {visiblePhase === 'draft' && (room.mode === 'practice'
            ? <PracticeTeam key={externalCode} room={visibleRoom ?? room} busy={playBusy || !!room.pause} act={act} onDetail={showCharacter} renderBar={renderSelectionBar} />
            : <Draft room={visibleRoom ?? room} busy={playBusy || !!room.pause} act={act} onDetail={showCharacter} renderBar={renderSelectionBar} />)}
          {visiblePhase === 'selection' && <Selection room={visibleRoom ?? room} busy={playBusy || !!room.pause} act={act} onDetail={showCharacter} renderBar={renderSelectionBar} />}
          {immersive && <Race room={room} busy={playBusy} leavingBusy={busy} canClose={canCloseRoom}
            act={act} onSaveAndRematch={saveAndRematch} onDetail={showCharacter}
            continuationNotice={voting ? renderContinuation : undefined} resultsNotice={renderContinuation()}
            lightingClock={lighting.clock} lightingRunning={lighting.running} presentation={presentation} hudSafeArea={hudSafeArea}
            lowQuality={lowQuality} setLowQuality={setLowQuality} reduceMotion={reduceMotion} setReduceMotion={setReduceMotion}
            muted={muted} setMuted={setMuted} animationSpeed={animationSpeed} setAnimationSpeed={setAnimationSpeed}
            online={online} reconnect={reconnect} connectionError={connectionError} error={endRoom ? '' : error} dismissError={() => setError('')}
            onRename={() => setRenameOpen(true)} onRules={() => setRules(true)} onEnd={() => setEndRoom(true)} onLeave={requestLeave}
            onInvite={() => void copy(invite, '邀请链接')} lobbyURL={lobbyURL} requestLobby={requestLobby}
            externalCode={externalCode} onCopyCode={copyCode} onServer={requestServer}
            canRoll={canRoll} sameStage={sameStage} isMyTurn={!!turnKey && turnPending} unreadLogs={unreadLogs}
            racePanel={racePanel} setRacePanel={setRacePanel} eventLogFocus={eventLogFocus}
            onClearEventLogFocus={() => setEventLogFocus(null)} onOpenEventLog={openEventLog} />}
          {visiblePhase === 'paused' && <div className="paper-panel"><h2>比赛已保存</h2><p>需要处理规则状态后继续，当前对局与所有分数均已保留。</p><p>{room.rulesStatus}</p><Button secondary onClick={() => socket.current?.emit('sync')}>重新同步</Button></div>}
          {!immersive && !isSelecting && <><div className="below-game"><Scoreboard room={room} /><EventLog room={room} /></div><MyTeam room={room} onDetail={showCharacter} /></>}
        </>}
        {!immersive && !isSelecting && <details className="room-details"><summary>房间设置与扩展说明</summary><p>最多 {room.maxPlayers} 人 · 操作时限 {room.timeoutSeconds === 0 ? '不限时' : `${room.timeoutSeconds} 秒`}。超时会自动代选，可选技能默认放弃。</p><button className="text-button" onClick={() => setRules(true)}>查看规则与操作说明</button><LandscapeControl className="text-button" /><ServerChoices current={currentServer} disabled={busy || !!readPendingCreation()} onSelect={requestServer} /></details>}
      </main>
    </>}
    {isSelecting && selectionMenuOpen && room && <RaceMenuPanel title="房间菜单" toggleSelector='[data-testid="selection-menu-toggle"]' className="selection-menu-panel" onClose={closeSelectionMenu}>
      <div className="race-menu-content">
        <div className="race-menu-room-bar">
          <RoomCodeChip compact code={externalCode} onCopy={copyCode} />
          <span>{selectionStageLabel}</span>
          <i className={`race-match-dot${online ? ' is-online' : ''}`} role="img" aria-label={connectionLabel} />
        </div>
        <nav className="race-menu-shortcuts" aria-label="房间快捷操作">
          <Button secondary aria-label="累计积分" onClick={() => setSelectionModal('scores')}><Icon kind="trophy" /><span>积分</span></Button>
          <Button secondary aria-label="事件记录" onClick={() => { setUnreadLogs(unreadLogTracker.markRead()); setSelectionModal('log'); }}><Icon kind="log" /><span>记录</span></Button>
          <Button secondary aria-label="玩法规则" onClick={() => setRules(true)}><Icon kind="rules" /><span>规则</span></Button>
          <Button secondary aria-label={muted ? '开启提示音' : '关闭提示音'} aria-pressed={!muted} onClick={() => setMuted(!muted)}><Icon kind={muted ? 'mute' : 'sound'} /><span>提示音</span></Button>
          {!spectator && room.hostId === room.selfId && <div className="race-menu-pause-slot"><RoomPauseControl room={room} busy={busy || !online} act={act} /></div>}
        </nav>
        {visiblePhase !== 'draft' && !spectator && <details className="race-menu-section" name="selection-menu-sections">
          <summary><Icon kind="people" /><span>我的队伍</span></summary>
          <div className="race-menu-section-body"><MyTeam room={room} onDetail={showCharacter} /></div>
        </details>}
        <details className="race-menu-section" name="selection-menu-sections">
          <summary><Icon kind="menu" /><span>房间与更多</span></summary>
          <div className="race-menu-section-body">
            <div className="race-menu-links">
              {room.mode !== 'practice' && room.mode !== 'ai' && <Button secondary onClick={() => void copy(invite, '邀请链接')}><Icon kind="copy" />邀请朋友</Button>}
              {!IS_CN_SITE && !spectator && <Button secondary onClick={() => setRenameOpen(true)}>修改昵称</Button>}
              <Button secondary disabled={busy} onClick={requestLeave}>退出房间</Button>
              <LandscapeControl className="button button-secondary" />
            </div>
            <ServerChoices current={currentServer} disabled={busy || !!readPendingCreation()} onSelect={requestServer} />
            <p className="race-menu-note">最多 {room.maxPlayers} 人 · 操作时限 {room.timeoutSeconds === 0 ? '不限时' : `${room.timeoutSeconds} 秒`}。超时会自动代选，可选技能默认放弃。</p>
            <p className="race-menu-note">{room.spectators?.filter(player => player.connected).length ?? 0} 人观战 · <RoomLifetime expiresAt={room.expiresAt} mode={room.mode} /></p>
            {room.hosting === 'browser' && <p className="race-menu-note">计算房主：{hostName}。{authorityText}</p>}
          </div>
        </details>
        {!spectator && room.hostId === room.selfId && <div className="race-menu-danger"><button type="button" className="end-room-button" disabled={busy || !canCloseRoom} onClick={() => setEndRoom(true)}>解散房间</button></div>}
      </div>
    </RaceMenuPanel>}
    {isSelecting && selectionMenuOpen && selectionModal && room && <Modal title={selectionModal === 'scores' ? '累计积分' : '事件记录'} onClose={() => setSelectionModal(undefined)}>
      <div className="race-detail-content">{selectionModal === 'scores' ? <Scoreboard room={room} /> : <EventLog room={room} />}</div>
    </Modal>}
    {!homePage && !immersive && !isSelecting && <footer className="footer"><ProjectLinks /></footer>}
    {!IS_CN_SITE && room && !closed && <RoomChat key={externalCode} room={room} community={community} connection={socket.current} immersive={immersive} suppressNotices={!!ownChoiceKey} onRename={() => setRenameOpen(true)} />}
    {!IS_CN_SITE && renameOpen && room && !closed && !spectator && <Modal title="修改昵称" onClose={() => setRenameOpen(false)}><RenameForm room={room} community={community} connection={socket.current} onSuccess={name => { setRenameOpen(false); toastQueue.push(`昵称已更新为 ${name}`); }} /></Modal>}
    {toast && <div className="toast" role="status">{toast}</div>}
    {!immersive && !voting && renderContinuation()}
    {detail && !closed && <CharacterModal id={detail.id} racerId={detail.racerId} room={room&&detail.roomCode===room.code?room:undefined} onDetail={showCharacter} onClose={() => setDetail(null)} />}
    {copyFallback && !closed && <Modal title="手动复制" onClose={() => setCopyFallback(null)}><div className="manual-copy"><p>长按或选中下方内容，复制后发给朋友。</p><input aria-label="待复制内容" value={copyFallback} readOnly onFocus={event => event.target.select()} /><Button secondary onClick={() => setCopyFallback(null)}>完成</Button></div></Modal>}
    {rules && <Modal title="玩法规则" onClose={() => setRules(false)}><RulesContent browser={BROWSER_HOST_MODE} /></Modal>}
    {lobbyNavigation && identity && !closed && <Modal title={switchingServer ? '切换服务器？' : '返回游戏大厅？'} busy={busy} descriptionId="lobby-navigation-description" onClose={() => setLobbyNavigation(null)}><div className="end-room-confirm"><p id="lobby-navigation-description">{switchingServer ? `即将打开${backendLabel(switchingServer)}的独立游戏入口。当前房间仍属于 ${backendLabel(identity.backendId ?? room?.backendId)}。` : '仅暂时返回大厅，当前房间与座位保留，稍后可通过首页继续或原链接回来；若要放弃座位请使用「退出房间」。'}</p>{room?.hosting === 'browser' && room.authorityId === room.selfId && <p>你是计算房主，离开此页后对局会等待你返回。</p>}<div className="end-room-confirm-actions"><Button secondary data-modal-focus="" disabled={busy} onClick={() => setLobbyNavigation(null)}>继续留在房间</Button><Button disabled={busy || !!readPendingCreation()} onClick={() => { if (busyRef.current || readPendingCreation()) return; const target = switchingServer ? backendEntryUrl(getBackend(switchingServer)) : lobbyURL; if (target) location.assign(target); }}>{switchingServer ? '确认切换服务器' : '确认返回游戏大厅'}</Button></div></div></Modal>}
    {endRoom && !closed && room && !spectator && room.hostId === room.selfId && <Modal title="解散房间？" busy={busy} descriptionId="end-room-description" onClose={() => { if (!busyRef.current) setEndRoom(false); }}><div className="end-room-confirm"><p id="end-room-description">确认后将解散整个房间，所有玩家都会退出，观战者也将离开。此操作不能撤销，房间和对局不能恢复。</p>{error && <p className="end-room-error" role="alert">{error}</p>}<div className="end-room-confirm-actions"><Button secondary data-modal-focus="" disabled={busy} onClick={() => setEndRoom(false)}>取消</Button><Button className="button-danger" disabled={busy || !canCloseRoom} onClick={async () => { if (await act({ type: 'close' })) setEndRoom(false); }}>{busy ? '正在解散…' : '解散房间'}</Button></div></div></Modal>}
    {leaving && !closed && <Modal title="退出房间？" busy={busy} descriptionId="leave-room-description" onClose={() => { if (!busyRef.current) setLeaving(false); }}><div className="end-room-confirm"><p id="leave-room-description">选择暂时离开，或立即解散这个房间。</p>{error && <p className="end-room-error" role="alert">{error}</p>}<div className="leave-room-options"><section><h3>退出，保留房间</h3><p>房主所有标签页离开后最多保留 {ownerAwayLabel(room??{})}。{room?.pause?.offlineExpiresAt!==undefined&&<>本次暂停离线保留截止：{new Date(room.pause.offlineExpiresAt).toLocaleString('zh-CN')}，刷新或短暂重连不会顺延。</>}{room?.hosting === 'browser' && '计算房主退出后比赛暂停。'}</p><p>到期时，尚未完成且有真人在线的比赛会发起 60 秒全员续赛投票；全员同意后仅打完本场，否则关闭房间。</p><p>用原浏览器打开原邀请链接，或从首页「继续上次房间」返回。房主在房间正式关闭前返回可解除续赛限制；暂停中的比赛仍需点击「继续对局」。已关闭的房间无法恢复。</p><Button disabled={busy} onClick={() => void leave()}>{busy ? '正在退出…' : '确认退出房间'}</Button></section>{room && !spectator && room.hostId === room.selfId && <section><h3>解散，立即关闭</h3><p>关闭对局并让所有人退出，不再保留房间。点击后需要再次确认。</p><Button className="button-danger" disabled={busy || !canCloseRoom} onClick={() => { setLeaving(false); setEndRoom(true); }}>解散房间</Button></section>}</div><div className="end-room-confirm-actions"><Button secondary data-modal-focus="" disabled={busy} onClick={() => setLeaving(false)}>继续留在房间</Button></div></div></Modal>}
  </PublicEventConnection></ModalCount.Provider>;
}

type EntryMode = 'create' | 'join' | 'practice' | 'ai';

function Home({ code, onBackend, onBusy, onConnection, onEnter, onResume, onHome, onDetail, paused, settingsOpen, onCloseSettings, preferences }: {
  code: string;
  onBackend: (backend: BackendId) => void;
  onBusy: (busy: boolean) => void;
  onConnection: (status: EntryConnection) => void;
  onEnter: (reply: { identity: Identity; room: RoomView }) => void;
  onResume: (identity: Identity) => void;
  onHome: () => void;
  onDetail: ShowCharacter;
  paused: boolean;
  settingsOpen: boolean;
  onCloseSettings: () => void;
  preferences: {
    lowQuality: boolean; setLowQuality: (value: boolean) => void;
    reduceMotion: boolean; setReduceMotion: (value: boolean) => void;
    muted: boolean; setMuted: (value: boolean) => void;
  };
}) {
  const pendingCreation = readPendingCreation();
  // Home is only mounted without an active identity. A pending receipt also
  // stays here until its original idempotent request has been resolved.
  const servers = useBackendSelection(pendingCreation ? '' : code);
  useEffect(() => { if (servers.selected) onBackend(servers.selected); }, [servers.selected, onBackend]);
  const entryConnection = servers.checking ? 'checking' : servers.available ? 'ready' : 'error';
  useEffect(() => onConnection(entryConnection), [entryConnection, onConnection]);
  const [fixedNickname, setFixedNickname] = useState(randomNickname);
  const [name, setName] = useState(() => { if(IS_CN_SITE){try{localStorage.removeItem('magical-athlete:name');}catch{} return '';} try { return localStorage.getItem('magical-athlete:name') ?? ''; } catch { return ''; } });
  const [joinCode, setJoinCode] = useState(code);
  const [maxPlayers, setMaxPlayers] = useState(6);
  const [timeoutSeconds, setTimeoutSeconds] = useState(120);
  const [aiCount, setAiCount] = useState(3);
  const [configDrafts, setConfigDrafts] = useState(() => Object.fromEntries((['create','practice','ai'] as const).map(kind=>[kind,{...legacyRoomConfig(kind==='practice'?'mixed':'original'),competition:presetCompetition()}])) as Record<'create'|'practice'|'ai', ReturnType<typeof legacyRoomConfig>>);
  const [customCompetitionDrafts,setCustomCompetitionDrafts] = useState<Partial<Record<'create'|'practice'|'ai',CustomCompetitionDraft>>>({});
  const creationRequest = useRef<{signature:string;id:string}|null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { onBusy(busy); return () => onBusy(false); }, [busy, onBusy]);
  const [error, setError] = useState('');
  const [retryError, setRetryError] = useState('');
  const [entry, setEntry] = useState<'create' | 'join' | 'practice' | null>(code ? 'join' : null);
  const [practiceMode, setPracticeMode] = useState<'practice' | 'ai'>('practice');
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const directory = useRoomDirectory();
  const [role, setRole] = useState<RoomRole>(() => spectatorInvite() ? 'spectator' : 'player');
  const mode: EntryMode = entry === 'practice' ? practiceMode : entry ?? 'create';
  const draftKind = mode === 'join' ? 'create' : mode;
  const roomConfig = configDrafts[draftKind];
  const playerCount = mode === 'practice' ? 1 : mode === 'ai' ? aiCount + 1 : maxPlayers;
  const setRoomConfig = (config: ReturnType<typeof legacyRoomConfig>) => setConfigDrafts(previous => ({ ...previous, [draftKind]: config }));
  useEffect(() => {
    setJoinCode(code);
    if (code) { setEntry('join'); setRole(spectatorInvite() ? 'spectator' : 'player'); }
  }, [code]);
  function openEntry(next: typeof entry) {
    setError('');
    setEntry(next);
  }
  function closeEntry() {
    openEntry(null);
    if (code) onHome();
  }
  async function enterSelected(entryMode: EntryMode = mode, enteredCode = joinCode, entryRole = role) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const joining = entryMode === 'join';
      const solo = entryMode === 'practice' || entryMode === 'ai';
      const targetCode = joining ? enteredCode : null;
      if (joining && !targetCode) throw new Error('请选择列表中的房间，或输入朋友发来的房间码。');
      const parsed = targetCode ? parseRoomCode(targetCode) : null;
      if (targetCode && !parsed) throw new Error('请输入完整房间码，例如 C-ABC234 或 A-XYZ678。');
      if (parsed?.backendId && parsed.backendId !== SITE_BACKEND_ID) throw new Error(FOREIGN_INVITATION_ERROR);
      const targetBackend = SITE_BACKEND_ID;
      const saved = targetCode ? readIdentity(targetCode, entryRole, targetBackend) : null;
      if (saved) { onResume(saved); return; }
      const nickname = IS_CN_SITE ? fixedNickname.name : name.trim() || (solo ? '胡闹选手' : '');
      if (!nickname) {
        document.getElementById('modal-entry-name')?.focus();
        throw new Error('先给自己取个昵称，再选择房间。');
      }
      const entryURL = backendEntryUrl(getBackend(targetBackend), targetCode ?? undefined, undefined, joining && entryRole === 'spectator');
      if (entryURL) {
        if (pendingCreation) throw new Error('请先确认原服务器的建房请求，再切换入口。');
        location.assign(entryURL);
        return;
      }
      if (!servers.statuses.some(status => status.backend.id === targetBackend && status.state === 'available')) {
        throw new Error(`${backendLabel(targetBackend)}连接失败或尚未开放，请重新检测后重试。`);
      }
      const config = configDrafts[joining ? 'create' : entryMode];
      const creation = {
        name: nickname,
        ...(IS_CN_SITE ? { nicknameId: fixedNickname.id } : {}),
        backendId: targetBackend,
        maxPlayers,
        timeoutSeconds: solo ? 0 : timeoutSeconds,
        mode: solo ? entryMode : 'multiplayer' as const,
        aiCount,
        characterPool: legacyPoolForConfig(config),
        config,
        ...(joining ? { role: entryRole } : {}),
      };
      const signature = JSON.stringify(creation);
      if (creationRequest.current?.signature !== signature) creationRequest.current = { signature, id: randomId() };
      const reply = await enterRoom(targetCode, { ...creation, requestId: creationRequest.current.id });
      try { if (!IS_CN_SITE) localStorage.setItem('magical-athlete:name', nickname); } catch { /* Optional. */ }
      onEnter(reply);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '无法进入房间，请重试。');
    } finally {
      setBusy(false);
    }
  }
  async function retryPendingCreation() {
    if (busy || !pendingCreation) return;
    setBusy(true);
    setRetryError('');
    try {
      onEnter(await enterRoom(null, { name: name.trim() || '胡闹选手', backendId: pendingCreation.backendId, requestId: pendingCreation.requestId }));
    } catch (cause) {
      setRetryError(cause instanceof Error ? cause.message : '原服务器尚未确认建房，请重试。');
    } finally {
      setBusy(false);
    }
  }

  const joinTarget = parseRoomCode(joinCode);
  const foreignCode = !!joinTarget?.backendId && joinTarget.backendId !== SITE_BACKEND_ID;
  const nicknameInput = (id: string, required = false) => <input id={id} name="name" placeholder="比如：跑不动同学" autoComplete="nickname" maxLength={20} value={name} onChange={event => setName(event.target.value)} required={required} disabled={busy} />;
  const blocked = busy || !!pendingCreation;
  const unavailable = entryConnection === 'error';

  const [squadIndex, setSquadIndex] = useState(0);
  const showcaseSquad = SHOWCASE_SQUADS[squadIndex];
  const [stageMode, setStageMode] = useState<'2d' | '3d'>(() => typeof WebGL2RenderingContext === 'undefined' ? '2d' : '3d');
  const [availability, setAvailability] = useState<'loading' | 'ready' | 'lost' | 'failed'>(() => typeof WebGL2RenderingContext === 'undefined' ? 'failed' : 'loading');
  const [hovered, setHovered] = useState<string | null>(null);
  const [ticker, setTicker] = useState<ShowcaseTicker | null>(null);
  const stagePaused = paused || settingsOpen || !!entry || directoryOpen;
  const showing3D = stageMode === '3d' && availability === 'ready';
  const activeTicker = showing3D && ticker && showcaseSquad.some(id => id === ticker.spotlightCharacterId) ? ticker : null;
  const activeTickerCharacterId = hovered ?? activeTicker?.spotlightCharacterId ?? showcaseSquad[0];
  const activeName = characterName(activeTickerCharacterId);
  const handleReady = useCallback(() => setAvailability('ready'), []);
  const handleLost = useCallback(() => { setAvailability('lost'); setHovered(null); }, []);
  const handleFailure = useCallback(() => { setAvailability('failed'); setStageMode('2d'); setHovered(null); }, []);
  function toggleStage() {
    setHovered(null);
    setTicker(null);
    setAvailability('loading');
    setStageMode(current => current === '3d' ? '2d' : '3d');
  }

  return <main className="home home-stage-shell">
    <section className={`hero carnival-stage${stagePaused ? ' is-paused' : ''}`} data-stage-mode={showing3D ? '3d' : '2d'}>
      {stageMode === '3d' && <div className="home-stage-layer" aria-hidden="true" data-hovered={!!hovered}>
        <SceneBoundary resetKey={0} retry={handleFailure} onFailure={handleFailure} fallback={null}>
          <Suspense fallback={null}><HomeStage3D squad={showcaseSquad} lowQuality={preferences.lowQuality}
            reduceMotion={preferences.reduceMotion} paused={stagePaused || availability === 'lost'} hovered={hovered}
            onDetail={onDetail} onHover={setHovered} onTicker={setTicker} onReady={handleReady} onUnavailable={handleLost} /></Suspense>
        </SceneBoundary>
      </div>}
      {showing3D ? <><div className="stage-scrim-top" /><div className="stage-scrim-bottom" /></> :
        <div className="carnival-stage-backdrop" aria-hidden="true">
          <div className="stage-bunting">{Array.from({ length: 12 }, (_, index) => <i key={index} />)}</div>
          <div className="hero-orbit" /><div className="stage-start-line" />
          <div className="hero-finish"><Icon kind="flag" size={58} /></div>
        </div>}
      <div className="hero-title">
        <div className="hero-title-row"><h1>胡闹运动会</h1><span className="hero-stamp"><strong>1–8人</strong></span></div>
        <button type="button" className="stage-live-ticker" aria-haspopup="dialog" onClick={() => onDetail(activeTickerCharacterId)}>
          <Avatar id={activeTickerCharacterId} />
          <span>{hovered ? `查看 ${activeName} 的技能 ›` : activeTicker?.tickerText ?? `${activeName} 在起跑线就位！`}</span>
          {!hovered && <small>看技能 ›</small>}
        </button>
      </div>
      <div className="stage-controls">
        <button type="button" aria-label="换一批赛道选手" onClick={() => { setHovered(null); setSquadIndex(pickNextShowcaseSquad); }}>
          <Icon kind="dice" size={16} /><span>换阵容</span>
        </button>
        <button type="button" aria-label="3D 舞台" aria-pressed={stageMode === '3d' && availability !== 'lost'}
          disabled={availability === 'failed' || availability === 'lost'} onClick={toggleStage}>
          {stageMode === '3d' && availability !== 'lost' ? '3D' : '2D'}
        </button>
      </div>
      <div className={showing3D ? 'stage-skill-shortcuts' : 'hero-art stage-racers'}>
        {showcaseSquad.map((id, index) => <button key={id} type="button" className={showing3D ? 'stage-skill-shortcut' : `stage-racer stage-racer-${index}`}
          onClick={() => onDetail(id)} aria-haspopup="dialog" aria-label={`查看${characterName(id)}的技能`}>
          {showing3D ? <span className="sr-only">查看{characterName(id)}的技能</span> :
            <><span className="stage-racer-figure"><Avatar id={id} /></span><span className="stage-racer-name">{characterName(id)}</span></>}
        </button>)}
      </div>
    </section>
    <div className="home-dock-column">
      <OwnedRoomReturn onResume={onResume} disabled={busy}>
        {pendingCreation && <button type="button" className="home-meta-link is-alert" data-testid="retry-pending-creation" disabled={busy} onClick={() => void retryPendingCreation()}>{retryError ? `确认上次建房 · ${retryError}` : busy ? '正在确认上次建房…' : '确认上次建房 · 点击重试'}</button>}
      </OwnedRoomReturn>
      <section className="home-action-dock" aria-label="进入游戏">
        {IS_CN_SITE ? <div className="dock-nickname dock-nickname-cn">
          <span className="dock-nickname-label">昵称</span><strong className="dock-nickname-value">{fixedNickname.name}</strong>
          <button type="button" className="dock-reroll-button" disabled={blocked} aria-label="更换随机昵称" title="更换随机昵称" onClick={() => setFixedNickname(previous => { let next = randomNickname(); while (next.id === previous.id) next = randomNickname(); return next; })}><Icon kind="dice" size={20} /></button>
        </div> : <div className="dock-nickname dock-nickname-global"><label className="dock-nickname-label" htmlFor="entry-name">昵称</label>{nicknameInput('entry-name')}</div>}
        <div className="home-dock-actions">
          {([['create', '创建房间', 'flag'], ['join', '加入房间', 'people'], ['practice', '单人练习', 'dice']] as const).map(([kind, label, icon]) =>
            <button key={kind} id={`${kind}-tab`} type="button" className={`home-dock-tile${kind === 'create' ? ' home-dock-primary' : ''}`} disabled={busy || (kind !== 'join' && !!pendingCreation)} aria-haspopup="dialog" onClick={() => openEntry(kind)}>
              <span className="dock-tile-icon"><Icon kind={icon} size={24} /></span><strong>{label}</strong>
            </button>)}
        </div>
      </section>
      <div className="home-meta-strip">
        <button type="button" className="home-meta-link" aria-haspopup="dialog" onClick={() => { setError(''); setDirectoryOpen(true); }}>公开房间 <span className="home-meta-count">{directory.rooms.length}</span></button>
        {unavailable && <button type="button" className="home-meta-link is-alert" disabled={busy} onClick={() => void servers.refresh()}>连接失败 · 重新检测</button>}
      </div>
    </div>
    {entry && <Modal key={entry} title={entry === 'create' ? '创建房间' : entry === 'join' ? '加入房间' : '单人练习'} busy={busy} fitVisualViewport onClose={closeEntry}>
      <form className="home-modal-form" onSubmit={event => { event.preventDefault(); void enterSelected(); }}>
        {entry === 'practice' && (() => {
          const comp = competitionConfig(roomConfig);
          const presetName = comp.preset === 'custom' ? '自定义赛程' : PRESETS[comp.preset].name;
          const raceTotal = expandedSchedule(comp).length;
          return <>
            <div className="practice-mode-switch" role="group" aria-label="练习模式">
              {([['practice', '纯单人练习'], ['ai', '人机对战']] as const).map(([kind, label]) => <button type="button" className="practice-mode-option" key={kind} aria-pressed={practiceMode === kind} disabled={busy} onClick={() => { setPracticeMode(kind); setError(''); }}><strong>{label}</strong></button>)}
            </div>
            <p className="practice-quick-hint" role="note">{practiceMode === 'practice' ? `当前方案：${raceTotal} 场${presetName} · 自由选人，直接点下方「开始游戏」即可开玩。` : `已配好 ${aiCount} 位电脑对手的 ${raceTotal} 场${presetName}，可直接开跑或在下方调整方案。`}</p>
          </>;
        })()}
        {entry === 'join' ? <>
          <fieldset className="join-role" disabled={busy}><legend>加入身份</legend>{([['player', '参赛'], ['spectator', '观战']] as const).map(([value, label]) => <label key={value}><input type="radio" name="roomRole" value={value} checked={role === value} onChange={() => setRole(value)} /><span>{label}</span></label>)}</fieldset>
          <label>房间码<input name="roomCode" className="room-code-input" data-modal-focus="" placeholder="输入朋友发来的房间码" autoCapitalize="characters" maxLength={12} value={joinCode} onChange={event => { setJoinCode(event.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '')); setError(''); }} required disabled={busy} /></label>
          {foreignCode && <p className="form-error" role="alert">{FOREIGN_INVITATION_ERROR}</p>}
          {joinTarget && !joinTarget.backendId && <p className="target-backend-note">这是六位旧房间码，将在{IS_CN_SITE ? '国内站' : '海外站'}查询。请与房主确认所属站点。</p>}
        </> : mode === 'ai' ? <label>AI 人数<select aria-label="AI 人数" value={aiCount} disabled={busy} onChange={event => setAiCount(Number(event.target.value))}>{Array.from({ length: 7 }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n} 位 AI{n === 1 ? ' · 两人双角色' : n >= 6 ? ' · 扩展规则' : ''}</option>)}</select></label>
          : mode === 'create' && <>
            <div className="form-split">
              <label>房间人数上限<select value={maxPlayers} disabled={busy} onChange={event => setMaxPlayers(Number(event.target.value))}>{Array.from({ length: 7 }, (_, i) => i + 2).map(n => <option key={n} value={n}>{n} 人{n >= 7 ? ' · 扩展规则' : n === 2 ? ' · 双角色' : ' · 标准'}</option>)}</select></label>
              <label>每次操作时限<select value={timeoutSeconds} disabled={busy} onChange={event => setTimeoutSeconds(Number(event.target.value))}><option value={0}>不限时</option><option value={60}>60 秒</option><option value={90}>90 秒</option><option value={120}>120 秒</option><option value={180}>180 秒</option></select></label>
            </div>
            <label>房间可见性<select value={roomConfig.visibility ?? 'public'} disabled={busy} onChange={event => setRoomConfig({ ...roomConfig, visibility: event.target.value as 'public' | 'private' })}><option value="public">公开 · 房间列表可见</option><option value="private">私密 · 凭邀请或房间码加入</option></select></label>
          </>}
        {!IS_CN_SITE && entry !== 'practice' && <label htmlFor="modal-entry-name">昵称{nicknameInput('modal-entry-name', true)}</label>}
        {entry !== 'join' && <RoomConfigFields key={draftKind} config={roomConfig} onChange={setRoomConfig} disabled={busy} players={playerCount} practice={mode === 'practice'} tiered customDraft={customCompetitionDrafts[draftKind]} onRememberCustom={draft => setCustomCompetitionDrafts(previous => ({ ...previous, [draftKind]: draft }))} />}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="home-modal-submit"><Button type="submit" disabled={busy || servers.checking || (entry === 'join' ? foreignCode : !!pendingCreation || unavailable || !!roomConfigError(roomConfig, playerCount, mode === 'practice'))}>{busy ? '正在进入…' : entry === 'create' ? '创建房间' : entry === 'practice' ? '开始游戏' : role === 'spectator' ? '观战' : '加入房间'}</Button></div>
      </form>
    </Modal>}
    {directoryOpen && <Modal title="公开房间" busy={busy} onClose={() => setDirectoryOpen(false)}>
      <div className="home-directory-modal">
        <RoomDirectory {...directory} busy={busy || servers.checking} onJoin={(roomCode, nextRole) => {
          if (IS_CN_SITE || name.trim() || readIdentity(roomCode, nextRole, SITE_BACKEND_ID)) {
            void enterSelected('join', roomCode, nextRole);
          } else {
            setJoinCode(roomCode);
            setRole(nextRole);
            setDirectoryOpen(false);
            openEntry('join');
          }
        }} />
        {error && <p className="directory-error" role="alert">{error}</p>}
      </div>
    </Modal>}
    {settingsOpen && <Modal title="设置" onClose={onCloseSettings}>
      <div className="home-settings-body">
        <section className="home-settings-section">
          <h3>线路连接</h3>
          <BackendSelector statuses={servers.statuses} selected={servers.selected} checking={servers.checking} disabled={blocked} onSelect={servers.choose} onRefresh={() => void servers.refresh()} />
          {servers.available && !servers.checking && <Button secondary disabled={blocked} onClick={() => void servers.refresh()}>重新检测</Button>}
        </section>
        <section className="home-settings-section">
          <h3>画面与声音</h3>
          <label className="home-settings-toggle"><input type="checkbox" checked={preferences.lowQuality} onChange={event => preferences.setLowQuality(event.target.checked)} />低画质</label>
          <label className="home-settings-toggle"><input type="checkbox" checked={preferences.reduceMotion} onChange={event => preferences.setReduceMotion(event.target.checked)} />减少动效</label>
          <label className="home-settings-toggle"><input type="checkbox" checked={!preferences.muted} onChange={event => preferences.setMuted(!event.target.checked)} />提示音</label>
          <LandscapeControl className="button button-secondary" />
        </section>
        <div className="home-settings-footer"><ProjectLinks settings /></div>
      </div>
    </Modal>}
  </main>;
}

function OwnedRoomReturn({ onResume, disabled, children }: { onResume: (identity: Identity) => void; disabled: boolean; children?: ReactNode }) {
  const [entries, setEntries] = useState(() => seedOwnedRoomEntries(ownedRoomSnapshots(), []));
  const [checking, setChecking] = useState(false);
  const [returning, setReturning] = useState('');
  const [revision, setRevision] = useState(0);
  const mounted = useRef(false);
  const resumeDisabled = useRef(disabled);
  resumeDisabled.current = disabled;
  const returnInFlight = useRef(false);
  const probes = useRef(new Map<string, Promise<OwnedRoomProbeResult>>());
  const nonOwnerTokens = useRef(new Map<string, string>());

  const probe = useCallback(({ key, identity }: OwnedRoomEntry) => {
    const requestKey = `${key}:${identity.token}`;
    const existing = probes.current.get(requestKey);
    if (existing) return existing;
    const request = checkOwnedRoom(identity).then(
      (room): OwnedRoomProbeResult => room ? { key, outcome: 'verified', room } : { key, outcome: 'removed' },
      (cause: unknown): OwnedRoomProbeResult => ({
        key, outcome: 'failed',
        error: cause instanceof Error ? cause.message : '暂时无法返回原房间，请稍后重试。',
      }),
    ).finally(() => probes.current.delete(requestKey));
    probes.current.set(requestKey, request);
    return request;
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    let active = true;
    let fetching = false;
    let refreshQueued = false;
    const refresh = async () => {
      if (fetching) { refreshQueued = true; return; }
      const snapshots = ownedRoomSnapshots();
      const candidates = seedOwnedRoomEntries(snapshots, []);
      const visibleSnapshots = snapshots.filter(snapshot => {
        const key = formatRoomCode(snapshot.identity.roomCode, snapshot.identity.backendId ?? 'cloudflare');
        return nonOwnerTokens.current.get(key) !== snapshot.identity.token;
      });
      setEntries(previous => seedOwnedRoomEntries(visibleSnapshots, previous));
      setChecking(visibleSnapshots.length > 0);
      if (!candidates.length) return;
      fetching = true;
      const results = await Promise.all(candidates.map(probe));
      fetching = false;
      if (!active) return;
      const candidateByKey = new Map(candidates.map(entry => [entry.key, entry]));
      const activeResults: OwnedRoomProbeResult[] = [];
      const rediscovered: { identity: Identity; saved?: OwnedRoomEntry['room'] }[] = [];
      for (const result of results) {
        const candidate = candidateByKey.get(result.key);
        if (!candidate) continue;
        if (result.outcome === 'verified') {
          nonOwnerTokens.current.delete(result.key);
          rediscovered.push({ identity: candidate.identity, saved: result.room });
          activeResults.push(result);
        } else if (result.outcome === 'removed') {
          nonOwnerTokens.current.set(result.key, candidate.identity.token);
          activeResults.push(result);
        } else if (nonOwnerTokens.current.get(result.key) !== candidate.identity.token) {
          activeResults.push(result);
        }
      }
      setEntries(previous => {
        const seeded = rediscovered.length
          ? seedOwnedRoomEntries([
              ...previous.map(entry => ({ identity: entry.identity, saved: entry.room })),
              ...rediscovered,
            ], previous)
          : previous;
        return applyOwnedRoomProbeResults(seeded, activeResults.filter(result => {
          const candidate = candidateByKey.get(result.key);
          return !!candidate && seeded.some(entry => entry.key === result.key && entry.identity.token === candidate.identity.token);
        }));
      });
      setChecking(false);
      if (refreshQueued) { refreshQueued = false; void refresh(); }
    };
    const changed = () => void refresh();
    void refresh();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') changed(); }, 10_000);
    addEventListener('focus', changed);
    addEventListener('storage', changed);
    addEventListener(OWNED_ROOMS_CHANGED, changed);
    return () => {
      active = false;
      clearInterval(timer);
      removeEventListener('focus', changed);
      removeEventListener('storage', changed);
      removeEventListener(OWNED_ROOMS_CHANGED, changed);
    };
  }, [probe, revision]);

  async function resume(entry: OwnedRoomEntry) {
    if (returnInFlight.current || disabled) return;
    returnInFlight.current = true;
    setReturning(entry.key);
    const result = await probe(entry);
    returnInFlight.current = false;
    if (!mounted.current) return;
    setReturning('');
    setEntries(previous => previous.some(current => current.key === entry.key && current.identity.token === entry.identity.token)
      ? applyOwnedRoomProbeResults(previous, [result]) : previous);
    if (result.outcome === 'verified' && !resumeDisabled.current) {
      const identity = readIdentity(entry.identity.roomCode, 'player', entry.identity.backendId);
      if (identity?.token !== entry.identity.token) return;
      rememberOwnedRoom({ ...result.room, hostId: result.room.playerId, ownerId: result.room.playerId }, identity, true);
      onResume(identity);
    }
  }

  const unverified = hasUnverifiedOwnedRooms(entries);
  const error = entries.find(entry => entry.error)?.error;
  if (!children && !entries.length) return null;
  return <div className={`home-recovery-bar${unverified ? ' is-unverified' : ''}`}>
    {children}
    {entries.slice(0, 2).map(entry => <button key={entry.key} type="button" className="home-meta-link is-resume" data-testid={`owned-room-${entry.key}`} disabled={disabled || !!returning} onClick={() => void resume(entry)}>
      {returning === entry.key ? '正在返回…' : `继续上次房间 ${entry.key}`}
      {entry.status === 'unverified' && <span className="home-recovery-status">未核实</span>}
    </button>)}
    {(unverified || error) && <button type="button" className="home-meta-link is-alert" data-testid="owned-room-retry" disabled={disabled || checking} title={error || '暂无法核实上次房间，点击重试'} onClick={() => setRevision(value => value + 1)}>{checking ? '正在核实上次房间…' : '暂无法核实 · 点击重试'}</button>}
  </div>;
}

function RoomLifetime({ expiresAt }: { expiresAt?: number; mode?: RoomView['mode'] }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(timer); }, []);
  if (!expiresAt || expiresAt === Number.MAX_SAFE_INTEGER) return <>房主在线时无固定到期时间</>;
  const minutes = Math.max(0, Math.ceil((expiresAt - now) / 60_000));
  return <span title={`到期时间：${new Date(expiresAt).toLocaleString('zh-CN')}`}>{minutes ? `剩余 ${minutes >= 60 ? `${Math.floor(minutes / 60)} 小时 ` : ''}${minutes % 60} 分钟` : '即将到期'} · 截止 {new Date(expiresAt).toLocaleString('zh-CN')}</span>;
}

function useRoomDirectory() {
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [backends, setBackends] = useState<Awaited<ReturnType<typeof listRoomDirectory>>['backends']>([]);
  const [capacity,setCapacity]=useState<{used:number;limit:number}|undefined>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let current = true;
    let fetching = false;
    const refresh = async () => {
      if (fetching) return;
      fetching = true;
      if (current) setLoading(true);
      try { const next = await listRoomDirectory(); if (current) { setRooms(next.rooms.filter(room => room.mode !== 'practice'));setCapacity(next.capacity);setBackends(next.backends??[]); setError(''); } }
      catch (cause) { if (current) setError(cause instanceof Error ? cause.message : '房间列表暂时无法加载，可使用房间码加入。'); }
      finally { fetching = false; if (current) setLoading(false); }
    };
    void refresh();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, 10_000);
    const focus = () => void refresh();
    addEventListener('focus', focus);
    return () => { current = false; clearInterval(timer); removeEventListener('focus', focus); };
  }, [revision]);
  return { rooms, backends, capacity, loading, error, refresh: () => setRevision(value => value + 1) };
}

function RoomDirectory({ busy, onJoin, rooms, backends, capacity, loading, error, refresh }: ReturnType<typeof useRoomDirectory> & {
  busy: boolean;
  onJoin: (code: string, role: RoomRole) => void;
}) {
  return <section className="room-directory" aria-label="房间列表"><div className="room-directory-heading"><div>{capacity&&<p className={`room-capacity${capacity.used>=capacity.limit?' is-full':''}`} role="status">对战房间 {capacity.used} / {capacity.limit}</p>}</div><IconButton icon="refresh" label="刷新列表" disabled={loading} onClick={refresh} /></div>{backends?.filter(backend=>!backend.available).map(backend=><p key={backend.backendId} className="directory-error" role="status">{backendLabel(backend.backendId)}：{backend.error||'暂不可用，房间列表读取失败'}</p>)}{error && <p className="directory-error" role="alert">{error}</p>}{!rooms.length ? <p className="directory-empty" role="status">{loading ? '正在寻找赛场…' : error||backends?.some(backend=>!backend.available) ? '部分服务器列表未确认，请稍后刷新或通过房间码加入。' : '暂无公开房间'}</p> : <div className="room-directory-list">{rooms.map(room => {
    const external = formatRoomCode(room.code,room.backendId??'cloudflare');
    const returning = !!readIdentity(room.code, 'player',room.backendId);
    const canJoin = returning || (room.phase === 'lobby' && (!room.mode || room.mode === 'multiplayer') && room.playerCount < room.maxPlayers && room.authorityOnline !== false);
    return <article className="directory-room" key={external} data-testid={`directory-room-${external}`}><div className="directory-room-main"><div><strong>{room.hostName} 的房间</strong><span className={`directory-phase ${room.phase === 'lobby' ? 'is-lobby' : ''}`}>{phaseLabels[room.phase]}</span></div><p><b>{external}</b><span aria-label={`${room.playerCount} / ${room.maxPlayers} 位选手`}><Icon kind="people" size={17} />{room.playerCount}/{room.maxPlayers}</span><span aria-label={`${room.spectatorCount} 人观战`}><Icon kind="eye" size={17} />{room.spectatorCount}</span></p>{room.authorityOnline === false && <small>等待房主重连</small>}</div><div className="directory-room-actions"><Button type="button" disabled={busy || !canJoin} onClick={() => onJoin(external, 'player')}>{returning ? '返回房间' : room.mode === 'practice' || room.mode === 'ai' ? '专属赛场' : room.phase !== 'lobby' ? '已开赛' : room.playerCount >= room.maxPlayers ? '已满员' : '加入房间'}</Button><Button type="button" secondary disabled={busy} onClick={() => onJoin(external, 'spectator')}>观战</Button></div></article>;
  })}</div>}</section>;
}

function Lobby({ room, busy, act }: { room: RoomView; busy: boolean; act: (action: GameAction) => Promise<boolean> | void; copy: (value: string, label: string) => void; copyCode: (value: string) => void }) {
  const self = room.role === 'spectator' ? undefined : room.players.find(player => player.id === room.selfId);
  const ready = room.players.length >= (room.mode==='practice'?1:2) && room.players.every(player => player.ready && player.connected);
  const isHost = !!self && room.selfId === room.hostId;
  const transferTargets = eligibleHostTransferTargets(room);
  const preferredThreePlayerMode: ThreePlayerMode = room.config?.threePlayerMode ?? 'single';
  const [threePlayerMode, setThreePlayerMode] = useState<ThreePlayerMode>(preferredThreePlayerMode);
  useEffect(() => setThreePlayerMode(preferredThreePlayerMode), [isHost, room.players.length, preferredThreePlayerMode]);
  const threePlayers = room.players.length === 3;
  const quickMode = room.mode !== 'practice' && room.config?.quickMode === true;
  const modeError = threePlayers ? roomConfigError({ ...(room.config ?? legacyRoomConfig(room.characterPool)), threePlayerMode }, 3) : undefined;
  const modeControls = threePlayers && <div className="three-player-mode">
    <span id="three-player-label">三人玩法</span>
    {isHost ? <div role="group" aria-labelledby="three-player-label">
      {(['single', 'double'] as const).map(mode => <button type="button" key={mode} disabled={busy}
        aria-pressed={threePlayerMode === mode} onClick={() => setThreePlayerMode(mode)}>{mode === 'single' ? '每人单角色' : '每人双角色'}</button>)}
    </div> : <strong>{preferredThreePlayerMode === 'single' ? '每人单角色' : '每人双角色'}</strong>}
    {isHost && modeError && <p className="form-error" role="alert">{modeError}</p>}
  </div>;
  const start = () => void act(threePlayers ? { type: 'start', threePlayerMode } : { type: 'start' });
  return <><div className="lobby-layout is-focused"><section className="player-area"><div className="lobby-count"><span>{room.players.length}<small> / {room.maxPlayers} 人已入座</small></span><span className="ready-count">{room.players.filter(p => p.ready).length} 人已准备</span></div><div className="lobby-seats">{Array.from({ length: room.maxPlayers }, (_, index) => { const player = room.players.find(p => p.seat === index); return player ? <div className={`seat ${player.id === room.selfId ? 'self-seat' : ''}`} key={player.id} style={{ '--player-color': player.color } as CSSProperties}><span className="seat-avatar">{player.name.slice(0, 1)}<span>{player.seat + 1}</span></span><div><strong>{player.name}{player.id === room.selfId && <small>你</small>}{player.isAI && <small>电脑</small>}{!!player.nicknameBadge && <small>#{player.nicknameBadge}</small>}</strong><p>{player.id === room.hostId ? '房主' : '运动员'} · {player.connected ? '在线' : '暂时离线'}</p></div>{isHost&&self&&player.id!==room.hostId&&<button type="button" className="seat-kick" aria-label={`踢出 ${player.name}`} disabled={busy} onClick={()=>{if(window.confirm(`确认将「${player.name}」踢出房间？席位和准备状态将清除，原身份无法继续操作或重连。`))void act({type:'kick',playerId:player.id});}}>踢出</button>}<span className={`ready-badge ${player.ready ? 'is-ready' : ''}`}>{player.ready ? '已准备' : '未准备'}</span></div> : <div className="seat empty-seat" key={index}><span className="empty-avatar">＋</span><span>空位</span></div>; })}</div>{modeControls}{self && <div className="lobby-actions"><Button secondary={self.ready} disabled={busy} onClick={() => void act({ type: 'ready', ready: !self.ready })}>{self.ready ? '取消准备' : '准备'}</Button>{isHost && <Button disabled={busy || !ready || !!modeError} onClick={start}><Icon kind="flag" />开始游戏</Button>}</div>}<div className="lobby-footer-row"><p className="helper-text">{!self ? '你正在观战，等待选手准备与房主开局。' : room.players.length < (room.mode==='practice'?1:2) ? '点击顶栏房间码或「邀请朋友」分享链接，至少 2 人入座即可开赛。' : ready ? isHost ? '全员准备完毕，随时开跑！' : '全员准备完毕，等待房主开局。' : quickMode ? '所有人点击准备后，系统分配队伍，再选择上场选手。' : '所有人点击准备后，房主就能开始选秀。'}</p>{isHost && <details className="transfer-host"><summary>转交房主</summary><div className="transfer-host-list">{transferTargets.length ? transferTargets.map(player => <button key={player.id} type="button" disabled={busy} onClick={() => void act({ type: 'transfer', playerId: player.id })}>交给 {player.name}</button>) : <p className="transfer-host-empty">暂无可转交的在线真人玩家</p>}</div></details>}</div></section></div><RoomConfigPanel room={room} busy={busy} act={act} /></>;
}

const SELECTION_ORDER_BADGES = [
  { index: 1, numeral: '①', short: '先', label: '先行动' },
  { index: 2, numeral: '②', short: '后', label: '后行动' },
] as const;
type SelectionOrderBadge = typeof SELECTION_ORDER_BADGES[number];

function CharacterCard({ id, selected, inspected, disabled, onChoose, onDetail, onInspect, onHover, used, orderBadge }: {
  id: string;
  selected?: boolean;
  inspected?: boolean;
  disabled?: boolean;
  onChoose: () => void;
  onDetail: ShowCharacter;
  onInspect?: () => void;
  onHover: (hovering: boolean) => void;
  used?: boolean;
  orderBadge?: SelectionOrderBadge;
}) {
  const name = characterName(id);
  const number = String(characters.findIndex(card => card.id === id) + 1).padStart(3, '0');
  const canChoose = !disabled && !used;
  return <article data-character-id={id} className={`character-card${selected ? ' selected' : ''}${inspected ? ' is-inspected' : ''}${used ? ' used' : ''}`} style={portraitStyle(id)}
    onPointerEnter={event => { if (event.pointerType === 'mouse') onHover(true); }}
    onPointerLeave={event => { if (event.pointerType === 'mouse') onHover(false); }}
    onFocus={onInspect} onClick={onInspect}>
    <button type="button" className="character-card-main character-pick" disabled={!canChoose} onClick={onChoose}
      aria-label={`${selected ? '取消选择' : '选择'}${name}`} aria-pressed={!!selected} />
    <div className="character-stage">
      <span className="card-print-line" aria-hidden="true"><span className="card-number-badge">#{number}</span></span>
      <PortraitScene id={id} />
      {used ? <span className="used-label">已上场</span> : orderBadge
        ? <span className={`selected-order-badge is-slot-${orderBadge.index}`} aria-label={orderBadge.label}>{orderBadge.numeral}<span> {orderBadge.short}</span></span>
        : selected && <span className="selected-tick" aria-hidden="true">✓</span>}
      <button type="button" className="character-card-info detail-button" onClick={() => onDetail(id)} aria-label={`查看${name}完整详情与裁定`} title="查看完整详情与裁定"><Icon kind="info" size={14} /></button>
    </div>
    <div className="character-copy"><h3>{name}</h3></div>
  </article>;
}

function CharacterSpotlight({ id, orderBadge, used, selected, onDetail, onStep }: {
  id: string; orderBadge?: SelectionOrderBadge; used?: boolean; selected: boolean; onDetail: ShowCharacter; onStep?: (delta: -1 | 1) => void;
}) {
  const character = findCharacter(id);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  return <section className="selection-inspector" aria-label="角色能力" data-inspected-id={id} style={portraitStyle(id)}
    onTouchStart={event => { const touch = event.touches[0]; swipeStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null; }}
    onTouchEnd={event => {
      const start = swipeStart.current, touch = event.changedTouches[0];
      swipeStart.current = null;
      if (!start || !touch || !onStep) return;
      const dx = touch.clientX - start.x, dy = touch.clientY - start.y;
      if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) * 1.4) onStep(dx < 0 ? 1 : -1);
    }}>
    <div className="spotlight-stage"><PortraitScene id={id} /></div>
    <div className="spotlight-copy">
      <div className="spotlight-heading">
        <div className="spotlight-identity">
          <h2>{characterName(id)}</h2>
          {character && <span lang="en">{character.nameEn}</span>}
        </div>
        <div className="spotlight-controls">
          {onStep && <>
            <button type="button" className="spotlight-step" onClick={() => onStep(-1)} aria-label="上一位角色" title="上一位角色">‹</button>
            <button type="button" className="spotlight-step" onClick={() => onStep(1)} aria-label="下一位角色" title="下一位角色">›</button>
          </>}
          <button type="button" className="spotlight-ruling" onClick={() => onDetail(id)} aria-label={`查看${characterName(id)}裁定`}>裁定 <Icon kind="info" size={14} /></button>
        </div>
      </div>
      <div className="spotlight-meta">
        {characterTimingTags(character).slice(0, 2).map(tag => <span className="spotlight-chip" key={tag.bucket}>{tag.label}</span>)}
        {(character?.edition ?? 'original') !== 'original' && <EditionBadge compact character={character} />}
        {used ? <span className="spotlight-chip">已上场</span> : selected && <span className={`spotlight-chip is-selected${orderBadge ? ` is-slot-${orderBadge.index}` : ''}`}>{orderBadge ? `${orderBadge.numeral} ${orderBadge.label}` : '已选 ✓'}</span>}
      </div>
      <p key={id} className="spotlight-ability">{character?.ability}</p>
    </div>
  </section>;
}

function SelectionWorkspace({ ids, selectedIds, usedIds, ordered, disabled, maxPicks, variant, onChoose, onDetail, action }: {
  ids: readonly string[];
  selectedIds: readonly string[];
  usedIds?: ReadonlySet<string>;
  ordered?: boolean;
  disabled?: boolean;
  maxPicks?: number;
  variant: 'draft' | 'practice' | 'selection';
  onChoose: (id: string) => void;
  onDetail: ShowCharacter;
  action?: (inspect: (id: string) => void) => ReactNode;
}) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const activeHover = hoveredId && ids.includes(hoveredId) ? hoveredId : null;
  const activeInspection = inspectedId && (ids.includes(inspectedId) || selectedIds.includes(inspectedId)) ? inspectedId : null;
  const focusedId = activeHover ?? activeInspection ?? selectedIds.at(-1) ?? ids.find(id => !usedIds?.has(id)) ?? ids[0];
  const slotOf = (id: string) => ordered ? SELECTION_ORDER_BADGES[selectedIds.indexOf(id)] : undefined;
  const inspect = (id: string) => { setHoveredId(null); setInspectedId(id); };
  const stepFocused = ids.length > 1 ? (delta: -1 | 1) => {
    const current = focusedId ? ids.indexOf(focusedId) : -1;
    const nextIndex = current < 0 ? 0 : (current + delta + ids.length) % ids.length;
    inspect(ids[nextIndex]!);
  } : undefined;
  const poolClass = variant === 'practice' ? ' practice-pool' : variant === 'selection' ? ' hand-selection' : '';
  const horizontalClass = variant !== 'practice' && ids.length > 12 ? ' is-horizontal-roster' : '';

  return <div className={`selection-workspace is-${variant}${ordered ? ' duo-selection' : ''}`} aria-label={variant === 'practice' ? '练习角色牌池' : undefined} role={variant === 'practice' ? 'region' : undefined}>
    <div className="selection-roster">
      {ids.length > 0 ? <div className={`character-grid${poolClass}${horizontalClass}`}>{ids.map(id => {
        const selected = selectedIds.includes(id);
        return <CharacterCard key={id} id={id} selected={selected} inspected={focusedId === id} used={usedIds?.has(id)} orderBadge={slotOf(id)}
          disabled={disabled || (!selected && maxPicks !== undefined && selectedIds.length >= maxPicks)}
          onChoose={() => onChoose(id)} onDetail={onDetail} onInspect={() => inspect(id)}
          onHover={hovering => setHoveredId(previous => hovering ? id : previous === id ? null : previous)} />;
      })}</div> : <p className="selection-empty" role="status">没有符合筛选条件的角色</p>}
    </div>
    <div className="selection-side">
      {focusedId && <CharacterSpotlight id={focusedId} selected={selectedIds.includes(focusedId)} used={usedIds?.has(focusedId)} orderBadge={slotOf(focusedId)} onDetail={onDetail} onStep={stepFocused} />}
      {action?.(inspect)}
    </div>
  </div>;
}

function SelectedTray({ ids, max, disabled, onRemove, onDetail, emptyText }: { ids: readonly string[]; max: number; disabled?: boolean; onRemove: (id: string) => void; onDetail: ShowCharacter; emptyText?: string }) {
  return <div className="selected-tray" data-testid="selected-tray" aria-label={`已选角色托盘，${ids.length} / ${max}`}>
    {ids.length === 0 ? <span className="selected-tray-empty">{emptyText ?? `已选 0 / ${max}`}</span> : ids.map(id => <span key={id} className="selected-tray-chip" data-selected-id={id}>
      <button type="button" className="selected-tray-avatar" onClick={() => onDetail(id)} aria-label={`查看已选角色${characterName(id)}详情`} title={characterName(id)}><Avatar id={id} /><span>{characterName(id)}</span></button>
      {!disabled && <button type="button" className="selected-tray-remove" onClick={() => onRemove(id)} aria-label={`移除已选角色${characterName(id)}`} title="移除">×</button>}
    </span>)}
  </div>;
}

function Draft({ room, busy, act, onDetail, renderBar }: SelectionPhaseProps) {
  const [pick, setPick] = useState<string | null>(null);
  const draft = room.draft;
  const market = draft?.market ?? [];
  const { filter, toggle, controls } = useCharacterFilter({ collapsible: true, totalCount: market.length });
  const currentId = draft?.order[draft.cursor];
  const current = room.players.find(p => p.id === currentId);
  const self = room.role === 'spectator' ? undefined : room.players.find(player => player.id === room.selfId);
  const mine = !!self && currentId === self.id;
  useEffect(() => setPick(null), [draft?.cursor, draft?.batch]);
  const visibleCards = filter(market);
  const draftStatus = self?.hand?.length ? <section className="draft-my-team" aria-label="已选队伍">
    <strong>已选 {self.hand.length}</strong>
    {self.hand.map(id => <button type="button" key={id} onClick={() => onDetail(id)} aria-label={`查看已选角色${characterName(id)}详情`}><Avatar id={id} />{characterName(id)}</button>)}
  </section> : <div className="draft-order" role="region" aria-label="选秀顺序" tabIndex={0}>
    {draft?.order.map((id, index) => <span key={`${id}-${index}`} className={index === draft.cursor ? 'active' : index < draft.cursor ? 'done' : ''}>{room.players.find(p => p.id === id)?.name}{index < draft.cursor ? ' ✓' : ''}</span>)}
  </div>;
  return <>
    {renderBar({ label: mine ? '轮到你挑' : `等 ${current?.name ?? '运动员'}`, yourTurn: mine, deadline: room.deadline,
      status: draftStatus, filterToggle: toggle(visibleCards.length), filters: controls })}
    <SelectionWorkspace key={draft?.batch} ids={visibleCards} selectedIds={pick ? [pick] : []} variant="draft" disabled={!mine || busy}
      onChoose={id => setPick(pick === id ? null : id)} onDetail={onDetail} action={mine ? () => <div className="sticky-action draft-action">
        <SelectedTray ids={pick ? [pick] : []} max={1} disabled={busy} onRemove={() => setPick(null)} onDetail={onDetail} emptyText="点卡预选" />
        <Button disabled={busy || !pick} onClick={() => { if (pick) act({ type: 'draft', characterId: pick }); }}>确认选择</Button>
      </div> : undefined} />
  </>;
}
function PracticeTeam({ room, busy, act, onDetail, renderBar }: SelectionPhaseProps) {
  const { filter, controls } = useCharacterFilter();
  const readOnly = room.role === 'spectator';
  const allowed = new Set(enabledCharacterIds(room.config, room.characterPool, room.mode === 'practice'));
  const visibleCards = filter(characters.map(character => character.id).filter(id => allowed.has(id)));
  const [picked, setPicked] = useState<string[]>([]);
  const targetCount = matchRaceCount(room);
  const toggle = (id: string) => setPicked(previous => previous.includes(id) ? previous.filter(value => value !== id) : previous.length < targetCount ? [...previous, id] : previous);
  return <>
    {renderBar({ label: readOnly ? '观战选角' : `挑 ${targetCount} 位出战`, yourTurn: !readOnly })}
    {controls}
    <SelectionWorkspace ids={visibleCards} selectedIds={picked} variant="practice" disabled={readOnly || busy} maxPicks={targetCount}
      onChoose={toggle} onDetail={onDetail} action={readOnly ? undefined : () => <div className="sticky-action is-tray-action">
      <div className="sticky-tray-meta">
        <SelectedTray ids={picked} max={targetCount} disabled={busy} onRemove={id => setPicked(previous => previous.filter(value => value !== id))} onDetail={onDetail} emptyText="点卡预选" />
      </div>
      <div className="practice-team-actions">
        <span role="status">已选 {picked.length} / {targetCount}</span>
        <Button secondary disabled={busy || !picked.length} onClick={() => setPicked([])}>清空</Button>
        <Button disabled={busy || picked.length !== targetCount} onClick={() => act({ type: 'practice-team', characterIds: picked })}>确认练习阵容</Button>
      </div>
    </div>} />
  </>;
}

function Selection({ room, busy, act, onDetail, renderBar }: SelectionPhaseProps) {
  const self = room.role === 'spectator' ? undefined : room.players.find(p => p.id === room.selfId);
  const count = racersPerPlayer(room.players.length, room.config);
  const cards = self?.hand ?? [];
  const { filter, toggle: filterToggle, controls } = useCharacterFilter({ collapsible: true, totalCount: cards.length });
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => setPicked([]), [room.round]);
  const toggle = (id: string) => setPicked(previous => previous.includes(id) ? previous.filter(value => value !== id) : count === 1 ? [id] : previous.length < count ? [...previous, id] : previous);
  const progress = <div className="selection-progress" role="region" aria-label="玩家锁定状态" tabIndex={0}>{room.players.map(player => <span key={player.id} className={player.selected ? 'locked' : ''}><i style={{ background: player.color }} />{player.name}<strong aria-label={player.selected ? '已锁定' : '思考中'}>{player.selected ? '✓' : '…'}</strong></span>)}</div>;
  const round = Math.max(1, room.round);
  if (!self) return <>
    {renderBar({ label: `第 ${round} 场 · 等待锁定`, deadline: room.deadline, status: progress })}
    <TrackPreview room={room} />
  </>;

  const ordered = self.selected ? self.selection ?? [] : picked;
  const used = new Set(self.used);
  const visibleCards = filter(cards).sort((a, b) => Number(used.has(a)) - Number(used.has(b)));
  const lockButton = <Button disabled={busy || self.selected || picked.length !== count} onClick={() => act({ type: 'select', characterIds: picked })}>{self.selected ? '已锁定 · 等待其他玩家' : '锁定上场角色'}</Button>;
  const slot = ({ index, label }: SelectionOrderBadge, inspect: (id: string) => void) => {
    const cid = ordered[index - 1];
    return <div className={`duo-slot${cid ? ' is-filled' : ''}`} data-slot={index === 1 ? 'first' : 'second'}>
      <span className={`duo-slot-number is-slot-${index}`} aria-hidden="true">{index}</span>
      {cid ? <>
        <button type="button" className="duo-slot-avatar" onClick={() => inspect(cid)} aria-label={`查看${label}角色${characterName(cid)}能力`} title={characterName(cid)}><Avatar id={cid} /><strong>{characterName(cid)}</strong></button>
        {!self.selected && !busy && <button type="button" className="selected-tray-remove" onClick={() => toggle(cid)} aria-label={`移出${label}角色${characterName(cid)}`}>×</button>}
      </> : <span className="duo-slot-empty">{label}</span>}
    </div>;
  };
  return <>
    {renderBar({ label: `第 ${round}/${matchRaceCount(room)} 场 · ${self.selected ? '已锁定' : `选 ${count} 位`}`,
      yourTurn: !self.selected, deadline: room.deadline, status: progress, filterToggle: filterToggle(visibleCards.length), filters: controls })}
    <TrackPreview room={room} />
    <SelectionWorkspace key={room.round} ids={visibleCards} selectedIds={ordered} usedIds={used} ordered={count === 2}
      variant="selection" disabled={busy || self.selected} maxPicks={count === 2 ? count : undefined}
      onChoose={toggle} onDetail={onDetail} action={inspect => count === 2 ? <div className="sticky-action duo-selection-action">
        <section className="selection-order" aria-label="本场行动顺序" data-testid="duo-selection-slots">
          <div className="duo-slot-row" aria-live="polite" aria-atomic="true">
            {slot(SELECTION_ORDER_BADGES[0], inspect)}
            <Button secondary className="duo-swap-button" aria-label="交换行动顺序" title="交换行动顺序" disabled={busy || self.selected || ordered.length !== 2} onClick={() => setPicked(previous => [...previous].reverse())}><Icon kind="swap" size={18} /></Button>
            {slot(SELECTION_ORDER_BADGES[1], inspect)}
          </div>
        </section>
        <div className="selection-confirm"><span>已选 {ordered.length}/2</span>{lockButton}</div>
      </div> : <div className="sticky-action single-selection-action">
        <SelectedTray ids={ordered} max={1} disabled={busy || self.selected} onRemove={toggle} onDetail={onDetail} emptyText="点卡预选" />{lockButton}
      </div>} />
  </>;
}

interface RaceProps {
  room: RoomView;
  busy: boolean;
  leavingBusy: boolean;
  canClose: boolean;
  act: (action: GameAction) => Promise<boolean> | void;
  onSaveAndRematch: (config: RoomConfig) => Promise<boolean>;
  onDetail: ShowCharacter;
  continuationNotice?: (raceChip: RaceVoteChip) => ReactNode;
  resultsNotice: ReactNode;
  lightingClock: RoomLightingClock;
  lightingRunning: boolean;
  presentation: UsePresentationResult;
  hudSafeArea: RaceHudSafeArea;
  lowQuality: boolean;
  setLowQuality: (value: boolean) => void;
  reduceMotion: boolean;
  setReduceMotion: (value: boolean) => void;
  muted: boolean;
  setMuted: (value: boolean) => void;
  animationSpeed: number;
  setAnimationSpeed: (value: number) => void;
  online: boolean;
  reconnect: () => void;
  connectionError: string;
  error: string;
  dismissError: () => void;
  onRename: () => void;
  onRules: () => void;
  onEnd: () => void;
  onLeave: () => void;
  onInvite: () => void;
  lobbyURL: string;
  requestLobby: () => void;
  externalCode: string;
  onCopyCode: (code: string) => void;
  onServer: (target: BackendId) => void;
  canRoll: boolean;
  sameStage: boolean;
  isMyTurn: boolean;
  unreadLogs: number;
  racePanel?: RacePanel;
  setRacePanel: React.Dispatch<React.SetStateAction<RacePanel | undefined>>;
  eventLogFocus: EventLogFocusFilter | null;
  onClearEventLogFocus: () => void;
  onOpenEventLog: (focus?: EventLogFocusFilter | null) => void;
}

function Race({
  room, busy: playBusy, leavingBusy, canClose, act, onSaveAndRematch, onDetail, continuationNotice, resultsNotice,
  lightingClock, lightingRunning, presentation, hudSafeArea, lowQuality, setLowQuality, reduceMotion, setReduceMotion,
  muted, setMuted, animationSpeed, setAnimationSpeed, online, reconnect, connectionError, error, dismissError,
  onRename, onRules, onEnd, onLeave, onInvite, lobbyURL, requestLobby, externalCode, onCopyCode, onServer,
  canRoll, sameStage, isMyTurn, unreadLogs, racePanel, setRacePanel, eventLogFocus, onClearEventLogFocus, onOpenEventLog,
}: RaceProps) {
  const busy = playBusy || !!room.pause;
  const liveTurn = liveActionableTurn(room, { busy: playBusy, online });
  const shortcut = liveTurn && (presentation.playing || !sameStage);
  const [appearanceMode, setAppearanceMode] = useState(() => { try { return sceneAppearance(localStorage.getItem('magical-athlete:scene-appearance')); } catch { return sceneAppearance(null); } });
  useEffect(() => { try { localStorage.setItem('magical-athlete:scene-appearance', appearanceMode); } catch { /* Optional local preference. */ } }, [appearanceMode]);
  const settingsOpen = racePanel === 'menu';
  const setSettingsOpen = (open: boolean) => setRacePanel(open ? 'menu' : undefined);
  const leaveMenu = (next: () => void) => {
    if (!canDismissRaceMenu(document.getElementById('presentation-settings-panel'))) return;
    setSettingsOpen(false); next();
  };
  const spectator = room.role === 'spectator';
  const { beat, playing } = presentation;
  const showing = presentation.displayRoom ?? room;
  const resultsVisible = !playing && showing.phase !== 'race';
  const active = showing.racers.find(racer => racer.id === showing.currentRacerId);
  const [autoWatch, setAutoWatch] = useState(() => setting('auto-watch', true));
  useEffect(() => {
    try { localStorage.setItem('magical-athlete:auto-watch', String(autoWatch)); } catch { /* Optional local preference. */ }
  }, [autoWatch]);
  const [exploring, setExploring] = useState(false);
  const [boardHud, setBoardHud] = useState(INITIAL_BOARD_HUD);
  const boardControls = useRef<BoardControls>(null);
  const [dismissedAssetIssue, setDismissedAssetIssue] = useState<string | null>(null);
  const assetIssue = boardHud.assetIssue === dismissedAssetIssue ? null : boardHud.assetIssue;
  useEffect(() => setDismissedAssetIssue(null), [boardHud.assetIssue]);
  const cameraNeedsReset = boardHud.manualCamera || boardHud.cameraMode === 'overview';
  const playbackRacer = presentation.racers.find(racer => racer.id === beat?.source);
  const playbackPortrait = beat?.actor?.characterId ?? playbackRacer?.characterId ?? (beat?.kind === 'intro' ? active?.characterId : undefined);
  const playbackLabel = beat?.kind === 'intro' ? '选手入场' : beat?.kind === 'duel-dice' ? '双方决斗掷骰' : beat?.kind === 'dice' ? '正在掷骰' : beat?.kind === 'move' ? beat.motions.some(m => trackMovementDistance(showing.track,m.path)*(showing.trackState?.reversed?-1:1)<0) ? '后退移动' : beat.motions.length > 1 ? '同时移动' : '向前出发' : beat?.kind === 'swap' ? '交换位置' : beat?.kind === 'warp' ? '传送中' : beat?.kind === 'trip' ? '绊倒了！' : beat?.kind === 'score' ? '积分变化' : beat?.kind === 'recover' ? '起身' : beat?.kind === 'eliminate' ? '淘汰' : beat?.kind === 'finish' ? '冲过终点！' : '技能连锁';
  const pendingChoice = !playing && sameStage ? room.pending : undefined;
  useEffect(() => setRacePanel(previous => previous === 'menu' ? undefined : previous), [pendingChoice?.id, room.code, room.phase]);
  const [preselection, setPreselection] = useState<{ choiceId: string; optionId: string } | null>(null);
  const [cellPicker, setCellPicker] = useState<{ choiceId: string; node: number } | null>(null);
  const [cameraCommand, setCameraCommand] = useState<{ id: number; kind: 'self' | 'overview' }>();
  const dockControls = useRef<ChoiceDockControls>(null);
  const commandCamera = (kind: 'self' | 'overview') => {
    if (resultsVisible || boardHud.cameraUnavailable) return;
    setCameraCommand(previous => ({ id: (previous?.id ?? 0) + 1, kind }));
  };
  useEffect(() => {
    setPreselection(null);
    setCellPicker(null);
  }, [pendingChoice?.id, room.code, room.round]);
  const ownChoice = pendingChoice?.playerId === room.selfId && !spectator ? pendingChoice : undefined;
  const selectedOptionId = preselection && ownChoice?.id === preselection.choiceId && ownChoice.options.some(option => option.id === preselection.optionId) ? preselection.optionId : undefined;
  const cellPickerNode = cellPicker && ownChoice?.id === cellPicker.choiceId ? cellPicker.node : undefined;
  const changeCellPicker = (node: number | undefined) => setCellPicker(node !== undefined && ownChoice ? { choiceId: ownChoice.id, node } : null);
  const selectOption = (optionId: string | undefined) => {
    if (optionId === undefined) {
      setPreselection(null);
      changeCellPicker(undefined);
      return;
    }
    if (!ownChoice || !choiceAction(room, busy, optionId)) return;
    changeCellPicker(undefined);
    setPreselection({ choiceId: ownChoice.id, optionId });
    dockControls.current?.showOptions();
  };
  const selectBoardOption = (optionId: string) => {
    if (ownChoice?.kind === 'track-branch') {
      const action = choiceAction(room, busy, optionId);
      if (action) void act(action);
    } else selectOption(optionId);
  };
  const onRaceKeyDown = useEffectEvent((event: KeyboardEvent) => {
    handleRaceKeyDown(event, {
      canRoll, busy, pendingChoice: ownChoice, selectedOptionId, settingsOpen,
      modalOpen: !!document.querySelector('dialog[open], [aria-modal="true"]'),
      act, selectOption,
      focusOption: id => dockControls.current?.focusOption(id),
      closeCellPicker: () => {
        if (cellPickerNode === undefined) return false;
        changeCellPicker(undefined);
        return true;
      },
      closeDockDetail: () => dockControls.current?.closeDetail() ?? false,
      collapseDock: () => dockControls.current?.collapse() ?? false,
      commandCamera,
    });
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onRaceKeyDown(event);
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, []);
  const boardRoom = showing.pending === ownChoice ? showing : { ...showing, pending: ownChoice };
  const qualitySuggestion = useQualitySuggestion({ enabled: !lowQuality && !reduceMotion && online && showing.phase === 'race', blocked: !!racePanel || !!pendingChoice || !!room.pending || presentation.paused || beat?.kind === 'dice' || beat?.kind === 'duel-dice' || beat?.kind === 'intro' || !!beat?.abilityReveal, setLowQuality });
  const statusRacer = showing.racers.find(racer => racer.id === (room.waitingPrompt ?? room.pending)?.racerId) ?? active;
  const waitingId = (room.waitingPrompt ?? room.pending)?.playerId ?? room.waitingFor;
  const operator = showing.players.find(player => player.id === (waitingId ?? active?.playerId));
  const seatLabel = operator ? `${operator.seat + 1}号` : '选手';
  const waitingKind = (room.waitingPrompt ?? room.pending)?.kind;
  const status = waitingId ? `等${seatLabel}${waitingKind === 'cheerleader' ? '助威' : '选择'}` : `${seatLabel}行动`;
  const fullStatus = waitingId ? pendingPrompt(room) : statusRacer ? `${characterName(statusRacer.characterId)} · ${status}` : status;
  const displayedActiveId = (playing ? playbackRacer ?? active : active)?.id;
  return <section className="immersive-race" data-testid="immersive-race" data-stage-exploring={exploring ? 'true' : undefined}>
    <Suspense fallback={<div className="scene-loading">立体赛场正在就位…</div>}>
      <Board3D ref={boardControls} interactive={!resultsVisible} autoWatch={autoWatch}
        onHudStateChange={setBoardHud} onExploringChange={setExploring}
        lightingClock={lightingClock} lightingRunning={lightingRunning} appearanceMode={appearanceMode}
        clock={presentation.clock} paused={presentation.paused} room={boardRoom} racers={presentation.racers}
        beat={beat} queue={presentation.state?.queue} startedAt={presentation.startedAt} durationMs={presentation.durationMs}
        lowQuality={lowQuality} onQualitySuggestion={qualitySuggestion.onSuggestion} reducedMotion={reduceMotion} muted={muted} onDetail={onDetail}
        onSkipIntro={presentation.skipStep} onIntroReady={presentation.startIntro} onDiceSettled={presentation.onDiceSettled}
        introReady={presentation.introReady} choiceBusy={busy} hudSafeArea={hudSafeArea} selectedOptionId={selectedOptionId}
        onSelectOption={ownChoice ? selectBoardOption : undefined} cellPickerNode={cellPickerNode}
        onCellPickerChange={changeCellPicker} cameraCommand={cameraCommand} />
    </Suspense>
    {beat?.abilityReveal && <AbilityReveal key={beat.key} reveal={beat.abilityReveal} onDetail={onDetail} />}
    {resultsVisible ? <div className="race-results-overlay">
      <Results room={showing} busy={busy || !sameStage} closeDisabled={leavingBusy || !canClose} onEnd={onEnd} act={act} onSaveAndRematch={onSaveAndRematch} onDetail={onDetail} onInspectScore={onOpenEventLog} continuationNotice={resultsNotice}
        feedback={!online ? <div className="result-action-feedback" role="status">
          <span>{connectionError || '重连中'}</span><Button secondary onClick={reconnect}>重试</Button>
        </div> : error && <div className="result-action-feedback" role="alert">
          <span>{error}</span><Button secondary onClick={dismissError}>关闭</Button>
        </div>} />
    </div> : <>
      <div className="race-hud-shell" data-testid="race-hud-shell">
        <div className="race-corner-tl"><LobbyReturnChip inRoom compact onConfirmRequest={requestLobby} disabled={leavingBusy || !!readPendingCreation()} href={lobbyURL} /></div>
        <RaceStatusSlot online={online} connectionError={connectionError} reconnect={reconnect}
          paused={!!room.pause} resume={!spectator && room.hostId === room.selfId && room.continuation?.stage !== 'voting' ? () => void act({ type: 'resume' }) : undefined} busy={leavingBusy}
          error={error} dismissError={dismissError} assetIssue={assetIssue}
          retryAssets={assetIssue === '绊倒演出省略' ? undefined : () => boardControls.current?.retryAssets()}
          dismissAssetIssue={() => setDismissedAssetIssue(assetIssue)} qualitySuggestion={qualitySuggestion}
          continuationNotice={continuationNotice} showAction={showing.phase === 'race' && (playing || (!canRoll && !ownChoice))}
          characterId={playing ? playbackPortrait : statusRacer?.characterId} status={playing ? playbackLabel : status} fullStatus={playing ? playbackLabel : fullStatus}
          deadline={room.deadline} presentation={presentation} liveTurn={!!liveTurn} />
        <div className="race-corner-tr">
          <TrackInfo room={showing} queue={presentation.state?.queue} onDetails={() => setRacePanel('track')} />
          <RaceMinimap key={`${room.code}:${showing.round}`} room={boardRoom} racers={presentation.racers} active={displayedActiveId}
            clock={presentation.clock} paused={presentation.paused} beat={beat} startedAt={presentation.startedAt} durationMs={presentation.durationMs}
            reducedMotion={reduceMotion} selectedOptionId={selectedOptionId} choiceBusy={busy} onSelectOption={selectBoardOption} />
          <button type="button" className="race-menu-toggle" aria-label={unreadLogs ? `比赛菜单，有 ${unreadLogs} 条未读记录` : '比赛菜单'}
            data-testid="presentation-settings" aria-expanded={settingsOpen} aria-controls="presentation-settings-panel" onClick={() => {
              if (!settingsOpen || canDismissRaceMenu(document.getElementById('presentation-settings-panel'))) setSettingsOpen(!settingsOpen);
            }}>
            <Icon kind="menu" size={20} />{unreadLogs > 0 && <span className="hud-menu-dot" aria-hidden="true" />}
          </button>
        </div>
        {!ownChoice && <RaceOrder key={`${room.code}:${showing.round}`} room={showing} racers={showing.racers} order={showing.baseTurnOrder} activeId={displayedActiveId} onDetail={onDetail} />}
        <div className="race-corner-br">
          {(shortcut || canRoll) && <div className={`floating-roll${shortcut ? ' is-turn-shortcut' : ''}`} data-your-turn="true">
            <Button className="race-roll-button" data-testid={shortcut ? 'enter-turn-now' : 'roll-button'}
              disabled={!!shortcut && presentation.paused} onClick={shortcut ? presentation.fastForward : () => void act({ type: 'roll' })}>
              <Icon kind={shortcut ? 'bolt' : 'dice'} size={20} /><span>{shortcut ? '立即操作' : '掷骰子'}</span><Countdown compact deadline={room.deadline} />
            </Button>
          </div>}
          <button type="button" className={`camera-quick-btn${cameraNeedsReset ? ' is-highlighted' : ''}`} data-testid="camera-quick-btn"
            disabled={boardHud.cameraUnavailable} aria-label={cameraNeedsReset ? '回到焦点' : '总览全图'}
            title={cameraNeedsReset ? '回到焦点 (R)' : '总览全图 (O)'} onClick={() => commandCamera(cameraNeedsReset ? 'self' : 'overview')}>
            <Icon kind={cameraNeedsReset ? 'focus' : 'overview'} size={20} />
          </button>
        </div>
      </div>
      {ownChoice && <ChoiceDock room={room} busy={busy} act={act} onDetail={onDetail} isMyTurn={isMyTurn} selectedOptionId={selectedOptionId} onSelectOption={selectOption} controlsRef={dockControls} />}
    </>}
    {racePanel && racePanel !== 'menu' && <Modal title={racePanel === 'scores' ? '累计积分' : racePanel === 'log' ? '事件记录' : '本场赛事与地图'} onClose={() => { setRacePanel(undefined); onClearEventLogFocus(); }}><div className="race-detail-content">{racePanel === 'scores' ? <Scoreboard room={showing} /> : racePanel === 'log' ? <EventLog room={room} focusFilter={eventLogFocus} onClearFocus={onClearEventLogFocus} /> : <TrackDetails room={showing} queue={presentation.state?.queue} />}</div></Modal>}
    {!resultsVisible && settingsOpen && <RaceMenuPanel onClose={() => setSettingsOpen(false)}><div className="race-menu-content">
      <div className="race-menu-room-bar">
        <RoomCodeChip compact code={externalCode} onCopy={onCopyCode} />
        <span>第 {showing.round}/{matchRaceCount(room)} 场 · {TRACKS[showing.track].name}</span>
        <i className={`race-match-dot${online ? ' is-online' : ''}`} role="img" aria-label={online ? '已连接' : '重连中'} />
      </div>
      <nav className="race-menu-shortcuts" aria-label="赛况速览与快捷操作">
        <Button secondary aria-label="累计积分" onClick={() => leaveMenu(() => setRacePanel('scores'))}><Icon kind="trophy" /><span>积分</span></Button>
        <Button secondary aria-label={unreadLogs ? `事件记录，有 ${unreadLogs} 条未读记录` : '事件记录'} onClick={() => leaveMenu(() => onOpenEventLog())}><Icon kind="log" /><span>记录{unreadLogs > 0 ? ` (${unreadLogs})` : ''}</span></Button>
        <Button secondary aria-label="本场赛事与地图" onClick={() => leaveMenu(() => setRacePanel('track'))}><Icon kind="map" /><span>地图</span></Button>
        <Button secondary aria-label="玩法规则" onClick={() => leaveMenu(onRules)}><Icon kind="rules" /><span>规则</span></Button>
        <Button secondary aria-label={muted ? '开启提示音' : '关闭提示音'} aria-pressed={!muted} onClick={() => setMuted(!muted)}><Icon kind={muted ? 'mute' : 'sound'} /><span>{muted ? '已静音' : '提示音'}</span></Button>
        {!spectator && room.hostId === room.selfId && <div className="race-menu-pause-slot"><RoomPauseControl room={room} busy={leavingBusy || !online} act={act} /></div>}
      </nav>
      <details className="race-menu-section" name="race-menu-sections"><summary><Icon kind="sound" /><span>画面与声音</span></summary><div className="race-menu-section-body">
        <div className="presentation-settings"><label>场景光照<select title="自动约9分钟循环，同房间跨局接续；暂停、切到后台或断线时冻结。手动选择固定时段。" aria-label="场景光照" value={appearanceMode} onChange={event => setAppearanceMode(sceneAppearance(event.target.value))}>{SCENE_APPEARANCES.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label><label><input type="checkbox" checked={lowQuality} onChange={event => setLowQuality(event.target.checked)} />低画质</label><label><input type="checkbox" checked={autoWatch} onChange={event => setAutoWatch(event.target.checked)} />{spectator ? '自动跟随赛场行动' : '自动观看他人行动'}</label><label><input type="checkbox" checked={muted} onChange={event => setMuted(event.target.checked)} />静音</label><label><input type="checkbox" disabled={presentation.paused} checked={reduceMotion} onChange={event => setReduceMotion(event.target.checked)} />减少动效</label><label>动画速度<select disabled={presentation.paused} aria-label="动画速度" value={animationSpeed} onChange={event => setAnimationSpeed(Number(event.target.value))}><option value={1}>1× · 完整演出</option><option value={2}>2× · 快速</option><option value={4}>4× · 极速</option></select></label></div>
        <LandscapeControl className="button button-secondary" />
      </div></details>
      <RoomConfigPanel room={room} busy={busy} act={act} compact />
      <details className="race-menu-section" name="race-menu-sections"><summary><Icon kind="people" /><span>选手与队伍</span></summary><div className="race-menu-section-body">
        {racersPerPlayer(room.players.length,room.config) === 2 && <section className="locked-race-order" aria-label="本场锁定行动顺序"><strong>本场基础行动顺序</strong>{room.players.map(owner => <p key={owner.id}>{owner.name}：{(room.baseTurnOrder ?? room.racers.map(racer => racer.id)).map(id => room.racers.find(racer => racer.id === id)).filter((racer): racer is Racer => !!racer && racer.playerId === owner.id).map(racer => characterName(racer.characterId)).join(' → ')}</p>)}<small>技能明确追加、跳过或改变行动顺序时，按技能结算。</small></section>}
        <PredictionHud room={showing} racers={showing.racers} onDetail={(id, racerId) => leaveMenu(() => onDetail(id, racerId))} />
        {!playing && <PublicDiceSummary room={showing} racers={showing.racers} onDetail={(id, racerId) => leaveMenu(() => onDetail(id, racerId))} />}
        <h3>运动员与位置</h3><div className="racer-strip">{showing.racers.map(racer => <RacerSummary key={racer.id} racer={racer} room={showing} onDetail={(id, racerId) => leaveMenu(() => onDetail(id, racerId))} />)}</div>
        {!spectator && <MyTeam room={room} onDetail={(id, racerId) => leaveMenu(() => onDetail(id, racerId))} />}
      </div></details>
      <details className="race-menu-section" name="race-menu-sections"><summary><Icon kind="menu" /><span>更多操作</span></summary><div className="race-menu-section-body">
        <div className="race-menu-links">
          {!IS_CN_SITE && !spectator && <Button secondary onClick={() => leaveMenu(onRename)}>修改昵称<span className="race-menu-action-meta">剩余 {room.renameRemaining ?? 1} 次</span></Button>}
          {room.mode !== 'practice' && room.mode !== 'ai' && <Button secondary onClick={onInvite}><Icon kind="copy" />邀请朋友</Button>}
          <Button secondary disabled={leavingBusy} onClick={() => leaveMenu(onLeave)}>退出房间</Button>
        </div>
        <ServerChoices current={room.backendId} disabled={leavingBusy || !!readPendingCreation()} onSelect={target => leaveMenu(() => onServer(target))} />
        <p className="race-menu-note"><RoomLifetime expiresAt={room.expiresAt} mode={room.mode} /> · {room.spectators?.filter(spectator => spectator.connected).length ?? 0} 人观战</p>
        <p className="race-menu-note">{room.mode === 'practice' ? '单人练习规则' : multiplayerModeLabel(room)}<br />拖动平移 · 滚轮或双指缩放 · {spectator ? '跟随选手' : '回到自己'}可恢复自动观看{room.hosting === 'browser' && <><br />请保持计算房主网页打开。对局进度自动保存在原浏览器中。</>}</p>
      </div></details>
      {!spectator && room.hostId === room.selfId && <div className="race-menu-danger"><button className="end-room-button" disabled={leavingBusy || !canClose} onClick={() => leaveMenu(onEnd)}>解散房间</button></div>}
      <p className="race-menu-footer">{backendLabel(room.backendId)}</p>
    </div></RaceMenuPanel>}
  </section>;
}
function RacerSummary({ racer, room, onDetail }: { racer: Racer; room: RoomView; onDetail: ShowCharacter }) {
  const player = currentController(room,racer);
  return <button className={`racer-summary ${racer.id === room.currentRacerId ? 'active' : ''} ${racer.eliminated ? 'eliminated' : ''}`} onClick={() => onDetail(racer.characterId, racer.id)} style={{ '--player-color': player?.color } as CSSProperties}><Avatar id={racer.characterId} /><span><strong>{characterName(racer.characterId)}</strong><small>{player?.seat !== undefined ? player.seat + 1 : ''} · {player?.name}</small></span><b>{racer.eliminated ? '出局' : racer.finished ? `第${racer.rank ?? '—'}名` : `${racer.position}格`}{racer.tripped && <small>绊倒</small>}</b></button>;
}

const formatSignedPoints = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value)}`;
const CATEGORY_LABELS: Record<ScoreCategory, string> = { placement: '名次', map: '地图', skill: '技能', event: '赛事' };

function Results({ room, busy, closeDisabled, onEnd, act, onSaveAndRematch, onDetail, onInspectScore, continuationNotice, feedback }: {
  room: RoomView;
  busy: boolean;
  closeDisabled: boolean;
  onEnd: () => void;
  act: (action: GameAction) => Promise<boolean> | void;
  onSaveAndRematch?: (config: RoomConfig) => Promise<boolean>;
  onDetail: ShowCharacter;
  onInspectScore?: (filter: EventLogFocusFilter) => void;
  continuationNotice?: ReactNode;
  feedback?: ReactNode;
}) {
  const finished = room.phase === 'finished';
  const result = room.results.at(-1);
  const ranked = rankPlayersByScore(room.players);
  const winners = ranked.filter(entry => entry.isLeader);
  const placements = [...(result?.placements ?? [])].sort((a, b) => a.rank - b.rank);
  const [configDraft, setConfigDraft] = useState<RoomConfigDraftState | null>(null);
  const [rematchConfirmOpen, setRematchConfirmOpen] = useState(false);
  useEffect(() => setRematchConfirmOpen(false), [room.round, finished]);
  const scoreByPlayer = new Map((result?.scores ?? []).map(entry => [entry.playerId, entry]));
  const placedPlayers = new Set(placements.map(place => place.playerId));
  const resultTotals = (playerId: string) => {
    const total = scoreByPlayer.get(playerId)?.total ?? placements.reduce((sum, place) => sum + (place.playerId === playerId ? place.points : 0), 0);
    const owner = room.players.find(player => player.id === playerId);
    return <div className="result-row-totals">
      <strong>本场 {formatSignedPoints(total)}分</strong>
      {owner && <span>总分 {owner.score}分</span>}
    </div>;
  };
  const inspect = (round: number, playerId: string, category: ScoreCategory) => {
    if (!onInspectScore) return;
    const owner = room.players.find(p => p.id === playerId);
    const playerName = owner?.name ?? '选手';
    onInspectScore({ round, playerId, playerName, category, label: `第 ${round} 场 · ${playerName} · ${CATEGORY_LABELS[category]}分` });
  };
  const renderBreakdownRow = (playerId: string, round: number) => {
    const owner = room.players.find(p => p.id === playerId);
    const entry = scoreByPlayer.get(playerId);
    if (!owner || !entry) return null;
    const before = owner.score - entry.total;
    const chips: { category: ScoreCategory; value: number }[] = [
      { category: 'placement', value: entry.placement },
      { category: 'map', value: entry.map },
      { category: 'skill', value: entry.skill },
      { category: 'event', value: entry.event },
    ];
    return <div className="result-score-breakdown" data-testid={`result-breakdown-${playerId}`}>
      <div className="result-breakdown-chips">
        <strong>{owner.name}</strong>
        {chips.map(({ category, value }) => <button key={category} type="button" className={`score-chip${value < 0 ? ' is-negative' : value > 0 ? ' is-positive' : ''}`} onClick={() => inspect(round, playerId, category)} title={`查看第 ${round} 场${CATEGORY_LABELS[category]}得分记录`}>
          <span>{CATEGORY_LABELS[category]}</span><b>{formatSignedPoints(value)}</b>
        </button>)}
      </div>
      <div className="result-breakdown-totals">
        <span className={`round-net${entry.total < 0 ? ' is-negative' : ''}`}>本场 {formatSignedPoints(entry.total)}分</span>
        <span className="cumulative-delta">总分 {before} → <b>{owner.score}</b></span>
      </div>
    </div>;
  };
  const handlePrimaryAction = () => {
    if (!finished) { void act({ type: 'next' }); return; }
    if (configDraft?.dirty) { setRematchConfirmOpen(true); return; }
    void act({ type: 'rematch' });
  };
  return <section className="results-panel">
    <div className="results-title"><Icon kind="trophy" size={30} /><div><h2>{finished ? `${winners.map(({ player }) => player.name).join('、')}夺冠！` : `第 ${room.round} 场，收工！`}</h2>{finished && !room.continuation && <p>{matchRaceCount(room)} 场 · 总成绩</p>}</div></div>
    {result?.drawReason==='forced-cycle'&&<p className="round-draw-notice" role="status" title="本场强制循环，按项目房规和局收尾：保留已取得名次和积分，未完赛选手不追加名次分。本局按已确认积分继续结算。">强制和局：已确认名次和积分保留，未完赛不追加名次分。</p>}
    {finished ? <div className="final-ranking">{ranked.map(({ player, rank, isLeader }) => <div key={player.id} className={`rank-${rank} ${isLeader ? 'winner' : ''}`} data-rank={rank}><span className="ranking-number">{isLeader ? '★' : rank}</span><i style={{ background: player.color }} /><strong>{player.name}{player.id === room.selfId && <small>你</small>}{player.isAI && <small>电脑</small>}{!!player.nicknameBadge && <small>#{player.nicknameBadge}</small>}</strong><span className="ranking-score">{player.score}<small>分</small></span></div>)}</div> : <div className="round-results is-by-rank" aria-label="本场名次">{placements.map(place => {
      const owner = room.players.find(player => player.id === place.playerId);
      return <div className={`result-racer rank-${place.rank}`} key={place.racerId}>
        <span className="rank-medal">{place.rank}</span>
        <button type="button" aria-label={`查看${characterName(place.characterId)}详情`} onClick={() => onDetail(place.characterId, place.racerId)}><Avatar id={place.characterId} /></button>
        <div className="result-racer-name"><h3>{characterName(place.characterId)}</h3><p>{owner?.name}</p></div>
        {resultTotals(place.playerId)}
      </div>;
    })}{result && room.players.filter(player => !placedPlayers.has(player.id)).map(player => <div className="result-team-header result-unplaced" key={player.id}>
      <i style={{ background: player.color }} /><strong>{player.name}</strong><span>未完赛</span>{resultTotals(player.id)}
    </div>)}</div>}
    <details className="score-audit" name="result-details"><summary>查看明细</summary><div className="results-detail-body">{!finished && result?.scores?.map(entry => <div key={entry.playerId}>{renderBreakdownRow(entry.playerId, result.round)}</div>)}{room.results.map(r=><div key={r.round}><h3>第 {r.round} 场</h3>{r.scores?<table><thead><tr><th>玩家</th><th>名次</th><th>地图</th><th>技能</th><th>赛事</th><th>合计</th></tr></thead><tbody>{r.scores.map(entry=><tr key={entry.playerId}><th>{room.players.find(p=>p.id===entry.playerId)?.name}</th><td><button type="button" className="audit-score-link" onClick={() => inspect(r.round, entry.playerId, 'placement')}>{entry.placement}</button></td><td><button type="button" className="audit-score-link" onClick={() => inspect(r.round, entry.playerId, 'map')}>{entry.map}</button></td><td><button type="button" className="audit-score-link" onClick={() => inspect(r.round, entry.playerId, 'skill')}>{entry.skill}</button></td><td><button type="button" className="audit-score-link" onClick={() => inspect(r.round, entry.playerId, 'event')}>{entry.event}</button></td><td>{entry.total}</td></tr>)}</tbody></table>:<p>旧存档没有分类积分记录，名次奖励见原结果。</p>}</div>)}</div></details>
    {finished&&!room.continuation&&<RoomConfigPanel room={room} busy={busy} act={act} results onDraftChange={setConfigDraft} />}
    <div className="results-actions">{feedback}{room.continuation ? continuationNotice : room.role !== 'spectator' && room.selfId === room.hostId ? <div className="results-host-actions" data-testid="results-host-actions"><Button disabled={busy} onClick={handlePrimaryAction}>{finished ? '再来一局' : '前往下一场'}</Button><Button className="button-danger" disabled={closeDisabled} onClick={onEnd}>解散房间<Icon kind="flag" /></Button></div> : <p>等待房主{finished ? '选择「再来一局」' : '前往下一场'}。{room.role !== 'spectator' && '你的位置会保留。'}</p>}</div>
    {rematchConfirmOpen && finished && configDraft?.dirty && <Modal title="下一局设置尚未保存" busy={busy} descriptionId="rematch-draft-description" onClose={() => { if (!busy) setRematchConfirmOpen(false); }}>
      <div className="end-room-confirm">
        <p id="rematch-draft-description">你修改了「下一局设置」但尚未保存。请选择以新设置重开，或沿用已保存设置直接开局。</p>
        {!configDraft.valid && <p className="end-room-error" role="alert">当前草稿存在配置问题：{configDraft.error}</p>}
        <div className="end-room-confirm-actions">
          <Button secondary disabled={busy} onClick={() => setRematchConfirmOpen(false)}>取消</Button>
          <Button secondary disabled={busy} onClick={async () => { setRematchConfirmOpen(false); await act({ type: 'rematch' }); }}>沿用已保存设置重开</Button>
          <Button disabled={busy || !configDraft.valid} onClick={async () => {
            setRematchConfirmOpen(false);
            if (onSaveAndRematch) await onSaveAndRematch(configDraft.config);
            else if (await act({ type: 'configure', config: configDraft.config })) await act({ type: 'rematch' });
          }}>保存新设置并重开</Button>
        </div>
      </div>
    </Modal>}
  </section>;
}
function Scoreboard({ room }: { room: RoomView }) { return <section className="scoreboard"><h2>积分榜 <Icon kind="trophy" size={21} /></h2><div>{rankPlayersByScore(room.players).map(({ player, rank }) => <div className={player.id === room.selfId ? 'score-self' : ''} key={player.id} data-rank={rank}><span className="score-rank">{rank}</span><i style={{ background: player.color }} /><strong>{player.name}{player.id === room.selfId && <small>你</small>}{player.isAI && <small>电脑</small>}{!!player.nicknameBadge && <small>#{player.nicknameBadge}</small>}</strong>{!player.connected && <span className="offline-note">离线</span>}<b>{player.score}<small>分</small></b></div>)}</div></section>; }

function MyTeam({ room, onDetail }: { room: RoomView; onDetail: ShowCharacter }) {
  const self = room.players.find(p => p.id === room.selfId);
  if (room.role === 'spectator' || !self) return null;
  const cards = [...new Set([...(self.hand ?? []), ...self.used])];
  if (!cards.length) return null;
  return <section className="my-team"><h2>我的队伍 <small>仅你可见</small></h2><div>{cards.map(id => <button className={self.used.includes(id) ? 'used' : ''} key={id} onClick={() => onDetail(id, ['race', 'results', 'finished'].includes(room.phase) ? room.racers.find(racer => racer.playerId === room.selfId && racer.characterId === id)?.id : undefined)}><Avatar id={id} /><span><strong>{characterName(id)}</strong><small>{self.used.includes(id) ? '已上场' : '待上场'}</small></span></button>)}</div></section>;
}
function CharacterModal({ id, racerId, room, onDetail, onClose }: { id: string; racerId?: string; room?: RoomView; onDetail: ShowCharacter; onClose: () => void }) {
  const character = findCharacter(id);
  const [selectedId, setSelectedId] = useState(racerId);
  useEffect(() => setSelectedId(racerId), [id, racerId]);
  const context = characterContext(room, id);
  const racer = context.racers.find(current => current.id === selectedId) ?? context.racers[0];
  const requestedInstanceId = selectedId ?? racerId;
  const adaptation = FAN_CHARACTERS.find(card => card.id === id)?.adaptation;
  const copyNote = !room || [MAPS_RULES_VERSION,SCHEDULE_RULES_VERSION,FAN_V3_RULES_VERSION].includes(room.rulesVersion??'') ? COPY_ABILITY_PROJECT_NOTES[id] : undefined;
  const printedAbility = <><p className="full-ability">{character?.ability ?? '角色资料正在载入。'}</p>{character?.example && <p className="ability-example"><strong>例子：</strong>{character.example}</p>}{adaptation && <p className="character-project-note">数字化适配与项目裁定：{adaptation}</p>}{SECOND_WIND_PROJECT_NOTES[id] && <p className="character-project-note">{SECOND_WIND_PROJECT_NOTES[id]}</p>}{copyNote && <p className="character-project-note"><strong>复制交互的项目裁定：</strong>{copyNote}</p>}</>;
  return <Modal title={characterName(id)} onClose={onClose}>
    <div className="character-modal character-detail">
      <header className="character-identity"><div className="modal-avatar"><PortraitScene id={id} /></div><div><p className="identity-kicker">角色身份</p><p className="identity-name">{characterName(id)}</p><p className="english-name">{character?.nameEn ?? id}</p><EditionBadge character={character} /></div></header>
      {racer && <CharacterOwnership room={room} characterId={id} selectedId={racer.id} onSelect={setSelectedId} />}
      {requestedInstanceId && !context.racers.some(current => current.id === requestedInstanceId) && <p className="stale-instance-note">原先查看的选手已不在本场；以下显示当前可见信息。</p>}
      {racer ? <>
        <EffectiveAbilities racer={racer} room={room} onDetail={onDetail} />
        <StepdadTarget room={room} racer={racer} />
        {racer.characterId === 'egg' && <EggAbility racer={racer} onDetail={onDetail} />}
        <details className="printed-ability"><summary>角色基础能力 <small>查看完整说明与补充裁定</small></summary>{printedAbility}</details>
      </> : <section className="catalog-ability" aria-label="角色能力"><h3>角色能力</h3>{printedAbility}</section>}
      {!racer && <CharacterOwnership room={room} characterId={id} onSelect={setSelectedId} />}
      {character && <details className="character-sources"><summary>详细规则与来源</summary><dl className="character-rule-metadata"><dt>发动时点</dt><dd>{character.timing.map(timing => timingLabels[timing] ?? '按能力说明触发').join(' / ') || '无特殊能力'}</dd><dt>发动方式</dt><dd>{character.optional ? '包含可选效果：按能力说明选择是否使用，其余效果自动生效' : '满足条件时自动生效；需要选择目标或结果时，由操控该选手的玩家决定'}</dd><dt>作用对象</dt><dd>{character.targets}</dd><dt>次数限制</dt><dd>{character.limit ?? '每次满足能力说明中的条件时触发'}</dd><dt>持续时间</dt><dd>{character.duration}</dd><dt>规则参考</dt><dd>{character.verification ?? (character.verified ? '基础盒与发行商 FAQ' : '尚未与官方逐卡核对')}</dd></dl>{character.sources.map((source, index) => <p key={`${source.url}-${index}`}><a href={source.url} target="_blank" rel="noreferrer">{source.title} ↗</a><br />{source.locator} · {source.version}</p>)}{character.imageUrl && <p><a href={character.imageUrl} target="_blank" rel="noreferrer">外形参考图片 ↗</a></p>}</details>}

    </div>
  </Modal>;
}
