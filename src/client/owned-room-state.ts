import type { Identity } from '../shared/types.js';
import { formatRoomCode } from './backends.js';
import type { OwnedRoom } from './network.js';
import { SITE_BACKEND_ID } from './site-edition.js';

export type OwnedRoomVerification = 'checking' | 'verified' | 'unverified';

export interface OwnedRoomEntry {
  key: string;
  identity: Identity;
  room?: OwnedRoom;
  status: OwnedRoomVerification;
  error?: string;
  lastVisitedAt: number;
  createdAt: number;
}

export type OwnedRoomProbeResult =
  | { key: string; outcome: 'verified'; room: OwnedRoom }
  | { key: string; outcome: 'removed' }
  | { key: string; outcome: 'failed'; error: string };

function byRecency(a: OwnedRoomEntry, b: OwnedRoomEntry) {
  return b.lastVisitedAt - a.lastVisitedAt || b.createdAt - a.createdAt;
}

export function seedOwnedRoomEntries(candidates: { identity: Identity; saved?: OwnedRoom }[], previous: readonly OwnedRoomEntry[]): OwnedRoomEntry[] {
  return candidates.map(({ identity, saved }): OwnedRoomEntry => {
    const key = formatRoomCode(identity.roomCode, identity.backendId ?? SITE_BACKEND_ID);
    const existing = previous.find(entry => entry.key === key && entry.identity.playerId === identity.playerId && entry.identity.token === identity.token);
    return {
      key, identity,
      room: existing?.status === 'verified' ? existing.room : saved ?? existing?.room,
      status: existing?.status ?? 'checking',
      error: existing?.error,
      lastVisitedAt: Math.max(existing?.lastVisitedAt ?? 0, saved?.lastVisitedAt ?? 0),
      createdAt: existing?.status === 'verified' ? existing.createdAt : saved?.createdAt ?? existing?.createdAt ?? 0,
    };
  }).sort(byRecency);
}

export function applyOwnedRoomProbeResults(entries: readonly OwnedRoomEntry[], results: OwnedRoomProbeResult[]): OwnedRoomEntry[] {
  const byKey = new Map(results.map(result => [result.key, result]));
  return entries.flatMap((entry): OwnedRoomEntry[] => {
    const result = byKey.get(entry.key);
    if (!result) return [entry];
    if (result.outcome === 'removed') return [];
    if (result.outcome === 'failed') return [{ ...entry, status: 'unverified', error: result.error }];
    const { room } = result;
    return [{ ...entry, room, status: 'verified', error: undefined, lastVisitedAt: room.lastVisitedAt, createdAt: room.createdAt }];
  }).sort(byRecency);
}

export function hasUnverifiedOwnedRooms(entries: readonly OwnedRoomEntry[]): boolean {
  return entries.some(entry => entry.status === 'unverified');
}
