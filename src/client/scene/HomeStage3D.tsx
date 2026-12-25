import './asset-loading.js';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { StageSlot } from './PersistentStageHost.js';
import { markShadowDirty } from './shadow-cache.js';
import { scheduleLightingFrames } from './environment/lighting-demand.js';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { CinematicPostProcessing } from './CinematicPostProcessing.js';
import { CarnivalVenueEnhancements } from './carnival/CarnivalVenueEnhancements.js';
import { LeaderCrown } from './carnival/LeaderCrown.js';
import { DioramaStadium } from './DioramaStadium.js';
import { validateSceneAssemblyContract } from './environment/map-assembly.js';
import { StudioLightingV7 } from './StudioLightingV7.js';
import { ToyCharacter } from './ToyCharacter.js';
import { boardBounds, boardPoint } from './math.js';
import { showcaseFitDistance, showcaseFraming } from './home-showcase-camera.js';
import { evaluateHomeShowcase, STATIC_FRAME_SECONDS, type ShowcaseAnimation } from './home-showcase.js';

type Frame = ReturnType<typeof evaluateHomeShowcase>;
export type ShowcaseTicker = Pick<Frame, 'tickerText' | 'spotlightCharacterId'>;
interface Props {
  squad: readonly string[];
  lowQuality: boolean;
  reduceMotion: boolean;
  paused: boolean;
  hovered: string | null;
  onDetail: (id: string) => void;
  onHover: (id: string | null) => void;
  onTicker: (ticker: ShowcaseTicker) => void;
  onFailure?: () => void;
  onUnavailable: () => void;
  onReady: () => void;
}
const homeTrack = 'mild';
const homeAssembly = validateSceneAssemblyContract(homeTrack, 'home');
const extent = boardBounds(homeTrack);
const finish = boardPoint(30, false, homeTrack);
const confettiColors = ['#f44735', '#ffda27', '#254de4', '#b5d66b', '#f6a8d0'];
const particleCount = 65;
const compactQuery = '(max-width: 640px)';
const landscapeQuery = '(orientation: landscape) and (max-height: 600px)';
function subscribeViewport(update: () => void) {
  const media = [matchMedia(compactQuery), matchMedia(landscapeQuery)];
  media.forEach(query => query.addEventListener('change', update));
  return () => media.forEach(query => query.removeEventListener('change', update));
}
function viewport() {
  return matchMedia(landscapeQuery).matches ? 'landscape' : matchMedia(compactQuery).matches ? 'compact' : 'wide';
}

const systemMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function subscribeMotion(update: () => void) {
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  media.addEventListener('change', update);
  return () => media.removeEventListener('change', update);
}

function FinishConfetti({ time, frame }: { time: RefObject<number>; frame: RefObject<Frame> }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const transform = useMemo(() => new THREE.Object3D(), []);
  useLayoutEffect(() => {
    const target = mesh.current!;
    for (let i = 0; i < particleCount; i++) target.setColorAt(i, new THREE.Color(confettiColors[i % confettiColors.length]));
    target.instanceColor!.needsUpdate = true;
  }, []);
  useFrame(() => {
    const target = mesh.current!;
    target.visible = frame.current.celebrating;
    if (!target.visible) return;
    const t = time.current % 24 - 20;
    const envelope = Math.min(1, t * 3, (4 - t) * 2);
    for (let i = 0; i < particleCount; i++) {
      const drop = (t * .65 + i * .618) % 1;
      transform.position.set(Math.sin(i * 17) * 1.85 + Math.sin(i + t) * .38, 4 - drop * 3.7, Math.cos(i * 11) * 1.1);
      transform.rotation.set(i + t * 2, drop * 7, i - t);
      transform.scale.setScalar(envelope * Math.sin(drop * Math.PI));
      transform.updateMatrix();
      target.setMatrixAt(i, transform.matrix);
    }
    target.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh userData={{ gtaoExclude: true }} receiveShadow raycast={()=>{}} ref={mesh} args={[undefined, undefined, particleCount]} position={finish} visible={false} frustumCulled={false}>
    <boxGeometry args={[.12, .035, .07]} /><meshStandardMaterial roughness={0.34} metalness={0.14} side={THREE.DoubleSide} />
  </instancedMesh>;
}

// One upright crown follows the sampled leader without re-rendering the squad.
function ShowcaseCrown({ frame, paused, reduceMotion }: Pick<Props, 'paused' | 'reduceMotion'> & { frame: RefObject<Frame> }) {
  const anchor = useRef<THREE.Group>(null);
  useFrame(() => {
    const runner = frame.current.racers.find(r => r.leading);
    if (!anchor.current) return;
    anchor.current.visible = !!runner && runner.tileProgress >= 1;
    if (runner) anchor.current.position.fromArray(runner.position);
  });
  return <group ref={anchor} visible={false} raycast={() => {}}>
    <LeaderCrown showcase paused={paused} reducedMotion={reduceMotion} />
  </group>;
}

function Runner({ index, frame, dragged, characterId, paused, reduceMotion, lowQuality, hovered, onDetail, onHover }: Pick<Props, 'paused' | 'reduceMotion' | 'lowQuality' | 'hovered' | 'onDetail' | 'onHover'> & {
  index: number; frame: RefObject<Frame>; dragged: RefObject<boolean>; characterId: string;
}) {
  const group = useRef<THREE.Group>(null);
  const halo = useRef<THREE.MeshBasicMaterial>(null);
  const initial = frame.current.racers[index];
  const [animation, setAnimation] = useState<ShowcaseAnimation>(initial.animation);
  const lastAnimation = useRef(animation);
  useFrame(() => {
    const state = frame.current.racers[index];
    group.current!.position.fromArray(state.position);
    group.current!.rotation.set(state.pitch, state.yaw, state.roll, 'YXZ');
    halo.current!.opacity = hovered === characterId || frame.current.spotlightCharacterId === characterId ? .92 : .35;
    if (state.animation !== lastAnimation.current) {
      lastAnimation.current = state.animation;
      setAnimation(state.animation);
    }
  });
  return <group ref={group} position={initial.position}>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position-y={.014}>
      <ringGeometry args={[.35, .46, 24]} /><meshBasicMaterial ref={halo} color={initial.color} transparent depthWrite={false} />
    </mesh>
    <ToyCharacter characterId={characterId} color={initial.color} lowQuality={lowQuality} castShadow={!lowQuality}
      animation={animation === 'skill' ? 'cast' : animation} paused={paused || reduceMotion} motionEnabled={!reduceMotion} />
    <mesh position-y={.72} onPointerOver={event => { event.stopPropagation(); onHover(characterId); }}
      onPointerOut={() => onHover(null)} onClick={event => {
        event.stopPropagation();
        if (!dragged.current && event.delta < 6) onDetail(characterId);
      }}>
      <cylinderGeometry args={[.52, .52, 1.55, 10]} /><meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
  </group>;
}

function Performance(props: Props & { layout: ReturnType<typeof viewport> }) {
  const { squad, paused, reduceMotion, layout, onUnavailable, onReady, onTicker } = props;
  const { gl, camera, size, invalidate } = useThree();
  useEffect(() => {
    if (!paused && !reduceMotion) return scheduleLightingFrames(invalidate, 1000 / 30);
  }, [paused, reduceMotion, invalidate]);
  useLayoutEffect(() => { invalidate(); }, [props.hovered, invalidate]);
  const time = useRef(0);
  const previousFrameAt = useRef<number | null>(null);
  useLayoutEffect(() => { previousFrameAt.current = null; }, [paused, reduceMotion]);
  const frame = useRef(useMemo(() => evaluateHomeShowcase(reduceMotion ? STATIC_FRAME_SECONDS : 0, squad), [squad, reduceMotion]));
  const lastTicker = useRef<ShowcaseTicker | null>(null);
  useLayoutEffect(() => {
    const next = evaluateHomeShowcase(reduceMotion ? STATIC_FRAME_SECONDS : time.current, squad);
    frame.current = next;
    if (next.tickerText !== lastTicker.current?.tickerText || next.spotlightCharacterId !== lastTicker.current?.spotlightCharacterId) {
      lastTicker.current = { tickerText: next.tickerText, spotlightCharacterId: next.spotlightCharacterId };
      onTicker(lastTicker.current);
    }
    invalidate();
  }, [squad, reduceMotion, invalidate, onTicker]);
  const target = useMemo(() => new THREE.Vector3(), []);
  const cameraDistance = useRef(0);
  const framing = useMemo(() => showcaseFraming(layout, size.width, size.height), [layout, size.width, size.height]);
  const manual = useRef({ yaw: 0, pitch: 0, zoom: 1, until: 0, swing: 0 });
  const dragged = useRef(false);

  useEffect(() => {
    const canvas = gl.domElement;
    const lost = (event: Event) => { event.preventDefault(); onUnavailable(); };
    const restored = () => { onReady(); invalidate(); };
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', restored);
    if (gl.getContext().isContextLost()) onUnavailable(); else onReady();
    return () => {
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', restored);
    };
  }, [gl, onUnavailable, onReady, invalidate]);

  useEffect(() => {
    if (paused) return;
    const canvas = gl.domElement;
    let pointer: { id: number; x: number; y: number; yaw: number; pitch: number } | undefined;
    const down = (e: PointerEvent) => {
      if (!e.isPrimary || e.button !== 0) return;
      dragged.current = false;
      pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: manual.current.yaw, pitch: manual.current.pitch };
      canvas.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!pointer || e.pointerId !== pointer.id) return;
      const dx = e.clientX - pointer.x, dy = e.clientY - pointer.y;
      if (Math.hypot(dx, dy) >= 6) dragged.current = true;
      if (!dragged.current) return;
      manual.current.yaw = THREE.MathUtils.clamp(pointer.yaw - dx * .005, -.72, .72);
      manual.current.pitch = THREE.MathUtils.clamp(pointer.pitch + dy * .003, -.14, .18);
      manual.current.until = performance.now() + 6000;
      invalidate();
    };
    const end = (e: PointerEvent) => { if (pointer?.id === e.pointerId) pointer = undefined; };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      manual.current.zoom = THREE.MathUtils.clamp(manual.current.zoom * Math.exp(THREE.MathUtils.clamp(e.deltaY, -180, 180) * .001), .85, 1.25);
      manual.current.until = performance.now() + 6000;
      invalidate();
    };
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('lostpointercapture', end);
    canvas.addEventListener('wheel', wheel, { passive: false });
    return () => {
      if (pointer && canvas.hasPointerCapture(pointer.id)) canvas.releasePointerCapture(pointer.id);
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('lostpointercapture', end);
      canvas.removeEventListener('wheel', wheel);
    };
  }, [gl, paused, invalidate]);

  useLayoutEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera) || !size.width || !size.height) return;
    camera.fov = framing.fov;
    // Offset the projection centre to reserve the measured canvas proportions
    // for the dock, without raising the camera or shrinking the toys.
    camera.setViewOffset(size.width, size.height, framing.offsetX, framing.offsetY, size.width, size.height);
    invalidate();
    return () => { camera.clearViewOffset(); };
  }, [camera, framing, size.width, size.height, invalidate]);

  useFrame(({ scene }, delta) => {
    if (!paused && !reduceMotion) markShadowDirty(scene);
    const dt = Math.min(delta, .08);
    const now = performance.now();
    if (!paused && !reduceMotion) {
      if (previousFrameAt.current !== null) time.current = (time.current + (now - previousFrameAt.current) / 1000) % 24;
      previousFrameAt.current = now;
    }
    const t = reduceMotion ? STATIC_FRAME_SECONDS : time.current;
    const state = evaluateHomeShowcase(t, squad);
    frame.current = state;
    if (state.tickerText !== lastTicker.current?.tickerText || state.spotlightCharacterId !== lastTicker.current?.spotlightCharacterId) {
      lastTicker.current = { tickerText: state.tickerText, spotlightCharacterId: state.spotlightCharacterId };
      onTicker(lastTicker.current);
    }
    const damping = 1 - Math.exp(-dt * 6);
    if (!cameraDistance.current || reduceMotion) target.fromArray(state.focusPoint);
    else {
      target.x = THREE.MathUtils.lerp(target.x, state.focusPoint[0], damping);
      target.z = THREE.MathUtils.lerp(target.z, state.focusPoint[2], damping);
    }
    const m = manual.current;
    const automatic = now > m.until && !paused && !reduceMotion;
    if (automatic) {
      m.yaw *= 1 - damping * .4;
      m.pitch *= 1 - damping * .4;
      m.zoom = THREE.MathUtils.lerp(m.zoom, 1, damping * .4);
    }
    m.swing = THREE.MathUtils.lerp(m.swing, automatic ? .055 * Math.sin(t * Math.PI / 12) : 0, reduceMotion ? 1 : damping);
    const yaw = .34 + m.yaw + m.swing, elevation = .61 + m.pitch;
    const fit = showcaseFitDistance(state.racers, target, yaw, elevation, framing);
    const desired = Math.max(fit * 1.08, framing.restDistance) * m.zoom;
    const distance = !cameraDistance.current || reduceMotion ? Math.max(fit, desired) :
      Math.max(fit, THREE.MathUtils.lerp(cameraDistance.current, desired, damping * .55));
    cameraDistance.current = distance;
    camera.position.set(target.x + distance * Math.cos(elevation) * Math.sin(yaw), target.y + distance * Math.sin(elevation),
      target.z + distance * Math.cos(elevation) * Math.cos(yaw));
    camera.lookAt(target);
  }, -1);

  const compact = layout === 'compact';
  return <>
    {(homeAssembly.stadiumBuilder === 'diorama' || homeAssembly.fallbackStadium === 'diorama') && <DioramaStadium environmentReady={false} compact={false} labelCompact={compact} paused={paused} reducedMotion={reduceMotion} celebrating={frame} track={homeTrack} lowQuality={props.lowQuality} racers={[]} showTallDecor={true} />}
    <CarnivalVenueEnhancements track="mild" mode="home" compact={compact} lowQuality={props.lowQuality}
      paused={paused} reducedMotion={reduceMotion} celebrating={frame}/>
    <ShowcaseCrown {...{ frame, paused, reduceMotion }} />
    {squad.map((id, index) => <Runner key={id} {...props} characterId={id} index={index} frame={frame} dragged={dragged} />)}
    {!reduceMotion && !props.lowQuality && !paused && <FinishConfetti time={time} frame={frame} />}
  </>;
}

export default function HomeStage3D(props: Props) {
  const layout = useSyncExternalStore(subscribeViewport, viewport);
  const compact = layout === 'compact';
  const { lowQuality } = props;
  const systemReduceMotion = useSyncExternalStore(subscribeMotion, systemMotion);
  const reduceMotion = props.reduceMotion || systemReduceMotion;
  return <StageSlot mode="home" lowQuality={lowQuality} compact={compact} frameloop="demand"
    onFailure={props.onFailure ?? props.onUnavailable} retry={props.onFailure ?? props.onUnavailable}>
    {homeAssembly.lightingRig === 'studio-day' && <StudioLightingV7 compact={compact} lowQuality={lowQuality} mode="day" stadiumLights={false} boardExtent={extent} />}
    <CinematicPostProcessing cameraMode="perspective" lowQuality={lowQuality} compact={compact} reducedMotion={reduceMotion} />
    <Performance {...props} reduceMotion={reduceMotion} layout={layout} />
  </StageSlot>;
}
