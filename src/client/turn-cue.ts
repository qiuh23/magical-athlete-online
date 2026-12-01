import type { RoomView } from '../shared/types.js';

export function currentTurnEventId(room: RoomView): number | null {
  const events = room.presentationEvents ?? room.logs ?? [];
  for (let index = events.length - 1; index >= 0; index--) {
    const event = events[index]!;
    if (event.type === 'reveal' || event.type === 'phase') break;
    if (event.type === 'turn' && event.source === room.currentRacerId) return event.id;
  }
  return null;
}

export function liveActionableTurn(room: RoomView | null, { busy, online }: {
  busy: boolean;
  online: boolean;
}): { kind: 'roll' | 'choice'; key: string } | null {
  if (!room || room.role === 'spectator' || !online || room.pause || busy || room.phase !== 'race') return null;
  if (room.pending?.playerId === room.selfId) {
    return { kind: 'choice', key: `${room.code}:${room.round}:choice:${room.pending.id}` };
  }
  const canRoll = !room.pending && !room.waitingFor && (!room.turnStage || room.turnStage === 'roll')
    && room.racers.some(racer => racer.id === room.currentRacerId && racer.playerId === room.selfId);
  if (!canRoll) return null;
  const turnEventId = currentTurnEventId(room);
  const key = `${room.code}:${room.round}:roll:${room.currentRacerId ?? ''}`;
  return { kind: 'roll', key: turnEventId === null ? key : `${key}:${turnEventId}` };
}

export function actionableTurnKey(room: RoomView | null, { playing, sameStage, busy, online }: {
  playing: boolean;
  sameStage: boolean;
  busy: boolean;
  online: boolean;
}) {
  return !sameStage || playing ? null : liveActionableTurn(room, { busy, online })?.key ?? null;
}

export function nextTurnCue(key: string | null, lastKey: string | null, initial: boolean) {
  if (!initial && key && lastKey?.startsWith(`${key}:`)) return { key: lastKey, play: false };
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
