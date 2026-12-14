import { useCallback, useEffect, useRef, useState } from 'react';
import { sceneAppearance } from './scene-appearance.js';
import { setting } from './views/RoomSubpanels.js';

export function useUiPreferences() {
  const [muted, setMutedPreference] = useState(() => setting('muted', true));
  const [reduceMotion, setReduceMotion] = useState(() => setting('reduced-motion', matchMedia('(prefers-reduced-motion: reduce)').matches));
  const [lowQuality, setLowQuality] = useState(() => setting('low-quality', false));
  const [animationSpeed, setAnimationSpeed] = useState(() => {
    try {
      const saved = Number(localStorage.getItem('magical-athlete:animation-speed'));
      return [1, 2, 4].includes(saved) ? saved : 1;
    } catch { return 1; }
  });
  const [appearanceMode, setAppearanceMode] = useState(() => {
    try { return sceneAppearance(localStorage.getItem('magical-athlete:scene-appearance')); }
    catch { return sceneAppearance(null); }
  });
  const [autoWatch, setAutoWatch] = useState(() => setting('auto-watch', true));
  useEffect(() => {
    document.documentElement.dataset.motion = reduceMotion ? 'reduce' : 'full';
    try {
      localStorage.setItem('magical-athlete:low-quality', String(lowQuality));
      localStorage.setItem('magical-athlete:animation-speed', String(animationSpeed));
      localStorage.setItem('magical-athlete:reduced-motion', String(reduceMotion));
      localStorage.setItem('magical-athlete:muted', String(muted));
      localStorage.setItem('magical-athlete:scene-appearance', appearanceMode);
      localStorage.setItem('magical-athlete:auto-watch', String(autoWatch));
    } catch { /* Optional local preferences. */ }
  }, [lowQuality, animationSpeed, reduceMotion, muted, appearanceMode, autoWatch]);

  const soundRef = useRef<AudioContext | null>(null);
  const setMuted = (value: boolean) => {
    if (!value) {
      // Unlock audio from the user's button or checkbox gesture.
      try {
        const ctx = soundRef.current ??= new AudioContext();
        void ctx.resume().catch(() => {});
      } catch { /* The visual turn cue also works without Web Audio. */ }
    }
    setMutedPreference(value);
  };
  const sound = useCallback(() => {
    if (muted) return;
    try {
      const ctx = soundRef.current ??= new AudioContext();
      void ctx.resume().catch(() => {});
      const oscillator = ctx.createOscillator(); const gain = ctx.createGain();
      oscillator.type = 'sine'; oscillator.frequency.setValueAtTime(480, ctx.currentTime); oscillator.frequency.exponentialRampToValueAtTime(700, ctx.currentTime + .08);
      gain.gain.setValueAtTime(.04, ctx.currentTime); gain.gain.exponentialRampToValueAtTime(.001, ctx.currentTime + .14);
      oscillator.connect(gain).connect(ctx.destination); oscillator.start(); oscillator.stop(ctx.currentTime + .15);
    } catch { /* Browser audio may be unavailable; play never depends on sound. */ }
  }, [muted]);

  const preferences = { lowQuality, setLowQuality, reduceMotion, setReduceMotion, muted, setMuted,
    animationSpeed, setAnimationSpeed, appearanceMode, setAppearanceMode, autoWatch, setAutoWatch };
  return { preferences, sound, soundRef };
}
