import { CHARACTERS } from '../../shared/characters.js';
import { canPausePhase } from '../../shared/room-pause.js';
import type { Identity, RoomRole, RoomView } from '../../shared/types.js';
import { formatRoomCode } from '../backends.js';
import type { ConnectionState } from '../network.js';
import { pendingPrompt, pendingStatusPillText } from '../pending-prompt.js';
import type { PlaybackState, PresentationBeat, PresentationKind } from '../presentation.js';
import { trackMovementDistance } from '../scene/math.js';
import { liveActionableTurn } from '../turn-cue.js';
import { buildDecisionContract, type DecisionContract } from './decision-contract.js';

export type StageMode = 'home' | 'restoring' | 'lobby' | 'draft' | 'practiceTeam' | 'selection' | 'race' | 'results' | 'finished' | 'paused' | 'terminal';
export type ChromeMode = 'home' | 'page' | 'selection' | 'race' | 'results';
export type ActionBlockedReason = null | 'reconnecting' | 'paused' | 'voting' | 'replaying' | 'busy' | 'spectator' | 'waiting-others';

export type PublicTurnStatus = Readonly<{
  shortText: string;
  fullText: string;
  portraitId?: string;
  isPlayback: boolean;
  isWaitingPrompt: boolean;
}>;

export type DisconnectStatus = {
  seat: number;
  protection?: RoomView['disconnectProtection'];
  intervention: boolean;
};

export type TurnAuthority = Readonly<{
  isMyLiveTurn: boolean;
  isMyActionableTurn: boolean;
  canRoll: boolean;
  canActInSelection: boolean;
  actionKind: 'roll' | 'choice' | 'draft' | 'practice-team' | 'select' | 'lobby-ready' | 'results-next' | 'none';
  blockedReason: ActionBlockedReason;
  blockedLabel: string;
  turnKey: string | null;
  ownChoiceKey: string | null;
  deadline: number | null;
  frozenMs?: number | null;
  disconnect?: DisconnectStatus;
  publicStatus: PublicTurnStatus;
}>;

export type RoleState = Readonly<{
  role: RoomRole | 'none';
  isHost: boolean;
  isOwner: boolean;
  isComputeHost: boolean;
  isSpectator: boolean;
  canPause: boolean;
  canResume: boolean;
  canManageRoom: boolean;
  canCloseRoom: boolean;
}>;

export type ConnectionViewState = Readonly<{
  raw: ConnectionState;
  online: boolean;
  label: string;
  error: string;
  expired: boolean;
  kicked: boolean;
  closed: boolean;
  awayClosed: boolean;
}>;

export type UiViewModel = Readonly<{
  stageMode: StageMode;
  chromeMode: ChromeMode;
  immersive: boolean;
  isSelecting: boolean;
  resultsVisible: boolean;
  externalCode: string;
  clockAlignment: Readonly<{
    sameStage: boolean;
    showingRoom: RoomView | null;
    isReplaying: boolean;
    activeDisplayRacerId?: string;
  }>;
  roleState: RoleState;
  connectionState: ConnectionViewState;
  pauseState: Readonly<{ paused: boolean; canResume: boolean }>;
  continuationState: Readonly<{
    active: boolean;
    stage?: 'voting' | 'playing' | 'results';
    isVoting: boolean;
    resultsVisibleForContinuation: boolean;
  }>;
  turnAuthority: TurnAuthority;
  decisionContract: DecisionContract | null;
}>;

type PresentationInput = Readonly<{
  displayRoom: RoomView | null;
  playing: boolean;
  paused: boolean;
  beat?: PresentationBeat;
  state?: Pick<PlaybackState, 'version' | 'eventCursor'> | null;
}>;

export type UiViewModelInput = Readonly<{
  room: RoomView | null;
  presentation: PresentationInput;
  connection: ConnectionState;
  connectionError: string;
  identity: Identity | null;
  code: string;
  busy: boolean;
  turnBaseline: RoomView | null;
  canCloseRoom: boolean;
}>;

const blockedLabels: Record<NonNullable<ActionBlockedReason>, string> = {
  reconnecting: '重连中', paused: '已暂停', voting: '续赛投票中', replaying: '播放中',
  busy: '处理中', spectator: '观战中', 'waiting-others': '等待其他玩家',
};

const beatLabels: Record<PresentationKind, string> = {
  intro: '选手入场', 'duel-dice': '双方决斗掷骰', dice: '正在掷骰', move: '向前出发',
  swap: '交换位置', warp: '传送中', trip: '绊倒了！', score: '积分变化', recover: '起身',
  eliminate: '淘汰', finish: '冲过终点！', skill: '技能连锁',
};

// displayRoom can contain the latest prompt even while showing earlier positions.
// Playback deliberately reads only the visible actor and the current beat.
function playbackStatus(showing: RoomView | null, beat?: PresentationBeat): PublicTurnStatus {
  const source = beat?.kind === 'intro' ? showing?.currentRacerId : beat?.source;
  const portraitId = beat?.actor?.characterId ?? showing?.racers.find(racer => racer.id === source)?.characterId;
  let text = beat ? beatLabels[beat.kind] : '播放中';
  if (beat?.kind === 'move' && showing) {
    if (beat.motions.some(motion => trackMovementDistance(showing.track, motion.path, showing.trackState?.reversed) < 0)) text = '后退移动';
    else if (beat.motions.length > 1) text = '同时移动';
  }
  return { shortText: text, fullText: text, portraitId, isPlayback: true, isWaitingPrompt: false };
}

function publicStatus(room: RoomView | null, showing: RoomView | null, sameStage: boolean, presentation: PresentationInput): PublicTurnStatus {
  if (presentation.playing) return playbackStatus(showing, presentation.beat);
  const active = showing?.racers.find(racer => racer.id === showing.currentRacerId);
  const shortText = room && sameStage ? pendingStatusPillText(room) : undefined;
  if (room && shortText) {
    const prompt = room.waitingPrompt ?? room.pending;
    const portraitId = showing?.racers.find(racer => racer.id === prompt?.racerId)?.characterId ?? active?.characterId;
    return { shortText, fullText: pendingPrompt(room) ?? shortText, portraitId, isPlayback: false, isWaitingPrompt: true };
  }
  const player = showing?.players.find(player => player.id === active?.playerId);
  const name = CHARACTERS.find(card => card.id === active?.characterId)?.nameZh;
  const seat = player ? `${player.seat + 1}号` : '选手';
  const text = showing?.phase === 'race' ? `${seat}${name ? ` · ${name}` : ''}行动` : '';
  return { shortText: text, fullText: text, portraitId: active?.characterId, isPlayback: false, isWaitingPrompt: false };
}

function stageFor(showing: RoomView | null, identity: Identity | null, closed: boolean): StageMode {
  if (closed) return 'terminal';
  if (!showing) return identity ? 'restoring' : 'home';
  return showing.phase === 'draft' && showing.mode === 'practice' ? 'practiceTeam' : showing.phase;
}

export function projectConnection({ room, connection: raw, connectionError: error, turnBaseline }: Pick<UiViewModelInput, 'room' | 'connection' | 'connectionError' | 'turnBaseline'>): ConnectionViewState {
  const expired = raw === 'expired';
  const kicked = raw === 'kicked';
  const closed = expired || kicked || raw === 'closed' || room?.closedAt !== undefined;
  const online = !closed && raw === 'online' && !!room && turnBaseline !== null && room.authorityOnline !== false;
  const label = kicked ? '已被踢出' : expired ? '已到期' : closed ? '已关闭' : online ? '已连接' : raw === 'connecting' ? '连接中' : '重连中';
  return { raw, online, label, error, expired, kicked, closed, awayClosed: room?.closeReason === 'host-away' || error.includes('保留期限') };
}

function projectRole({ room, identity, busy, canCloseRoom }: UiViewModelInput, connection: ConnectionViewState, paused: boolean): RoleState {
  const role = room ? room.role ?? identity?.role ?? 'player' : 'none';
  const isPlayer = !!room && role === 'player';
  const isHost = isPlayer && room.hostId === room.selfId;
  const isOwner = isPlayer && (room.ownerId ?? room.hostId) === room.selfId;
  const isComputeHost = isPlayer && room.hosting === 'browser' && room.authorityId === room.selfId;
  const canManageRoom = isHost && connection.online && !busy && room?.continuation?.stage !== 'voting';
  const canTogglePause = canManageRoom && !!room && canPausePhase(room.phase) && (!room.continuation || room.continuation.stage === 'playing');
  return {
    role, isHost, isOwner, isComputeHost, isSpectator: role === 'spectator', canManageRoom,
    canPause: canTogglePause && !paused, canResume: canTogglePause && paused,
    canCloseRoom: isHost && !connection.closed && !busy && canCloseRoom,
  };
}

function liveAction(room: RoomView, role: RoleState): { kind: Exclude<TurnAuthority['actionKind'], 'none'>; key?: string } | null {
  if (role.role !== 'player') return null;
  const self = room.players.find(player => player.id === room.selfId);
  switch (room.phase) {
    case 'race':
      if (!room.pending && room.waitingPrompt) return null;
      return liveActionableTurn(room, { busy: false, online: true });
    case 'draft':
      if (room.mode === 'practice') return self ? { kind: 'practice-team' } : null;
      return self && room.draft?.order[room.draft.cursor] === self.id ? { kind: 'draft' } : null;
    case 'selection': return self && !self.selected ? { kind: 'select' } : null;
    case 'lobby': return self ? { kind: 'lobby-ready' } : null;
    case 'results':
    case 'finished': return role.isHost && !room.continuation ? { kind: 'results-next' } : null;
    case 'paused': return null;
  }
}

export function projectUiViewModel(input: UiViewModelInput): UiViewModel {
  const { room, presentation, identity, code, busy } = input;
  const { playing, beat, state } = presentation;
  const connectionState = projectConnection(input);
  const { closed, online } = connectionState;
  const showingRoom = room ? presentation.displayRoom ?? room : null;
  const stageMode = stageFor(showingRoom, identity, closed);
  const isSelecting = stageMode === 'draft' || stageMode === 'practiceTeam' || stageMode === 'selection';
  const immersive = stageMode === 'race' || stageMode === 'results' || stageMode === 'finished';
  const resultsVisible = !playing && (showingRoom?.phase === 'results' || showingRoom?.phase === 'finished');
  const chromeMode = stageMode === 'home' ? 'home' : isSelecting ? 'selection' : immersive ? resultsVisible ? 'results' : 'race' : 'page';
  const externalCode = room ? formatRoomCode(room.code, identity?.backendId ?? room.backendId ?? 'cloudflare') : code;

  const latestId = (room?.presentationEvents ?? room?.logs)?.at(-1)?.id ?? 0;
  const sameStage = !!room && showingRoom?.code === room.code && showingRoom.round === room.round
    && showingRoom.phase === room.phase && showingRoom.version === room.version
    && (!state || (state.version === room.version && state.eventCursor >= latestId));
  const isReplaying = playing || (!!room && !sameStage);
  const activeDisplayRacerId = playing && showingRoom?.racers.some(racer => racer.id === beat?.source)
    ? beat?.source : showingRoom?.currentRacerId;
  const continuation = room?.continuation;
  const isVoting = continuation?.stage === 'voting';
  const paused = !!room?.pause || presentation.paused || room?.phase === 'paused';
  const roleState = projectRole(input, connectionState, paused);

  // Live ownership also drives the fast-forward shortcut. Only an aligned,
  // idle display can submit an action or emit the existing race turn cue.
  const liveBlock = !online ? 'reconnecting' : isVoting ? 'voting' : paused ? 'paused'
    : busy ? 'busy' : roleState.isSpectator ? 'spectator' : null;
  const action = room && !liveBlock ? liveAction(room, roleState) : null;
  const blockedReason: ActionBlockedReason = liveBlock ?? (isReplaying ? 'replaying' : !action ? 'waiting-others' : null);
  const isMyLiveTurn = !!action;
  const isMyActionableTurn = blockedReason === null;
  const decisionContract = room?.phase === 'race' && showingRoom && !isReplaying && !closed && !roleState.isSpectator
    ? buildDecisionContract(room, showingRoom.racers, isMyActionableTurn) : null;
  const offlineId = room?.disconnectProtection?.playerId ?? room?.disconnectIntervention?.playerId;
  const offline = room?.players.find(player => player.id === offlineId && !player.connected && !player.isAI);
  const turnAuthority: TurnAuthority = {
    frozenMs: room?.pause?.remainingMs,
    disconnect: offline && online && !isVoting && !isReplaying && !paused && room ? {
      seat: offline.seat + 1, protection: room.disconnectProtection,
      intervention: roleState.isHost && !!room.disconnectIntervention,
    } : undefined,
    isMyLiveTurn, isMyActionableTurn,
    canRoll: isMyActionableTurn && action?.kind === 'roll',
    canActInSelection: isMyActionableTurn && isSelecting,
    actionKind: action?.kind ?? 'none',
    blockedReason, blockedLabel: blockedReason ? blockedLabels[blockedReason] : '',
    turnKey: isMyActionableTurn ? action?.key ?? null : null,
    ownChoiceKey: room && decisionContract ? `${room.code}:${room.round}:${decisionContract.choiceId}` : null,
    deadline: room?.deadline ?? null,
    publicStatus: publicStatus(room, showingRoom, sameStage, presentation),
  };
  return {
    stageMode, chromeMode, immersive, isSelecting, resultsVisible, externalCode,
    clockAlignment: { sameStage, showingRoom, isReplaying, activeDisplayRacerId },
    roleState, connectionState, pauseState: { paused, canResume: roleState.canResume },
    continuationState: {
      active: !!continuation && !closed, stage: continuation?.stage, isVoting,
      resultsVisibleForContinuation: !!continuation && !closed && resultsVisible && showingRoom.round === continuation.round,
    },
    turnAuthority, decisionContract,
  };
}
