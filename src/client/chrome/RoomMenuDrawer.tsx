import { useRef } from 'react';
import { matchRaceCount } from '../../shared/competition.js';
import { legacyRoomConfig, racersPerPlayer } from '../../shared/room-config.js';
import { TRACKS } from '../../shared/tracks.js';
import type { GameAction, RoomView } from '../../shared/types.js';
import { backendLabel } from '../BackendSelector.js';
import { RoomCodeChip } from '../FamilyChrome.js';
import { Icon } from '../Icons.js';
import { PredictionHud, PublicDiceSummary } from '../RaceMenuBoardInfo.js';
import { RaceMenuConfigSummary } from '../RaceMenuConfigSummary.js';
import { RaceMenuPanel } from '../RaceMenuPanel.js';
import { RoomPauseControl } from '../RoomPause.js';
import { SCENE_APPEARANCES, sceneAppearance, type SceneAppearance } from '../scene-appearance.js';
import { IS_CN_SITE } from '../site-edition.js';
import { useOverlay } from '../ui/overlay-manager.js';
import type { UiViewModel } from '../ui/ui-viewmodel.js';
import {
  Button, LandscapeControl, MyTeam, RacerSummary, RoomLifetime, characterName, multiplayerModeLabel, type ShowCharacter,
} from '../views/RoomSubpanels.js';

export interface RoomMenuDrawerProps {
  mode: 'selection' | 'race' | 'results';
  vm: UiViewModel;
  room: RoomView;
  showingRoom: RoomView;
  busy: boolean;
  leavingBusy: boolean;
  unreadLogs: number;
  presentationPaused: boolean;
  lowQuality: boolean;
  setLowQuality: (value: boolean) => void;
  reduceMotion: boolean;
  setReduceMotion: (value: boolean) => void;
  muted: boolean;
  setMuted: (value: boolean) => void;
  autoWatch: boolean;
  setAutoWatch: (value: boolean) => void;
  animationSpeed: number;
  setAnimationSpeed: (value: number) => void;
  appearanceMode: SceneAppearance;
  setAppearanceMode: (value: SceneAppearance) => void;
  act: (action: GameAction) => void;
  onCopyCode: (code: string) => void;
  onInvite: () => void;
  onRename: () => void;
  onRules: () => void;
  onOpenScores: () => void;
  onOpenLog: () => void;
  onOpenTrack: () => void;
  onDetail: ShowCharacter;
  onLeave: () => void;
  onEnd: () => void;
  onClose: () => void;
  onReturnToChoice: () => void;
}

export function RoomMenuDrawer({
  mode, vm, room, showingRoom, busy, leavingBusy, unreadLogs, presentationPaused,
  lowQuality, setLowQuality, reduceMotion, setReduceMotion, muted, setMuted, autoWatch, setAutoWatch,
  animationSpeed, setAnimationSpeed, appearanceMode, setAppearanceMode, act, onCopyCode, onInvite, onRename,
  onRules, onOpenScores, onOpenLog, onOpenTrack, onDetail, onLeave, onEnd, onClose, onReturnToChoice,
}: RoomMenuDrawerProps) {
  const overlay = useOverlay();
  const content = useRef<HTMLDivElement>(null);
  if (overlay.drawer !== 'room-menu') return null;
  const { menuYieldAlert } = overlay;
  const { isHost, isSpectator, canCloseRoom } = vm.roleState;
  const { online, label } = vm.connectionState;
  const selecting = mode === 'selection';
  const group = selecting ? 'selection-menu-sections' : 'race-menu-sections';
  const stageLabel = showingRoom.phase === 'draft'
    ? showingRoom.mode === 'practice' ? '单人练习' : `第 ${(showingRoom.draft?.batch ?? 0) + 1} 次选秀`
    : `第 ${Math.max(1, showingRoom.round)}/${matchRaceCount(showingRoom)} 场 · ${TRACKS[showingRoom.track].name}`;
  const leaveMenu = (next: () => void) => {
    const panel = content.current?.closest<HTMLElement>('#presentation-settings-panel');
    return overlay.requestCloseDrawer(panel, next);
  };
  // Capture the input value now. A discard prompt can defer the callback.
  const applySetting = <T,>(set: (value: T) => void, value: T) => leaveMenu(() => set(value));
  const showDetail: ShowCharacter = (id, racerId) => leaveMenu(() => onDetail(id, racerId));
  const order = showingRoom.baseTurnOrder ?? showingRoom.racers.map(racer => racer.id);
  const config = showingRoom.config ?? legacyRoomConfig(showingRoom.characterPool, showingRoom.mode === 'practice');
  const computeHost = room.players.find(player => player.id === room.authorityId)?.name ?? '创建者';

  return <RaceMenuPanel title={selecting ? '房间菜单' : '比赛菜单'} className={selecting ? 'selection-menu-panel' : undefined}
    toggleSelector={selecting ? '[data-testid="selection-menu-toggle"]'
      : mode === 'results' ? '[data-testid="results-chrome-bar"] [data-testid="presentation-settings"]' : '[data-testid="presentation-settings"]'}
    requestClose={overlay.requestCloseDrawer} onClose={onClose}>
    <div ref={content} className="race-menu-content">
      {menuYieldAlert && <div className="menu-yield-alert" data-testid="menu-yield-alert" role="status">
        <strong>轮到你了 · {menuYieldAlert.label}</strong>
        <Button type="button" data-testid="menu-yield-return" onClick={() => leaveMenu(onReturnToChoice)}>切回选择</Button>
      </div>}
      <div className="race-menu-room-bar">
        <RoomCodeChip compact code={vm.externalCode} onCopy={code => leaveMenu(() => onCopyCode(code))} />
        <span>{stageLabel}</span>
        <i className={`race-match-dot${online ? ' is-online' : ''}`} role="img" aria-label={label} />
      </div>
      <nav className="race-menu-shortcuts" aria-label={selecting ? '房间快捷操作' : '赛况速览与快捷操作'}>
        <Button secondary aria-label="累计积分" onClick={() => leaveMenu(onOpenScores)}><Icon kind="trophy" /><span>积分</span></Button>
        <Button secondary aria-label={unreadLogs ? `事件记录，有 ${unreadLogs} 条未读记录` : '事件记录'} onClick={() => leaveMenu(onOpenLog)}>
          <Icon kind="log" /><span>记录{unreadLogs > 0 ? ` (${unreadLogs})` : ''}</span>
        </Button>
        {selecting
          ? <Button secondary aria-label="玩法规则" onClick={() => leaveMenu(onRules)}><Icon kind="rules" /><span>玩法规则</span></Button>
          : <Button secondary aria-label="本场赛事与地图" onClick={() => leaveMenu(onOpenTrack)}><Icon kind="map" /><span>地图</span></Button>}
      </nav>
      {isHost && <div className="race-menu-pause-slot">
        <RoomPauseControl room={room} busy={leavingBusy || !online} act={action => leaveMenu(() => act(action))} />
      </div>}
      {!selecting && <details className="race-menu-section" name={group}>
        <summary><Icon kind="sound" /><span>画面与声音</span></summary>
        <div className="race-menu-section-body">
          <div className="presentation-settings">
            <label>场景光照<select title="自动约9分钟循环，同房间跨局接续；暂停、切到后台或断线时冻结。" aria-label="场景光照"
              value={appearanceMode} onChange={event => applySetting(setAppearanceMode, sceneAppearance(event.target.value))}>
              {SCENE_APPEARANCES.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select></label>
            <label><input type="checkbox" checked={lowQuality} onChange={event => applySetting(setLowQuality, event.target.checked)} />低画质</label>
            <label><input type="checkbox" checked={autoWatch} onChange={event => applySetting(setAutoWatch, event.target.checked)} />{isSpectator ? '自动跟随赛场行动' : '自动观看他人行动'}</label>
            <label><input type="checkbox" checked={muted} onChange={event => applySetting(setMuted, event.target.checked)} />静音</label>
            <label><input type="checkbox" disabled={presentationPaused} checked={reduceMotion} onChange={event => applySetting(setReduceMotion, event.target.checked)} />减少动效</label>
            <label>动画速度<select aria-label="动画速度" disabled={presentationPaused} value={animationSpeed} onChange={event => applySetting(setAnimationSpeed, Number(event.target.value))}>
              <option value={1}>1× · 完整演出</option><option value={2}>2× · 快速</option><option value={4}>4× · 极速</option>
            </select></label>
          </div>
          <LandscapeControl className="button button-secondary" />
        </div>
      </details>}
      {/* The results view owns the editable rematch draft. This is the saved schedule. */}
      <details className="room-config-panel race-menu-section" name={group}>
        <summary><Icon kind="flag" /><strong>{showingRoom.phase === 'finished' ? '下一局设置' : '比赛设置'}</strong></summary>
        <RaceMenuConfigSummary room={showingRoom} config={config} />
      </details>
      {(!selecting || (!isSpectator && showingRoom.phase !== 'draft')) && <details className="race-menu-section" name={group}>
        <summary><Icon kind="people" /><span>{selecting ? '我的队伍' : '选手与队伍'}</span></summary>
        <div className="race-menu-section-body">
          {!selecting && <>
            {racersPerPlayer(showingRoom.players.length, config) === 2 && <section className="locked-race-order">
              <strong>本场锁定行动顺序</strong>
              {showingRoom.players.map(owner => <p key={owner.id}>{owner.name}：{order.flatMap(id => {
                const racer = showingRoom.racers.find(value => value.id === id);
                return racer?.playerId === owner.id ? [characterName(racer.characterId)] : [];
              }).join(' → ')}</p>)}
              <small>技能明确追加、跳过或改变行动顺序时，按技能结算。</small>
            </section>}
            <PredictionHud room={showingRoom} racers={showingRoom.racers} onDetail={showDetail} />
            {!vm.clockAlignment.isReplaying && <PublicDiceSummary room={showingRoom} racers={showingRoom.racers} onDetail={showDetail} />}
            <h3>运动员与位置</h3>
            <div className="racer-strip">{showingRoom.racers.map(racer =>
              <RacerSummary key={racer.id} racer={racer} room={showingRoom} onDetail={showDetail} />)}</div>
          </>}
          {!isSpectator && <MyTeam room={showingRoom} onDetail={showDetail} />}
        </div>
      </details>}
      <details className="race-menu-section" name={group}>
        <summary><Icon kind="menu" /><span>{selecting ? '房间与更多' : '更多操作'}</span></summary>
        <div className="race-menu-section-body">
          <div className="race-menu-links">
            {!selecting && <Button secondary onClick={() => leaveMenu(onRules)}><Icon kind="rules" />玩法规则</Button>}
            {selecting && <Button secondary aria-pressed={!muted} onClick={() => leaveMenu(() => setMuted(!muted))}>
              <Icon kind={muted ? 'mute' : 'sound'} />{muted ? '开启提示音' : '关闭提示音'}
            </Button>}
            {selecting && <LandscapeControl className="button button-secondary" />}
            {!IS_CN_SITE && !isSpectator && <Button secondary disabled={busy} onClick={() => leaveMenu(onRename)}>
              修改昵称<span className="race-menu-action-meta">剩余 {room.renameRemaining ?? 1} 次</span>
            </Button>}
            {room.mode !== 'practice' && room.mode !== 'ai' && <Button secondary onClick={() => leaveMenu(onInvite)}><Icon kind="copy" />邀请朋友</Button>}
            <Button secondary disabled={leavingBusy} onClick={() => leaveMenu(onLeave)}>退出房间</Button>
          </div>
          <p className="race-menu-note"><RoomLifetime expiresAt={room.expiresAt} mode={room.mode} /> · {room.spectators?.filter(player => player.connected).length ?? 0} 人观战</p>
          {selecting ? <p className="race-menu-note">最多 {room.maxPlayers} 人 · 操作时限 {room.timeoutSeconds === 0 ? '不限时' : `${room.timeoutSeconds} 秒`}。超时会自动代选，可选技能默认放弃。</p>
            : <p className="race-menu-note">{room.mode === 'practice' ? '单人练习规则' : multiplayerModeLabel(room)}
              {mode === 'race' && <><br />拖动平移 · 滚轮或双指缩放 · {isSpectator ? '跟随选手' : '回到自己'}可恢复自动观看</>}
            </p>}
          {room.hosting === 'browser' && <p className="race-menu-note">计算房主：{computeHost}。请保持负责计算的原浏览器页面打开，对局进度保存在该浏览器中。</p>}
        </div>
      </details>
      {isHost && <div className="race-menu-danger">
        <button type="button" className="end-room-button" disabled={leavingBusy || !canCloseRoom} onClick={() => leaveMenu(onEnd)}>解散房间</button>
      </div>}
      <p className="race-menu-footer">{backendLabel(room.backendId)}</p>
    </div>
  </RaceMenuPanel>;
}
