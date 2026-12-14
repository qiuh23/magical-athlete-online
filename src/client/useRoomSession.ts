import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GameAction, Identity, RoomView } from '../shared/types.js';
import type { RoomConfig } from '../shared/room-config.js';
import type { SaveAndRematchResult } from './views/ResultsView.js';
import { IS_CN_SITE } from './site-edition.js';
import { formatRoomCode, parseRoomCode } from './backends.js';
import { createUnreadLogTracker } from './notice-queue.js';
import {
  connectRoom, forgetClosedRoom, forgetIdentity, leaveRoom, readClosedRoom, readRouteIdentity,
  rememberOwnedRoom, saveIdentity, sendAction, type ConnectionState, type RoomConnection,
} from './network.js';
import { actionAllowedWhilePaused } from '../shared/room-pause.js';
import type { CommunityState } from './community.js';
import { prepareSceneEntry, sceneEntryPath } from './scene-entry.js';

function currentCode() { return /^\/room\/([a-z0-9-]+)/i.exec(location.pathname)?.[1]?.toUpperCase() ?? ''; }
function routeClosedStatus(code: string) {
  const identity = readRouteIdentity(code);
  // A bare legacy code without credentials can refer to either server.
  if (!parseRoomCode(code)?.backendId && !identity) return null;
  return readClosedRoom(code,identity?.backendId);
}

export function useRoomSession(sound: () => void) {
  const [code, setCode] = useState(currentCode);
  const [identity, setIdentity] = useState<Identity | null>(() => readRouteIdentity(currentCode()));
  const [room, setRoom] = useState<RoomView | null>(null);
  useEffect(() => { window.scrollTo(0, 0); }, [room?.code]);
  const [connection, setConnection] = useState<ConnectionState>(()=>routeClosedStatus(currentCode())??'connecting');
  const [connectionError, setConnectionError] = useState('');
  const [error, setError] = useState('');
  const [unreadLogs, setUnreadLogs] = useState(0);
  const unreadLogTracker = useMemo(createUnreadLogTracker, [identity]);
  const logOpen = useRef(false);
  // Silence the actionable turn contained in the first authoritative snapshot.
  const [turnBaseline, setTurnBaseline] = useState<RoomView | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const socket = useRef<RoomConnection | null>(null);
  const [community, setCommunity] = useState<CommunityState>({messages: [], latestId: 0, connected: false});
  const snapshotWaiterRef = useRef<{ minVersion: number; resolve: (view: RoomView | null) => void } | null>(null);
  const latestSnapshot = useRef<RoomView | null>(null);
  useEffect(() => {
    const pop = () => {
      prepareSceneEntry();
      const next = currentCode();
      setCode(next);
      setIdentity(readRouteIdentity(next));
      setRoom(null);
      setError('');
      setConnectionError('');
      setConnection(routeClosedStatus(next) ?? 'connecting');
    };
    addEventListener('popstate', pop);
    return () => removeEventListener('popstate', pop);
  }, []);

  useEffect(() => {
    setTurnBaseline(null);
    if (!identity) return;
    saveIdentity(identity);
    setConnection('connecting'); setConnectionError('');
    let firstSnapshot = true;
    let needsSeed = true;
    let lastStatus: ConnectionState = 'connecting';
    const client = connectRoom(identity, next => {
      const accepted = latestSnapshot.current;
      if (accepted && ((next.contentRevision ?? 0) < (accepted.contentRevision ?? 0)
        || (accepted.version > next.version && (next.contentRevision ?? 0) <= (accepted.contentRevision ?? 0)))) return;
      const seed = needsSeed || next.authorityOnline === false;
      const trackLogs = next.phase === 'race' || next.phase === 'results' || next.phase === 'finished';
      const resetLogs = seed || !trackLogs || next.round !== accepted?.round
        || (next.phase === 'race' && accepted?.phase !== 'race')
        || (next.logs.at(-1)?.id ?? 0) < (accepted.logs.at(-1)?.id ?? 0);
      if (resetLogs || logOpen.current) setUnreadLogs(unreadLogTracker.sync(next.logs));
      else setUnreadLogs(unreadLogTracker.update(next.logs));
      latestSnapshot.current = next;
      rememberOwnedRoom(next, identity, firstSnapshot);
      firstSnapshot = false;
      if (seed && next.authorityOnline !== false) {
        needsSeed = false;
        setTurnBaseline(next);
      }
      setRoom(next);
      if (snapshotWaiterRef.current && next.version >= snapshotWaiterRef.current.minVersion) {
        const resolve = snapshotWaiterRef.current.resolve;
        snapshotWaiterRef.current = null;
        resolve(next);
      }
    }, (state, message) => {
      if (state !== 'online' && lastStatus === 'online') {
        needsSeed = true;
        setTurnBaseline(null);
      }
      lastStatus = state;
      if (state === 'closed' || state === 'expired') forgetClosedRoom(identity.roomCode, state, identity.backendId);
      if (state === 'kicked') forgetIdentity(identity.roomCode, identity);
      setConnection(state); setConnectionError(message ?? '');
    });
    socket.current = client;
    const unsubscribeCommunity = IS_CN_SITE ? undefined : client.subscribeCommunity?.(setCommunity);
    const sync = () => { if (document.visibilityState === 'visible' && client.connected) client.emit('sync'); };
    document.addEventListener('visibilitychange', sync); addEventListener('focus', sync); addEventListener('online', sync); addEventListener('pageshow', sync);
    return () => {
      unsubscribeCommunity?.();
      latestSnapshot.current = null;
      snapshotWaiterRef.current?.resolve(null);
      snapshotWaiterRef.current = null;
      client.disconnect();
      socket.current = null;
      setCommunity({messages: [], latestId: 0, connected: false});
      document.removeEventListener('visibilitychange', sync); removeEventListener('focus', sync); removeEventListener('online', sync); removeEventListener('pageshow', sync);
    };
  }, [identity, unreadLogTracker]);
  const act = useCallback(async (action: GameAction) => {
    const client = socket.current;
    if (!room || room.role === 'spectator' || room.closedAt || !client || !(client.connected || (action.type === 'close' && client.canClose)) || busyRef.current) return false;
    if (room.pause && !actionAllowedWhilePaused(action)) return false;
    if (room.continuation?.stage === 'voting' && action.type !== 'continue-vote' && action.type !== 'close') return false;
    busyRef.current = true; setBusy(true); setError('');
    try {
      const reply = await sendAction(client, room, action);
      if (client !== socket.current) return false;
      if (!reply.ok) {
        setError(reply.error ?? '此时无法进行这个操作。');
        client.emit('sync');
      } else sound();
      return reply.ok;
    } catch (cause) {
      if (client === socket.current) setError(cause instanceof Error ? cause.message : '操作未确认，请重新同步。');
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [room, sound]);

  const saveAndRematch = useCallback(async (config: RoomConfig): Promise<SaveAndRematchResult> => {
    const client = socket.current;
    if (!room || room.role === 'spectator' || room.closedAt || !client?.connected || busyRef.current
      || room.pause || room.continuation?.stage === 'voting') {
      return { ok: false, stage: 'configure', error: '当前无法保存设置，请确认连接和房间状态。' };
    }
    let stage: 'configure' | 'sync' | 'rematch' = 'configure';
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      const saved = await sendAction(client, room, { type: 'configure', config });
      if (!saved.ok) {
        client.emit('sync');
        return { ok: false, stage, error: saved.error ?? '保存新设置失败，请检查配置。' };
      }
      stage = 'sync';
      // A snapshot may have arrived before the configure acknowledgement.
      const latest = latestSnapshot.current;
      let nextRoom = saved.version !== undefined ? { ...room, version: saved.version }
        : latest && latest.version > room.version ? latest : null;
      if (!nextRoom && socket.current === client) {
        nextRoom = await new Promise<RoomView | null>(resolve => {
          const timer = setTimeout(() => { snapshotWaiterRef.current = null; resolve(null); }, 3000);
          snapshotWaiterRef.current = { minVersion: room.version + 1, resolve: view => { clearTimeout(timer); resolve(view); } };
          client.emit('sync');
        });
      }
      if (!nextRoom || socket.current !== client || !client.connected) {
        return { ok: false, stage, error: '未能同步最新房间版本，请稍后重试。' };
      }
      stage = 'rematch';
      const restarted = await sendAction(client, nextRoom, { type: 'rematch' });
      if (!restarted.ok) {
        client.emit('sync');
        return { ok: false, stage, error: restarted.error ?? '重新开局失败，请重试。' };
      }
      sound();
      return { ok: true };
    } catch (cause) {
      return { ok: false, stage, error: cause instanceof Error ? cause.message : '操作未确认，请重新同步。' };
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [room, sound]);

  const navigate = (next: Identity | null, view: RoomView | null) => {
    const route = next ? formatRoomCode(view?.code ?? next.roomCode, next.backendId ?? 'cloudflare') : '';
    const path = next ? `/room/${route}${next.role === 'spectator' ? '?spectate=1' : ''}` : '/';
    history.pushState({}, '', sceneEntryPath(path, location.search));
    setCode(route);
    setRoom(view);
    setIdentity(next);
    setError('');
    setConnectionError('');
    setConnection('connecting');
  };
  const enter = (next: { identity: Identity; room: RoomView }) => navigate(next.identity, next.room);
  const resume = (saved: Identity) => { saveIdentity(saved); navigate(saved, null); };
  const home = () => navigate(null, null);
  const leave = async () => {
    if (!identity || busyRef.current) return;
    const client = socket.current;
    busyRef.current = true; setBusy(true); setError('');
    try {
      // An owner exit leaves this tab only. Other owner tabs still have
      // valid connections, so the service starts its timer after the last one.
      if (room && room.mode !== 'practice' && room.mode !== 'ai' && (room.ownerId ?? room.hostId) !== room.selfId) await leaveRoom(identity);
      if (socket.current !== client) return;
      client?.disconnect();
      home();
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : '暂时无法退出，请重试。'); }
    finally { busyRef.current = false; setBusy(false); }
  };
  const retryEntry = () => {
    if (identity) forgetIdentity(code, identity);
    setIdentity(null);
    setRoom(null);
    setConnectionError('');
    setConnection('connecting');
  };
  const reconnect = () => { socket.current?.connect(); socket.current?.emit('sync'); };
  const canCloseRoom = !!(socket.current?.connected || socket.current?.canClose);

  const markLogsRead = useCallback((open: boolean) => {
    logOpen.current = open;
    if (open) setUnreadLogs(unreadLogTracker.markRead());
  }, [unreadLogTracker]);
  return { code, identity, room, turnBaseline, connection, connectionError, busy, error, setError,
    unreadLogs, markLogsRead, community, socket, act, saveAndRematch, leave, home, resume, enter, retryEntry, reconnect, canCloseRoom };
}
