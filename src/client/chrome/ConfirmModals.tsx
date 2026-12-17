import { useId, type ReactNode } from 'react';
import { ownerAwayLabel } from '../../shared/room-lifecycle.js';
import type { RoomView } from '../../shared/types.js';
import { Modal } from '../Modal.js';
import { readPendingCreation } from '../network.js';
import type { RoleState } from '../ui/ui-viewmodel.js';
import { Button } from '../views/RoomSubpanels.js';

interface ConfirmProps {
  busy?: boolean;
  error?: string;
  onClose: () => void;
  onConfirm: () => void;
}

function ErrorMessage({ error }: { error?: string }) {
  return error ? <p className="end-room-error" role="alert">{error}</p> : null;
}

function ConfirmActions({ busy, onClose, onConfirm, cancel = '取消', danger, disabled, 'data-testid': testId, children }: ConfirmProps & {
  cancel?: string;
  danger?: boolean;
  disabled?: boolean;
  'data-testid'?: string;
  children: ReactNode;
}) {
  return <div className="end-room-confirm-actions">
    <Button type="button" secondary data-modal-focus="" disabled={busy} onClick={onClose}>{cancel}</Button>
    <Button type="button" className={danger ? 'button-danger' : ''} disabled={busy || disabled}
      data-testid={testId} onClick={onConfirm}>{children}</Button>
  </div>;
}

export function LobbyReturnModal({ lobbyURL, busy, isComputeHost, onClose }: {
  lobbyURL: string;
  busy: boolean;
  isComputeHost: boolean;
  onClose: () => void;
}) {
  const descriptionId = useId();
  return <Modal title="返回游戏大厅？" busy={busy} descriptionId={descriptionId} onClose={onClose}>
    <div className="end-room-confirm">
      <p id={descriptionId}>返回大厅会保留你的本地身份和座位。房间关闭前，可用原浏览器从首页或原链接回来。</p>
      <p>好友房和人机房在房主离线后保留 30 分钟。好友房暂停后，从房主首次离线起保留 4 小时，短暂重连不顺延。单人练习离线后保留 10 分钟。</p>
      <p>选择「退出房间」时，候场大厅的非房主会释放座位。对局开始后退出，座位保留到房间关闭。</p>
      {isComputeHost && <p>你是计算房主，离开此页后对局会等待你返回。</p>}
      <ConfirmActions busy={busy} onClose={onClose} cancel="继续留在房间" disabled={!!readPendingCreation()}
        onConfirm={() => { if (!busy && !readPendingCreation()) location.assign(lobbyURL); }}>确认返回游戏大厅</ConfirmActions>
    </div>
  </Modal>;
}

export function LeaveRoomModal({ room, roleState, busy, error, onClose, onConfirm, onEnd }: ConfirmProps & {
  room: RoomView;
  roleState: RoleState;
  onEnd: () => void;
}) {
  const descriptionId = useId();
  const { isOwner, isComputeHost, isHost, isSpectator, canCloseRoom } = roleState;
  const deadline = room.pause?.offlineExpiresAt;
  const submit = busy ? '正在退出…' : '确认退出房间';
  return <Modal title="退出房间？" busy={busy} descriptionId={descriptionId} onClose={onClose}>
    <div className="end-room-confirm">
      <ErrorMessage error={error} />
      {isOwner || isComputeHost ? <>
        <p id={descriptionId}>{isHost ? '选择暂时离开，或立即解散这个房间。' : '退出后，房间仍由现任房主管理。'}</p>
        <div className="leave-room-options">
          <section>
            <h3>退出，保留房间</h3>
            <p>房主所有标签页离开后最多保留 {ownerAwayLabel(room)}。
              {deadline !== undefined && <>本次暂停离线保留截止：{new Date(deadline).toLocaleString('zh-CN')}，刷新或短暂重连不会顺延。</>}
              {isComputeHost && '你是计算房主，退出后比赛会等待你用原浏览器返回。'}
            </p>
            <p>到期时，尚未完成且有真人选手在线的比赛会发起 60 秒续赛投票。全员同意后仅打完本场，否则关闭房间。</p>
            <p>用原浏览器打开原邀请链接{isOwner && '，或从首页「继续上次房间」'}返回。房主在房间正式关闭前返回可解除续赛限制。暂停中的比赛仍需点击「继续对局」。已关闭的房间无法恢复。</p>
            <Button type="button" disabled={busy} onClick={onConfirm}>{submit}</Button>
          </section>
          {isHost && <section>
            <h3>解散，立即关闭</h3>
            <p>所有人将退出，房间无法恢复。点击后需要再次确认。</p>
            <Button type="button" className="button-danger" disabled={busy || !canCloseRoom} onClick={onEnd}>解散房间</Button>
          </section>}
        </div>
        <div className="end-room-confirm-actions">
          <Button type="button" secondary data-modal-focus="" disabled={busy} onClick={onClose}>继续留在房间</Button>
        </div>
      </> : <>
        <p id={descriptionId}>{isSpectator ? '离开当前观战房间？' : room.phase === 'lobby'
          ? '退出房间后将释放当前座位。' : '对局已经开始，退出后座位保留到房间关闭。可用原浏览器和房间链接返回。'}</p>
        <ConfirmActions busy={busy} onClose={onClose} cancel="继续留在房间" onConfirm={onConfirm}>{submit}</ConfirmActions>
      </>}
    </div>
  </Modal>;
}

export function EndRoomModal({ canCloseRoom, busy, error, onClose, onConfirm }: ConfirmProps & { canCloseRoom: boolean }) {
  const descriptionId = useId();
  return <Modal title="解散房间？" busy={busy} descriptionId={descriptionId} onClose={onClose}>
    <div className="end-room-confirm">
      <p id={descriptionId}>确认后将解散整个房间，所有玩家都会退出，观战者也将离开。此操作不能撤销，房间和对局不能恢复。</p>
      <ErrorMessage error={error} />
      <ConfirmActions danger busy={busy} disabled={!canCloseRoom} onClose={onClose} onConfirm={onConfirm}>
        {busy ? '正在解散…' : '解散房间'}
      </ConfirmActions>
    </div>
  </Modal>;
}

export function KickPlayerModal({ playerName, busy, error, onClose, onConfirm }: ConfirmProps & { playerName: string }) {
  const descriptionId = useId();
  return <Modal title="踢出玩家？" busy={busy} descriptionId={descriptionId} onClose={onClose}>
    <div className="end-room-confirm">
      <p id={descriptionId}>确认将「{playerName}」踢出房间？原席位和准备状态将清除，原身份无法继续操作或重连占位。</p>
      <ErrorMessage error={error} />
      <ConfirmActions danger data-testid="confirm-kick-submit" busy={busy} onClose={onClose} onConfirm={onConfirm}>确认踢出</ConfirmActions>
    </div>
  </Modal>;
}

export function TransferHostModal({ playerName, busy, error, onClose, onConfirm }: ConfirmProps & { playerName: string }) {
  const descriptionId = useId();
  return <Modal title="转交房主？" busy={busy} descriptionId={descriptionId} onClose={onClose}>
    <div className="end-room-confirm">
      <p id={descriptionId}>确认将房主转交给「{playerName}」？房间管理权限与离线保留期限归属将立即移交。</p>
      <ErrorMessage error={error} />
      <ConfirmActions data-testid="confirm-transfer-submit" busy={busy} onClose={onClose} onConfirm={onConfirm}>确认转交</ConfirmActions>
    </div>
  </Modal>;
}

export function DiscardUnsavedModal({ title, message, onConfirm, onClose, busy }: ConfirmProps & {
  title?: string;
  message?: string;
}) {
  const descriptionId = useId();
  return <Modal title={title ?? '放弃未保存的修改？'} busy={busy} descriptionId={descriptionId} onClose={onClose}>
    <div className="end-room-confirm">
      <p id={descriptionId}>{message ?? '放弃后，本次修改将不会保存。'}</p>
      <ConfirmActions danger busy={busy} cancel="继续编辑" onClose={onClose} onConfirm={onConfirm}>放弃修改</ConfirmActions>
    </div>
  </Modal>;
}
