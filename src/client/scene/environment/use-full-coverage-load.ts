import { useCallback, useMemo, useRef, useState } from 'react';
import type { TrackId } from '../../../shared/tracks.js';
import { fullCoveragePlacements, type DisplayVariant } from './full-coverage.js';
import type { SceneAssetState } from './scene-readiness.js';

export function useFullCoverageLoad(track: TrackId | null, resetKey: number) {
  const variants = useMemo(() => new Set(track ? fullCoveragePlacements(track).map(p => p.variant) : []), [track, resetKey]);
  const current = useRef(variants);
  current.current = variants;
  const [status, setStatus] = useState(() => ({ variants, states: new Map<DisplayVariant, SceneAssetState>() }));
  const states = status.variants === variants ? status.states : undefined;
  const report = useCallback((variant: DisplayVariant, state: SceneAssetState) => {
    if (current.current !== variants || !variants.has(variant)) return;
    setStatus(previous => {
      const previousStates = previous.variants === variants ? previous.states : undefined;
      if (previousStates?.get(variant) === state) return previous;
      return { variants, states: new Map(previousStates).set(variant, state) };
    });
  }, [variants]);
  const failed = [...variants].filter(variant => states?.get(variant) === 'failed');
  const load: SceneAssetState = failed.length ? 'failed'
    : [...variants].every(variant => states?.get(variant) === 'ready') ? 'ready' : 'loading';
  return { load, report, retryVariants: states?.size ? failed : variants };
}
