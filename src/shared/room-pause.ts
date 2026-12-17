import type { GameAction, Phase, Room } from './types.js';

export const canPausePhase = (phase: Phase): boolean => ['draft', 'selection', 'race', 'results', 'finished'].includes(phase);
export const actionAllowedWhilePaused = (action: GameAction): boolean => ['pause', 'resume', 'transfer', 'close', 'continue-vote', 'results-seen'].includes(action.type);

/** Convert a running protection clock back into an action deadline. A late
 * alarm must charge the time since grace expired, even across a restart. */
export function stopGrace(room: Room, now: number): void {
  const clock = room.disconnect;
  if (clock?.until === undefined) return;
  room.deadline = clock.frozenMs === null ? null : Math.min(now, clock.until) + clock.frozenMs;
  clock.remainingMs = Math.max(0, clock.until - now);
  delete clock.until;
  clock.frozenMs = null;
}
