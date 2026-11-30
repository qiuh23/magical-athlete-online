import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Modal } from './Modal.js';
import type { GameAction, RoomView } from '../shared/types.js';

export function RoomContinuationNotice({room, busy, resultsVisible, act}: {room:RoomView; busy:boolean; resultsVisible:boolean; act:(action:GameAction)=>Promise<boolean>}) {
  const c = room.continuation;
  const actRef=useRef(act);actRef.current=act;
  const seen=c?.seen.includes(room.selfId);
  const [now,setNow] = useState(Date.now);
  const [detailsOpen, setDetailsOpen] = useState<boolean>();
  const resumeButton = useRef<HTMLButtonElement>(null);
  const spectator = room.role === 'spectator';
  useLayoutEffect(() => {
    if (detailsOpen === false) resumeButton.current?.focus({ preventScroll: true });
  }, [detailsOpen]);
  useEffect(()=>{if(c?.stage!=='voting')return;setNow(Date.now());const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[c?.id,c?.stage]);
  useEffect(()=>{
    if(c?.stage!=='results'||!resultsVisible||busy||room.role==='spectator'||seen)return;
    // Only acknowledge after the last animation queue is empty and the actual
    // ranking has stayed on screen long enough to read, including reconnects.
    let timer:ReturnType<typeof setTimeout>|undefined;
    const schedule=()=>{clearTimeout(timer);if(!document.hidden)timer=setTimeout(()=>void actRef.current({type:'results-seen',continuationId:c.id}),8_000);};
    schedule();document.addEventListener('visibilitychange',schedule);
    return()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',schedule);};
  },[c?.id,c?.stage,seen,resultsVisible,busy,room.selfId,room.role]);
  if(!c)return null;
  if (c.stage === 'voting') {
    const summary = `${Math.max(0, Math.ceil((c.deadline - now) / 1000))} 秒内确认 · 已同意 ${c.accepted.length}/${c.voters.length} 人`;
    if (!(detailsOpen ?? !spectator)) return <div className="continuation-vote-status">
      <button ref={resumeButton} type="button" className="button" aria-haspopup="dialog" onClick={() => setDetailsOpen(true)}>{spectator ? '查看投票' : '继续投票'}</button>
      <span role="timer">{summary}</span>
    </div>;
    return <Modal title="房主已离开，是否继续？" dismissible={false}><div className="end-room-confirm">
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
  }
  return <div className="continuation-notice" role="status">{c.stage==='playing'?'已全员同意续赛 · 本场结果显示后解散房间':resultsVisible?'本场结果已显示 · 阅读结束后自动解散房间':'正在播放最后的赛况 · 显示本场结果后解散房间'}</div>;
}
