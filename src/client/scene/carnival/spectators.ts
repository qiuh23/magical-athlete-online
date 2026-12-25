import { InstancedMesh, Matrix4 } from 'three';
import type { TrackId } from '../../../shared/tracks.js';
import type { Racer } from '../../../shared/types.js';
import { detectOvertakeBeat } from './leader.js';
import type { PresentationBeat } from '../../presentation.js';

export type Celebration = boolean | { readonly current: { celebrating: boolean } };
export interface CrowdMotion {
  beat?: PresentationBeat;
  paused?: boolean;
  reducedMotion?: boolean;
  celebrating?: Celebration;
  celebrationProgress?: () => number;
}
export function isCelebrating(value?: Celebration) {
  return typeof value === 'object' ? value.current.celebrating : !!value;
}
export function overtaking(track: TrackId, beat: PresentationBeat | undefined, racers: Racer[], reversed = false) {
  return detectOvertakeBeat(beat, racers, track, reversed);
}
export function crowdTime(motion: CrowdMotion, loop: string, elapsed: number) {
  // Only Home supplies the live showcase frame ref. Idle race frames stay at rest.
  const showcase = loop === 'demand' && typeof motion.celebrating === 'object';
  if ((loop !== 'always' && !showcase) || motion.paused || motion.reducedMotion) return undefined;
  // Even accelerated beats get a complete wave and both cannon kicks.
  return motion.celebrationProgress?.() ?? elapsed;
}
export function cheering({ beat, celebrating }: CrowdMotion) {
  return isCelebrating(celebrating) || !!beat && (['finish', 'score', 'skill'].includes(beat.kind) || beat.events.some(e => e.type === 'finish'));
}

export function crowdPose(time: number | undefined, cheer: boolean, bay: number) {
  const phase = (time ?? 0) * (cheer ? 10 : 4.6) + bay * 1.87;
  return {
    hop: time === undefined ? 0 : (cheer ? .11 : .04) * Math.sin(phase / 2) ** 2,
    tilt: time === undefined || !cheer ? 0 : .025 * Math.sin(phase),
  };
}

/** All primitives of one bay move around the same foot pivot. Keep the actual
 * Float32 rest matrices so switching to demand restores them bit for bit. */
export function spectatorWave(meshes: InstancedMesh[], pivots: Matrix4[]) {
  const batches: { mesh: InstancedMesh; base: Matrix4[] }[] = [];
  meshes.forEach(mesh => {
    const base = pivots.map((_, i) => { const m = new Matrix4(); mesh.getMatrixAt(i, m); return m; });
    batches.push({ mesh, base });
  });
  const inverse = pivots.map(p => p.clone().invert()), pose = new Matrix4(), result = new Matrix4(), tilt = new Matrix4();
  let resting = true;
  return (time: number | undefined, cheer: boolean) => {
    if (time === undefined && resting) return;
    resting = time === undefined;
    pivots.forEach((pivot, i) => {
      if (time !== undefined) {
        const { hop, tilt: angle } = crowdPose(time, cheer, i);
        pose.copy(pivot).multiply(tilt.makeRotationZ(angle)).multiply(inverse[i]);
        pose.elements[13] += hop;
      }
      for (const { mesh, base } of batches) mesh.setMatrixAt(i, resting ? base[i] : result.multiplyMatrices(pose, base[i]));
    });
    for (const { mesh } of batches) mesh.instanceMatrix.needsUpdate = true;
  };
}
