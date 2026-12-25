import { useLayoutEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Vector3, type Scene } from 'three';

export function markShadowDirty(scene: Scene) {
  scene.userData.__shadowDirty = true;
}

export function shouldBakeShadows(last: Vector3, direction: Vector3, continuous: boolean, dirty: boolean) {
  return continuous || dirty || last.lengthSq() === 0 || last.angleTo(direction) > .004;
}

/** Attach to the resolved object inside Suspense, including any replacement. */
export function useShadowCaster(object: unknown) {
  const { scene, invalidate } = useThree();
  useLayoutEffect(() => {
    markShadowDirty(scene);
    invalidate();
    return () => { markShadowDirty(scene); invalidate(); };
  }, [scene, invalidate, object]);
}

/** Runs after fixture selection and actor poses, before the priority-1 beauty pass. */
export function useShadowCache(layout: string) {
  const { gl, scene, invalidate } = useThree();
  const last = useRef(new Vector3());
  const sun = useRef(new Vector3());
  useLayoutEffect(() => {
    const previous = gl.shadowMap.autoUpdate;
    gl.shadowMap.autoUpdate = false;
    return () => {
      gl.shadowMap.autoUpdate = previous;
      delete scene.userData.__shadowDirty;
    };
  }, [gl, scene]);
  useLayoutEffect(() => {
    markShadowDirty(scene);
    invalidate();
  }, [scene, layout, invalidate]);
  useFrame(({ frameloop }) => {
    if (!gl.shadowMap.enabled || !sun.current.lengthSq()) return;
    if (shouldBakeShadows(last.current, sun.current, frameloop === 'always', !!scene.userData.__shadowDirty)) {
      gl.shadowMap.needsUpdate = true;
      last.current.copy(sun.current);
      scene.userData.__shadowDirty = false;
    }
  }, .5);
  return sun;
}
