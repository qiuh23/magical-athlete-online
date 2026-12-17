import type { ReactNode } from 'react';
import type { GameAction, RoomView } from '../../shared/types.js';
import { Countdown, DisconnectNotice, FrozenTime } from '../Countdown.js';
import { LobbyReturnChip, RoomCodeChip } from '../FamilyChrome.js';
import { Icon } from '../Icons.js';
import { readPendingCreation } from '../network.js';
import { RoomContinuationNotice } from '../RoomContinuation.js';
import { RoomPauseControl, RoomPauseNotice } from '../RoomPause.js';
import { IS_CN_SITE } from '../site-edition.js';
import { useOverlay } from '../ui/overlay-manager.js';
import type { UiViewModel } from '../ui/ui-viewmodel.js';
import { RoomLifetime, type EntryConnection } from '../views/RoomSubpanels.js';

interface NavigationProps {
  vm: UiViewModel;
  lobbyURL: string;
  onRequestLobby: () => void;
}

interface RoomProps {
  vm: UiViewModel;
  room: RoomView;
  leavingBusy: boolean;
  act: (action: GameAction) => Promise<boolean>;
}

interface SiteHeaderProps extends NavigationProps {
  busy: boolean;
  entryConnection: EntryConnection;
  muted: boolean;
  setMuted: (muted: boolean) => void;
  onRules: () => void;
  onSettings: () => void;
}

export function SiteHeader({ vm, lobbyURL, busy, onRequestLobby, entryConnection, muted, setMuted, onRules, onSettings }: SiteHeaderProps) {
  const home = vm.stageMode === 'home';
  const { online, raw, closed } = vm.connectionState;
  const status = home ? entryConnection : online ? 'ready' : raw === 'connecting' ? 'checking' : 'error';
  const label = status === 'ready' ? '已连接' : status === 'error' ? '连接失败' : '连接中';
  return <header className="site-header">
    <div className="site-header-start">
      <LobbyReturnChip href={lobbyURL} inRoom={!home && !closed} disabled={busy || !!readPendingCreation()} onConfirmRequest={onRequestLobby} />
      <span className="wordmark"><span className="logo-dice"><Icon kind="dice" size={28} /></span>胡闹运动会</span>
      <span className="site-edition-meta">
        <i className={`site-edition-dot is-${status}`} role="img" aria-label={label} title={label} />
        {IS_CN_SITE ? '国内站' : '海外站'}
      </span>
    </div>
    <nav aria-label="页面工具">
      <button type="button" className="header-link header-icon" aria-label="玩法规则" title="玩法规则" onClick={onRules}><Icon kind="rules" /></button>
      <button type="button" className="sound-toggle" onClick={() => setMuted(!muted)} aria-label={muted ? '开启提示音' : '关闭提示音'}
        title={muted ? '开启提示音' : '关闭提示音'} aria-pressed={!muted}><Icon kind={muted ? 'mute' : 'sound'} /></button>
      {home && <button type="button" className="header-link header-icon" aria-label="设置" title="设置" aria-haspopup="dialog" onClick={onSettings}>
        <Icon kind="settings" />
      </button>}
    </nav>
  </header>;
}

interface RoomBarProps extends RoomProps {
  onCopyCode: (code: string) => void;
  onInvite: () => void;
  onLeave: () => void;
  onEnd: () => void;
}

export function RoomBar({ vm, room, leavingBusy, act, onCopyCode, onInvite, onLeave, onEnd }: RoomBarProps) {
  const { online, label } = vm.connectionState;
  const { isSpectator, isHost, canCloseRoom } = vm.roleState;
  return <div className="room-bar">
    <div className="room-label">
      <RoomCodeChip code={vm.externalCode} onCopy={onCopyCode} />
      {isSpectator && <span className="spectator-badge">观战</span>}
      <span className={`connection ${online ? 'is-online' : ''}`}><i />{label}</span>
    </div>
    <div className="room-actions">
      <RoomPauseControl room={room} busy={leavingBusy || !online} act={act} compact />
      <button type="button" className="invite-button" onClick={onInvite}><Icon kind="copy" />邀请朋友</button>
      <button type="button" className="leave-room-button" disabled={leavingBusy} onClick={onLeave}>退出房间</button>
      {isHost && <button type="button" className="end-room-button" disabled={leavingBusy || !canCloseRoom} onClick={onEnd}>解散房间</button>}
    </div>
  </div>;
}

export function RoomSessionNote({ room }: { room: RoomView }) {
  const spectator = room.role === 'spectator';
  const count = room.spectators?.filter(player => player.connected).length ?? 0;
  return <div className={`room-session-note${spectator ? ' is-spectating' : ''}`}>
    {spectator && <strong>你正在观战 · 可查看公开赛况，不参与选人和操作</strong>}
    <span aria-label={`${count} 人观战`}><Icon kind="eye" size={18} />{count}
      {!!room.expiresAt && room.expiresAt !== Number.MAX_SAFE_INTEGER && <> · <RoomLifetime expiresAt={room.expiresAt} mode={room.mode} /></>}
    </span>
  </div>;
}

export function RoomMenuToggle({ selection = false, unreadLogs = 0 }: { selection?: boolean; unreadLogs?: number }) {
  const overlay = useOverlay();
  const menuOpen = overlay.drawer === 'room-menu';
  const name = selection ? '房间菜单' : '比赛菜单';
  return <button type="button" className={`race-menu-toggle${selection ? ' selection-menu-toggle' : ''}`}
    data-testid={selection ? 'selection-menu-toggle' : 'presentation-settings'}
    aria-label={unreadLogs ? `${name}，有 ${unreadLogs} 条未读记录` : name}
    aria-expanded={menuOpen} aria-controls="presentation-settings-panel"
    onClick={() => menuOpen ? overlay.requestCloseDrawer() : overlay.openDrawer('room-menu')}>
    <Icon kind="menu" size={selection ? 18 : 20} />
    {unreadLogs > 0 && <span className="hud-menu-dot" aria-hidden="true" />}
  </button>;
}

export interface SelectionBarContent {
  label: string;
  yourTurn?: boolean;
  deadline?: RoomView['deadline'];
  status?: ReactNode;
  filterToggle?: ReactNode;
  filters?: ReactNode;
}
export type RenderSelectionBar = (props: SelectionBarContent) => ReactNode;

export function SelectionStageBar({ vm, room, lobbyURL, leavingBusy, onRequestLobby, act, label,
  yourTurn, deadline, status, filterToggle, filters }: NavigationProps & RoomProps & SelectionBarContent) {
  const overlay = useOverlay();
  const { online, label: connectionLabel } = vm.connectionState;
  const { canActInSelection, blockedReason, blockedLabel } = vm.turnAuthority;
  const showBlock = blockedReason === 'paused' || blockedReason === 'reconnecting' || blockedReason === 'busy' || blockedReason === 'voting';
  return <>
    <div className="selection-stage-bar">
      <LobbyReturnChip inRoom compact href={lobbyURL} disabled={leavingBusy || !!readPendingCreation()} onConfirmRequest={onRequestLobby} />
      <div className={`selection-turn-pill${yourTurn && canActInSelection ? ' your-turn' : ''}`}>
        <span title={label}>{label}</span>
        {showBlock && !label.includes(blockedLabel) && <small className="selection-blocked-label" role="status">{blockedLabel}</small>}
        {deadline != null && !vm.pauseState.paused && <Countdown deadline={deadline} />}
      </div>
      <div className="selection-stage-status">{status}</div>
      <div className="selection-stage-tools">
        <span className={`connection ${online ? 'is-online' : ''}`} role="img" aria-label={connectionLabel} title={connectionLabel}><i /></span>
        {filterToggle}
        <RoomMenuToggle selection />
      </div>
      {filters && <div className="selection-filter-popover">{filters}</div>}
    </div>
    <RoomPauseNotice room={room} busy={leavingBusy || !online} act={act} />
    <DisconnectNotice status={vm.turnAuthority.disconnect} act={act} busy={leavingBusy} />
    {vm.roleState.isSpectator && <RoomSessionNote room={room} />}
    {vm.continuationState.isVoting && <RoomContinuationNotice key={room.continuation?.id} room={room}
      busy={leavingBusy || !online} modalCount={overlay.modalDepth} resultsVisible={false} act={act} />}
  </>;
}

export interface ResultsChromeProps extends RoomProps, NavigationProps {
  unreadLogs: number;
  onCopyCode: (code: string) => void;
  reconnect: () => void;
}

export function ResultsChromeBar({ vm, room, lobbyURL, leavingBusy, onRequestLobby, act,
  unreadLogs, onCopyCode, reconnect }: ResultsChromeProps) {
  const overlay = useOverlay();
  const { online, label } = vm.connectionState;
  const { isVoting } = vm.continuationState;
  if (!vm.resultsVisible) return null;
  return <div className="results-chrome-bar race-hud-shell" data-testid="results-chrome-bar">
    <div className="race-corner-tl">
      <LobbyReturnChip inRoom compact href={lobbyURL} disabled={leavingBusy || !!readPendingCreation()} onConfirmRequest={onRequestLobby} />
    </div>
    <div className="race-status-slot results-chrome-status">
      {!online ? <div className="race-status-pill is-error" role="status">
        <span>重连中</span><button type="button" onClick={reconnect}>重试</button>
      </div> : vm.pauseState.paused && !isVoting ? <div className="race-status-pill" data-testid="room-pause-notice" role="status">
        <Icon kind="pause" size={16} /><span>已暂停</span><FrozenTime ms={vm.turnAuthority.frozenMs} />
        {vm.roleState.isHost && <button type="button" disabled={leavingBusy} onClick={() => void act({ type: 'resume' })}>继续</button>}
      </div> : !isVoting && <div className="race-status-pill" role="status"><span>{label}</span></div>}
      {isVoting && <RoomContinuationNotice key={room.continuation?.id} room={room} raceChip={online ? 'vote' : 'hidden'}
        busy={leavingBusy || !online} modalCount={overlay.modalDepth} resultsVisible={vm.continuationState.resultsVisibleForContinuation} act={act} />}
    </div>
    <div className="race-corner-tr">
      <RoomCodeChip compact code={vm.externalCode} onCopy={onCopyCode} />
      <RoomMenuToggle unreadLogs={unreadLogs} />
    </div>
  </div>;
}

type RoomShellProps = {
  vm: UiViewModel;
  children: ReactNode;
  drawer?: ReactNode;
} & (
  | { resultsChrome: Omit<ResultsChromeProps, 'vm'>; exploring: boolean; results: ReactNode }
  | { header: Omit<SiteHeaderProps, 'vm'>; roomBar?: Omit<RoomBarProps, 'vm'> }
);

/** Keep the board mounted through settlement. The drawer is a sibling of both
 * HUDs so changing from race to results does not discard its local state. */
export function RoomShell(props: RoomShellProps) {
  const { vm, children, drawer } = props;
  if ('resultsChrome' in props) {
    return <section className="immersive-race" data-testid="immersive-race" data-stage-exploring={props.exploring ? 'true' : undefined}>
      {children}
      {vm.resultsVisible && <>
        <ResultsChromeBar vm={vm} {...props.resultsChrome} />
        <div className="race-results-overlay">
          {props.results}
        </div>
      </>}
      {drawer}
    </section>;
  }
  return <>
    {!vm.isSelecting && <SiteHeader vm={vm} {...props.header} />}
    {vm.chromeMode === 'page' && props.roomBar && !vm.connectionState.closed && <RoomBar vm={vm} {...props.roomBar} />}
    {children}
    {drawer}
  </>;
}
