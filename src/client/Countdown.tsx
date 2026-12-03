import { useEffect, useState } from 'react';

export function Countdown({ deadline, compact = false }: { deadline: number | null; compact?: boolean }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  if (!deadline) return null;
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  if (compact) return <span className={`countdown-compact${seconds <= 15 ? ' urgent' : ''}`} aria-label={`剩余${seconds}秒`}>{seconds}s</span>;
  return <span className={`countdown ${seconds <= 15 ? 'urgent' : ''}`} aria-label={`剩余${seconds}秒`}>{seconds}<small>秒</small></span>;
}
