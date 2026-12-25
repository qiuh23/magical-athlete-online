import { useEffect } from 'react';
import { TRACKS } from '../shared/tracks.js';
import type { RoomView } from '../shared/types.js';
import { browserIdle, canPreload, schedulePreload, upcomingRacers, upcomingTrack } from './racetrack-preload.js';

export function useRacetrackPreload(room: RoomView | null, lowQuality: boolean) {
  const track = upcomingTrack(room), code = room?.code;
  // Stable across unrelated snapshots so they cannot starve the idle queue.
  const racers = upcomingRacers(room).join(',');
  const search = typeof window === 'undefined' ? '' : window.location.search;
  useEffect(() => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    const query = new URLSearchParams(search);
    const mechanisms = !!track && query.get('mechanisms') === '1' && query.get('environment') === '1'
      && Object.keys(TRACKS[track].specials).length > 0;
    if ((!racers && !track) || !canPreload(connection)) return;
    let cancelled = false, cancelRequests = () => {};
    const cancelImport = browserIdle(() => {
      void import('./scene/preload-racetrack-assets.js').then(module => {
        if (cancelled || !canPreload(connection)) return;
        const racerUrls = new Set(module.racerPreloadUrls(racers ? racers.split(',') : [], lowQuality));
        const groups = [
          ...racerUrls,
          ...(track ? module.racetrackAssetGroups(track, lowQuality, search) : []),
          ...module.carnivalPreloadUrls(mechanisms),
        ];
        cancelRequests = schedulePreload(groups, group => {
          if (!canPreload(connection)) return;
          if (typeof group === 'string' && racerUrls.has(group)) module.preloadRacer(group);
          else module.preloadRacetrackGroup(group);
        }, browserIdle);
      }).catch(() => { /* Foreground scene retains its normal load/retry path. */ });
    });
    return () => { cancelled = true; cancelImport(); cancelRequests(); };
  }, [track, racers, code, lowQuality, search]);
}
