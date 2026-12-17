import type { ReactNode } from 'react';
import { Avatar } from './avatars.js';
import { Countdown, FrozenTime } from './Countdown.js';
import { Icon } from './Icons.js';
import type { RaceVoteChip } from './RoomContinuation.js';
import type { UsePresentationResult } from './usePresentation.js';

export function RaceStatusSlot({
  online, connectionError, reconnect, paused, resume, busy, error, dismissError, frozenMs, disconnectNotice,
  assetIssue, retryAssets, dismissAssetIssue, qualitySuggestion, continuationNotice,
  nonBlockingDiagnostics = false, showAction, characterId, status, fullStatus, deadline, presentation, liveTurn,
}: {
  online: boolean; connectionError: string; reconnect: () => void;
  frozenMs?: number | null; disconnectNotice?: ReactNode;
  paused: boolean; resume?: () => void; busy: boolean;
  error: string; dismissError: () => void;
  assetIssue: string | null; retryAssets?: () => void; dismissAssetIssue: () => void;
  qualitySuggestion: { visible: boolean; lower: () => void; dismiss: () => void };
  continuationNotice?: (raceChip: RaceVoteChip) => ReactNode; showAction: boolean; characterId?: string;
  nonBlockingDiagnostics?: boolean;
  status: string; fullStatus?: string; deadline: number | null;
  presentation: Pick<UsePresentationResult, 'playing' | 'paused' | 'fastForward' | 'fastForwardSummary' | 'dismissFastForwardSummary'>; liveTurn: boolean;
}) {
  const { playing, fastForwardSummary } = presentation;
  const diagnostic = assetIssue || qualitySuggestion.visible ? <div className="race-status-pill" role="status" data-testid={assetIssue ? 'asset-issue' : 'quality-suggestion'}>
      <i className="race-status-dot is-gold" aria-hidden="true" />
      <span className="race-status-copy" title={assetIssue ?? '画面卡顿'}>{assetIssue ?? '画面卡顿'}</span>
      {assetIssue ? retryAssets && <button type="button" onClick={retryAssets}>重试</button>
        : <button type="button" onClick={qualitySuggestion.lower}>低画质</button>}
      <button type="button" className="race-status-close" aria-label={assetIssue ? '关闭素材提示' : '关闭画质建议'}
        onClick={assetIssue ? dismissAssetIssue : qualitySuggestion.dismiss}>×</button>
    </div> : null;
  const secondary = nonBlockingDiagnostics && online && !paused && diagnostic
    ? <div className="race-status-secondary">{diagnostic}</div> : null;
  let chip: ReactNode;
  let voteChip: RaceVoteChip = 'hidden';
  if (!online) {
    chip = <div className="race-status-pill" role="status" title={connectionError || undefined}>
      <i className="race-status-dot is-offline" aria-hidden="true" /><span>重连中</span>
      <button type="button" onClick={reconnect}>重试</button>
    </div>;
  } else if (paused) {
    if (continuationNotice) voteChip = 'paused';
    else chip = <div className="race-status-pill" role="status" data-testid="room-pause-notice">
      <Icon kind="pause" size={16} /><span>已暂停</span><FrozenTime ms={frozenMs} />
      {resume && <button type="button" disabled={busy} onClick={resume}>继续</button>}
    </div>;
  } else if (error) {
    chip = <div className="race-status-pill is-error" role="alert">
      <span className="race-status-copy" title={error}>{error}</span>
      <button type="button" className="race-status-close" aria-label="关闭错误提示" onClick={dismissError}>×</button>
    </div>;
  } else if (!nonBlockingDiagnostics && diagnostic) {
    chip = diagnostic;
  } else if (continuationNotice) {
    voteChip = 'vote';
  } else if (showAction) {
    chip = <div className="race-status-pill" role="status" data-testid="animation-phase">
      {characterId && <span className="status-portrait"><Avatar id={characterId} /></span>}
      <span className="race-status-copy" title={fullStatus}>{status}</span>
      {playing ? <button type="button" className="skip-animation" data-testid="skip-animation" disabled={presentation.paused}
        onClick={presentation.fastForward} aria-label={liveTurn ? '快进至我的回合' : '快进至最新赛况'}>快进</button>
        : deadline && <span className="race-status-time">· <Countdown compact deadline={deadline} /></span>}
    </div>;
  }
  if (!chip && !secondary && !continuationNotice && !fastForwardSummary) return null;
  return <div className="race-status-slot">
    {chip}
    {online && !paused && !playing && !continuationNotice && disconnectNotice}
    {continuationNotice?.(voteChip)}
    {secondary}
    {fastForwardSummary && <div className="fast-forward-summary" data-testid="fast-forward-summary" role="status">
      <span className="race-status-copy" title={fastForwardSummary}>{fastForwardSummary}</span>
      <button type="button" className="race-status-close" aria-label="关闭快进摘要" onClick={presentation.dismissFastForwardSummary}>×</button>
    </div>}
  </div>;
}
