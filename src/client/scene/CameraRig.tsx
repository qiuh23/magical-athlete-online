import { activeMechanismLayout } from './mechanisms/layout.js';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three/examples/jsm/controls/OrbitControls.js';
import type { TrackId } from '../../shared/tracks.js';
import type { Racer } from '../../shared/types.js';
import { cameraFocusPoints, cameraFrame, cameraRotationLimits, cameraStep, cameraView, MAX_CAMERA_ZOOM, shouldEngageManualCamera, type CameraFocus, type CameraSafeArea } from './camera.js';

interface Props {
  paused?: boolean;
  track?: TrackId;
  compact: boolean;
  reset: number;
  choiceFramingKey?: string;
  focus: CameraFocus;
  racers: Racer[];
  reducedMotion: boolean;
  onManual: () => void;
  onExploringChange?: (exploring: boolean) => void;
  root: RefObject<HTMLElement | null>;
  safeArea?: CameraSafeArea;
}

/** Demand-rendered follow camera. Manual pan/zoom remains untouched until reset. */
export function CameraRig({ paused = false, track = 'mild', compact, reset, choiceFramingKey, focus, racers, reducedMotion, onManual, onExploringChange, root, safeArea }: Props) {
  const { camera, size, invalidate, gl } = useThree();
  const controls = useRef<OrbitControlsImpl>(null);
  const userDrag = useRef(false);
  const resetting = useRef(false);
  const lastReset = useRef(reset);
  const manual = useRef(onManual);
  manual.current = onManual;
  const exploringChange = useRef(onExploringChange);
  exploringChange.current = onExploringChange;
  const target = useMemo(() => new THREE.Vector3(), []);
  const offset = useMemo(() => new THREE.Vector3(), []);
  const desiredOffset = useMemo(() => new THREE.Vector3(), []);
  const points = cameraFocusPoints(focus, racers, compact, track);
  const closeUp = focus.state === 'intro' && focus.ids.length === 1;
  const view = useMemo(() => cameraView(compact, closeUp), [compact, closeUp]);
  const limits = cameraRotationLimits(compact, closeUp);
  // Orthographic composition is unchanged; pull the eye back so the wide Bridges
  // overview cannot clip the tabletop through the near plane.
  const candidate=activeMechanismLayout(track).lift>0;
  const eyeDistance = candidate ? Math.max(3,activeMechanismLayout(track).scale*2) : track === 'bridges' ? 2.5 : 1;
  const frame = cameraFrame(focus.positions, compact, size.width, size.height, focus.state === 'overview', points, closeUp, track, safeArea);
  useEffect(() => {
    if (userDrag.current) return;
    const first = cameraFrame(focus.positions, compact, size.width, size.height, focus.state === 'overview', points, closeUp, track, safeArea);
    camera.position.set(first.x + view.offset[0]*eyeDistance, first.y + view.offset[1]*eyeDistance, first.z + view.offset[2]*eyeDistance);
    camera.up.set(0, 1, 0); camera.lookAt(first.x, first.y, first.z);
    if (camera instanceof THREE.OrthographicCamera) { camera.far = candidate ? 1000 : track === 'bridges' ? 200 : 100; camera.zoom = first.zoom; camera.updateProjectionMatrix(); }
    controls.current?.target.set(first.x, first.y, first.z); controls.current?.update();
    invalidate();
  }, [camera, compact, track]);
  useEffect(() => {
    if (reset === lastReset.current) return;
    lastReset.current = reset;
    userDrag.current = false;
    resetting.current = reset > 0;
    invalidate();
  }, [reset]);
  useEffect(() => {
    if (choiceFramingKey !== undefined) userDrag.current = false;
    invalidate();
  }, [choiceFramingKey]);
  useEffect(() => { invalidate(); }, [focus.state, focus.ids.join(','), frame.x, frame.y, frame.z, frame.zoom, eyeDistance, closeUp]);
  useEffect(() => {
    const element = gl.domElement;
    const pointers = new Map<number, { x: number; y: number }>();
    let dragged = false;
    let exploring = false;
    let wheelTimer: ReturnType<typeof setTimeout> | undefined;
    const updateExploring = () => {
      const next = (dragged && pointers.size > 0) || wheelTimer !== undefined;
      if (next === exploring) return;
      exploring = next;
      exploringChange.current?.(next);
    };
    const engage = (displacementPx: number, isZoomDelta = false) => {
      if (!shouldEngageManualCamera({ displacementPx, pointerCount: pointers.size, isZoomDelta })) return;
      if (!isZoomDelta) {
        dragged = true;
        updateExploring();
      }
      resetting.current = false;
      if (!userDrag.current) {
        userDrag.current = true;
        manual.current();
      }
    };
    const down = (event: PointerEvent) => {
      if (!pointers.size) dragged = false;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      engage(0);
    };
    const move = (event: PointerEvent) => {
      const start = pointers.get(event.pointerId);
      if (!start) return;
      engage(Math.hypot(event.clientX - start.x, event.clientY - start.y));
      if (!dragged) event.stopImmediatePropagation();
    };
    const up = (event: PointerEvent) => {
      pointers.delete(event.pointerId);
      updateExploring();
    };
    const wheel = (event: WheelEvent) => {
      if (event.deltaY === 0) return;
      engage(0, true);
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(() => {
        wheelTimer = undefined;
        updateExploring();
      }, 450);
      updateExploring();
    };
    const click = (event: MouseEvent) => {
      if (!dragged || !event.detail) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    element.addEventListener('pointerdown', down, true);
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    element.addEventListener('lostpointercapture', up, true);
    element.addEventListener('wheel', wheel, { capture: true, passive: true });
    element.addEventListener('click', click, true);
    return () => {
      clearTimeout(wheelTimer);
      pointers.clear();
      exploringChange.current?.(false);
      element.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
      element.removeEventListener('lostpointercapture', up, true);
      element.removeEventListener('wheel', wheel, true);
      element.removeEventListener('click', click, true);
    };
  }, [gl]);
  useFrame((_, delta) => {
    if (!controls.current || !(camera instanceof THREE.OrthographicCamera)) return;
    if ((!paused || resetting.current) && !userDrag.current && focus.state !== 'manual') {
      target.set(frame.x, frame.y, frame.z);
      desiredOffset.set(...view.offset).multiplyScalar(eyeDistance); offset.subVectors(camera.position, controls.current.target);
      const distance = Math.max(controls.current.target.distanceTo(target), offset.distanceTo(desiredOffset));
      const amount = cameraStep(distance, Math.max(camera.zoom, frame.zoom), delta, reducedMotion);
      const zoomAmount = reducedMotion ? 1 : Math.min(1 - Math.exp(-Math.min(delta, .05) * 4.8), .65 * Math.min(delta, .05) / Math.max(.001, Math.abs(Math.log(frame.zoom / camera.zoom))));
      const moving = controls.current.target.distanceTo(target) > .003 || Math.abs(camera.zoom - frame.zoom) > .003 || offset.distanceTo(desiredOffset) > .003;
      if (moving) {
        controls.current.target.lerp(target, amount); offset.lerp(desiredOffset, amount);
        camera.position.copy(controls.current.target).add(offset);
        camera.zoom = Math.exp(THREE.MathUtils.lerp(Math.log(camera.zoom), Math.log(frame.zoom), zoomAmount));
        camera.updateProjectionMatrix(); controls.current.update(); invalidate();
      } else resetting.current = false;
    }
    if (root.current) {
      root.current.dataset.cameraX = controls.current.target.x.toFixed(2);
      root.current.dataset.cameraZ = controls.current.target.z.toFixed(2);
      root.current.dataset.cameraTarget = `${controls.current.target.x.toFixed(2)},${controls.current.target.z.toFixed(2)}`;
      root.current.dataset.cameraZoom = camera.zoom.toFixed(2);
      root.current.dataset.cameraPolar = controls.current.getPolarAngle().toFixed(4);
      root.current.dataset.cameraAzimuth = controls.current.getAzimuthalAngle().toFixed(4);
    }
  });
  return <OrbitControls ref={controls} domElement={gl.domElement} makeDefault enablePan enableRotate={true} rotateSpeed={0.65} minAzimuthAngle={limits.minAzimuthAngle} maxAzimuthAngle={limits.maxAzimuthAngle} minPolarAngle={limits.minPolarAngle} maxPolarAngle={limits.maxPolarAngle} screenSpacePanning={false} enableDamping dampingFactor={.12} minZoom={candidate?.5:3} maxZoom={MAX_CAMERA_ZOOM} mouseButtons={{ LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE }} touches={{ ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE }} onChange={() => invalidate()} />;
}
