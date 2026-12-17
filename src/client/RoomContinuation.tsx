import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FrozenTime } from './Countdown.js';
import { Modal } from './Modal.js';
import { Icon } from './Icons.js';
import type { GameAction, RoomView } from '../shared/types.js';

interface ResultsAcknowledgementInput {
  stage?: NonNullable<RoomView['continuation']>['stage'];
  resultsVisible: boolean;
  busy: boolean;
  role?: RoomView['role'];
  seen?: boolean;
  documentHidden: boolean;
  modalCount: number;
  hasOpenDialog: boolean;
}

export function canAutoAcknowledgeResults(input: ResultsAcknowledgementInput): boolean {
  return input.stage === 'results' && input.resultsVisible && !input.busy && input.role !== 'spectator'
    && !input.seen && !input.documentHidden && input.modalCount === 0 && !input.hasOpenDialog;
}

export type RaceVoteChip = 'vote' | 'paused' | 'hidden';

export function RoomContinuationNotice({room, busy, resultsVisible, modalCount = 0, raceChip, act}: {room:RoomView; busy:boolean; resultsVisible:boolean; modalCount?:number; raceChip?: RaceVoteChip; act:(action:GameAction)=>Promise<boolean>}) {
  const c = room.continuation;
  const actRef=useRef(act);actRef.current=act;
  const seen=c?.seen.includes(room.selfId);
  const acknowledgement = useRef({ id: c?.id, stage: c?.stage, resultsVisible, busy, role: room.role, seen, modalCount });
  acknowledgement.current = { id: c?.id, stage: c?.stage, resultsVisible, busy, role: room.role, seen, modalCount };
  const [now,setNow] = useState(Date.now);
  const [detailsOpen, setDetailsOpen] = useState<boolean>();
  const resumeButton = useRef<HTMLButtonElement>(null);
  const spectator = room.role === 'spectator';
  useLayoutEffect(() => {
    if (detailsOpen === false) resumeButton.current?.focus({ preventScroll: true });
  }, [detailsOpen]);
  useEffect(()=>{if(c?.stage!=='voting')return;setNow(Date.now());const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[c?.id,c?.stage]);
  useEffect(()=>{
    if (c?.stage !== 'results' || !resultsVisible || busy || spectator || seen || typeof document === 'undefined') return;
    const canAcknowledge = () => acknowledgement.current.id === c.id && canAutoAcknowledgeResults({
      ...acknowledgement.current,
      documentHidden: document.hidden,
      hasOpenDialog: !!document.querySelector('dialog[open]'),
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    let wasEligible = false;
    const schedule = () => {
      const eligible = canAcknowledge();
      if (eligible === wasEligible) return;
      wasEligible = eligible;
      clearTimeout(timer);
      if (eligible) timer = setTimeout(() => {
        if (canAcknowledge()) void actRef.current({ type: 'results-seen', continuationId: c.id });
      }, 8000);
    };
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { subtree: true, childList: true, attributeFilter: ['open'] });
    document.addEventListener('visibilitychange', schedule);
    schedule();
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      document.removeEventListener('visibilitychange', schedule);
    };
  }, [c?.id, c?.stage, seen, resultsVisible, busy, room.selfId, spectator, modalCount]);
  if(!c)return null;
  if (c.stage === 'voting') {
    const summary = `${Math.max(0, Math.ceil((c.deadline - now) / 1000))} 秒内确认 · 已同意 ${c.accepted.length}/${c.voters.length} 人`;
    const showDetails = detailsOpen ?? !spectator;
    if (!raceChip && !showDetails) return <div className="continuation-vote-status">
      <button ref={resumeButton} type="button" className="button" aria-haspopup="dialog" onClick={() => setDetailsOpen(true)}>{spectator ? '查看投票' : '继续投票'}</button>
      <span role="timer">{summary}</span>
    </div>;
    const dialog = showDetails && <Modal title="房主已离开，是否继续？" dismissible={false}><div className="end-room-confirm">
      <p>房主离线保留期限已到，当前比赛尚未完成。所有在场真人选手同意后只打完当前这一场，本场结果显示后解散。离线席位由 AI 临时代打，回来后可接手。房主在正式关闭前返回会取消此限制，继续完整对局。</p>
      <p role="timer">{summary}；有人拒绝或超时未确认即关闭。</p>
      <ul>{c.voters.map(id => <li key={id}>{room.players.find(p => p.id === id)?.name}：{c.accepted.includes(id) ? '已同意' : '等待确认'}</li>)}</ul>
      {(spectator || !c.voters.includes(room.selfId)) && <p>正在等待参赛选手确认。</p>}
      <div className="end-room-confirm-actions">
        <button type="button" className="button button-secondary" data-modal-focus onClick={() => setDetailsOpen(false)}>暂收看盘面</button>
        {!spectator && c.voters.includes(room.selfId) && <>
          <button type="button" className="button button-danger" disabled={busy} onClick={() => void act({ type: 'continue-vote', continuationId: c.id, continue: false })}>结束并离开</button>
          <button type="button" className="button" disabled={busy || c.accepted.includes(room.selfId)} onClick={() => void act({ type: 'continue-vote', continuationId: c.id, continue: true })}>{c.accepted.includes(room.selfId) ? '已同意，等待其他人' : '继续本局'}</button>
        </>}
      </div>
    </div></Modal>;
    return raceChip ? <>
      {raceChip !== 'hidden' && <div className="race-status-pill" data-testid={raceChip === 'paused' ? 'room-pause-notice' : 'continuation-vote-status'}>
        {raceChip === 'paused' ? <><Icon kind="pause" size={16} /><span>已暂停</span><FrozenTime ms={room.pause?.remainingMs} /></>
          : <span className="race-status-copy" title={summary}>续赛投票 {c.accepted.length}/{c.voters.length}</span>}
        <button ref={resumeButton} type="button" aria-haspopup="dialog" aria-label="查看续赛投票" onClick={() => setDetailsOpen(true)}>投票</button>
      </div>}
      {dialog}
    </> : dialog;
  }
  return <div className="continuation-notice">
    <span role="status">{c.stage==='playing'?'已全员同意续赛 · 本场结果显示后解散房间':resultsVisible?'本场结果已显示 · 阅读结束后自动解散房间':'正在播放最后的赛况 · 显示本场结果后解散房间'}</span>
    {c.stage === 'results' && resultsVisible && !spectator && !seen && <button type="button" className="button button-secondary" data-testid="continuation-results-seen" disabled={busy} onClick={() => void act({ type: 'results-seen', continuationId: c.id })}>我看完了</button>}
  </div>;
}
