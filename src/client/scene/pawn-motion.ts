import { TRACKS, type TrackId } from '../../shared/tracks.js';
import type { Racer } from '../../shared/types.js';
import { pawnOccupancy } from './camera.js';
import { expansionTileSize } from './expansion-layout.js';
import { boardPoint, TILE } from './math.js';
import { bridgeProfile } from './bridges-layout.js';
import { CatmullRomCurve3, CurvePath, LineCurve3, Vector3 } from 'three';

/** Centripetal curves pass through the confirmed cell centres, without cutting
 * a U-turn across the board. Arc-length sampling keeps each stride even. */
export function pawnRoute(points: readonly (readonly number[])[], linear = false) {
  const route = points.map(point => new Vector3(point[0], point[1] ?? 0, point[2]));
  if (route.length === 1) route.push(route[0]!.clone());
  if (linear) {
    const path = new CurvePath<Vector3>();
    for (let i = 1; i < route.length; i++) {
      const leg = bridgeProfile(route[i - 1]!.toArray(), route[i]!.toArray());
      for (let j = 1; j < leg.length; j++) path.add(new LineCurve3(new Vector3(...leg[j - 1]!), new Vector3(...leg[j]!)));
    }
    return Object.assign(path, { points: route });
  }
  return new CatmullRomCurve3(route, false, 'centripetal');
}
export function strideProgress(t: number) {
  const value = Math.max(0, Math.min(1, t));
  return value * value * (3 - 2 * value);
}
export function strideLift(progress: number, steps: number) {
  // Squared sine lands with zero vertical velocity at every cell boundary.
  return Math.sin(progress * Math.max(1, steps) * Math.PI) ** 2 * .075;
}

export function overtakeWaypoints({ path, movingRacer, racers, compact, track, startOffset, endOffset, linear }: {
  path: readonly number[];
  movingRacer: Racer;
  racers: readonly Racer[];
  compact: boolean;
  track: TrackId;
  startOffset: { x: number; z: number };
  endOffset: { x: number; z: number };
  linear?: boolean;
}): [number, number, number][] {
  const points = path.map(node => boardPoint(node, compact, track));
  const roster = [...racers];
  let side = 0;
  for (let i = 0; i < movingRacer.id.length; i++) side ^= movingRacer.id.charCodeAt(i);
  return points.map(([x, y, z], index) => {
    if (index === 0) return [x + startOffset.x, y, z + startOffset.z];
    if (index === points.length - 1) return [x + endOffset.x, y, z + endOffset.z];
    const residents = roster.filter(racer => racer.id !== movingRacer.id && !racer.eliminated && racer.position === path[index]);
    if (!residents.length) return [x, y, z];
    const prev = points[index - 1]!, next = points[index + 1]!;
    const dx = next[0] - prev[0], dz = next[2] - prev[2], length = Math.hypot(dx, dz);
    if (length < 1e-8) return [x, y, z];
    const nx = -dz / length, nz = dx / length;
    const residentSide = residents.reduce((sum, resident) => {
      const offset = pawnOccupancy(resident, roster, path[index]!, compact, track);
      return sum + offset.x * nx + offset.z * nz;
    }, 0) / residents.length;
    const sign = Math.abs(residentSide) > 1e-6 ? -Math.sign(residentSide) : side % 2 ? 1 : -1;
    // Keep short or diagonal links inside the tile corridor while giving wide
    // open lanes enough lateral + subtle vertical hop clearance over resident bases.
    const tileSize = TRACKS[track].nodes ? expansionTileSize(track, path[index]!) : TILE;
    const narrow = linear || track === 'bridges';
    const radius = Math.min(tileSize, Math.hypot(x - prev[0], z - prev[2]), Math.hypot(next[0] - x, next[2] - z)) * (narrow ? .25 : .36);
    const shift = sign * Math.min(narrow ? .18 : .56, radius);
    const hopLift = .16;
    return [x + nx * shift, y + hopLift, z + nz * shift];
  });
}
