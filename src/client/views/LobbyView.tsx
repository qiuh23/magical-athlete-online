import { useEffect, useState, type CSSProperties } from 'react';
import { eligibleHostTransferTargets } from '../../shared/room-core.js';
import { legacyRoomConfig, roomConfigError, type ThreePlayerMode } from '../../shared/room-config.js';
import type { GameAction, RoomView } from '../../shared/types.js';
import { Icon } from '../Icons.js';
import { RoomConfigPanel } from '../RoomConfig.js';
import { Button } from './RoomSubpanels.js';

interface LobbyProps {
  room: RoomView;
  busy: boolean;
  act: (action: GameAction) => Promise<boolean> | void;
  onRequestKick: (playerId: string, playerName: string) => void;
  onRequestTransfer: (playerId: string, playerName: string) => void;
}

/** Validate the actual occupied seats and the host's current three-player choice. */
export function lobbyStartReadiness(room: RoomView, threePlayerMode: ThreePlayerMode) {
  const { players } = room;
  const practice = room.mode === 'practice';
  const minimum = practice ? 1 : 2;
  const offline = players.filter(player => !player.connected);
  const unready = players.filter(player => !player.ready);
  const names = (seats: typeof players) => seats.map(player => `${player.seat + 1}号 ${player.name}`).join('、');
  const blockers: string[] = [];
  if (players.length < minimum) blockers.push(`至少需要 ${minimum} 人入座，当前 ${players.length} 人。`);
  if (offline.length) blockers.push(`离线：${names(offline)}。`);
  if (unready.length) blockers.push(`未准备：${names(unready)}。`);
  const config = room.config ?? legacyRoomConfig(room.characterPool, practice);
  const configError = players.length >= minimum
    ? roomConfigError(players.length === 3 ? { ...config, threePlayerMode } : config, players.length, practice)
    : '';
  return { ready: !blockers.length && !configError, diagnostic: blockers.join(' '), configError };
}

export function Lobby({ room, busy, act, onRequestKick, onRequestTransfer }: LobbyProps) {
  const self = room.role === 'spectator' ? undefined : room.players.find(player => player.id === room.selfId);
  const isHost = !!self && self.id === room.hostId;
  const transferTargets = eligibleHostTransferTargets(room);
  const preferred = room.config?.threePlayerMode ?? 'single';
  const [threePlayerMode, setThreePlayerMode] = useState<ThreePlayerMode>(preferred);
  useEffect(() => setThreePlayerMode(preferred), [room.code, isHost, room.players.length, preferred]);
  const threePlayers = room.players.length === 3;
  const { ready, diagnostic, configError } = lobbyStartReadiness(room, isHost ? threePlayerMode : preferred);
  const start = () => void act(threePlayers ? { type: 'start', threePlayerMode } : { type: 'start' });
  const hint = ready ? isHost ? '全员准备完毕，随时开跑！' : '全员准备完毕，等待房主开局。'
    : room.players.length < 2 ? '点击顶栏房间码或「邀请朋友」分享链接。'
    : room.config?.quickMode ? '快速模式下，系统分配队伍，再由玩家选择上场选手。' : '';

  return <>
    <div className="lobby-layout is-focused">
      <section className="player-area">
        <div className="lobby-count">
          <span>{room.players.length}<small> / {room.maxPlayers} 人已入座</small></span>
          <span className="ready-count">{room.players.filter(player => player.ready).length} 人已准备</span>
        </div>
        <div className="lobby-seats">
          {Array.from({ length: room.maxPlayers }, (_, index) => {
            const player = room.players.find(value => value.seat === index);
            if (!player) return <div className="seat empty-seat" key={index}><span className="empty-avatar">＋</span><span>空位</span></div>;
            return <div className={`seat ${player.id === room.selfId ? 'self-seat' : ''}`} key={player.id}
              style={{ '--player-color': player.color } as CSSProperties}>
              <span className="seat-avatar">{player.name.slice(0, 1)}<span>{player.seat + 1}</span></span>
              <div>
                <strong>{player.name}{player.id === room.selfId && <small>你</small>}{player.isAI && <small>电脑</small>}{!!player.nicknameBadge && <small>#{player.nicknameBadge}</small>}</strong>
                <p>{player.id === room.hostId ? '房主' : '运动员'} · {player.connected ? '在线' : '暂时离线'}</p>
              </div>
              {isHost && player.id !== room.hostId && <button type="button" className="seat-kick"
                aria-label={`踢出 ${player.name}`} disabled={busy} onClick={() => onRequestKick(player.id, player.name)}>踢出</button>}
              <span className={`ready-badge ${player.ready ? 'is-ready' : ''}`}>{player.ready ? '已准备' : '未准备'}</span>
            </div>;
          })}
        </div>
        {threePlayers && <div className="three-player-mode">
          <span id="three-player-label">三人玩法</span>
          {isHost ? <div role="group" aria-labelledby="three-player-label">
            {(['single', 'double'] as const).map(mode => <button type="button" key={mode} disabled={busy}
              aria-pressed={threePlayerMode === mode} onClick={() => setThreePlayerMode(mode)}>
              {mode === 'single' ? '每人单角色' : '每人双角色'}
            </button>)}
          </div> : <strong>{preferred === 'single' ? '每人单角色' : '每人双角色'}</strong>}
        </div>}
        {configError && <p id="lobby-config-error" className="form-error" role="alert">{configError}</p>}
        {self && <div className="lobby-actions">
          <Button secondary={self.ready} disabled={busy} onClick={() => void act({ type: 'ready', ready: !self.ready })}>
            {self.ready ? '取消准备' : '准备'}
          </Button>
          {isHost && <Button disabled={busy || !ready} aria-describedby={configError ? 'lobby-readiness lobby-config-error' : 'lobby-readiness'} onClick={start}><Icon kind="flag" />开始游戏</Button>}
        </div>}
        <div className="lobby-footer-row">
          <p className="helper-text" id="lobby-readiness" role="status">
            {!self && '你正在观战。'}{diagnostic} {hint}
          </p>
          {isHost && <details className="transfer-host">
            <summary>转交房主</summary>
            <div className="transfer-host-list">
              {transferTargets.length ? transferTargets.map(player => <button key={player.id} type="button" disabled={busy}
                onClick={() => onRequestTransfer(player.id, player.name)}>交给 {player.name}</button>)
                : <p className="transfer-host-empty">暂无可转交的在线真人玩家</p>}
            </div>
          </details>}
        </div>
      </section>
    </div>
    <RoomConfigPanel room={room} busy={busy} act={act} />
  </>;
}

export { Lobby as LobbyView };
