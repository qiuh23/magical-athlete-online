import { activeMechanismLayout } from './mechanisms/layout.js';
import type { Racer, RoomView } from '../../shared/types.js';
import { extractOptionNode, extractOptionRacerId } from '../choice-interaction.js';
import { TRACKS, type TrackId } from '../../shared/tracks.js';
import type { PresentationBeat } from '../presentation.js';
import { BOARD_CENTER_SPAN, boardBounds, boardPoint, routeChoice, TILE } from './math.js';
import { WHIRLY_MODEL_BOUNDS } from './whirly-model.js';

export type CameraMode = 'self' | 'overview';
export type CameraState = 'self' | 'action' | 'choice' | 'manual' | 'overview' | 'intro';
export interface CameraFocus { state: CameraState; ids: string[]; positions: number[]; chainId?: string; piece?: 'event-npc' | 'twist-monster' }
export interface CameraShot { keys: string[]; focus: CameraFocus }
export interface CameraSafeArea { top: number; bottom: number; left?: number; right?: number }
export interface CameraContext { track: TrackId; trackState?: RoomView['trackState']; compact: boolean; width: number; height: number; safeArea?: CameraSafeArea }
export type WorldPoint = [number, number, number];
export const ACTION_HOLD_MS = 700;
export const INTRO_STEP_MS = 1350;
export const INTRO_REDUCED_MS = 1000;
export const MAX_CAMERA_ZOOM = 160;
export const CAMERA_DRAG_THRESHOLD_PX = 8;
export const START_EXTENSION = TILE * 3;
export const START_CENTER_OFFSET = -START_EXTENSION / 2;
export const START_GRID_SPACING = 1.3;

export function shouldEngageManualCamera({ displacementPx, pointerCount, isZoomDelta }: { displacementPx: number; pointerCount: number; isZoomDelta?: boolean }): boolean {
  return pointerCount >= 2 || !!isZoomDelta || displacementPx > CAMERA_DRAG_THRESHOLD_PX;
}

export function resolveCameraFocus({ cameraMode, manualCamera, choiceOverridden, choosing, active, introFocus, actionFocus, idleFocus }: {
  cameraMode: CameraMode; manualCamera: boolean; choiceOverridden: boolean; choosing?: CameraFocus; active?: string;
  introFocus?: CameraFocus; actionFocus?: CameraFocus; idleFocus: CameraFocus;
}): CameraFocus {
  if (choosing && !choiceOverridden && cameraMode !== 'overview' && !manualCamera) return choosing;
  if (cameraMode === 'overview') return { state: 'overview', ids: active ? [active] : [], positions: [] };
  if (manualCamera) return { state: 'manual', ids: [], positions: [] };
  return choosing ?? introFocus ?? actionFocus ?? idleFocus;
}

/** Bound visible travel even after a long suspended frame or distant teleport. */
export function cameraStep(distance: number, zoom: number, delta: number, reducedMotion = false) {
  if (distance <= 0) return 1;
  if (reducedMotion) return 1;
  const dt = Math.min(Math.max(0, delta), .05);
  const pixels = Math.max(3, zoom) * distance;
  // A modest cruise boost between the slow landing and distant-travel limits.
  const cruise = Math.max(0, Math.min(1, (pixels - 40) / 160, (1200 - pixels) / 400));
  return Math.min(1 - Math.exp(-dt * (4.8 + 1.2 * cruise)), (720 + 240 * cruise) * dt / pixels);
}

/** Only public, already-confirmed presentation data enters the camera. */
export function actionFocus(beat: PresentationBeat, racers: Racer[], room?: Pick<RoomView, 'trackState'>): CameraFocus {
  const ids = [...new Set([beat.source, ...beat.targets, ...beat.motions.map(motion => motion.racerId)]
    .filter((id): id is string => !!id && racers.some(racer => racer.id === id)))];
  const positions = ids.flatMap(id => {
    const motions = beat.motions.filter(value => value.racerId === id);
    if (motions.length) return motions.flatMap(motion => motion.path);
    const racer = racers.find(value => value.id === id);
    return racer ? [racer.position] : [];
  });
  const npc = room?.trackState?.event?.npc, monster = room?.trackState?.twist?.monster;
  const marker = beat.events.find(event => event.type === 'event-marker' || event.type === 'twist-monster' && !event.source);
  const piece = marker ? marker.type === 'event-marker' ? 'event-npc' : 'twist-monster'
    : beat.cause === 'thirds-npc' ? 'event-npc'
    : !beat.source && beat.cause === 'twist-alchemy-lab' ? 'twist-monster'
    : beat.actor && npc?.id === beat.actor.characterId ? 'event-npc' : undefined;
  if (piece) {
    // Public pieces have no racer seat. Their event endpoints and presented
    // track state locate them without borrowing a player or falling back to 0.
    const endpoints = [...(marker?.before ?? []), ...(marker?.after ?? [])].filter(Number.isFinite);
    const position = piece === 'event-npc' ? npc?.position : monster?.position;
    positions.push(...(endpoints.length ? endpoints : position === undefined ? [] : [position]));
  }
  return { state: 'action', ids, positions: [...new Set(positions)], chainId: beat.chainId ?? beat.key, ...(piece ? { piece } : {}) };
}

/** Hold a readable composition for a short, nearby run of confirmed effects.
 * Only the camera anticipates: highlights, pawns and skill banners keep their
 * existing event clocks. Dice and turn boundaries always start a new shot. */
export function planCameraShot(beat: PresentationBeat, racers: Racer[], queue: PresentationBeat[], context: CameraContext, previous?: CameraShot): CameraShot {
  const current = actionFocus(beat, racers, context);
  const eligible = (value: PresentationBeat) => ['skill', 'move', 'warp', 'swap', 'trip', 'recover'].includes(value.kind);
  if (!eligible(beat) || !current.positions.length || !beat.chainId) return { keys: [beat.key], focus: current };
  if (previous && previous.keys.length > 1 && previous.focus.chainId === current.chainId && previous.keys.includes(beat.key)
    && current.ids.every(id => previous.focus.ids.includes(id)) && current.positions.every(position => previous.focus.positions.includes(position))) return previous;
  const frame = (focus: CameraFocus) => cameraFrame(focus.positions, context.compact, context.width, context.height, false, cameraFocusPoints(focus, racers, context.compact, context.track), false, context.track, context.safeArea);
  const baseline = frame(current);
  const shot: CameraShot = { keys: [beat.key], focus: current };
  let elapsed = beat.naturalDurationMs ?? beat.durationMs;
  const index = queue.findIndex(value => value.key === beat.key);
  if (index < 0) return shot;
  for (const next of queue.slice(index + 1, index + 6)) {
    if (!eligible(next) || next.chainId !== beat.chainId) break;
    elapsed += next.naturalDurationMs ?? next.durationMs;
    if (elapsed > 6500) break;
    // Advance only this local planning copy to the next effect's *starting*
    // positions. Never use a future authoritative snapshot's final positions.
    const plannedRacers = racers.map(racer => {
      const motions = queue.slice(index, queue.indexOf(next)).flatMap(value => value.motions).filter(motion => motion.racerId === racer.id);
      return motions.length ? { ...racer, position: motions.at(-1)!.to } : racer;
    });
    const upcoming = actionFocus(next, plannedRacers, context);
    if (!upcoming.positions.length) break;
    const combined: CameraFocus = { ...current, ids: [...new Set([...shot.focus.ids, ...upcoming.ids])], positions: [...new Set([...shot.focus.positions, ...upcoming.positions])] };
    const zoom = frame(combined).zoom;
    // At most three racers and a modest pullback keep faces/poses readable.
    if (combined.ids.length > 3 || zoom < Math.max(context.compact ? 42 : 62, baseline.zoom * .72)) break;
    shot.keys.push(next.key); shot.focus = combined;
  }
  return shot;
}

/** Between actions, stay with the last public actor until my next turn starts. */
export function idleFollowFocus(room: RoomView, racers: Racer[], lastAction?: CameraFocus | null): CameraFocus {
  const current = racers.find(racer => racer.id === room.currentRacerId);
  if (current?.playerId === room.selfId && !current.finished && !current.eliminated) return ownFocus(room, racers);
  const piece = lastAction?.piece === 'event-npc' ? room.trackState?.event?.npc : lastAction?.piece === 'twist-monster' ? room.trackState?.twist?.monster : undefined;
  if (piece && !piece.finished && !('racerId' in piece && piece.racerId)) return { ...lastAction!, ids: [], positions: [piece.position] };
  const lastSource = lastAction?.ids[0] ?? room.logs.findLast(event => ['die', 'roll', 'ability-dice', 'multi-dice', 'power', 'copy', 'transform', 'control', 'mount', 'move', 'warp', 'trip'].includes(event.type) && event.source)?.source;
  const actor = racers.find(racer => racer.id === lastSource) ?? current;
  return actor ? { state: 'action', ids: [actor.id], positions: [actor.position], chainId: lastAction?.chainId } : ownFocus(room, racers);
}

export function ownFocus(room: RoomView, racers: Racer[]): CameraFocus {
  const mine = room.role === 'spectator' ? racers : racers.filter(racer => racer.playerId === room.selfId);
  const live = mine.filter(value => !value.finished && !value.eliminated);
  // Keep the last own actor selected during the opponent's turn. In duo mode,
  // falling back to the first pawn after every action made the camera seesaw.
  const lastOwn = room.logs.findLast(event => event.type === 'turn' && live.some(value => value.id === event.source))?.source;
  const racer = live.find(value => value.id === room.currentRacerId) ?? live.find(value => value.id === lastOwn) ?? live[0] ?? mine[0];
  return { state: 'self', ids: racer ? [racer.id] : [], positions: racer ? [racer.position] : [0] };
}

export function choiceFocus(room: RoomView, racers: Racer[]): CameraFocus | undefined {
  const pending = room.pending;
  if (!pending || pending.playerId !== room.selfId || room.role === 'spectator') return;
  const ids = [...new Set([pending.racerId, ...pending.options.map(option => extractOptionRacerId(option, racers))].filter((id): id is string => !!id && racers.some(racer => racer.id === id)))];
  const route = routeChoice(room);
  const positions = route ? [route.from] : ids.flatMap(id => racers.filter(racer => racer.id === id).map(racer => racer.position));
  for (const option of pending.options) {
    const node = extractOptionNode(option, pending, room.track);
    if (node !== undefined) positions.push(node);
  }
  return { state: 'choice', ids, positions: positions.length ? [...new Set(positions)] : ownFocus(room, racers).positions };
}

/**
 * A lower toy-table viewing angle exposes the tile bevels and the pawn faces.
 * Desktop gets a gentle diagonal composition; phones keep the long track upright.
 * Keep these vectors shared by framing and the rig so fits use the actual view.
 */
export function cameraView(compact: boolean, portrait = false) {
  const offset: [number, number, number] = compact ? portrait ? [-14, 18, 14] : [0, 16, 20] : [6, 16, 20];
  const horizontal = Math.hypot(offset[0], offset[2]);
  const distance = Math.hypot(horizontal, offset[1]);
  const right: [number, number, number] = [offset[2] / horizontal, 0, -offset[0] / horizontal];
  const up: [number, number, number] = [-offset[0] * offset[1] / (horizontal * distance), horizontal / distance, -offset[2] * offset[1] / (horizontal * distance)];
  return { offset, right, up };
}

export function cameraRotationLimits(compact: boolean, portrait = false) {
  const { offset } = cameraView(compact, portrait);
  const baseAzimuth = Math.atan2(offset[0], offset[2]);
  const basePolar = Math.acos(offset[1] / Math.hypot(offset[0], offset[1], offset[2]));
  const maxYawOffset = (40 * Math.PI) / 180;
  return { baseAzimuth, basePolar, minAzimuthAngle: baseAzimuth - maxYawOffset, maxAzimuthAngle: baseAzimuth + maxYawOffset, minPolarAngle: 0.42, maxPolarAngle: 1.24 };
}

/** Orthographic screen coordinates in world units, before zoom. */
export function cameraProject(point: readonly number[], compact: boolean, portrait = false) {
  const { right, up } = cameraView(compact, portrait);
  return { x: point[0]! * right[0] + point[2]! * right[2], y: point[0]! * up[0] + point[1]! * up[1] + point[2]! * up[2] };
}

/** Fit real projected model bounds, including the plinth and the finish arch. */
export function cameraFrame(positions: number[], compact: boolean, width: number, height: number, overview = false, anchors?: readonly WorldPoint[], closeUp = false, track: TrackId = 'mild', safeArea?: CameraSafeArea) {
  const points = anchors?.length ? anchors : (positions.length ? positions : [0]).map(position => {
    const point = boardPoint(position, compact, track);
    if (position <= 0) { if (compact) point[2] += START_CENTER_OFFSET; else point[0] += START_CENTER_OFFSET; }
    return point;
  });
  const minX = Math.min(...points.map(point => point[0])), maxX = Math.max(...points.map(point => point[0]));
  const minZ = Math.min(...points.map(point => point[2])), maxZ = Math.max(...points.map(point => point[2]));
  const candidate=activeMechanismLayout(track).lift>0;
  const mapBounds = TRACKS[track].nodes || candidate ? boardBounds(track, compact) : undefined;
  const x = overview ? mapBounds?.x ?? 0 : (minX + maxX) / 2, z = overview ? mapBounds?.z ?? 0 : (minZ + maxZ) / 2;
  const y = candidate ? activeMechanismLayout(track).lift : track === 'bridges' && !overview ? (Math.min(...points.map(p => p[1])) + Math.max(...points.map(p => p[1]))) / 2 - .22 : 0;
  const bounds: { x: number; y: number }[] = [];
  if (overview && track === 'whirly-world' && !candidate) {
    const { min, max } = WHIRLY_MODEL_BOUNDS;
    for (const bx of [min[0], max[0]]) for (const bz of [min[2], max[2]]) for (const by of [min[1], Math.max(max[1], 2.9)]) {
      bounds.push(cameraProject(compact ? [-bz, by, bx] : [bx, by, bz], compact, closeUp));
    }
  } else if (overview && mapBounds) {
    for (const bx of [mapBounds.minX - TILE, mapBounds.maxX + TILE]) for (const bz of [mapBounds.minZ - TILE, mapBounds.maxZ + TILE]) for (const by of [-1.1, mapBounds.top + 2.9]) {
      bounds.push(cameraProject([bx - x, by-y, bz - z], compact, closeUp));
    }
  } else if (overview) {
    // The stadium rotates with the compact track; do not fold or shorten its route.
    const halfWidth = BOARD_CENTER_SPAN.width / 2 + TILE;
    const halfDepth = BOARD_CENTER_SPAN.depth / 2 + TILE * 1.1;
    for (const bx of [-halfWidth, halfWidth]) for (const bz of [-halfDepth, halfDepth]) for (const by of [-1.1, 2.8]) {
      bounds.push(cameraProject(compact ? [-bz, by, bx] : [bx, by, bz], compact, closeUp));
    }
  } else {
    // Include enlarged pawns, all occupied offsets and both ends of a confirmed move.
    const padding = candidate && !closeUp ? 2.5 : closeUp ? .9 : TILE * .67;
    for (const point of points) for (const dx of [-padding, padding]) for (const dz of [-padding, padding]) for (const by of closeUp ? [-.3, 2.65] : [-.9, 2.9]) {
      bounds.push(cameraProject([point[0] - x + dx, point[1] - .22 + by - y, point[2] - z + dz], compact, closeUp));
    }
  }
  // The target remains on the racer/tile, so an asymmetric arch or pawn must fit
  // on either side of it rather than silently shifting the follow destination.
  const fittedWidth = Math.max(...bounds.map(point => Math.abs(point.x))) * 2;
  const fittedHeight = Math.max(...bounds.map(point => Math.abs(point.y))) * 2;
  const spanX = overview ? fittedWidth : Math.max(TILE * (compact ? closeUp ? 2.35 : 2.85 : closeUp ? 3.6 : 5.3), fittedWidth);
  const spanY = overview ? fittedHeight : Math.max(TILE * (compact ? closeUp ? 3.1 : 3.7 : closeUp ? 2.55 : 3.15), fittedHeight);
  const horizontalMargin = safeArea
    ? Math.max(compact ? 24 : 48, (safeArea.left ?? 0) + (safeArea.right ?? 0))
    : compact ? 24 : 80;
  const usableWidth = Math.max(160, width - horizontalMargin);
  // Prefer measured HUD safe-area heights when supplied; fall back to legacy margins when absent.
  const verticalMargin = safeArea
    ? Math.max(compact && overview && track === 'whirly-world' ? 220 : 120, safeArea.top + safeArea.bottom)
    : compact ? overview && track === 'whirly-world' ? 380 : 235 : 190;
  const usableHeight = Math.max(180, height - verticalMargin);
  return { x, y, z, zoom: Math.max(candidate?.5:3, Math.min(MAX_CAMERA_ZOOM, usableWidth / spanX, usableHeight / spanY)) };
}

/** A full-size two-by-four lineup on the extended start platform. */
export function startPlacement(racer: Racer, racers: Racer[], compact = false) {
  const group = racers.filter(value => !value.eliminated && (value.id === racer.id || value.position <= 0));
  const index = Math.max(0, group.findIndex(value => value.id === racer.id));
  const cols = Math.min(4, Math.max(1, group.length)), rows = Math.ceil(group.length / cols);
  const row = Math.floor(index / cols), rowSize = Math.min(cols, group.length - row * cols);
  const stagger = rows > 1 ? row === 0 ? .35 : -.35 : 0;
  const x = START_CENTER_OFFSET + ((index % cols) - (rowSize - 1) / 2) * START_GRID_SPACING + stagger;
  const z = (row - (rows - 1) / 2) * START_GRID_SPACING;
  return compact ? { x: -z, z: x, scale: 1.65 } : { x, z, scale: 1.65 };
}

/** A stable grid spreads crowds; the spacious start keeps every pawn full size. */
export function pawnOccupancy(racer: Racer, racers: Racer[], position: number, compact = false, track: TrackId = 'mild') {
  if (position <= 0) return startPlacement(racer, racers, compact);
  const clampPosition = (value: number) => TRACKS[track].nodes ? value : Math.max(0, Math.min(TRACKS[track].finish, value));
  const group = racers.filter(value => (value.id === racer.id || clampPosition(value.position) === clampPosition(position)) && !value.eliminated);
  const index = Math.max(0, group.findIndex(value => value.id === racer.id));
  const cols = group.length > 4 ? 3 : group.length > 1 ? 2 : 1;
  const rows = Math.ceil(group.length / cols);
  const spacing = group.length > 4 ? .68 : .9;
  const row = Math.floor(index / cols), rowSize = Math.min(cols, group.length - row * cols);
  return { x: ((index % cols) - (rowSize - 1) / 2) * spacing, z: (row - (rows - 1) / 2) * spacing, scale: group.length > 4 ? .95 : group.length > 1 ? 1.14 : 1.65 };
}

/** Visual location without changing the numbered route used by the rules. */
export function pawnWorldPoint(racer: Racer, racers: Racer[], position: number, compact: boolean, track: TrackId = 'mild'): WorldPoint {
  const point = boardPoint(position, compact, track), offset = pawnOccupancy(racer, racers, position, compact, track);
  return [point[0] + offset.x, point[1], point[2] + offset.z];
}

/** Frame the displayed pawns, including their expanded starting lineup. */
export function cameraFocusPoints(focus: CameraFocus, racers: Racer[], compact: boolean, track: TrackId = 'mild'): WorldPoint[] {
  const selected = focus.ids.flatMap(id => { const racer = racers.find(value => value.id === id); return racer ? [racer] : []; });
  if ((focus.state === 'self' || focus.state === 'intro') && selected.length) {
    return selected.map(racer => pawnWorldPoint(racer, racers, racer.position, compact, track));
  }
  return focus.positions.flatMap(position => {
    if (position <= 0) {
      const starting = selected.filter(racer => racer.position <= 0);
      if (starting.length) return starting.map(racer => pawnWorldPoint(racer, racers, 0, compact, track));
      const point = boardPoint(0, compact, track);
      if (compact) point[2] += START_CENTER_OFFSET; else point[0] += START_CENTER_OFFSET;
      return [point];
    }
    return [boardPoint(position, compact, track)];
  });
}

export function raceIntroKey(room: Pick<RoomView, 'code' | 'createdAt' | 'round' | 'selfId' | 'backendId'>) {
  return `magical-athlete:intro:${room.backendId ?? 'cloudflare'}:${room.code}:${room.createdAt ?? ''}:${room.round}:${room.selfId}`;
}

/** Rejoining an underway race must never replay its opening tour. */
export function raceIntroEligible(room: RoomView, racers: Racer[]) {
  if (room.phase !== 'race' || !racers.length || racers.some(racer => racer.position !== 0 || racer.finished || racer.eliminated)) return false;
  const reveal = room.logs.findLastIndex(event => event.type === 'reveal');
  return !room.logs.slice(reveal + 1).some(event => ['die', 'roll', 'move', 'swap', 'warp', 'finish', 'eliminate'].includes(event.type));
}

/** Mark at the start, so refreshes and disconnects do not restart the tour. */
export function claimRaceIntro(key: string, storage: Pick<Storage, 'getItem' | 'setItem'> | undefined, seen: Set<string>) {
  if (seen.has(key)) return false;
  seen.add(key);
  try {
    if (storage?.getItem(key) === 'seen') return false;
    storage?.setItem(key, 'seen');
  } catch { /* A memory marker still protects remounts when browser storage is unavailable. */ }
  return true;
}

/** Setup is a new chance to introduce entrants, including same-room rematches. */
export function resetRaceIntroForSetup(room: RoomView, storage: Pick<Storage, 'length' | 'key' | 'removeItem'> | undefined, seen: Set<string>) {
  if (!['lobby', 'draft', 'selection'].includes(room.phase)) return false;
  const prefix = `magical-athlete:intro:${room.backendId ?? 'cloudflare'}:${room.code}:${room.createdAt ?? ''}:`;
  const suffix = `:${room.selfId}`;
  const belongs = (key: string) => key.startsWith(prefix) && key.endsWith(suffix);
  for (const key of seen) if (belongs(key)) seen.delete(key);
  try {
    for (let index = (storage?.length ?? 0) - 1; index >= 0; index--) {
      const key = storage?.key(index);
      if (key && belongs(key)) storage?.removeItem(key);
    }
  } catch { /* The in-memory markers still reset if browser storage is unavailable. */ }
  return true;
}

export function introStepAt(elapsed: number, count: number, reducedMotion = false): number | undefined {
  const duration = reducedMotion ? INTRO_REDUCED_MS : Math.max(0, count) * INTRO_STEP_MS;
  if (!count || elapsed >= duration) return;
  return reducedMotion ? 0 : Math.floor(Math.max(0, elapsed) / INTRO_STEP_MS);
}

/** Browser timers may fire just before a step boundary; always finish that step. */
export function advanceIntroStep(current: number, elapsed: number, count: number, reducedMotion = false): number | undefined {
  if (reducedMotion) return;
  const measured = introStepAt(elapsed, count);
  const next = Math.max(current + 1, measured ?? count);
  return next < count ? next : undefined;
}

export function introFocus(racers: Racer[], index: number, reducedMotion = false): CameraFocus | undefined {
  const live = racers.filter(racer => !racer.eliminated);
  const selected = reducedMotion ? live : live.slice(index, index + 1);
  if (!selected.length) return;
  return { state: 'intro', ids: selected.map(racer => racer.id), positions: selected.map(racer => racer.position) };
}
