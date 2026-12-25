import { Suspense, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { StageContext, PersistentStageProvider, type ActiveStage, type StageProps } from './persistent-stage-context.js';
import { SceneBoundary } from './SceneBoundary.js';
import { computeBudgetedDpr } from './render-budget.js';
import { observeStadiumRenderer } from './environment/stadium-pmrem.js';
import { markShadowDirty } from './shadow-cache.js';

export function StageSlot(props: StageProps) {
  const register = useContext(StageContext);
  const marker = useRef<HTMLTemplateElement>(null);
  useLayoutEffect(() => {
    if (register) register(PersistentStageCanvas, marker.current!.parentElement!, props);
  }, [register, props]);
  useLayoutEffect(() => {
    if (!register) return;
    const slot = marker.current!.parentElement!;
    return () => register(PersistentStageCanvas, slot, null);
  }, [register]);
  // Standalone harnesses own the exact same canvas for their local lifetime.
  if (!register) return <PersistentStageProvider><StageSlot {...props} /></PersistentStageProvider>;
  return <template ref={marker} />;
}

export function placeStage(host: HTMLElement, parking: HTMLElement, active: ActiveStage | null) {
  host.className = active ? active.mode === 'home' ? 'home-stage-canvas' : 'board-webgl' : '';
  const parent = active?.slot ?? parking;
  if (parent.firstChild !== host) parent.prepend(host);
}

function useStageDpr(active: ActiveStage | null) {
  const [dpr, setDpr] = useState(1);
  const slot = active?.slot, compact = active?.compact, lowQuality = active?.lowQuality;
  useLayoutEffect(() => {
    if (!slot) return;
    let media: MediaQueryList;
    const resize = () => {
      const devicePixelRatio = window.devicePixelRatio || 1;
      setDpr(computeBudgetedDpr({ width: slot.clientWidth, height: slot.clientHeight,
        compact: !!compact, lowQuality: !!lowQuality, devicePixelRatio }));
      media?.removeEventListener('change', resize);
      media = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
      media.addEventListener('change', resize);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(slot);
    return () => { observer.disconnect(); media.removeEventListener('change', resize); };
  }, [slot, compact, lowQuality]);
  return active ? dpr : 1;
}

type StageCamera = THREE.PerspectiveCamera | THREE.OrthographicCamera;
export function fitStageCamera(camera: StageCamera, width: number, height: number) {
  if (camera instanceof THREE.OrthographicCamera) {
    camera.left = -width / 2; camera.right = width / 2;
    camera.bottom = -height / 2; camera.top = height / 2;
  } else camera.aspect = width / Math.max(1, height);
  camera.updateProjectionMatrix();
}

function StageRuntime({ active, camera }: { active: ActiveStage | null; camera: StageCamera }) {
  const { gl, scene, set, get, size, invalidate } = useThree();
  const mode = active?.mode, lowQuality = active?.lowQuality, onLost = active?.onLost;
  useLayoutEffect(() => observeStadiumRenderer(gl), [gl]);
  useLayoutEffect(() => {
    if (!mode) gl.renderLists.dispose();
  }, [gl, mode]);
  useLayoutEffect(() => {
    if (!mode) return;
    if (get().camera !== camera) set({ camera });
    fitStageCamera(camera, size.width, size.height);
    markShadowDirty(scene);
    invalidate();
  }, [mode, camera, size.width, size.height, scene, get, set, invalidate]);
  useLayoutEffect(() => {
    if (!mode) return;
    const configure = () => {
      gl.setClearColor(mode === 'race' ? '#c4e4d7' : '#000000');
      gl.outputColorSpace = THREE.SRGBColorSpace;
      gl.toneMapping = THREE.AgXToneMapping;
      gl.shadowMap.enabled = !lowQuality;
      gl.shadowMap.type = THREE.PCFShadowMap;
      markShadowDirty(scene);
      invalidate();
    };
    const lost = () => onLost?.(true);
    const restored = () => { configure(); onLost?.(false); };
    configure();
    onLost?.(gl.getContext().isContextLost());
    gl.domElement.addEventListener('webglcontextlost', lost);
    gl.domElement.addEventListener('webglcontextrestored', restored);
    return () => {
      gl.domElement.removeEventListener('webglcontextlost', lost);
      gl.domElement.removeEventListener('webglcontextrestored', restored);
    };
  }, [gl, mode, lowQuality, scene, invalidate, onLost]);
  return active ? <Suspense key={mode} fallback={null}>{active.children}</Suspense> : null;
}

function PersistentStageCanvas({ active, generation }: { active: ActiveStage | null; generation: number }) {
  const [host] = useState(() => {
    const element = document.createElement('div');
    Object.assign(element.style, { position: 'absolute', inset: '0' });
    return element;
  });
  const parking = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    placeStage(host, parking.current!, active);
  });
  useLayoutEffect(() => () => host.remove(), [host]);
  const cameras = useMemo(() => {
    const home = new THREE.PerspectiveCamera(34, 1, .2, 160);
    home.position.z = 5;
    const race = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 100);
    race.position.set(3, 16, 16);
    race.zoom = 35;
    return { home, race };
  }, []);
  const camera = cameras[active?.mode ?? 'home'];
  const dpr = useStageDpr(active);
  const lowQuality = !!active?.lowQuality;
  // A failed scene must not leave the boundary latched for the next view.
  const boundaryReset = generation * 3 + (active ? active.mode === 'home' ? 1 : 2 : 0);
  return <>
    <div ref={parking} aria-hidden="true" style={{ position: 'fixed', width: 1, height: 1,
      visibility: 'hidden', pointerEvents: 'none', left: -9999, top: 0 }} />
    {createPortal(
      <SceneBoundary resetKey={boundaryReset} retry={active?.retry ?? (() => {})} onFailure={active?.onFailure}
        fallback={active?.mode === 'race' ? undefined : null}>
        <Canvas key={generation} frameloop={active?.frameloop ?? 'never'} camera={camera} dpr={dpr}
          shadows={active && !lowQuality ? 'percentage' : false}
          gl={{ antialias: !lowQuality, alpha: false, powerPreference: 'high-performance' }}>
          <StageRuntime active={active} camera={camera} />
        </Canvas>
      </SceneBoundary>, host)}
  </>;
}
