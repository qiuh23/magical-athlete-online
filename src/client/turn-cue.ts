import type { RoomView } from '../shared/types.js';

export function actionableTurnKey(room: RoomView | null, { playing, sameStage, busy, online }: {
  playing: boolean;
  sameStage: boolean;
  busy: boolean;
  online: boolean;
}) {
  if (!room || room.role === 'spectator' || !online || room.pause || busy || !sameStage || playing || room.phase !== 'race') return null;
  const canRoll = !room.pending && !room.waitingFor && (!room.turnStage || room.turnStage === 'roll')
    && room.racers.some(racer => racer.id === room.currentRacerId && racer.playerId === room.selfId);
  if (canRoll) return `${room.code}:${room.round}:roll:${room.currentRacerId ?? ''}`;
  if (room.pending?.playerId === room.selfId) return `${room.code}:${room.round}:choice:${room.pending.id}`;
  return null;
}

export function nextTurnCue(key: string | null, lastKey: string | null, initial: boolean) {
  return { key: initial ? key : key ?? lastKey, play: !initial && !!key && key !== lastKey };
}

export function playTurnCueSound(ctxRef: { current: AudioContext | null }, muted: boolean) {
  if (muted) return;
  try {
    const ctx = ctxRef.current ??= new AudioContext();
    void ctx.resume().catch(() => {});
    const start = ctx.currentTime;
    for (const [offset, frequency] of [[0, 660], [.07, 990]] as const) {
      const time = start + offset;
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(.001, time);
      gain.gain.exponentialRampToValueAtTime(.04, time + .008);
      gain.gain.exponentialRampToValueAtTime(.001, time + .085);
      oscillator.connect(gain).connect(ctx.destination);
      oscillator.start(time);
      oscillator.stop(time + .09);
    }
  } catch { /* Audio availability must not affect play. */ }
}
