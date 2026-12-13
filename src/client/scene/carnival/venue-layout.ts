import { Box3, Vector3 } from 'three';
import { TRACKS, type TrackId } from '../../../shared/tracks.js';
import { BOARD_CENTER_SPAN, boardPoint, TILE, trackConnections, trackNodeIds } from '../math.js';
import { nextTrackNodes } from '../../../shared/track-topology.js';
import { expansionOutline, expansionTileSize, sceneryPockets } from '../expansion-layout.js';
import { mechanismPlacements } from '../mechanisms/placements.js';
import { activeMechanismLayout } from '../mechanisms/layout.js';
import { fullCoveragePlacements } from '../environment/full-coverage.js';
import { environmentTrees, environmentVenueOffset, gatePlacements, isNaturalMap, mapFacilityPlacements } from '../environment/layout.js';
import { seatingFootingCuts } from '../environment/seating-clearance.js';
import { stadiumSeatingPlan } from '../environment/seating.js';
import { tileTheme } from '../environment/tile-finish.js';

export interface VenueOptions {
  track: TrackId;
  mode?: 'home' | 'race';
  compact: boolean;
  lowQuality: boolean;
  reversed?: boolean;
  mechanismsActive?: boolean;
  fallback?: boolean;
}

type Point = [number, number, number];
type PropName = 'prop_start_light' | 'prop_confetti_cannon' | 'prop_trophy_stand' | 'prop_corner_bumper'
  | 'prop_parasol' | 'prop_speaker_post' | 'prop_bunting_strand' | 'prop_toy_shrub'
  | 'prop_tile_star' | 'prop_tile_hazard' | 'prop_tile_boost' | 'prop_tile_warp'
  | 'mech_hazard_collar' | 'mech_gear_cluster' | 'mech_spring_collar' | 'mech_status_beacon';
export interface VenueProp {
  name: PropName;
  position: Point;
  yaw: number;
  size: number;
  node?: number;
  anchor?: string;
  edgePin?: boolean;
}
export interface Rail { position: Point; yaw: number; length: number; rise: number; phase: number }
type Disc = { x: number; z: number; r: number };
type Rect = { x: number; z: number; yaw: number; w: number; d: number };
const rect = (x: number, z: number, w: number, d: number, yaw = 0): Rect => ({ x, z, w, d, yaw });
function touches(p: Disc, b: Rect) {
  const x = p.x - b.x, z = p.z - b.z, c = Math.cos(b.yaw), s = Math.sin(b.yaw);
  return Math.abs(c * x - s * z) <= b.w + p.r && Math.abs(s * x + c * z) <= b.d + p.r;
}
function contains(deck: Rect, p: Disc) {
  const x = p.x - deck.x, z = p.z - deck.z, c = Math.cos(deck.yaw), s = Math.sin(deck.yaw);
  return Math.abs(c * x - s * z) + p.r < deck.w - .06 && Math.abs(s * x + c * z) + p.r < deck.d - .06;
}
function distance(p: Disc, a: Point, b: Point) {
  const dx = b[0] - a[0], dz = b[2] - a[2];
  const t = Math.min(1, Math.max(0, ((p.x - a[0]) * dx + (p.z - a[2]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(p.x - a[0] - dx * t, p.z - a[2] - dz * t);
}

// Work in the unrotated venue. Only anchor spacing scales, never rigid props.
// Use outward-rounded local bounds of the shipped meshes, including the crown.
export function venueClearance({ track, lowQuality, mode, fallback }: VenueOptions) {
  const options = { ...activeMechanismLayout(track), lowQuality };
  const points = new Map(trackNodeIds(track).map(n => [n, boardPoint(n, false, track)]));
  const edges = trackConnections(track).map(([a, b]) => [points.get(a)!, points.get(b)!]);
  const start = points.get(0)!;
  edges.push([start, [start[0] - 3 * TILE, start[1], start[2]]]);
  const blocks = environmentTrees(track, options).map(({ matrix, asset }) => {
    const r = asset.includes('sapling') ? .96 : 1.64;
    const box = new Box3(new Vector3(-r, 0, -r), new Vector3(r, 4.3, r)).applyMatrix4(matrix);
    const center = box.getCenter(new Vector3()), size = box.getSize(new Vector3());
    return rect(center.x, center.z, size.x / 2, size.z / 2);
  });
  for (const { asset, position } of mapFacilityPlacements(track, options.lift)) {
    const offset = environmentVenueOffset(track, asset);
    blocks.push(rect(position[0] * options.scale + offset.x, position[2] * options.scale + offset.z, 1.38, asset === 'podium' ? .78 : .35));
  }
  const seating = stadiumSeatingPlan(track, options);
  for (const bay of seating.bays) blocks.push(rect(bay.x, bay.z, 3.34, 1.61, bay.yaw));
  const gates = gatePlacements(track, options);
  for (const gate of gates) blocks.push(rect(gate.position[0], gate.position[2], gate.asset === 'start_gate' ? 3.88 : 1.47, .36));
  if ((mode === 'home' || fallback) && !isNaturalMap(track)) {
    blocks.push(rect(2.4, 0, 3.08, 1.05), rect(-7.7, -.1, 1.64, .95), rect(-11.8, -.1, .85, .58),
      rect(-1.7, -1.58, 1.65, .15), rect(-3.8, -.35, 1.03, .3), rect(11.7, -.35, 1.03, .3),
      rect(-14.4, -.3, .5, .4), rect(13.5, -.3, .5, .4), rect(8.3, -.3, 1.38, .35));
    for (const side of [-1, 1]) {
      for (const x of [-12.2, -3.2, 6.3, 12.2]) blocks.push(rect(x + .17, side * 4.75, .35, .18));
      for (const x of [-14, -10, -6, -2, 2, 6, 10, 14]) blocks.push(rect(x, side * 4.92, 1.05, .13));
    }
  }
  if (fallback && isNaturalMap(track)) {
    for (const p of sceneryPockets(track)) blocks.push(rect(p.x, p.z, p.r, p.r * .8));
  }
  if (track === 'twisty-twirl') for (const x of [-12.3, 10.8]) blocks.push(rect(x, 0, .96, .96));
  const sceneryClear = (p: Disc) => !blocks.some(b => touches(p, b));
  const trackClear = (p: Disc) => {
    for (const [x, , z] of points.values()) {
      const dx = Math.abs(x - p.x), dz = Math.abs(z - p.z);
      if (Math.hypot(dx, dz) < 1.35 * options.scale || (dx <= 1 + p.r && dz <= 1 + p.r)) return false;
    }
    return edges.every(([a, b]) => distance(p, a, b) > 1 + p.r);
  };
  return { points, edges, gates, seating, sceneryClear, trackClear, ...options };
}

// Cover elongated props with overlapping discs including the breeze/recoil envelope.
function strip(x: number, z: number, yaw: number, half: number, depth: number) {
  const count = Math.ceil(half / .13), r = Math.hypot(depth, half / count);
  return Array.from({ length: count + 1 }, (_, i) => {
    const u = half * (2 * i / count - 1);
    return { x: x + Math.cos(yaw) * u, z: z - Math.sin(yaw) * u, r };
  });
}

export function whirlyPortalAnchors(compact: boolean) {
  return Object.entries(TRACKS['whirly-world'].specials).flatMap(([key, s]) => {
    if (s.kind !== 'warp' || s.to === undefined) return [];
    const node = Number(key);
    return [{ node, partner: s.to, color: tileTheme(s, node).rim, position: boardPoint(node, compact, 'whirly-world') }];
  });
}

export function planCarnivalVenue(input: VenueOptions) {
  const { track, compact, lowQuality, reversed, mechanismsActive } = input;
  const home = input.mode === 'home', fallback = home || input.fallback;
  const { points, edges, gates, seating, scale, lift, sceneryClear, trackClear } = venueClearance(input);
  const clearance = 1.35 * scale;
  const props: VenueProp[] = [], rails: Rail[] = [], occupied: Disc[] = [];
  // The legacy opt-out layer has its own mounts. Reserve them too, without
  // attaching the display kit to contact-certified hardware.
  const machines = mechanismsActive ? fullCoveragePlacements(track, false) : lift ? mechanismPlacements(track, false) : [];
  const mounts = machines.map(({ anchor, matrix }) => {
    const punch = anchor.kind === 'punch', trip = anchor.kind === 'trip';
    const x = punch ? -.58 : 0, z = punch ? 1.9 : trip ? 1.62 : 1.65;
    const center = new Vector3(x, 0, z).applyMatrix4(matrix);
    const yaw = Math.atan2(matrix.elements[8], matrix.elements[10]);
    const tile = points.get(anchor.node)!;
    return {
      anchor, matrix, x, z, center, yaw, tile,
      box: rect(center.x, center.z, punch ? .46 : trip ? .68 : .86, punch ? .43 : trip ? .43 : .62, yaw)
    };
  });
  const open = (p: Disc) => sceneryClear(p) && !occupied.some(q => Math.hypot(p.x - q.x, p.z - q.z) < p.r + q.r + .035);
  const available = (p: Disc) => trackClear(p) && open(p) && mounts.every(m =>
    !touches(p, m.box) && distance(p, m.tile, m.center.toArray()) > .85 + p.r);
  const natural = isNaturalMap(track);
  const ground = natural && !fallback ? 0 : lift || natural ? .105
    : fallback && track === 'whirly-world' ? .06 : .15;
  // The procedural turf cap is a conservative inset of the authored islands
  // (1.8 m margin). Use its rounded convex outline, including the start apron.
  const outline = natural || lift ? expansionOutline(track, natural && !fallback ? 1.7 * scale : 1.42).getPoints(5) : [];
  const sides = outline.flatMap((a, i) => {
    const b = outline[(i + 1) % outline.length], length = a.distanceTo(b);
    return length ? [{ x: a.x, z: -a.y, nx: (b.y - a.y) / length, nz: (b.x - a.x) / length }] : [];
  });
  const turfX = (BOARD_CENTER_SPAN.width + TILE * 1.95 - .55) / 2;
  const turfZ = (BOARD_CENTER_SPAN.depth + TILE * 2.05 - .55) / 2;
  const onTurf = ({ x, z, r }: Disc) =>
    (natural || (Math.abs(x) + r < turfX * scale - .08 && Math.abs(z) + r < turfZ * scale - .08))
    && sides.every(a => (x - a.x) * a.nx + (z - a.z) * a.nz > r + .04);
  const decks = fallback ? [] : seating.promenades.map(({ a, b, width }) => {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    return rect((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(dx, dz) / 2, width / 2, -Math.atan2(dz, dx));
  });
  if (natural && !fallback) for (const { x, z, yaw } of seating.bays) {
    decks.push(rect(x + .35 * Math.sin(yaw), z + .35 * Math.cos(yaw), 6.65 / 2, 2.1, yaw));
    if (yaw < -1) decks.push(rect(x + 2.5 * Math.sin(yaw), z + 2.5 * Math.cos(yaw), .6, 1.2, yaw));
  }
  const cuts = lift ? seatingFootingCuts(track, scale).map(c => rect(...c.center, c.width / 2, c.depth / 2, c.yaw)) : [];
  const put = (name: PropName, x: number, z: number, size: number, yaw: number, radius: number, half = 0) => {
    if (name === 'prop_corner_bumper' && mounts.some(m => touches({ x, z, r: Math.hypot(radius, half) * size }, m.box))) return false;
    const footprint = half ? strip(x, z, yaw, half * size, radius * size) : [{ x, z, r: radius * size }];
    if (!footprint.every(available)) return false;
    const paved = decks.some(deck => footprint.every(p => contains(deck, p)));
    if (footprint.some(p => cuts.some(c => touches(p, c)))) return false;
    if (!paved && (!footprint.every(onTurf) || footprint.some(p => decks.some(d => touches(p, d))))) return false;
    const y = paved ? seating.ground : ground;
    occupied.push(...footprint);
    props.push({ name, position: [x, y, z], yaw, size });
    return true;
  };

  // An instrument post on the rear lip of the plinth keeps the whole stack
  // below the arm pivot. On expanded boards search outboard in mount space,
  // since the rigid cabinet itself can be inside the 1.35 board-unit limit.
  if (mechanismsActive) for (const m of mounts) {
    const { anchor, matrix, x, z, yaw } = m;
    const spring = anchor.kind === 'trip' || anchor.kind === 'punch';
    const rear = z + (anchor.kind === 'punch' ? .62 : .51);
    const width = anchor.kind === 'punch' ? .63 : anchor.kind === 'trip' ? .61 : .66;
    const slots = [[-width, z + .18], [width, z + .18], [-width, z - .18], [width, z - .18]];
    for (const reach of [0, .19, .38, .57, .76, .95, 1.14]) {
      for (const side of [0, -.32, .32, -.62, .62, -.92, .92]) slots.push([side, rear + reach]);
    }
    for (const offset of [1.1, 1.3, 1.5, 1.7, 1.9]) {
      for (const dz of [0, .2, -.2, .4, -.4]) slots.push([offset, z + dz], [-offset, z + dz]);
    }
    // At large QA spacing the entire foot can be inside the protected
    // radius. Keep a freestanding post on the nearest safe outboard flank.
    if (clearance > 1.7) {
      for (let radius = 1.2; radius <= clearance + 2; radius += .25) {
        for (let i = 0; i <= 16; i++) {
          const angle = Math.ceil(i / 2) * (i % 2 ? 1 : -1) * Math.PI / 16;
          slots.push([radius * Math.sin(angle), z + radius * Math.cos(angle)]);
        }
      }
    }
    for (const [side, depth] of slots) {
      const base = new Vector3(x + side, -1.25, depth).applyMatrix4(matrix);
      const disc = { x: base.x, z: base.z, r: .20 };
      if (!trackClear(disc) || !open(disc) || mounts.some(q => q !== m && touches(disc, q.box))) continue;
      const gear = new Vector3(x + side, -1.1, depth + .081).applyMatrix4(matrix);
      if (!trackClear({ x: gear.x, z: gear.z, r: .12 })) continue;
      const add = (name: PropName, h: number, size: number, dz = 0) => {
        const position = new Vector3(x + side, -1.25 + h, depth + dz).applyMatrix4(matrix).toArray();
        props.push({ name, position, yaw, size, node: anchor.node, anchor: anchor.id });
      };
      add('mech_hazard_collar', 0, .48);
      add('mech_gear_cluster', .15, .78, .081);
      if (spring) add('mech_spring_collar', .42, .82);
      // The lower edge of WARP_PUMP sits at local Y = -.44.
      add('mech_status_beacon', anchor.kind === 'warp' ? .52 : .64, .94);
      occupied.push(disc);
      break;
    }
  }

  for (const [key, s] of Object.entries(TRACKS[track].specials)) {
    const node = Number(key), [x, y, z] = points.get(node)!;
    const cabinet = mounts.find(m => m.anchor.node === node)?.center;
    const name = s.kind === 'arrow' ? 'prop_tile_boost' : s.kind === 'trip' ? 'prop_tile_hazard' : s.kind === 'warp' ? 'prop_tile_warp' : 'prop_tile_star';
    const corners = [-.86, .86].flatMap(dx => [-.86, .86].map(dz => {
      const p = { x: x + dx, z: z + dz, r: .09 };
      const facing = cabinet ? (cabinet.x - x) * dx + (cabinet.z - z) * dz : 0;
      const gap = Math.min(...edges.map(([a, b]) => distance(p, a, b)));
      return { p, facing, gap };
    }));
    const corner = corners.filter(({ p, facing, gap }) => facing <= 1e-6 && gap > .70 && open(p)
      && !mounts.some(m => touches(p, m.box)) && [...points.values()].every(q => Math.hypot(p.x - q[0], p.z - q[2]) > .80))
      .sort((a, b) => b.gap - a.gap || a.facing - b.facing)[0];
    if (corner) {
      const { p } = corner;
      const next = nextTrackNodes(TRACKS[track], node, Math.sign(s.move ?? 1))[0];
      const target = points.get(next);
      // The sculpted chevron points along its local +X axis.
      const yaw = s.kind === 'arrow' && target ? Math.atan2(z - target[2], target[0] - x) : 0;
      const edgePin = !lift && isNaturalMap(track) && expansionTileSize(track, node) < 1.84;
      props.push({ name, position: [p.x, y + (lift ? .016 : .004), p.z], yaw, size: .46, node, edgePin });
      occupied.push(p);
    }
  }

  for (const [i, gate] of gates.entries()) {
    const finish = Boolean(i) !== Boolean(reversed);
    const [x, , z] = gate.position, half = i ? 1.47 : 3.88;
    for (const sign of [-1, 1]) {
      const place = (dx: number, dz: number, size = finish ? .82 : .88) => finish
        ? put('prop_confetti_cannon', x + sign * dx, z + dz, size, Math.atan2(-sign * dx, -dz), .53)
        : put('prop_start_light', x + sign * dx, z + dz, size, -sign * .24, .31);
      if (!natural && i && place(1.04, -1.1)) continue;
      const depths = [0, -.36, -.72, -1.1, -1.55, -2, 1.2, 1.65, 2, 2.6, 3, 3.5, -clearance, clearance + 1.6,
        4, 4.5, -2.6, -3, -3.5, -4];
      const placed = [0, .35, .7, 1.05, 1.4, 1.8, -.46, -.72, -1, -1.3, -1.6, -2, -2.5, -3].some(step => {
        const dx = half + (finish ? .5 : .34) + step;
        return dx > 0 && depths.some(dz => place(dx, dz));
      });
      // Squiggle's final bend leaves a narrow strip between the track and
      // island edge. Try a smaller marker along that flank, never across it.
      if (!placed && track === 'squiggle') {
        const offsets = [1.4, 1.25, 1.1, .95, .8, .65, .5, .35, .2];
        for (let dz = .8; dz < 9 * scale; dz += .2) {
          if (offsets.some(dx => place(dx, dz, finish ? .53 : .82))) break;
        }
      }
    }
  }
  const end = points.get(reversed ? 0 : TRACKS[track].finish)!;
  const infieldTrophy = !natural && [3.3, 4, 2, 1, 5.2].some(dx =>
    put('prop_trophy_stand', end[0] + dx, .35, 1.05, 0, .5));
  trophy: for (let r = 2; !infieldTrophy && r < 9; r += .38) {
    for (let i = 0; i < 24; i++) {
      const angle = Math.atan2(-end[2], -end[0]) + Math.ceil(i / 2) * (i % 2 ? 1 : -1) * Math.PI / 12;
      if (!natural && Math.abs(end[2] + r * Math.sin(angle)) > 1.35 * scale) continue;
      if (put('prop_trophy_stand', end[0] + r * Math.cos(angle), end[2] + r * Math.sin(angle), 1.05, 0, .5)) break trophy;
    }
  }

  // Whirly has level node tops. Give only the outer guide rail a rising
  // profile. Its feet, caps and moving light arrows share one swept envelope.
  if (track === 'whirly-world') {
    for (let n = 2; n < 28; n++) {
      const a = points.get(n)!, b = points.get(n + 1)!;
      const yaw = Math.atan2(-(b[2] - a[2]), b[0] - a[0]), length = Math.hypot(b[0] - a[0], b[2] - a[2]) - .13;
      // Prefer the outside of the turn. Use the inner verge where a warp
      // cabinet, grandstand or gate already owns the outside.
      const verge = Math.max(1.42, clearance + .07);
      for (const offset of [-verge, -verge - .26, -verge - .52, verge, verge + .26]) {
        const x = (a[0] + b[0]) / 2 + Math.sin(yaw) * offset, z = (a[2] + b[2]) / 2 + Math.cos(yaw) * offset;
        const footprint = strip(x, z, yaw, length / 2, .14);
        if (!footprint.every(available)) continue;
        const height = (k: number) => .26 + .36 * Math.sin(k * Math.PI / 6) ** 2;
        rails.push({ position: [x, a[1] + (height(n) + height(n + 1)) / 2, z], yaw, length, rise: height(n + 1) - height(n), phase: n });
        occupied.push(...footprint);
        break;
      }
    }
  }
  const tier = lowQuality ? 0 : compact ? 1 : 2;
  const bays = fallback && !isNaturalMap(track) ? [{ x: 2.4, z: 0, yaw: 0 }] : seating.bays;
  const flankDepths = [0, .75, -.75, 1.5, -1.5];
  if (natural) flankDepths.push(2.25, 3, 3.75, 4.5, 5.25, 6, 7, 8);
  for (const bay of bays) {
    const flank = (side: number, name: PropName, size: number, r: number, half = 0) => {
      for (const dz of flankDepths) {
        for (let u = 3.42 + (half || r) * size; u < 8.3; u += .38) {
          const x = bay.x + side * u * Math.cos(bay.yaw) + dz * Math.sin(bay.yaw);
          const z = bay.z - side * u * Math.sin(bay.yaw) + dz * Math.cos(bay.yaw);
          if (put(name, x, z, size, bay.yaw, r, half)) return;
        }
      }
    };
    for (const side of [-1, 1]) {
      if (bay.yaw < -1 && side > 0) continue;
      if (tier || side === 1 || (natural && bay.yaw < -1)) flank(side, 'prop_parasol', .68, .83);
      if (tier === 2 || side === -1) flank(side, 'prop_speaker_post', .82, .36);
      if (tier === 2 || (tier === 1 && side === 1)) flank(side, 'prop_bunting_strand', .78, .21, 1.74);
    }
  }

  // Score the outside bisector of actual incident edges, including forks.
  // This spreads bumpers over the strongest turns instead of the first IDs.
  const turns = new Map<number, { yaw: number; strength: number }>();
  if (isNaturalMap(track)) for (const [node, p] of points) {
    const neighbors = edges.flatMap(([a, b]) => a === p ? [b] : b === p ? [a] : []);
    if (neighbors.length < 2) continue;
    let dx = 0, dz = 0;
    for (const q of neighbors) {
      const length = Math.hypot(p[0] - q[0], p[2] - q[2]);
      if (!length) continue;
      dx += (p[0] - q[0]) / length;
      dz += (p[2] - q[2]) / length;
    }
    turns.set(node, { yaw: Math.atan2(dx, dz), strength: Math.hypot(dx, dz) });
  }
  const bends = turns.size ? [...turns.keys()].sort((a, b) => turns.get(b)!.strength - turns.get(a)!.strength) : [12, 15, 11, 16, 13, 14];
  let bumpers = 0, shrubs = 0;
  for (const n of bends) {
    const [x, , z] = points.get(n)!;
    const outward = turns.get(n)?.yaw ?? Math.atan2(x * .18, z);
    bend: for (const delta of [0, .45, -.45, .9, -.9, 1.35, -1.35, 1.8, -1.8, 2.25, -2.25, 2.7, -2.7, Math.PI]) {
      const yaw = outward + delta;
      for (const d of [1.45, 1.68, 1.94, 2.25, 2.78, 3.15, clearance + .16, clearance + .6]) {
        if (put('prop_corner_bumper', x + d * Math.sin(yaw), z + d * Math.cos(yaw), .85, yaw, .25, .89)) {
          bumpers++; break bend;
        }
      }
    }
    if (bumpers >= [2, 4, 6][tier]) break;
  }
  const ids = [...points.keys()];
  for (let i = 0; i < ids.length; i++) {
    const [x, , z] = points.get(ids[i * 7 % ids.length])!;
    const size = .58 + (i % 4) * .09;
    for (const d of [1.65, 1.95, 2.35, 2.8, 3.2, clearance + .4]) {
      const yaw = i * 2.4;
      if (put('prop_toy_shrub', x + d * Math.sin(yaw), z + d * Math.cos(yaw), size, yaw, .58)) { shrubs++; break; }
    }
    if (shrubs >= [3, 7, 14][tier]) break;
  }
  // Home uses a landscape-oriented board even on a narrow viewport.
  if (compact && !home) for (const p of [...props, ...rails]) {
    const [x, y, z] = p.position;
    p.position = [-z, y, x]; p.yaw -= Math.PI / 2;
  }
  return { props, rails };
}
