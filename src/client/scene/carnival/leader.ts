import { progress } from '../../../shared/race-track.js';
import type { TrackId } from '../../../shared/tracks.js';
import type { Racer } from '../../../shared/types.js';
import type { PresentationBeat } from '../../presentation.js';

/** Use the rules' distance diagram. A two-node path only measures one step. */
export function findRaceLeaderIds(racers: readonly Racer[], track: TrackId, reversed = false): string[] {
  const field = racers.filter(r => !r.eliminated);
  const finished = field.filter(r => r.finished);
  if (finished.length) {
    const best = Math.min(...finished.map(r => r.rank ?? Infinity));
    return finished.filter(r => (r.rank ?? Infinity) === best).slice(0, 2).map(r => r.id);
  }
  const race = { track, flags: { twistReversed: reversed } };
  const best = Math.max(0, ...field.map(r => progress(race, r)));
  return best > 0 ? field.filter(r => progress(race, r) === best).slice(0, 2).map(r => r.id) : [];
}

export function detectOvertakeBeat(beat: PresentationBeat | undefined, racers: readonly Racer[], track: TrackId, reversed = false): boolean {
  if (!beat || !['move', 'warp', 'swap'].includes(beat.kind)) return false;
  const race = { track, flags: { twistReversed: reversed } };
  // Compare both ends of simultaneous moves. Catching up to a tie isn't a pass.
  const field = racers.filter(r => !r.eliminated && !r.finished).map(r => {
    const motion = beat.motions.find(m => m.racerId === r.id);
    return { from: progress(race, motion?.from ?? r), to: progress(race, motion?.to ?? r) };
  });
  return field.some(a => a.to > a.from && field.some(b => a.from < b.from && a.to > b.to));
}
