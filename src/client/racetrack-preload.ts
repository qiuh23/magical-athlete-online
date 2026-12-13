import { racersPerPlayer } from '../shared/room-config.js';
import type { RoomView } from '../shared/types.js';
import type { TrackId } from '../shared/tracks.js';

/** Draft's room.track can still describe the previous race. The frozen plan,
 * not editable lobby configuration, is authoritative before selection. */
export function upcomingTrack(room: Pick<RoomView, 'phase' | 'round' | 'track' | 'matchPlan'> | null): TrackId | null {
  if (!room || !['draft', 'selection'].includes(room.phase)) return null;
  const planned = room.matchPlan?.races[room.round - 1]?.map;
  // Legacy selection views also leave room.track on the previous race.
  // Without a frozen plan, do not guess a historical ruleset's next map.
  if (!planned) return null;
  return room.phase === 'selection' ? room.track : planned;
}

/** Market offers (including the entire practice catalog) are not commitments.
 * Only the local player's private cards are normally visible in a room view.
 * Between rounds racers may still refer to the completed race. */
export function upcomingRacers(room: RoomView | null): string[] {
  if (!room || (room.phase !== 'draft' && room.phase !== 'selection')) return [];
  const completed = new Set(room.results.flatMap(result => result.placements.map(p => p.racerId)));
  const ids = new Set<string>();
  for (const racer of room.racers) {
    // Placements include only the podium. Even unplaced racers and extra
    // Re-Runner entries have a round in the engine's player:round[:extra]:slot ID.
    const round = /:(\d+):(?:extra:)?\d+$/.exec(racer.id)?.[1];
    if (round && Number(round) !== room.round) continue;
    if (!completed.has(racer.id)) ids.add(racer.characterId);
  }
  const slots = racersPerPlayer(room.players.length, room.config);
  for (const player of room.players) {
    const hand = player.hand ?? [];
    const selected = player.selection ?? [];
    // An early draft pick or the last remaining hand may fit the race.
    // Never speculate across a hand spanning multiple races.
    if (selected.length) {
      for (const id of selected) ids.add(id);
    } else if (hand.length <= slots) {
      for (const id of hand) ids.add(id);
    }
  }
  return [...ids].slice(0, 8);
}

export function canPreload(connection?: { saveData?: boolean; effectiveType?: string }) {
  return !connection?.saveData && !['slow-2g', '2g'].includes(connection?.effectiveType ?? '');
}

export type IdleScheduler = (work: () => void) => () => void;
/** One bounded cache request per idle slice. Cancellation stops queued work;
 * already-started shared loads are retained for the foreground race. */
export function schedulePreload<T>(items: readonly T[], run: (item: T) => void, idle: IdleScheduler): () => void {
  let stopped = false, cursor = 0, cancel = () => {};
  const next = () => {
    if (stopped || cursor >= items.length) return;
    cancel = idle(() => {
      if (stopped) return;
      try { run(items[cursor++]!); } catch { /* Optional preparation never blocks play. */ }
      next();
    });
  };
  next();
  return () => { stopped = true; cancel(); };
}

/** No deadline forcing heavy work onto a busy frame. Older browsers get a
 * delayed task; hidden tabs and active input defer preparation. */
export const browserIdle: IdleScheduler = work => {
  let cancelled = false, timer: ReturnType<typeof setTimeout>, handle: number | undefined;
  const host = window as Window & { requestIdleCallback?: (cb: (deadline: {timeRemaining(): number}) => void) => number; cancelIdleCallback?: (id: number) => void };
  const attempt = () => {
    if (cancelled) return;
    const input = navigator as Navigator & { scheduling?: { isInputPending?: () => boolean } };
    if (document.hidden || input.scheduling?.isInputPending?.()) { timer = setTimeout(attempt, 250); return; }
    if (host.requestIdleCallback) handle = host.requestIdleCallback(deadline => {
      if (cancelled) return;
      if (document.hidden || input.scheduling?.isInputPending?.() || deadline.timeRemaining() < 8) { timer = setTimeout(attempt, 250); return; }
      work();
    });
    else work();
  };
  timer = setTimeout(attempt, 250);
  return () => { cancelled = true; clearTimeout(timer); if (handle !== undefined) host.cancelIdleCallback?.(handle); };
};
