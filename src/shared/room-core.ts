import { createGame, startGame, publicTrackState } from '../engine/index.js';
import { systemRoomAction, timeoutRoomAction, CURRENT_RULES_VERSION, LEGACY_RULES_VERSION, WURSTII_V1_RULES_VERSION, roomRules, rulesVersion, publicAbilityState } from '../engine/runtime.js';
import { MAX_SPECTATORS, PLAYER_COLORS, RULES_STATUS } from './constants.js';
import type { ActionEnvelope, GameAction, Player, Room, RoomView } from './types.js';
import type { RelayMember, RelayMetadata } from './relay.js';
import { personalRoom, roomExpiry, roomExpiryMessage, DISCONNECT_GRACE_MS, RECONNECT_MIN_MS, PAUSED_OWNER_AWAY_MS } from './room-lifecycle.js';
import { appendChat } from './chat.js';
import { legacyRoomConfig, legacyPoolForConfig, validateRoomConfig, validateRoomConfigForPlayers } from './room-config.js';
import { publicCopyCardIds } from './character-info.js';
import type { RandomSeed } from './random.js';
import { applyContinuationAction, continuationAction, continuationPaused, updateContinuation } from './room-continuation.js';
import { actionAllowedWhilePaused, canPausePhase, stopGrace } from './room-pause.js';
import { projectChoice } from './choice-preview.js';

export function isEligibleHostTransferTarget(player: { connected: boolean; isAI?: boolean }): boolean {
  return player.connected && !player.isAI;
}

export function eligibleHostTransferTargets<T extends { id: string; connected: boolean; isAI?: boolean }>({ players, hostId }: {
  players: readonly T[];
  hostId: string;
}): T[] {
  return players.filter(player => player.id !== hostId && isEligibleHostTransferTarget(player));
}

function upgradeLobbyRules(room:Room,config:import('./room-config.js').RoomConfig):void {
  if(room.game.phase==='lobby'&&rulesVersion(room.game)!==CURRENT_RULES_VERSION){
    const previous=room.game;room.game=createGame(previous.players,0,room.mode,legacyPoolForConfig(config));
    room.game.rngState=previous.rngState;room.game.randomStream=structuredClone(previous.randomStream);room.game.randomLog=structuredClone(previous.randomLog);
  }
}

/** Pure room policy shared by browser authority and future server adapters.
 * Time and entropy are explicit inputs. This module imports no Node APIs. */
export function validateMetadata(meta: RelayMetadata): void {
  if (!meta) throw Error('房间元数据无效。');
  if (meta.config !== undefined) validateRoomConfig(meta.config);
  if (meta.configFrozen !== undefined && typeof meta.configFrozen !== 'boolean') throw Error('房间配置锁定状态无效。');
  if (meta.characterPool !== undefined && !['original','second-wind','mixed','wurstii','all'].includes(meta.characterPool)) throw Error('角色牌池无效。');
  if (meta.mode !== undefined && !['multiplayer','practice','ai'].includes(meta.mode)) throw Error('比赛模式无效。');
  if (!/^[A-Z2-9]{6}$/.test(meta.code) || !Number.isSafeInteger(meta.createdAt) || meta.createdAt < 0) throw Error('房间元数据无效。');
  if (!Number.isInteger(meta.maxPlayers) || meta.maxPlayers < (meta.mode==='practice'?1:2) || meta.maxPlayers > 8) throw Error('房间人数范围无效。');
  if (!Number.isInteger(meta.timeoutSeconds) || (meta.timeoutSeconds !== 0 && (meta.timeoutSeconds < 30 || meta.timeoutSeconds > 600))) throw Error('房间超时配置无效。');
  if (!Array.isArray(meta.members) || !meta.members.length || meta.members.length > meta.maxPlayers) throw Error('房间成员数量无效。');
  if (new Set(meta.members.map(m => m.id)).size !== meta.members.length || new Set(meta.members.map(m => m.seat)).size !== meta.members.length) throw Error('房间成员身份或座位重复。');
  for (const m of meta.members) {
    if (typeof m.id !== 'string' || !m.id.length || m.id.length > 100 || typeof m.name !== 'string' || !m.name.trim() || m.name.length > 20 || /[\p{Cc}\p{Cf}]/u.test(m.name)) throw Error('房间成员信息无效。');
    if (!Number.isInteger(m.seat) || m.seat < 0 || m.seat >= meta.maxPlayers || typeof m.connected !== 'boolean') throw Error('房间成员座位无效。');
    if (m.renameUsed !== undefined && typeof m.renameUsed !== 'boolean') throw Error('改名次数信息无效。');
  }
  if (meta.spectators !== undefined) {
    if (!Array.isArray(meta.spectators) || meta.spectators.length > MAX_SPECTATORS) throw Error('观战人数无效。');
    const ids = new Set(meta.members.map(m => m.id));
    for (const spectator of meta.spectators) {
      if (!spectator || typeof spectator.id !== 'string' || !spectator.id.length || spectator.id.length > 100 || ids.has(spectator.id) || typeof spectator.name !== 'string' || !spectator.name.trim() || spectator.name.length > 20 || /[\p{Cc}\p{Cf}]/u.test(spectator.name) || typeof spectator.connected !== 'boolean') throw Error('观战身份无效。');
      ids.add(spectator.id);
    }
  }
  if(meta.members.some(m=>m.isAI!==undefined&&typeof m.isAI!=='boolean')||meta.members.find(m=>m.id===meta.authorityId)?.isAI||meta.members.find(m=>m.id===meta.adminHostId)?.isAI)throw Error('AI不能成为房主或计算设备。');
  if(meta.mode==='practice'&&(meta.maxPlayers!==1||meta.members.length!==1||meta.members[0]?.isAI))throw Error('练习模式只允许自己参加。');
  if (!meta.members.some(m => m.id === meta.authorityId) || !meta.members.some(m => m.id === meta.adminHostId)) throw Error('主持设备或房主管理身份无效。');
  if(meta.ownerId!==undefined&&!meta.members.some(member=>member.id===meta.ownerId&&!member.isAI))throw Error('生命周期房主身份无效。');
}
export function memberPlayer(member: RelayMember): Player {
  return { ...member, connected:!!member.isAI||member.connected, color: PLAYER_COLORS[member.seat]!, ready: false, score: 0, hand: [], used: [], selection: [] };
}
export function createBrowserRoom(meta: RelayMetadata, seed: RandomSeed, now: number): Room {
  validateMetadata(meta);
  if (meta.phase !== 'lobby') throw Error('主持设备没有这局的本地存档，无法恢复已开始的比赛。请创建新房间。');
  // Admission checks apply to new games, not reconnecting frozen-rule saves.
  if(meta.config)validateRoomConfigForPlayers(meta.config,meta.maxPlayers,meta.mode==='practice');
  const room:Room = { mode:meta.mode??'multiplayer', code: meta.code, hostId: meta.adminHostId, ownerId:meta.ownerId??meta.authorityId,hostLeftAt:meta.hostLeftAt,createdAt: meta.createdAt, updatedAt: now, version: 1, maxPlayers: meta.maxPlayers, timeoutSeconds: meta.timeoutSeconds, deadline: null,
    spectators: structuredClone(meta.spectators ?? []), game: createGame([...meta.members].sort((a,b) => a.seat-b.seat).map(memberPlayer), seed,meta.mode,meta.characterPool) };
  room.game.config = meta.config ? validateRoomConfig(meta.config) : legacyRoomConfig(meta.characterPool,meta.mode==='practice');
  room.configFrozen = !!meta.configFrozen;
  if(meta.mode==='practice'||meta.mode==='ai'){room.game.players.forEach(p=>p.ready=true);startGame(room.game);room.configFrozen=true;setRoomDeadline(room,now);}
  return room;
}
/** Reconcile relay-owned roster and confirmed ownership. A local transfer's
 * receipt is replayed separately until the relay confirms its new owner. */
export function reconcileRoster(original: Room, meta: RelayMetadata, now: number): { room: Room; changed: boolean } {
  validateMetadata(meta);
  if (original.code !== meta.code || original.createdAt !== meta.createdAt || original.maxPlayers !== meta.maxPlayers || original.timeoutSeconds !== meta.timeoutSeconds || (original.mode??'multiplayer')!==(meta.mode??'multiplayer')) throw Error('房间配置与本地存档不一致，无法覆盖。');
  const room = structuredClone(original);
  // Keep the committed tombstone available to replay a lost close receipt, but
  // never let a reconnect or administrative transfer reopen the room.
  if (room.closedAt !== undefined) return { room, changed: false };
  let changed = false;
  if (room.game.rulesVersion === undefined) { room.game.rulesVersion = LEGACY_RULES_VERSION; changed = true; }
  const ownerId=meta.ownerId??meta.authorityId;
  if(room.ownerId!==ownerId){room.ownerId=ownerId;changed=true;}
  if(room.hostId!==meta.adminHostId){room.hostId=meta.adminHostId;changed=true;}
  if(room.hostLeftAt!==meta.hostLeftAt){room.hostLeftAt=meta.hostLeftAt;changed=true;}
  // Only an explicit lobby leave removes a relay identity. Disconnections keep
  // members in metadata, preserving their seat and preparation preference.
  if (room.game.phase === 'lobby') {
    const retained = room.game.players.filter(p => meta.members.some(m => m.id === p.id));
    if (retained.length !== room.game.players.length) { room.game.players = retained; changed = true; }
  }
  if (JSON.stringify(room.spectators ?? []) !== JSON.stringify(meta.spectators ?? [])) { room.spectators = structuredClone(meta.spectators ?? []); changed = true; }
  for (const member of [...meta.members].sort((a,b) => a.seat-b.seat)) {
    const p = room.game.players.find(p => p.id === member.id);
    if (!p) {
      if (room.game.phase !== 'lobby') throw Error('比赛已经开始，新访客不能加入锁定的参赛席位。');
      if (room.game.players.some(p => p.seat === member.seat)) throw Error('新成员的座位已被占用。');
      room.game.players.push(memberPlayer(member)); changed = true;
    } else {
      if (p.seat !== member.seat || !!p.isAI!==!!member.isAI) throw Error('已加入成员的固定身份信息发生变化。');
      if(member.nicknameId!==undefined){p.nicknameId=member.nicknameId;p.nicknameBadge=member.nicknameBadge;}
      if (p.name !== member.name) { p.name = member.name; changed = true; }
      if (!!p.renameUsed !== !!member.renameUsed) { p.renameUsed = !!member.renameUsed; changed = true; }
      if (p.connected !== (member.isAI||member.connected)) { p.connected = !!member.isAI||member.connected; changed = true; }
    }
  }
  // A transiently absent connection never removes its identity or resets a hand.
  for (const p of room.game.players) if (!meta.members.some(m => m.id === p.id) && !p.isAI && p.connected) { p.connected = false; changed = true; }
  if (changed && room.game.phase === 'lobby') room.game.players.sort((a,b) => a.seat-b.seat);
  if (updateOwnerPresence(room,room.hostLeftAt===undefined,now)) changed = true;
  if (syncDisconnect(room,now)) changed = true;
  if (changed) { room.version++; room.updatedAt = now; }
  return { room, changed };
}
/** Presence changes never rewind gameplay. A pause keeps its first offline deadline. */
export function updateOwnerPresence(room:Room,connected:boolean,now:number):boolean {
  if(room.closedAt!==undefined)return false;
  let changed=false;
  if(connected){
    if(room.hostLeftAt!==undefined){delete room.hostLeftAt;changed=true;}
    if(room.continuation){
      const previous=room.continuation;delete room.continuation;
      if(previous.stage!=='playing'){
        if(!room.pause&&previous.stage==='voting'&&previous.remainingMs!==undefined)room.deadline=previous.remainingMs===null?null:now+previous.remainingMs;
        else setRoomDeadline(room,now);
      }
      changed=true;
    }
  }else{
    if(room.hostLeftAt===undefined){room.hostLeftAt=now;changed=true;}
    if(!personalRoom(room)&&room.pause&&room.pause.offlineExpiresAt===undefined){room.pause.offlineExpiresAt=room.hostLeftAt+PAUSED_OWNER_AWAY_MS;changed=true;}
  }
  return changed;
}
function requiredHuman(room: Room) {
  const game = room.game;
  if (room.closedAt !== undefined || room.continuation || !['draft','selection','race'].includes(game.phase)
    || systemRoomAction(game)) return;
  const next = timeoutRoomAction(game);
  return next && game.players.find(player => player.id === next.playerId && !player.isAI);
}

/** Synchronize on a presence edge, at step entry and when grace expires.
 * Store the unused budget between connections, never the private choice. */
export function syncDisconnect(room: Room, now: number): boolean {
  if (room.continuation || room.closedAt !== undefined) return false;
  const actor = requiredHuman(room);
  if (!actor) return false;
  let changed = false;
  let clock = room.disconnect;
  // Rooms saved before contest rolls had deadlines need an initial window.
  if (!room.pause && !clock && room.deadline === null && room.timeoutSeconds > 0
    && ['duel-roll','em-cletus-roll'].includes(room.game.pending?.kind ?? '')) {
    room.deadline = now + room.timeoutSeconds * 1000;
    changed = true;
  }
  if (!clock && !actor.connected && !room.pause) {
    clock = room.disconnect = {playerId:actor.id, offline:true, remainingMs:DISCONNECT_GRACE_MS, frozenMs:null, floorUsed:false};
    changed = true;
  }
  if (!clock) return changed;
  if (clock.until !== undefined && (now >= clock.until || actor.connected)) {
    stopGrace(room, now);
    changed = true;
  }
  if (actor.connected && clock.offline) {
    clock.offline = false;
    if (!clock.floorUsed && room.timeoutSeconds > 0) {
      const remaining = room.pause ? room.pause.remainingMs : room.deadline === null ? null : room.deadline - now;
      if (remaining !== null && remaining < RECONNECT_MIN_MS) {
        if (room.pause) room.pause.remainingMs = RECONNECT_MIN_MS;
        else room.deadline = now + RECONNECT_MIN_MS;
        clock.floorUsed = true;
      }
    }
    return true;
  }
  if (!actor.connected && !room.pause && !clock.offline) { clock.offline = true; changed = true; }
  if (clock.offline && !room.pause && clock.until === undefined && clock.remainingMs > 0) {
    clock.until = now + clock.remainingMs;
    clock.frozenMs = room.deadline === null ? null : Math.max(0, room.deadline - now);
    room.deadline = null;
    changed = true;
  }
  return changed;
}

function disconnectedDefault(room: Room) {
  const clock = room.disconnect;
  if (room.timeoutSeconds !== 0 || room.pause || !clock?.offline || clock.remainingMs > 0) return;
  const actor = requiredHuman(room);
  if (actor && !actor.connected && actor.id === clock.playerId) return timeoutRoomAction(room.game);
}

// Only a completed game step grants another grace period. Roster changes,
// administration and other players' simultaneous selections keep this ledger.
export function setRoomDeadline(room: Room, now: number): void {
  if (room.pause || continuationPaused(room)) { room.deadline = null; return; }
  delete room.disconnect;
  room.deadline = room.closedAt === undefined && room.timeoutSeconds > 0 && timeoutRoomAction(room.game) ? now + room.timeoutSeconds*1000 : null;
  syncDisconnect(room,now);
}
export interface ReductionOptions { now: number; rematchSeed: RandomSeed; automatic?: boolean }
export function reduceRoomAction(original: Room, playerId: string, action: GameAction, options: ReductionOptions): Room {
  if (options.now >= roomExpiry(original)) throw Error(roomExpiryMessage(original));
  if (original.closedAt !== undefined) throw Error('房间已解散，请创建或加入其他房间。');
  const room = structuredClone(original); const p = room.game.players.find(p => p.id === playerId);
  room.game.rulesVersion ??= LEGACY_RULES_VERSION;
  if (!p) throw Error('你不在这个房间的参赛席位中。');
  if (room.pause && !actionAllowedWhilePaused(action)) throw Error('房主已暂停比赛，请等待恢复后再操作。');
  if (continuationPaused(room) && !continuationAction(action) && action.type!=='close') throw Error('请先完成房主离开确认或查看本场结果。');
  if (room.continuation && ['configure','transfer','next','rematch'].includes(action.type)) throw Error('本房间将在本场结果显示后解散，不能进入下一场或再来一局。');
  syncDisconnect(room, options.now);
  if (options.automatic) {
    if (room.deadline === null || options.now < room.deadline) throw Error('操作尚未超时。');
    room.game.logs.push({ id: (room.game.logs.at(-1)?.id ?? 0)+1, type:'timeout', text:`${p.name}操作超时，按公开房规执行合法默认选择。` });
  }
  switch (action.type) {
    case 'resolveDisconnected': {
      if (playerId !== room.hostId || !p.connected || p.isAI) throw Error('只有在线房主能代为执行默认动作。');
      const next = disconnectedDefault(room);
      if (!next) throw Error('当前没有可代为执行的掉线操作。');
      const actor = room.game.players.find(player => player.id === next.playerId)!;
      room.game.logs.push({id:(room.game.logs.at(-1)?.id ?? 0)+1, type:'disconnect', text:`房主为离线的${actor.name}执行了默认动作。`});
      roomRules(room.game).applyGameAction(room.game, next.playerId, next.action);
      break;
    }
    case 'pause':
      if (room.hostId !== playerId) throw Error('只有房主能暂停比赛。');
      if (!canPausePhase(room.game.phase)) throw Error('只能在选卡或对局阶段暂停比赛。');
      if (room.pause) throw Error('比赛已经暂停。');
      stopGrace(room, options.now);
      room.pause = { at: options.now, playerId, remainingMs: room.deadline === null ? null : Math.max(0, room.deadline - options.now) };
      room.deadline = null;
      break;
    case 'resume':
      if (room.hostId !== playerId) throw Error('只有房主能恢复比赛。');
      if (!room.pause) throw Error('比赛当前没有暂停。');
      room.deadline = room.pause.remainingMs === null ? null : options.now + room.pause.remainingMs;
      delete room.pause;
      syncDisconnect(room, options.now);
      break;
    case 'continue-vote': case 'results-seen':
      applyContinuationAction(room,playerId,action,options.now); break;
    case 'configure':
      if (room.hostId !== playerId) throw Error('只有房主能修改角色包与玩法。');
      if (room.game.phase !== 'lobby' && room.game.phase !== 'finished') throw Error('本局已经开始，角色包与玩法已冻结。');
      { const config = validateRoomConfigForPlayers(action.config,room.maxPlayers,room.mode==='practice');
      // Only an explicit pre-draft edit upgrades an older executable rule set.
      // Preserve its secret entropy rather than resetting it to a public seed.
      upgradeLobbyRules(room,config);
      room.game.config = config;
      room.game.characterPool = legacyPoolForConfig(room.game.config);
      room.configFrozen = false;
      room.game.players.forEach(player => player.ready = !!player.isAI);
      break; }
    case 'close':
      if (room.hostId !== playerId) throw Error('只有房主能结束房间。');
      room.closedAt = options.now;room.closeReason='dismissed'; break;
    case 'ready':
      if (room.game.phase !== 'lobby') throw Error('只能在大厅准备。');
      p.ready = action.ready; break;
    case 'kick': {
      if(room.hostId!==playerId)throw Error('只有房主能踢出玩家。');
      if(room.game.phase!=='lobby')throw Error('只能在大厅、选秀开始前踢出玩家。');
      if(action.playerId===playerId)throw Error('房主不能踢出自己。');
      const target=room.game.players.find(player=>player.id===action.playerId);
      if(!target)throw Error('该玩家已不在房间席位中。');
      room.game.players=room.game.players.filter(player=>player.id!==target.id);
      room.chat=appendChat(room.chat,{senderId:playerId,senderName:'系统',text:`${target.name} 已被房主踢出房间。`,sentAt:options.now,kind:'system'});
      break;
    }
    case 'start':
      if (room.hostId !== playerId) throw Error('只有房主能开始比赛。');
      if (room.game.phase !== 'lobby' || room.game.players.length < (room.mode==='practice'?1:2) || !room.game.players.every(p => p.ready && p.connected)) throw Error('需要至少2名玩家，且全员在线并准备。');
      if(action.threePlayerMode!==undefined){
        if(room.game.players.length!==3)throw Error('三人玩法仅在实际入座3人时选择，请重新开局。');
        const config=validateRoomConfigForPlayers({... (room.game.config??legacyRoomConfig(room.game.characterPool)),threePlayerMode:action.threePlayerMode},3);
        // An explicit start-time choice is a pre-draft configuration edit too.
        upgradeLobbyRules(room,config);room.game.config=config;
      }
      if(room.game.config&&rulesVersion(room.game)===CURRENT_RULES_VERSION)validateRoomConfigForPlayers(room.game.config,room.game.players.length,room.mode==='practice');
      roomRules(room.game).startGame(room.game); room.configFrozen = true; break;
    case 'transfer':
      if (room.hostId !== playerId) throw Error('只有房主能移交管理权。');
      if (!room.game.players.some(p => p.id === action.playerId && isEligibleHostTransferTarget(p))) throw Error('请选择在线玩家。');
      room.hostId = action.playerId;room.ownerId=action.playerId;delete room.hostLeftAt;break;
    case 'rematch':
      if (room.hostId !== playerId || room.game.phase !== 'finished') throw Error('终局后由房主再来一局。');
      { const config = structuredClone(room.game.config ?? legacyRoomConfig(room.game.characterPool,room.mode==='practice'));
      room.game = createGame(room.game.players.map(p => ({ ...p, renameUsed:false, renameRequestId:undefined, ready:!!p.isAI, score:0, hand:[], used:[], selection:[] })), options.rematchSeed,room.mode,room.game.characterPool);
      room.game.config = config;room.configFrozen=false;
      break; }
    default: roomRules(room.game).applyGameAction(room.game, playerId, action);
  }
  updateContinuation(room,options.now);
  room.version++; room.updatedAt = options.now;
  const sameSelection = action.type === 'select' && room.game.phase === 'selection'
    && timeoutRoomAction(original.game)?.playerId === timeoutRoomAction(room.game)?.playerId;
  if (!sameSelection && !['pause','resume','transfer'].includes(action.type)) setRoomDeadline(room, options.now);
  return room;
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('操作格式不正确。');
  return value as Record<string, unknown>;
}
function keys(value: Record<string, unknown>, allowed: string[]): void {
  if (Object.keys(value).some(key => !allowed.includes(key))) throw Error('操作包含无法识别的字段。');
}
function string(value: unknown, max = 100): string {
  if (typeof value !== 'string' || !value.length || value.length > max) throw Error('操作参数格式不正确。'); return value;
}
/** Canonical field order makes retransmission intent comparison independent of
 * a client's JSON property insertion order. Unexpected fields are rejected. */
export function validateActionEnvelope(value: unknown): ActionEnvelope {
  const e = object(value); keys(e, ['actionId','expectedVersion','action']);
  const actionId = string(e.actionId); if (!/^[a-zA-Z0-9_-]{1,100}$/.test(actionId)) throw Error('操作编号格式不正确。');
  if (!Number.isSafeInteger(e.expectedVersion) || Number(e.expectedVersion) < 0) throw Error('状态版本格式不正确。');
  const a = object(e.action); let action: GameAction;
  switch (a.type) {
    case 'continue-vote': keys(a,['type','continuationId','continue']); if(typeof a.continue!=='boolean')throw Error('继续比赛选项无效。'); action={type:'continue-vote',continuationId:string(a.continuationId),continue:a.continue}; break;
    case 'results-seen': keys(a,['type','continuationId']); action={type:'results-seen',continuationId:string(a.continuationId)}; break;
    case 'configure': keys(a,['type','config']); action={type:'configure',config:validateRoomConfig(a.config)}; break;
    case 'ready': keys(a,['type','ready']); if (typeof a.ready !== 'boolean') throw Error('准备状态无效。'); action={type:'ready',ready:a.ready}; break;
    case 'start':
      keys(a,['type','threePlayerMode']);
      if(a.threePlayerMode!==undefined&&a.threePlayerMode!=='single'&&a.threePlayerMode!=='double')throw Error('三人玩法无效。');
      action={type:'start',...(a.threePlayerMode!==undefined?{threePlayerMode:a.threePlayerMode}:{})};break;
    case 'resolveDisconnected': case 'pause': case 'resume': case 'roll': case 'next': case 'rematch': case 'close': keys(a,['type']); action={type:a.type}; break;
    case 'draft': keys(a,['type','characterId']); action={type:'draft',characterId:string(a.characterId,50)}; break;
    case 'practice-team':
      keys(a,['type','characterIds']);if(!Array.isArray(a.characterIds)||![4,6,8].includes(a.characterIds.length))throw Error('请选择本局所需的4、6或8张练习角色牌。');
      action={type:'practice-team',characterIds:a.characterIds.map(id=>string(id,50))};break;
    case 'select':
      keys(a,['type','characterIds']); if (!Array.isArray(a.characterIds) || a.characterIds.length < 1 || a.characterIds.length > 2) throw Error('请选择本场所需角色。');
      action={type:'select',characterIds:a.characterIds.map(id => string(id,50))}; break;
    case 'choose': keys(a,['type','choiceId','optionId']); action={type:'choose',choiceId:string(a.choiceId),optionId:string(a.optionId)}; break;
    case 'kick': case 'transfer': keys(a,['type','playerId']); action={type:a.type,playerId:string(a.playerId)}; break;
    default: throw Error('无法识别这个操作。');
  }
  return { actionId, expectedVersion:Number(e.expectedVersion), action };
}
export interface ProjectionOptions { authorityId: string; authorityOnline: boolean }
function publicRacerFlags(flags: Room['game']['racers'][number]['flags']) {
  return Object.fromEntries(Object.entries(structuredClone(flags)).filter(([key]) => key !== 'cheatahSecret' && key !== 'acquiredPowerSources' && !key.toLowerCase().startsWith('secret')));
}
export function projectRoom(room: Room, playerId: string, options: ProjectionOptions): RoomView {
  const spectator = room.spectators?.some(p => p.id === playerId) ?? false;
  if (!room.game.players.some(p => p.id === playerId) && !spectator) throw Error('你不在这个房间的参赛席位中。');
  const g=room.game, pending=g.pending;
  const clock=room.disconnect;
  const intervention=room.hostId===playerId && !spectator && disconnectedDefault(room);
  const expiry=roomExpiry(room);
  // The original frozen engine only knows its 36 base cards, even in practice
  // or when a later client previously wrote a broader legacy pool hint.
  const version=rulesVersion(g);
  const config=version===LEGACY_RULES_VERSION?legacyRoomConfig('original'):version===WURSTII_V1_RULES_VERSION?legacyRoomConfig(room.mode==='practice'?'all':g.characterPool):g.config??legacyRoomConfig(g.characterPool,room.mode==='practice');
  return { trackState:publicTrackState(g),continuation:room.continuation?structuredClone(room.continuation):undefined,matchPlan:g.matchPlan?structuredClone(g.matchPlan):undefined,config:structuredClone(config),configFrozen:g.phase==='finished'?false:room.configFrozen??g.phase!=='lobby',characterPool:g.characterPool??'original',rulesVersion:rulesVersion(g),chat:structuredClone(room.chat?.messages??[]),chatLatestId:room.chat?.latestId??0,renameRemaining:spectator?0:g.players.find(p=>p.id===playerId)?.renameUsed?0:1,role:spectator?'spectator':'player',spectators:structuredClone(room.spectators??[]),createdAt:room.createdAt,expiresAt:room.hostLeftAt===undefined?undefined:expiry,ownerId:room.ownerId??room.hostId,hostLeftAt:room.hostLeftAt,closeReason:room.closeReason,mode:room.mode??'multiplayer',turnStage:g.phase==='race'?(pending?'choice':g.flags.needsBegin?'starting':g.flags.awaitRoll?'roll':'resolving'):undefined, code:room.code, version:room.version, hostId:room.hostId, selfId:playerId, maxPlayers:room.maxPlayers, timeoutSeconds:room.timeoutSeconds, deadline:room.deadline,
    disconnectProtection:clock?.offline && clock.remainingMs>0 && !room.continuation
      ? {playerId:clock.playerId,until:clock.until,remainingMs:clock.remainingMs,frozenMs:room.pause?.remainingMs ?? clock.frozenMs} : undefined,
    disconnectIntervention:intervention ? {playerId:intervention.playerId} : undefined,
    pause:room.pause ? {...room.pause} : undefined, phase:g.phase, round:g.round, track:g.track, hosting:'browser', authorityId:options.authorityId, authorityOnline:room.closedAt === undefined && options.authorityOnline, ...(room.closedAt === undefined ? {} : {closedAt:room.closedAt}),
    players:g.players.map(({hand,selection,renameRequestId,...p}) => ({ ...p, handCount:hand.length, selected:selection.length>0, ...(p.id===playerId ? {hand:[...hand],selection:[...selection]} : {}) })),
    draft:g.draft ? structuredClone(g.draft) : undefined, racers:g.racers.map(r=>({...structuredClone(r),flags:{...publicRacerFlags(r.flags),...publicCopyCardIds(r,g.logs),publicAbilities:publicAbilityState(g,r)}})), baseTurnOrder:g.baseTurnOrder?[...g.baseTurnOrder]:undefined, currentRacerId:g.currentRacerId,
    pending:pending?.playerId===playerId ? projectChoice(g,pending) : undefined,
    waitingFor:pending?.playerId,waitingPrompt:pending?{playerId:pending.playerId,racerId:pending.racerId,kind:pending.kind}:undefined, logs:structuredClone(g.logs.slice(-120)), results:structuredClone(g.results), lastRoll:g.lastRoll ? {...g.lastRoll} : undefined, rulesStatus:typeof (g.flags.ruleHold as {message?:unknown}|undefined)?.message==='string'?String((g.flags.ruleHold as {message:string}).message):RULES_STATUS };
}
