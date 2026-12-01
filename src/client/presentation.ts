import type { ChoiceDiceHint, GameEvent, Racer, RoomView } from '../shared/types.js';
import { CHARACTERS } from '../shared/characters.js';
import { abilityRevealForEvent, type AbilityRevealData } from './ability-reveal.js';
import { trackMovementDistance } from './scene/math.js';
import { liveActionableTurn } from './turn-cue.js';

/** Presentation consumes confirmed event IDs. It never sends a rule action. */
export type PresentationKind = 'intro' | 'dice' | 'duel-dice' | 'move' | 'warp' | 'swap' | 'skill' | 'trip' | 'recover' | 'score' | 'finish' | 'eliminate';
export interface PresentationMotion {
  racerId: string;
  from: number;
  to: number;
  /** Ordinary motion visits every actual track index, including backward steps. */
  path: number[];
}
export interface PresentationBeat {
  key: string;
  /** All movement and reactions from one authoritative turn share a camera chain. */
  chainId?: string;
  kind: PresentationKind;
  events: GameEvent[];
  source?: string;
  actor?: GameEvent['actor'];
  targets: string[];
  motions: PresentationMotion[];
  face?: number;
  /** Paired independent duel dice, in the same order as targets. */
  faces?: number[];
  cause?: string;
  durationMs: number;
  /** Uncompressed visual timing; arriving snapshots never compound pacing changes. */
  naturalDurationMs?: number;
  catchUpAccelerated?: boolean;
  abilityReveal?: AbilityRevealData;
}
interface ConfirmedDie { source?: string; face: number; eventId: number }
interface ConfirmedBatch { source?: string; faces: number[]; eventId: number; cause?: string }
export interface PlaybackState {
  roomCode: string;
  version: number;
  round: number;
  /** Highest accepted ID, including queued events, so repeated snapshots are safe. */
  eventCursor: number;
  racers: Racer[];
  queue: PresentationBeat[];
  confirmed: RoomView;
  lastDie?: ConfirmedDie;
  /** Main movement can confirm an already public batch across snapshots. */
  lastBatch?: ConfirmedBatch;
  /** Later rounds wait behind every confirmed beat from the current board. */
  deferredRooms?: RoomView[];
}
export interface PresentationOptions { speed?: number; reducedMotion?: boolean }

const cloneRacers = (racers: Racer[]) => racers.map(racer => ({ ...racer, flags: { ...racer.flags } }));
const highestEvent = (events: GameEvent[]) => events.reduce((id, event) => Math.max(id, event.id), 0);
const roster = (racers: Racer[]) => racers.map(racer => `${racer.id}:${racer.characterId}`).sort().join('|');
const eventsOf = (room: RoomView) => room.presentationEvents ?? room.logs;
const mainBatch = (event:GameEvent) => event.faces && event.faces.length > 1 && (
  event.type === 'multi-dice' && ['mr-dice-guy','leaf-philanthropist'].includes(event.cause ?? '') ||
  event.type === 'ability-dice' && event.cause === 'extra-mile-broken-clock'
) ? {source:event.source,faces:[...event.faces],eventId:event.id,cause:event.cause} : undefined;

/** Joining or restoring a room establishes a baseline; old rolls are not replayed. */
export function createPlayback(room: RoomView): PlaybackState {
  let lastDie: ConfirmedDie | undefined;
  let lastBatch: ConfirmedBatch | undefined;
  for (const event of eventsOf(room)) {
    if (event.type === 'die') {
      const face = confirmedFace(event, room);
      if (face !== undefined) lastDie = { source: event.source, face, eventId: event.id };
    }
    if (mainBatch(event)) lastBatch = mainBatch(event);
    if (['roll', 'turn', 'reveal', 'phase'].includes(event.type)) { lastDie = undefined; lastBatch = undefined; }
  }
  return { roomCode: room.code, version: room.version, round: room.round, eventCursor: highestEvent(eventsOf(room)), racers: cloneRacers(room.racers), queue: [], confirmed: room, lastDie, lastBatch };
}

export function trackPath(from: number, to: number): number[] {
  if (!Number.isFinite(from) || !Number.isFinite(to)) return [];
  const start = Math.max(0, Math.trunc(from));
  const end = Math.max(0, Math.trunc(to));
  if (start === end) return [start];
  const direction = Math.sign(end - start);
  return Array.from({ length: Math.abs(end - start) + 1 }, (_, index) => start + index * direction);
}

/** Older persisted rooms have no structured face field; their log suffix is exact. */
export function confirmedFace(event: GameEvent, room?: RoomView): number | undefined {
  const structured = (event as GameEvent & { face?: number }).face;
  if (structured !== undefined && Number.isInteger(structured) && structured >= 1 && structured <= 6) return structured;
  if (event.faces?.length === 1 && Number.isInteger(event.faces[0]) && event.faces[0]! >= 1 && event.faces[0]! <= 6) return event.faces[0];
  const value = /(?:最终骰面为|掷出)\s*([1-6])\s*[。！!]?\s*$/.exec(event.text)?.[1];
  if (value) return Number(value);
  // Use lastRoll only for the newest confirmed die, never for an older reroll.
  const newest = room && eventsOf(room).filter(log => log.type === 'die' || log.type === 'roll').at(-1);
  const lastRoll = room?.lastRoll;
  if (lastRoll && newest?.id === event.id && lastRoll.racerId === event.source) return lastRoll.face;
  return undefined;
}

function eventMotion(event: GameEvent, kind: PresentationKind): PresentationMotion[] {
  return (event.targets ?? []).flatMap((racerId, index) => {
    const from = event.before?.[index]; const to = event.after?.[index];
    if (from === undefined || to === undefined || !Number.isFinite(from) || !Number.isFinite(to)) return [];
    return [{ racerId, from, to, path: kind === 'move' ? event.paths?.[index] ?? trackPath(from, to) : [from, to] }];
  });
}

/** Only authoritative fixed-tile effects receive the mechanism staging window. */
export function isMechanismBeat(beat: Pick<PresentationBeat, 'events'>): boolean {
  return beat.events.some(event => event.type === 'trip' && event.source === 'track'
    || event.type === 'move' && event.cause === 'track-arrow'
    || event.type === 'warp' && event.cause === 'track-whirl'
    || event.type === 'score' && (event.cause === 'track-star' || /[（(]赛道星格[）)]/.test(event.text)));
}

function beatForEvent(event: GameEvent, room: RoomView): PresentationBeat | undefined {
  let kind: PresentationKind;
  const abilityReveal = abilityRevealForEvent(event, room);
  // A public trigger already showed this exact physical die. Preserve the
  // final skill explanation without animating a second apparent throw.
  if (['die', 'ability-dice'].includes(event.type) && event.rollId !== undefined && event.rollId < event.id) kind = 'skill';
  else if (['die', 'die-trigger', 'roll', 'ability-dice', 'multi-dice'].includes(event.type)) kind = 'dice';
  else if (event.type === 'duel-dice') kind = 'duel-dice';
  else if (event.type === 'move') kind = 'move';
  else if (event.type === 'warp') kind = event.cause === 'flip-flop' ? 'swap' : 'warp';
  else if (event.type === 'place') kind = 'warp';
  else if (['trip', 'recover', 'score', 'finish', 'eliminate'].includes(event.type)) kind = event.type as PresentationKind;
  else if (abilityReveal || ['twist', 'twist-monster', 'event-marker', 'power', 'copy', 'prediction', 'duel', 'cancel', 'reroll', 'skip', 'transform', 'mount', 'control', 'secret-reveal', 'die-modified', 'cancel-race', 'cycle-draw', 'loop'].includes(event.type)) kind = 'skill';
  else return undefined;
  const faces = event.faces?.length && event.faces.every(value => Number.isInteger(value) && value >= 1 && value <= 6) ? [...event.faces] : undefined;
  const face = kind === 'dice' ? confirmedFace(event, room) : undefined;
  const batch = kind === 'dice' && !!faces && faces.length > 1;
  if (kind === 'dice' && face === undefined && !batch) return undefined;
  const motions = eventMotion(event, kind);
  const longest = motions.reduce((steps, motion) => Math.max(steps, Math.max(0,motion.path.length-1)), 0);
  const durationMs = isMechanismBeat({events:[event]}) ? Math.max(1600, kind === 'move' ? Math.min(2200, 280 + Math.max(1, longest) * 240) : 0) : kind === 'dice' ? batch ? 3600 : 2500 : kind === 'duel-dice' ? 3000 : kind === 'skill' ? 1800 : kind === 'move' ? Math.min(2200, Math.max(800, 280 + Math.max(1, longest) * 240)) : kind === 'swap' || kind === 'warp' || kind === 'finish' ? 1100 : 850;
  const boundary = eventsOf(room).findLast(log => log.id <= event.id && (log.type === 'turn' || log.type === 'reveal'));
  // Compatibility for saved public events that predate explicit stage actors.
  const npc=event.cause==='thirds-npc'?room.trackState?.event?.npc:undefined;
  const actor=event.actor??(npc?{name:CHARACTERS.find(card=>card.id===npc.id)?.nameZh??npc.id,characterId:npc.id}:!event.source&&(event.type==='twist-monster'||event.cause==='twist-alchemy-lab')?{name:'游荡巨口',characterId:'mouth'}:undefined);
  const source=actor?undefined:event.source;
  return { key: `${room.code}:${room.round}:${event.id}`, chainId: `${room.code}:${room.round}:chain:${boundary?.id ?? 0}`, kind, events: [event], source, actor, targets: event.targets ?? (source ? [source] : []), motions, face, faces, cause: event.cause, durationMs, naturalDurationMs: durationMs, ...(abilityReveal ? {abilityReveal} : {}) };
}

/** A stage die never borrows the current turn's racer portrait. */
export function presentationActor(beat:PresentationBeat|undefined,racers:Racer[]) {
  if(beat?.actor)return {...beat.actor,racerId:undefined};
  const racer=racers.find(racer=>racer.id===beat?.source);
  return racer?{name:CHARACTERS.find(card=>card.id===racer.characterId)?.nameZh??racer.characterId,characterId:racer.characterId,racerId:racer.id}:{name:'赛场效果',characterId:undefined,racerId:undefined};
}

/** Keep public pieces at the pre-effect cell until their queued movement ends. */
export function presentedTrackState(room:RoomView,queue:PresentationBeat[]):RoomView['trackState'] {
  if(!room.trackState||!queue.length)return room.trackState;
  const state=structuredClone(room.trackState);
  for(const beat of queue.toReversed())for(const event of beat.events.toReversed()){
    if(event.before?.[0]===undefined)continue;
    const piece=event.type==='twist-monster'?state.twist?.monster:event.type==='event-marker'?state.event?.npc:undefined;
    if(piece){piece.position=event.before[0];piece.finished=false;}
  }
  return state;
}

function eventPointsDelta(event: GameEvent, room: RoomView): number | undefined {
  if (event.type === 'score') {
    if (typeof event.scoreDelta === 'number' && Number.isFinite(event.scoreDelta)) return event.scoreDelta;
    const match = /([+-]\d+)\s*分/.exec(event.text);
    return match ? Number(match[1]) : undefined;
  }
  if (event.type === 'finish') {
    const match = /[，,]\s*\+(\d+)\s*分/.exec(event.text);
    if (match) return Number(match[1]);
    if (event.source) {
      const placed = room.results.at(-1)?.placements.find(place => place.racerId === event.source);
      if (placed) return placed.points;
    }
  }
  return undefined;
}

/** Rewind queued score and finish beats so player totals track the playback
 * cursor and never spoil star tiles or finish bonuses while pawns still move. */
export function presentedPlayers(
  room: RoomView,
  queue: PresentationBeat[],
  displayedRacers?: readonly Racer[],
): RoomView['players'] {
  if (!queue.length) return room.players;
  const players = room.players.map(player => ({ ...player }));
  const byId = new Map(players.map(player => [player.id, player]));
  const racerOwner = new Map<string, string>();
  if (displayedRacers?.length) {
    for (const racer of displayedRacers) racerOwner.set(racer.id, racer.playerId);
  } else {
    // Reconstruct exact ownership at the playback cursor by replaying chronological
    // ownership changes from the round's initial owners up to the first queued beat.
    for (const racer of room.racers) racerOwner.set(racer.id, racer.identityPlayerId ?? racer.playerId);
    const firstQueuedId = queue[0]?.events[0]?.id ?? Infinity;
    const allEvents = eventsOf(room);
    const revealIndex = allEvents.findLastIndex(event => event.type === 'reveal' && event.id < firstQueuedId);
    const priorEvents = revealIndex >= 0 ? allEvents.slice(revealIndex) : allEvents;
    for (const event of priorEvents) {
      if (event.id >= firstQueuedId) break;
      for (const change of event.changes ?? []) {
        if (change.playerId !== undefined) racerOwner.set(change.racerId, change.playerId);
      }
    }
  }
  for (const beat of queue) {
    for (const event of beat.events) {
      for (const change of event.changes ?? []) {
        if (change.playerId !== undefined) racerOwner.set(change.racerId, change.playerId);
      }
      const delta = eventPointsDelta(event, room);
      if (delta !== undefined && delta !== 0) {
        let playerId = event.source ? racerOwner.get(event.source) : undefined;
        if (!playerId) {
          const matched = players.find(player => event.text.startsWith(`${player.name} `) || event.text.startsWith(`${player.name}的`));
          playerId = matched?.id;
        }
        const player = playerId ? byId.get(playerId) : undefined;
        if (player) player.score -= delta;
      }
    }
  }
  return players;
}

/** Queue pressure may gently shorten unstarted beats, never erase their readable
 * screen time. A long causal chain takes longer rather than flashing its steps. */
const MINIMUM_READABLE_MS:Record<PresentationKind,number>={intro:1000,dice:2500,'duel-dice':3000,move:700,warp:800,swap:800,skill:1500,trip:650,recover:650,score:650,finish:900,eliminate:650};
const isDiceBeat = (beat: PresentationBeat) => beat.kind === 'dice' || beat.kind === 'duel-dice';
const catchUpMinimum = (minimum: number) => Math.round(minimum * 0.55);

function involvesRacer(beat: PresentationBeat, ids: ReadonlySet<string>) {
  return (beat.source !== undefined && ids.has(beat.source)) || beat.targets.some(id => ids.has(id))
    || beat.motions.some(motion => ids.has(motion.racerId))
    || beat.events.some(event => event.changes?.some(change => ids.has(change.racerId)));
}

function matchesDiceHint(beat: PresentationBeat, hint: ChoiceDiceHint | undefined) {
  if (!hint || !isDiceBeat(beat)) return false;
  if (hint.racerId && hint.racerId === beat.source) return true;
  if (hint.faces.length === 1 && hint.faces[0] === beat.face) return true;
  const faces = beat.faces;
  return !!faces && faces.length === hint.faces.length && faces.every((face, index) => face === hint.faces[index]);
}

function paceQueuedBeats(queue: PresentationBeat[], activeKey: string | undefined, confirmed: RoomView) {
  if (!queue.length) return queue;
  // A network stall or local pause does not change who owns the next action.
  const ownTurn = liveActionableTurn({ ...confirmed, pause: undefined }, { busy: false, online: true });
  const relevantRacerIds = new Set(confirmed.racers.filter(racer => racer.playerId === confirmed.selfId).map(racer => racer.id));
  if (confirmed.currentRacerId) relevantRacerIds.add(confirmed.currentRacerId);
  const pending = confirmed.pending;
  if (pending) {
    if (pending.racerId) relevantRacerIds.add(pending.racerId);
    for (const id of pending.relatedRacerIds ?? []) relevantRacerIds.add(id);
    for (const option of pending.options) {
      for (const id of [option.racerId, option.id]) {
        if (id && confirmed.racers.some(racer => racer.id === id)) relevantRacerIds.add(id);
      }
    }
  }
  const lastDice = ownTurn ? queue.findLastIndex(isDiceBeat) : -1;
  const unstarted=queue.filter(beat=>beat.key!==activeKey);
  const naturalTail=unstarted.reduce((sum,beat)=>sum+(beat.naturalDurationMs??beat.durationMs),0);
  // This is a bounded change of tempo, not a fixed budget for an arbitrarily
  // large sequence. Every movement/reaction keeps its place and visible time.
  const pace=naturalTail>24_000?.7:naturalTail>12_000?.85:1;
  return queue.map((beat, index)=>{
    if(beat.key===activeKey)return beat;
    const naturalDurationMs=beat.naturalDurationMs??beat.durationMs;
    const decisionBeat = index === lastDice || involvesRacer(beat, relevantRacerIds) || matchesDiceHint(beat, pending?.diceHint);
    const catchUpAccelerated = !!ownTurn && beat.kind !== 'intro' && !beat.abilityReveal
      && !decisionBeat;
    const readable = MINIMUM_READABLE_MS[beat.kind];
    const minimum = Math.min(naturalDurationMs, catchUpAccelerated ? catchUpMinimum(readable) : readable);
    const durationMs = Math.max(minimum, Math.round(naturalDurationMs * (catchUpAccelerated ? 0.5 : pace)));
    if (durationMs === beat.durationMs && naturalDurationMs === beat.naturalDurationMs && catchUpAccelerated === beat.catchUpAccelerated) return beat;
    return { ...beat, naturalDurationMs, durationMs, catchUpAccelerated };
  });
}

function mergeSimultaneous(previous: PresentationBeat | undefined, next: PresentationBeat, activeKey?: string): PresentationBeat | undefined {
  const group = next.events[0]?.group;
  if (!previous || !group || previous.events.at(-1)?.group !== group || previous.kind !== next.kind || !['move', 'warp', 'swap'].includes(next.kind)) return undefined;
  return { ...previous, events: [...previous.events, ...next.events], targets: [...new Set([...previous.targets, ...next.targets])], motions: [...previous.motions, ...next.motions], durationMs: previous.key===activeKey?previous.durationMs:Math.max(previous.naturalDurationMs??previous.durationMs,next.naturalDurationMs??next.durationMs), naturalDurationMs: Math.max(previous.naturalDurationMs??previous.durationMs,next.naturalDurationMs??next.durationMs) };
}

function applyBeatToRacers(racers: Racer[], beat: PresentationBeat, confirmed: RoomView): Racer[] {
  const positions = new Map(beat.motions.map(motion => [motion.racerId, motion.to]));
  const targets = new Set(beat.targets);
  return racers.map(racer => {
    const next = { ...racer, flags: { ...racer.flags } };
    if (positions.has(racer.id)) next.position = positions.get(racer.id)!;
    if (beat.kind === 'trip' && targets.has(racer.id)) next.tripped = true;
    if (beat.kind === 'recover' && targets.has(racer.id)) next.tripped = false;
    if (beat.kind === 'eliminate' && targets.has(racer.id)) next.eliminated = true;
    for (const event of beat.events) for (const change of event.changes ?? []) {
      if (change.racerId !== racer.id) continue;
      if (change.playerId !== undefined) next.playerId = change.playerId;
      if (change.form !== undefined) next.flags.form = change.form;
      if (change.mount === null) delete next.flags.hogOwnerId;
      else if (change.mount !== undefined) next.flags.hogOwnerId = change.mount;
    }
    const prediction = beat.events.find(event => event.type === 'prediction' && event.source === racer.id);
    if (prediction?.targets?.[0]) next.flags.prediction = prediction.targets[0];
    if (beat.kind === 'finish' && racer.id === beat.source) {
      const result = confirmed.results.flatMap(value => value.placements).find(value => value.racerId === racer.id);
      const finalRacer = confirmed.racers.find(value => value.id === racer.id);
      next.finished = true;
      next.rank = result?.rank ?? finalRacer?.rank;
      next.position = finalRacer?.position ?? 30;
    }
    return next;
  });
}

function deferRoom(state: PlaybackState, room: RoomView): PlaybackState {
  const deferredRooms = [...(state.deferredRooms ?? [])];
  const last = deferredRooms.at(-1);
  // Later snapshots of the same board contain its full confirmed event window.
  // Keep every board generation, rather than retaining a copy per AI action.
  if (last && last.round === room.round && roster(last.racers) === roster(room.racers)) deferredRooms[deferredRooms.length - 1] = room;
  else deferredRooms.push(room);
  return { ...state, deferredRooms };
}

function resumeDeferred(state: PlaybackState): PlaybackState {
  while (!state.queue.length && state.deferredRooms?.length) {
    const [room, ...remaining] = state.deferredRooms;
    state = receiveRoom({ ...state, deferredRooms: undefined }, room!);
    if (remaining.length) state = { ...state, deferredRooms: [...(state.deferredRooms ?? []), ...remaining] };
  }
  return state;
}

/**
 * Enqueue only new, ordered, server-confirmed events. A reconnect, new roster,
 * rematch/reset, or missing event window restores the authoritative board.
 */
export function receiveRoom(state: PlaybackState, room: RoomView, options: { reconnect?: boolean } = {}): PlaybackState {
  if(room.code===state.roomCode&&(room.contentRevision??0)<(state.confirmed.contentRevision??0))return state;
  if (room.code !== state.roomCode || options.reconnect || (room.contentRevision??0)>(state.confirmed.contentRevision??0)) return createPlayback(room);
  if (room.version < state.version) return state;
  if (state.deferredRooms?.length) {
    const last = state.deferredRooms.at(-1)!;
    if (room.version < last.version || (room.version === last.version && highestEvent(eventsOf(room)) <= highestEvent(eventsOf(last)))) return state;
    return deferRoom({ ...state, queue: paceQueuedBeats(state.queue, state.queue[0]?.key, room) }, room);
  }
  const latestId = highestEvent(eventsOf(room));
  if (latestId < state.eventCursor) return createPlayback(room);
  if (room.version === state.version && latestId <= state.eventCursor) return state;
  const fresh = [...new Map(eventsOf(room).filter(event => event.id > state.eventCursor).map(event => [event.id, event])).values()].sort((a, b) => a.id - b.id);
  if (fresh.some((event, index) => event.id !== state.eventCursor + index + 1)) return createPlayback(room);
  const changedRoster = room.round !== state.round || roster(room.racers) !== roster(state.confirmed.racers);
  const revealingRace = changedRoster && ['race', 'results', 'finished'].includes(room.phase) && fresh.some(event => event.type === 'reveal');
  if (changedRoster && state.round > 0 && state.confirmed.racers.length) {
    // A different host may advance the next race while this client is watching.
    // Preserve even a final action and next reveal batched into one snapshot.
    const oldIds = new Set(state.confirmed.racers.map(racer => racer.id));
    const boundary = fresh.find(event => event.type === 'reveal' || [event.source, ...(event.targets ?? [])].some(id => id && !oldIds.has(id)))?.id ?? Infinity;
    const oldEvents = eventsOf(room).filter(event => event.id < boundary);
    const oldFresh = oldEvents.filter(event => event.id > state.eventCursor);
    let finalRacers = cloneRacers(state.confirmed.racers);
    const finalPlayers = state.confirmed.players.map(player => ({ ...player }));
    const finalPlayersById = new Map(finalPlayers.map(player => [player.id, player]));
    for (const event of oldFresh) {
      const ownerMap = new Map(finalRacers.map(racer => [racer.id, racer.playerId]));
      const delta = eventPointsDelta(event, room);
      if (delta !== undefined && delta !== 0) {
        let playerId = event.source ? ownerMap.get(event.source) : undefined;
        if (!playerId) {
          playerId = finalPlayers.find(player => event.text.startsWith(`${player.name} `) || event.text.startsWith(`${player.name}的`))?.id;
        }
        const player = playerId ? finalPlayersById.get(playerId) : undefined;
        if (player) player.score = Math.max(0, player.score + delta);
      }
      const beat = beatForEvent(event, state.confirmed);
      if (beat) finalRacers = applyBeatToRacers(finalRacers, beat, room);
    }
    const oldRoom: RoomView = { ...state.confirmed, players: finalPlayers, logs: oldEvents.slice(-120), presentationEvents: oldEvents, racers: finalRacers, results: room.results, pending: undefined, waitingFor: undefined };
    const preserved = oldFresh.length ? receiveRoom(state, oldRoom) : state;
    if (preserved.queue.length) return deferRoom({ ...preserved, queue: paceQueuedBeats(preserved.queue, state.queue[0]?.key, room) }, room);
  }
  if (changedRoster && !revealingRace) return createPlayback(room);
  // A race starts from the published start cell before any pre-race abilities.
  // Reconstruct that baseline only when the fresh server reveal proves it.
  const baseRacers = revealingRace ? cloneRacers(room.racers).map(racer => ({ ...racer, playerId: racer.identityPlayerId ?? racer.playerId, flags: { ...racer.flags, prediction: undefined, form: undefined, hogOwnerId: undefined }, position: 0, tripped: false, finished: false, eliminated: false, rank: undefined })) : state.racers;
  const queue = revealingRace ? [] : [...state.queue];
  let lastDie = revealingRace ? undefined : state.lastDie;
  let lastBatch = revealingRace ? undefined : state.lastBatch;
  for (const event of fresh) {
    if (revealingRace && event.type === 'reveal') {
      // One local clock owns the tour and the following confirmed beats. A
      // batched pre-race movement must not cancel or outrun the entrants' tour.
      queue.push({key:`${room.code}:${room.round}:${event.id}:intro`,kind:'intro',events:[event],targets:baseRacers.map(racer=>racer.id),motions:[],durationMs:baseRacers.length*1350});
      continue;
    }
    // Scout and other reactions can move racers between the throw and its
    // confirmation. Only a new turn/race ends that pending throw.
    if (['turn', 'reveal', 'phase'].includes(event.type)) { lastDie = undefined; lastBatch = undefined; }
    const beat = beatForEvent(event, room);
    if (!beat) continue;
    // `die` is the throw; `roll` confirms it after the optional reroll window.
    // They may arrive in different snapshots. A reroll emits a new `die` ID.
    const batchSelection = lastBatch && lastBatch.source === event.source && (
      lastBatch.cause === 'extra-mile-broken-clock' ? beat.face === Math.min(...lastBatch.faces) :
      lastBatch.cause === 'leaf-philanthropist' ? lastBatch.faces.includes(beat.face!) :
      lastBatch.faces.filter(face => face === beat.face).length > 1
    );
    if (event.type === 'roll' && (event.rollId!==undefined&&event.rollId<event.id || lastDie&&lastDie.source===event.source&&lastDie.face===beat.face || batchSelection)) { lastDie = undefined; lastBatch = undefined; continue; }
    if (event.type === 'die' && beat.kind === 'dice') lastDie = { source: event.source, face: beat.face!, eventId: event.id };
    if (mainBatch(event)) lastBatch = mainBatch(event);
    if (event.type === 'roll') { lastDie = undefined; lastBatch = undefined; }
    const merged = mergeSimultaneous(queue.at(-1), beat, state.queue[0]?.key);
    if (merged) queue[queue.length - 1] = merged;
    else queue.push(beat);
  }
  return { ...state, round: room.round, version: room.version, eventCursor: latestId, confirmed: room, queue: paceQueuedBeats(queue, state.queue[0]?.key, room), lastDie, lastBatch, racers: queue.length ? baseRacers : cloneRacers(room.racers) };
}

/** Apply all targets together after their visual beat; later skills cannot jump ahead. */
export function completeBeat(state: PlaybackState): PlaybackState {
  const beat = state.queue[0];
  if (!beat) return state;
  const racers = applyBeatToRacers(state.racers, beat, state.confirmed);
  const queue = state.queue.slice(1);
  return resumeDeferred({ ...state, racers: queue.length ? racers : cloneRacers(state.confirmed.racers), queue });
}

/** Skipping is strictly local: the already-confirmed rule result remains identical. */
export function skipPlayback(state: PlaybackState, room: RoomView = state.confirmed): PlaybackState {
  return createPlayback(room);
}

export function summarizeSkippedBeats(queue: readonly PresentationBeat[], room: RoomView): string | null {
  if (!queue.length) return null;
  const seatLabel = (playerId?: string) => {
    const seat = room.players.find(player => player.id === playerId)?.seat;
    return seat === undefined ? undefined : `${seat + 1}号`;
  };
  const racerLabel = (id?: string) => {
    const racer = room.racers.find(racer => racer.id === id);
    return racer && (seatLabel(racer.playerId) ?? CHARACTERS.find(card => card.id === racer.characterId)?.nameZh);
  };
  const lastDice = queue.findLastIndex(isDiceBeat);
  const hasPositionChange = queue.some(beat => beat.kind === 'swap' || beat.kind === 'warp');
  const steps: { text: string; priority: number; index: number }[] = [];
  for (const [index, beat] of queue.entries()) {
    if (isDiceBeat(beat) && index !== lastDice) continue;
    const actor = beat.actor?.name ?? racerLabel(beat.source);
    const target = racerLabel(beat.targets[0]) ?? actor ?? '选手';
    let text: string | undefined;
    let priority = 2;
    switch (beat.kind) {
      case 'dice':
        text = `${actor ?? '选手'}掷出${(beat.faces?.length ?? 0) > 1 ? beat.faces!.join('、') : beat.face ?? beat.faces?.[0] ?? ''}`;
        break;
      case 'duel-dice': text = `决斗掷出${beat.faces?.join(':') ?? ''}`; break;
      case 'swap': text = '交换位置'; break;
      case 'warp': text = actor ? `${actor}传送` : '传送位置'; break;
      case 'trip': text = `${target}绊倒`; break;
      case 'skill': text = `${actor ?? '选手'}发动技能`; break;
      case 'finish': text = `${actor ?? '选手'}冲线`; break;
      case 'eliminate': text = `${target}出局`; break;
      case 'score': text = '积分变化'; priority = 1; break;
      case 'move': {
        const motion = beat.motions.find(motion => motion.from !== motion.to);
        if (!motion || hasPositionChange) break;
        const distance = trackMovementDistance(room.track, motion.path, room.trackState?.reversed);
        text = `${distance < 0 ? '后退' : '前进'}至${motion.to}格`;
        priority = 1;
        break;
      }
    }
    if (!text) continue;
    if (index === lastDice) priority = 3;
    if (steps.at(-1)?.text === text) steps.pop();
    steps.push({ text, priority, index });
  }
  const action = liveActionableTurn(room, { busy: false, online: true });
  const outcome = room.role !== 'spectator' && room.pending?.playerId === room.selfId ? '轮到你选择'
    : action?.kind === 'roll' ? '轮到你掷骰'
    : room.phase === 'results' || room.phase === 'finished' ? '本场已结算'
    : room.pending ? `等待${seatLabel(room.pending.playerId) ?? '其他选手'}选择`
    : '已同步最新赛况';
  const highlights = steps.sort((a, b) => b.priority - a.priority || b.index - a.index).slice(0, 3);
  return [...highlights.sort((a, b) => a.index - b.index).map(step => step.text), outcome].join(' → ');
}

export function summarizeFastForward(state: PlaybackState, latestRoom: RoomView): string | null {
  if (state.round === latestRoom.round && !state.deferredRooms?.length) {
    return summarizeSkippedBeats(state.queue, latestRoom);
  }
  if (latestRoom.phase === 'selection' || latestRoom.phase === 'draft' || latestRoom.phase === 'lobby') {
    return latestRoom.phase === 'selection' ? '进入下一场选人'
      : latestRoom.phase === 'draft' ? '进入选秀阶段'
      : '已同步最新赛况';
  }
  const events = eventsOf(latestRoom);
  const revealIndex = events.findLastIndex(event => event.type === 'reveal');
  const beats = events.slice(Math.max(0, revealIndex)).flatMap(event => {
    const beat = beatForEvent(event, latestRoom);
    return beat ? [beat] : [];
  });
  return summarizeSkippedBeats(beats, latestRoom);
}

// Reduce movement time while retaining time to read what caused each change.
const REDUCED_MOTION_MS:Record<PresentationKind,number>={intro:1000,dice:400,'duel-dice':1800,move:400,warp:450,swap:450,skill:1800,trip:500,recover:500,score:500,finish:650,eliminate:500};
/** A readable result is independent of throw speed and reduced motion. */
export function diceResultReadMs(beat:PresentationBeat|undefined):number {
  return beat?.kind==='duel-dice'?1500:beat?.kind==='dice'?(beat.faces?.length??0)>1?1800:1000:0;
}

/** Dice wait for a committed result and a paint opportunity before their read
 * clock starts. A delayed renderer can never consume that time in advance. */
export function beatCompletionTime(beat:PresentationBeat,startedAt:number,durationMs:number,diceSettledAt?:number):number|undefined {
  const readMs=diceResultReadMs(beat);
  if(readMs&&diceSettledAt===undefined)return undefined;
  return Math.max(startedAt+durationMs,readMs?diceSettledAt!+readMs:0);
}

export function beatDuration(beat: PresentationBeat, options: PresentationOptions = {}): number {
  if (beat.kind === 'intro') {
    if (options.reducedMotion) return 1000;
    const speed = Math.max(0.5, Math.min(8, Number.isFinite(options.speed) ? options.speed! : 1));
    const base = beat.naturalDurationMs ?? beat.durationMs;
    return Math.max(1000, Math.round(base / speed));
  }
  const speed = Math.max(0.5, Math.min(8, Number.isFinite(options.speed) ? options.speed! : 1));
  const mechanism = isMechanismBeat(beat);
  // One shared duration slows hardware, targets, effects and completion together.
  // Apply after queue pacing so longer mechanism motion cannot compress unrelated
  // beats. Typical normal-speed cycles take 2400ms (was 2000ms), giving each
  // phase 20% more reading time without adding a separate idle delay.
  const duration = Math.round((options.reducedMotion ? REDUCED_MOTION_MS[beat.kind] : beat.durationMs * (mechanism ? 1.5 : 1)) / speed);
  // Speed controls shorten motion, not the minimum time to understand a skill.
  const minimum = beat.abilityReveal ? 3000 : beat.kind === 'dice' && (beat.faces?.length??0)>1 ? 2200 : beat.events.some(event => event.type === 'ability-dice') ? 1800 : beat.kind === 'skill' || beat.kind === 'duel-dice' ? 1500 : 0;
  const accelerated = beat.catchUpAccelerated && !beat.abilityReveal;
  const mechanismMinimum = !options.reducedMotion && mechanism ? 1000 : 0;
  return accelerated
    ? Math.max(catchUpMinimum(Math.max(minimum, mechanismMinimum)), duration)
    : Math.max(minimum, diceResultReadMs(beat), mechanismMinimum, duration);
}
