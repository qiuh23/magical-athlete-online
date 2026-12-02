type QaEnvironment = { search?: string; webdriver?: boolean; flag?: boolean; storage?: string | null };

export function isQaTelemetryEnabled(env?: QaEnvironment): boolean {
  const query = new URLSearchParams(env ? env.search : typeof window === 'undefined' ? '' : window.location.search);
  if (query.getAll('qa').includes('1') || query.getAll('debug').includes('1')) return true;
  if (env) return env.flag === true || env.webdriver === true || env.storage === '1';
  if (typeof navigator !== 'undefined' && navigator.webdriver === true) return true;
  if (typeof window === 'undefined') return false;
  if ((window as Window & { __MAGICAL_ATHLETE_QA__?: boolean }).__MAGICAL_ATHLETE_QA__ === true) return true;
  try {
    return window.localStorage.getItem('magical-athlete:qa') === '1';
  } catch {
    return false;
  }
}
