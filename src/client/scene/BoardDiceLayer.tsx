import { useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { createPortal, useFrame, useThree } from '@react-three/fiber';
import { Color, PerspectiveCamera, Scene, Vector2, Vector4 } from 'three';
import { diceStageViewport, type DiceStageBridge, type DiceStageFrame } from './dice-stage-bridge.js';
import { SceneBoundary } from './SceneBoundary.js';

const DICE_STAGE_BACKDROP = new Color('#fffdf4');

export function BoardDiceLayer({ bridge }: { bridge: DiceStageBridge }) {
  const frame = useSyncExternalStore(bridge.subscribe, bridge.read, bridge.read);
  // Only subscribe to the foreground pass while the dice slot is active.
  return frame ? <SceneBoundary resetKey={0} retry={frame.onFailure} fallback={null} onFailure={frame.onFailure}>
    <DiceForeground bridge={bridge} frame={frame} />
  </SceneBoundary> : null;
}

function DiceForeground({ bridge, frame }: { bridge: DiceStageBridge; frame: DiceStageFrame }) {
  const { scene, camera, size, viewport: { dpr }, invalidate } = useThree();
  const foreground = useMemo(() => new Scene(), []);
  const diceCamera = useMemo(() => {
    const camera = new PerspectiveCamera(38, 1, .1, 50);
    camera.position.set(3.7, 6.5, 5);
    camera.lookAt(0, 0, 0);
    return camera;
  }, []);
  const [viewport, scissor, dimensions, previousClear] = useMemo(() => [new Vector4(), new Vector4(), new Vector2(), new Color()] as const, []);
  const region = useRef<ReturnType<typeof diceStageViewport>>(undefined);

  useLayoutEffect(() => { invalidate(); }, [frame, size, dpr, invalidate]);
  useLayoutEffect(() => () => invalidate(), [invalidate]);
  useLayoutEffect(() => {
    const slot = bridge.slotRef.current;
    if (!slot || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => invalidate());
    observer.observe(slot);
    return () => observer.disconnect();
  }, [bridge, frame, invalidate]);

  useFrame(({ gl }) => {
    const slot = bridge.slotRef.current;
    gl.getSize(dimensions);
    region.current = slot && !gl.getContext().isContextLost()
      ? diceStageViewport(slot.getBoundingClientRect(), gl.domElement.getBoundingClientRect(), dimensions.x, dimensions.y)
      : undefined;
    if (region.current && (!frame.paused || frame.finalPose)) {
      frame.playback.sample(frame.clock.now(), frame.durationMs, frame.finalPose);
    }
  }, -1);

  useFrame(({ gl }) => {
    if (!scene.userData.__mainRenderAuthority) gl.render(scene, camera);
    const rect = region.current;
    if (!rect) return;
    const aspect = rect.viewport[2] / rect.viewport[3];
    if (diceCamera.aspect !== aspect) {
      diceCamera.aspect = aspect;
      diceCamera.updateProjectionMatrix();
    }
    gl.getViewport(viewport);
    gl.getScissor(scissor);
    const hasRenderTarget = typeof gl.getRenderTarget === 'function' && typeof gl.setRenderTarget === 'function';
    const previousTarget = hasRenderTarget ? gl.getRenderTarget() : null;
    const previousCubeFace = hasRenderTarget && typeof gl.getActiveCubeFace === 'function' ? gl.getActiveCubeFace() : 0;
    const previousMipLevel = hasRenderTarget && typeof gl.getActiveMipmapLevel === 'function' ? gl.getActiveMipmapLevel() : 0;
    const hasClearColor = typeof gl.getClearColor === 'function' && typeof gl.setClearColor === 'function' && typeof gl.clear === 'function';
    const previousAlpha = hasClearColor ? (gl.getClearColor(previousClear), gl.getClearAlpha()) : 1;
    const scissorTest = gl.getScissorTest(), autoClear = gl.autoClear, exposure = gl.toneMappingExposure;
    try {
      if (hasRenderTarget) gl.setRenderTarget(null);
      gl.autoClear = false;
      gl.toneMappingExposure = 1;
      gl.setViewport(...rect.viewport);
      gl.setScissor(...rect.scissor);
      gl.setScissorTest(true);
      if (hasClearColor) {
        gl.setClearColor(DICE_STAGE_BACKDROP, 1);
        gl.clear(true, true, false);
      } else {
        gl.clearDepth();
      }
      gl.render(foreground, diceCamera);
    } catch {
      frame.onFailure();
      return;
    } finally {
      if (hasClearColor) gl.setClearColor(previousClear, previousAlpha);
      gl.setViewport(viewport);
      gl.setScissor(scissor);
      gl.setScissorTest(scissorTest);
      gl.autoClear = autoClear;
      gl.toneMappingExposure = exposure;
      // Rebind last so an offscreen target keeps its own viewport and scissor.
      if (hasRenderTarget) gl.setRenderTarget(previousTarget, previousCubeFace, previousMipLevel);
    }
    if (!frame.paused && !gl.getContext().isContextLost() && frame.playback.afterRender()) frame.onRendered();
  }, 2);
  return createPortal(frame.children, foreground);
}
