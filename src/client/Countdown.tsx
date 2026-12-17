import { useEffect, useState } from 'react';
import type { GameAction } from '../shared/types.js';
import type { DisconnectStatus } from './ui/ui-viewmodel.js';

export function Countdown({ deadline, compact = false, inline = false }: { deadline: number | null; compact?: boolean; inline?: boolean }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  if (!deadline) return null;
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  if (inline) return <span>{seconds} 秒</span>;
  if (compact) return <span className={`countdown-compact${seconds <= 15 ? ' urgent' : ''}`} aria-label={`剩余${seconds}秒`}>{seconds}s</span>;
  return <span className={`countdown ${seconds <= 15 ? 'urgent' : ''}`} aria-label={`剩余${seconds}秒`}>{seconds}<small>秒</small></span>;
}

export function FrozenTime({ ms }: { ms?: number | null }) {
  return ms == null ? null : <span>操作剩余 {Math.ceil(ms / 1000)} 秒</span>;
}

export function DisconnectNotice({ status, act, busy }: {
  status?: DisconnectStatus; act: (action: GameAction) => void; busy: boolean;
}) {
  if (!status) return null;
  const { seat, protection, intervention } = status;
  if (!protection && !intervention) return null;
  return <aside className="disconnect-notice" aria-label="掉线提示">
    <span role="status">{seat} 号离线 · {protection
      ? <>掉线保护 <Countdown inline deadline={protection.until ?? null} /></>
      : '保护已结束'}</span>
    <FrozenTime ms={protection?.frozenMs} />
    {intervention && <>
      <button type="button" disabled={busy} onClick={() => act({ type: 'resolveDisconnected' })}>代为执行默认动作</button>
      <button type="button" disabled={busy} onClick={() => act({ type: 'pause' })}>暂停等待</button>
    </>}
  </aside>;
}
