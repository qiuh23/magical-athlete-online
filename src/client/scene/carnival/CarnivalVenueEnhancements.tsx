import { useShadowCaster } from '../shadow-cache.js';
import { Component, Suspense, useEffect, useMemo, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { BoxGeometry, Mesh, MeshStandardMaterial, type Group } from 'three';
import { CARNIVAL_KIT_URLS } from '../preload-racetrack-assets.js';
import { crowdTime, cheering, type CrowdMotion } from './spectators.js';
import { planCarnivalVenue, type VenueOptions, type VenueProp } from './venue-layout.js';
import { venueBatches } from './batches.js';

type Props = VenueOptions & CrowdMotion & {
  activeAnchors?: ReadonlySet<string>;
  introProgress?: () => number;
  layout?: ReturnType<typeof planCarnivalVenue>;
};
export class DecorationBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? null : this.props.children; }
}

export function CarnivalVenueEnhancements(props: Props) {
  return <DecorationBoundary key={props.track}>
    <Suspense fallback={null}><Venue {...props} /></Suspense>
  </DecorationBoundary>;
}
function Venue(props: Props) {
  const { track, mode, compact, lowQuality, reversed, mechanismsActive, fallback, layout } = props;
  const plan = useMemo(() => layout ?? planCarnivalVenue({ track, mode, compact, lowQuality, reversed, mechanismsActive, fallback }),
    [layout, track, mode, compact, lowQuality, reversed, mechanismsActive, fallback]);
  return <>
    <Kit {...props} entries={plan.props} index={0} />
    {mechanismsActive && <DecorationBoundary><Suspense fallback={null}>
      <Kit {...props} entries={plan.props} index={1} />
    </Suspense></DecorationBoundary>}
  </>;
}

type Update = (time: number | undefined, fire: boolean, signal: number, active?: ReadonlySet<string>, waveTime?: number) => void;

export function buildCarnivalBatches(scene: Group, entries: VenueProp[], lowQuality: boolean) {
  const { root, batch, dummy, color, local, dispose } = venueBatches(lowQuality);
  const updates: Update[] = [];
  const gold = color.clone().set('#ffcf35');
  scene.updateMatrixWorld(true);
  const feet: { p: VenueProp; w: number; h: number; d: number; y: number }[] = [];
  const groupHeight = (p: VenueProp) => entries.find(q => q.anchor === p.anchor && q.name === 'mech_status_beacon')!.position[1] - p.position[1];
  for (const source of scene.children) {
    const group = entries.filter(p => p.name === source.name);
    if (!group.length) continue;
    for (const p of group) {
      const y = p.position[1];
      if (p.name === 'mech_hazard_collar') {
        const height = groupHeight(p);
        feet.push({ p, w: .122, h: height, d: .122, y: y + height / 2 });
        if (y > 0) feet.push({ p, w: .28, h: y + .92, d: .28, y: (y - .92) / 2 });
      } else if (p.edgePin) {
        // The original topology fallback has several narrower squares.
        feet.push({ p, w: .08, h: y + .92, d: .08, y: (y - .92) / 2 });
      }
    }
    source.traverse(node => {
      if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial)) return;
      const mesh = batch(node.name, node.geometry, group.length, node.material);
      const rest = group.map(p => {
        dummy.position.fromArray(p.position);
        dummy.rotation.set(0, p.yaw, 0);
        dummy.scale.setScalar(p.size);
        dummy.updateMatrix();
        return dummy.matrix.clone();
      });
      rest.forEach((m, i) => mesh.setMatrixAt(i, local.multiplyMatrices(m, node.matrixWorld)));
      const bunting = source.name === 'prop_bunting_strand';
      if (bunting || source.name === 'prop_confetti_cannon') {
        let moving = false;
        updates.push((time, fire, _signal, _active, waveTime) => {
          const animate = time !== undefined && (bunting || fire);
          if (!animate && !moving) return;
          moving = animate;
          rest.forEach((m, i) => {
            const angle = !animate ? 0 : bunting ? .038 * Math.sin(time * 2.6 + i * 1.7) : -.11 * Math.max(0, Math.sin((waveTime ?? time) * 12 + i * .45)) ** 6;
            local.makeRotationX(angle).premultiply(m).multiply(node.matrixWorld);
            mesh.setMatrixAt(i, local);
          });
          mesh.instanceMatrix.needsUpdate = true;
        });
      }
      if (node.name === 'mech_status_beacon_bulb') {
        mesh.material.color.set('#ffffff');
        mesh.material.emissive.set('#fff3ae');
        mesh.material.emissiveIntensity = .24;
        updates.push((time, _fire, _signal, active) => {
          group.forEach((p, i) => {
            const on = active?.has(p.anchor!);
            const pulse = time === undefined ? .5 : .5 + .5 * Math.sin(time * (on ? 13 : 2.6) + i);
            color.set(on ? '#ff4933' : '#64efc5').lerp(gold, on ? pulse : .35 * pulse);
            mesh.setColorAt(i, color.multiplyScalar(on ? 2 + 2 * pulse : .85 + .55 * pulse));
          });
          mesh.instanceColor!.needsUpdate = true;
        });
      }
      if (source.name === 'prop_start_light') {
        const lens = ['red', 'yellow', 'go'].indexOf(mesh.material.name);
        if (lens < 0) return;
        mesh.material.emissive.copy(mesh.material.color);
        updates.push((time, _fire, signal) => {
          const intensity = signal < 3 ? .68 + .72 * Math.sin(signal * Math.PI) ** 2
            : time === undefined ? .48 : .58 + .16 * Math.sin(time * 6);
          mesh.material.emissiveIntensity = lens === Math.min(2, Math.floor(signal)) ? intensity : 0;
        });
      }
    });
  }
  if (feet.length) {
    const bases = batch('carnival-footings', new BoxGeometry(), feet.length);
    bases.material.color.set('#34796e');
    feet.forEach(({ p, w, h, d, y }, i) => {
      dummy.position.set(p.position[0], y, p.position[2]);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      bases.setMatrixAt(i, dummy.matrix);
    });
  }
  // Only the cannons share the wave's beat phase. Flags and lights stay on
  // their continuous venue clock across adjacent celebrations.
  const sample: Update = (time, fire, signal, active, waveTime) => {
    for (const update of updates) update(time, fire, signal, active, waveTime);
  };
  sample(undefined, false, 3);
  return { root, sample, dispose };
}

function Kit(props: Props & { entries: VenueProp[]; index: 0 | 1 }) {
  const { entries, index, lowQuality, beat, activeAnchors } = props;
  const { scene } = useGLTF(CARNIVAL_KIT_URLS[index]);
  const kit = useMemo(() => buildCarnivalBatches(scene, entries, lowQuality), [scene, entries, lowQuality]);
  useShadowCaster(kit);
  useEffect(() => () => kit.dispose(), [kit]);
  useFrame(({ clock, frameloop }) => {
    const waveTime = crowdTime(props, frameloop, clock.elapsedTime);
    const fire = cheering(props);
    // Intro uses demand frames. Sample its existing presentation clock on
    // those frames, without starting an independent animation loop.
    const intro = beat?.kind === 'intro' && !props.paused && !props.reducedMotion;
    const signal = intro ? Math.min(2.999, 3 * Math.max(0, props.introProgress?.() ?? 0)) : 3;
    kit.sample(waveTime === undefined ? undefined : clock.elapsedTime, fire, signal, activeAnchors, waveTime);
  });
  return <primitive object={kit.root} dispose={null} />;
}
