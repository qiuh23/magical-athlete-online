import { useLayoutEffect, useMemo, useRef } from 'react';
import { Billboard } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Color, DoubleSide, Group, InstancedMesh, MathUtils, MeshBasicMaterial, Object3D, Path, Shape, Vector2 } from 'three';
import { TRACKS, type TrackId } from '../../shared/tracks.js';
import type { Racer } from '../../shared/types.js';
import type { PresentationBeat } from '../presentation.js';
import { displayTripFallProgress, pawnFallPose } from './pawn-fall.js';
import type { VenueProp } from './carnival/venue-layout.js';
import { pawnOccupancy } from './camera.js';
import { boardPoint, trackMovementDistance } from './math.js';
import { wallPresentationClock, type PresentationClock } from '../presentation-clock.js';
import { raceEffectDescriptors, type MarkerKind, type RaceEffectMarker, type RacePathMark } from './race-effects.js';

const colors: Record<MarkerKind, string> = { trip: '#f56650', recover: '#218f79', score: '#e7a92c', finish: '#e7a92c', warp: '#9471ca', swap: '#cf6ba8', skill: '#369fbb', eliminate: '#75697f' };
const polygon = (points: [number, number][]) => new Shape(points.map(([x, y]) => new Vector2(x, y)));

function glyph(kind: MarkerKind): Shape[] {
  if (kind === 'trip') return [polygon([[-.045, -.055], [.045, -.055], [.065, .23], [-.065, .23]]), polygon([[-.045, -.19], [.045, -.19], [.045, -.1], [-.045, -.1]])];
  if (kind === 'recover') return [polygon([[-.055, -.21], [.055, -.21], [.055, .05], [.19, .05], [0, .25], [-.19, .05], [-.055, .05]])];
  if (kind === 'warp') {
    const diamond = polygon([[0, .25], [.22, 0], [0, -.25], [-.22, 0]]);
    const hole = new Path(); hole.moveTo(0, .12); hole.lineTo(-.105, 0); hole.lineTo(0, -.12); hole.lineTo(.105, 0); hole.closePath(); diamond.holes.push(hole);
    return [diamond];
  }
  if (kind === 'swap') return [polygon([[-.24, .07], [.08, .07], [.08, -.01], [.25, .13], [.08, .27], [.08, .19], [-.24, .19]]), polygon([[.24, -.07], [-.08, -.07], [-.08, .01], [-.25, -.13], [-.08, -.27], [-.08, -.19], [.24, -.19]])];
  if (kind === 'eliminate') return [polygon([[-.21, .14], [-.14, .21], [.21, -.14], [.14, -.21]]), polygon([[-.21, -.14], [-.14, -.21], [.21, .14], [.14, .21]])];
  const points: [number, number][] = [];
  const rays = kind === 'skill' ? 4 : 5;
  for (let index = 0; index < rays * 2; index++) {
    const angle = Math.PI / 2 + index * Math.PI / rays, radius = index % 2 ? .105 : .25;
    points.push([Math.cos(angle) * radius, Math.sin(angle) * radius]);
  }
  return [polygon(points)];
}

function Marker({ tripContact, clock, track, marker, racers, compact, startedAt, durationMs, reducedMotion, lowQuality }: { tripContact?:{targets:ReadonlySet<string>;hit:(id:string)=>number|undefined};clock: PresentationClock; track: TrackId; marker: RaceEffectMarker; racers: Racer[]; compact: boolean; startedAt: number; durationMs: number; reducedMotion: boolean; lowQuality: boolean }) {
  const root = useRef<Group>(null), pulse = useRef<Group>(null), badge = useRef<Group>(null), particles = useRef<InstancedMesh>(null);
  const materials = useRef<(MeshBasicMaterial | null)[]>([]);
  const dummy = useMemo(() => new Object3D(), []);
  const shapes = useMemo(() => glyph(marker.kind), [marker.kind]);
  const racer = racers.find(value => value.id === marker.racerId)!;
  const offset = pawnOccupancy(racer, racers, marker.position, compact, track);
  const point = boardPoint(marker.position, compact, track);
  const color = colors[marker.kind];
  const celebrate = !lowQuality && !reducedMotion && ['score', 'finish', 'trip'].includes(marker.kind);
  useFrame(() => {
    if (!root.current) return;
    const raw = MathUtils.clamp((clock.now() - startedAt) / Math.max(1, durationMs), 0, 1),contact=marker.kind==='trip'&&tripContact?.targets.has(marker.racerId),hit=contact?tripContact?.hit(marker.racerId):undefined;
    const t=contact?(hit===undefined?0:MathUtils.clamp((raw-hit)/(1-hit),0,1)):raw;
    let alpha = reducedMotion ? .92 : Math.min(1, t * 8) * Math.min(1, (1 - t) * 5);
    if (!reducedMotion && marker.endpoint) alpha *= marker.endpoint === 'departure' ? 1 - MathUtils.smoothstep(t, .25, .7) : MathUtils.smoothstep(t, .25, .6);
    root.current.visible = reducedMotion || alpha > .005;
    if (pulse.current) pulse.current.scale.setScalar(reducedMotion ? 1 : .8 + t * .65);
    if (badge.current) badge.current.position.y = reducedMotion ? 0 : Math.sin(t * Math.PI) * .25;
    materials.current.forEach((material, index) => { if (material) material.opacity = alpha * (index === 0 ? .68 : 1); });
    if (particles.current) {
      for (let index = 0; index < 4; index++) {
        const angle = index * Math.PI * .5 + .4, radius = .3 + t * .6;
        dummy.position.set(Math.cos(angle) * radius, .45 + Math.sin(t * Math.PI) * .75 + index * .09, Math.sin(angle) * radius);
        dummy.scale.setScalar(.045 * (1 - t * .5)); dummy.updateMatrix(); particles.current.setMatrixAt(index, dummy.matrix);
      }
      particles.current.instanceMatrix.needsUpdate = true;
    }
  });
  return <group userData={{ gtaoExclude: true }} ref={root} position={[point[0] + offset.x, point[1] + .015, point[2] + offset.z]}>
    <group ref={pulse}><mesh rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[.33 * offset.scale + .07, .33 * offset.scale + .13, lowQuality ? 16 : 32]} /><meshBasicMaterial ref={material => { materials.current[0] = material; }} color={color} transparent depthWrite={false} side={DoubleSide} toneMapped={false} /></mesh></group>
    <Billboard position={[0, .4 + 1.2 * offset.scale, 0]}><group ref={badge}>
      <mesh><circleGeometry args={[.34, lowQuality ? 16 : 24]} /><meshBasicMaterial ref={material => { materials.current[1] = material; }} color="#fff9e7" transparent depthWrite={false} toneMapped={false} /></mesh>
      <mesh position={[0, 0, .008]}><shapeGeometry args={[shapes]} /><meshBasicMaterial ref={material => { materials.current[2] = material; }} color={color} transparent depthWrite={false} toneMapped={false} /></mesh>
    </group></Billboard>
    {celebrate && <instancedMesh ref={particles} args={[undefined, undefined, 4]} frustumCulled={false}><sphereGeometry args={[1, 6, 4]} /><meshBasicMaterial ref={material => { materials.current[3] = material; }} color={color} transparent depthWrite={false} toneMapped={false} /></instancedMesh>}
  </group>;
}

function PathArrow({ clock, track, reversed, mark, compact, startedAt, durationMs, reducedMotion }: { clock: PresentationClock; track: TrackId; reversed: boolean; mark: RacePathMark; compact: boolean; startedAt: number; durationMs: number; reducedMotion: boolean }) {
  const root = useRef<Group>(null), material = useRef<MeshBasicMaterial>(null);
  const shape = useMemo(() => polygon([[-.14, -.11], [0, .06], [.14, -.11], [.14, .04], [0, .22], [-.14, .04]]), []);
  const point = boardPoint(mark.position, compact, track), previous = boardPoint(mark.previous, compact, track);
  useFrame(() => {
    if (!root.current || !material.current) return;
    const t = MathUtils.clamp((clock.now() - startedAt) / Math.max(1, durationMs), 0, 1);
    material.current.opacity = reducedMotion ? .8 : .75 * Math.min(1, (1 - t) * 5);
    root.current.visible = reducedMotion || t < 1;
  });
  return <group userData={{ gtaoExclude: true }} ref={root} position={[point[0], point[1] + .016, point[2]]} rotation={[0, Math.atan2(point[0] - previous[0], point[2] - previous[2]), 0]}><mesh rotation={[Math.PI / 2, 0, 0]}><shapeGeometry args={[shape]} /><meshBasicMaterial ref={material} color={trackMovementDistance(track, [mark.previous, mark.position], reversed) < 0 ? '#f56650' : '#43bca0'} transparent depthWrite={false} side={DoubleSide} toneMapped={false} /></mesh></group>;
}

type EffectTime = { clock: PresentationClock; startedAt: number; durationMs: number };
const beatTime = ({ clock, startedAt, durationMs }: EffectTime) => MathUtils.clamp((clock.now() - startedAt) / Math.max(1, durationMs), 0, 1);
const ignorePointer = () => {};
const paperColors = ['#f44735', '#ffda27', '#254de4', '#59b898', '#f6a8d0'].map(c => new Color(c));
const gold = new Color('#ffcf24'), coral = new Color('#ff543b');

function FinishConfettiBurst({ track, reversed, compact, lowQuality, venueProps, ...time }: EffectTime & {
  track: TrackId; reversed: boolean; compact: boolean; lowQuality: boolean; venueProps?: readonly VenueProp[];
}) {
  const mesh = useRef<InstancedMesh>(null);
  const dummy = useMemo(() => new Object3D(), []);
  const count = lowQuality ? 20 : compact ? 36 : 72;
  const pieces = useMemo(() => {
    const [x, y, z] = boardPoint(reversed ? 0 : TRACKS[track].finish, compact, track);
    const cannons = venueProps?.filter(p => p.name === 'prop_confetti_cannon');
    return Array.from({ length: count }, (_, i) => {
      const side = i % 2, sign = side ? 1 : -1;
      const cannon = cannons?.[side];
      // The authored bell is .32 forward and .62 high in prop space.
      const startX = cannon ? cannon.position[0] + Math.sin(cannon.yaw) * .32 * cannon.size : x + (compact ? 0 : sign * 1.9);
      const startZ = cannon ? cannon.position[2] + Math.cos(cannon.yaw) * .32 * cannon.size : z + (compact ? sign * 1.9 : 0);
      const startY = cannon ? cannon.position[1] + .62 * cannon.size : y + .45;
      return { startX, startY, startZ, dx: x - startX + 1.55 * Math.sin(i * 13.7), dz: z - startZ + 1.3 * Math.cos(i * 7.1),
        dy: y + .08 - startY, height: 2.5 + (i * .73 % 1) * 1.9, delay: (i * .37 % 1) * .12 };
    });
  }, [track, reversed, compact, count, venueProps]);
  useLayoutEffect(() => {
    const batch = mesh.current!;
    pieces.forEach((_, i) => batch.setColorAt(i, paperColors[i % paperColors.length]));
    batch.instanceColor!.needsUpdate = true;
  }, [pieces]);
  useFrame(() => {
    const batch = mesh.current!, t = beatTime(time);
    batch.visible = t > 0 && t < 1;
    if (!batch.visible) return;
    pieces.forEach(({ startX, startY, startZ, dx, dy, dz, height, delay }, i) => {
      const u = Math.max(0, (t - delay) / (1 - delay));
      const arc = 4 * u * (1 - u), drift = u * (1.7 - .7 * u);
      dummy.position.set(startX + dx * drift + .19 * arc * Math.sin(i + 14 * u),
        startY + dy * u + arc * height, startZ + dz * drift + .18 * arc * Math.cos(i + 11 * u));
      dummy.rotation.set(i + u * 9, i * 2 + u * 7, i + u * (i % 2 ? 13 : -13));
      dummy.scale.setScalar(Math.min(1, u * 18, (1 - u) * 7));
      dummy.updateMatrix();
      batch.setMatrixAt(i, dummy.matrix);
    });
    batch.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh userData={{ gtaoExclude: true }} ref={mesh} raycast={ignorePointer} args={[undefined, undefined, count]} receiveShadow={!lowQuality} frustumCulled={false}>
    <boxGeometry args={[.17, .018, .078]} /><meshStandardMaterial roughness={0.34} metalness={0.14} side={DoubleSide} />
  </instancedMesh>;
}

function effectAnchor(racer: Racer, racers: Racer[], track: TrackId, compact: boolean) {
  const [x, y, z] = boardPoint(racer.position, compact, track);
  const offset = pawnOccupancy(racer, racers, racer.position, compact, track);
  return { id: racer.id, x: x + offset.x, y, z: z + offset.z, scale: offset.scale };
}
type Anchors = { anchors: ReturnType<typeof effectAnchor>[] };

function LandingDustPuffs({ anchors, ...time }: EffectTime & Anchors) {
  const mesh = useRef<InstancedMesh>(null);
  const dummy = useMemo(() => new Object3D(), []);
  useFrame(() => {
    const batch = mesh.current!, t = beatTime(time);
    batch.visible = t > .68 && t < 1;
    const u = (t - .68) / .32;
    if (!batch.visible) return;
    anchors.forEach(({ x, y, z, scale }, index) => {
      const radius = scale * (.32 + .38 * u);
      for (let i = 0; i < 6; i++) {
        const angle = i * Math.PI / 3 + index;
        const size = scale * (.11 + .024 * (i % 2)) * Math.sin(Math.PI * u) ** 2;
        dummy.position.set(x + radius * Math.cos(angle), y + .025 + size * .75, z + radius * Math.sin(angle));
        dummy.scale.set(size, size * .77, size);
        dummy.updateMatrix();
        batch.setMatrixAt(index * 6 + i, dummy.matrix);
      }
    });
    batch.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh userData={{ gtaoExclude: true }} ref={mesh} raycast={ignorePointer} args={[undefined, undefined, anchors.length * 6]} frustumCulled={false}>
    <sphereGeometry args={[1, 8, 6]} /><meshStandardMaterial color="#fff2d5" roughness={.94} />
  </instancedMesh>;
}

function DizzyStarRing({ anchors, tripContact, lowQuality, ...time }: EffectTime & Anchors & Pick<RaceEffectsProps, 'tripContact' | 'lowQuality'>) {
  const mesh = useRef<InstancedMesh>(null);
  const dummy = useMemo(() => new Object3D(), []);
  const star = useMemo(() => glyph('finish')[0], []);
  const bevel = useMemo(() => ({ depth: .07, bevelEnabled: !lowQuality, bevelThickness: .016, bevelSize: .014, bevelSegments: 1 }), [lowQuality]);
  const rays = lowQuality ? 6 : 12;
  useFrame(({ camera }) => {
    const batch = mesh.current!, raw = beatTime(time);
    let count = 0;
    const stamp = (color: Color) => {
      dummy.updateMatrix();
      batch.setMatrixAt(count, dummy.matrix);
      batch.setColorAt(count++, color);
    };
    for (const { id, x, y, z, scale } of anchors) {
      const contact = tripContact?.targets.has(id);
      const hit = contact ? tripContact?.hit(id) : 0;
      if (hit === undefined || !Number.isFinite(hit) || raw < hit || raw >= 1) continue;
      const t = (raw - hit) / (1 - hit);
      const fall = pawnFallPose(contact ? displayTripFallProgress(raw, hit) : raw, 'trip');
      const headY = y + scale * (fall.lift + .94 * Math.cos(fall.tilt) + .36);
      const headZ = z + scale * .86 * Math.sin(fall.tilt);
      for (let i = 0; i < 3; i++) {
        const angle = 2 * Math.PI * (i / 3 + t * 1.25);
        dummy.position.set(x + .44 * scale * Math.cos(angle),
          headY + scale * (.105 * Math.cos(angle) + .045 * Math.sin(angle * 2 + 9 * t)),
          headZ + .35 * scale * Math.sin(angle));
        dummy.quaternion.copy(camera.quaternion);
        dummy.rotateZ(.32 * Math.sin(angle * 2));
        dummy.scale.setScalar(.48 * scale * Math.min(1, t * 10, (1 - t) * 6));
        stamp(gold);
      }
      // Stretch the same beveled stars into sharp radial flashes in this batch.
      if (t < .32) for (let i = 0; i < rays; i++) {
        const u = t / .32, angle = 2 * Math.PI * i / rays, radius = scale * (.38 + .44 * u);
        dummy.position.set(x + radius * Math.sin(angle), y + scale * .27, z + radius * Math.cos(angle));
        dummy.rotation.set(Math.PI / 2, angle, 0, 'YXZ');
        dummy.scale.set(.14, .88, .6).multiplyScalar(scale * (1 - u * u));
        stamp(i % 2 ? coral : gold);
      }
    }
    batch.visible = count > 0;
    batch.count = count;
    if (count) {
      batch.instanceMatrix.needsUpdate = true;
      batch.instanceColor!.needsUpdate = true;
    }
  });
  return <instancedMesh userData={{ gtaoExclude: true }} ref={mesh} raycast={ignorePointer} args={[undefined, undefined, anchors.length * (3 + rays)]} frustumCulled={false}>
    <extrudeGeometry args={[star, bevel]} />
    <meshStandardMaterial roughness={.35} emissive="#6a3800" emissiveIntensity={.32} />
  </instancedMesh>;
}

export interface RaceEffectsProps {
  venueProps?: readonly VenueProp[];
  tripContact?: { targets: ReadonlySet<string>; hit: (id: string) => number | undefined };
  clock?: PresentationClock;
  track?: TrackId;
  reversed?: boolean;
  beat?: PresentationBeat;
  racers: Racer[];
  compact: boolean;
  startedAt: number;
  durationMs: number;
  reducedMotion: boolean;
  lowQuality?: boolean;
}

/** Transient scene accents never alter confirmed playback or game timing. */
export function RaceEffects({ venueProps, tripContact, clock = wallPresentationClock, track = 'mild', reversed = false, beat, racers, compact, startedAt, durationMs, reducedMotion, lowQuality = false }: RaceEffectsProps) {
  const descriptors = useMemo(() => raceEffectDescriptors(beat, racers), [beat, racers]);
  const destinations = useMemo(() => racers.map(racer => ({ ...racer, position: beat?.motions.find(motion => motion.racerId === racer.id)?.to ?? racer.position })), [beat, racers]);
  const arrivals = useMemo(() => reducedMotion || lowQuality ? [] : destinations
    .filter(r => !r.eliminated && beat?.motions.some(m => m.racerId === r.id && m.from !== m.to))
    .map(r => effectAnchor(r, destinations, track, compact)), [destinations, beat, track, compact, reducedMotion, lowQuality]);
  const trips = useMemo(() => reducedMotion ? [] : descriptors.markers.filter(m => m.kind === 'trip')
    .map(m => effectAnchor(racers.find(r => r.id === m.racerId)!, racers, track, compact)),
    [descriptors, racers, track, compact, reducedMotion]);
  const finish = beat?.kind === 'finish' || beat?.events.some(e => e.type === 'finish');
  const time = { clock, startedAt, durationMs };
  return <group name="confirmed-race-effects">
    {finish && !reducedMotion && <FinishConfettiBurst {...time} {...{ venueProps, track, compact, reversed, lowQuality }} />}
    {arrivals.length > 0 && <LandingDustPuffs {...time} anchors={arrivals} />}
    {trips.length > 0 && <DizzyStarRing {...time} anchors={trips} {...{ tripContact, lowQuality }} />}
    {descriptors.markers.map(marker => <Marker key={`${beat?.key}:${marker.racerId}:${marker.endpoint ?? 'status'}`} tripContact={tripContact} marker={marker} racers={marker.endpoint === 'arrival' ? destinations : racers} {...{ clock, track, compact, startedAt, durationMs, reducedMotion, lowQuality }} />)}
    {descriptors.path.map((mark, index) => <PathArrow key={`${beat?.key}:${index}`} mark={mark} {...{ clock, track, reversed, compact, startedAt, durationMs, reducedMotion }} />)}
  </group>;
}
