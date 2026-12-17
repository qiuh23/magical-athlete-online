export const CREATE_LIMIT = 20;
export const CREATE_WINDOW_MS = 60_000;
export const CREATE_RATE_ERROR = '请求过于频繁，请稍后重试。';

/** Sliding window. Rejected attempts never extend the lockout. */
export function admitCreation(previous: readonly number[] = [], now = Date.now()): number[] | undefined {
  const recent = previous.filter(at => at > now - CREATE_WINDOW_MS);
  if (recent.length >= CREATE_LIMIT) return;
  return [...recent, now];
}
