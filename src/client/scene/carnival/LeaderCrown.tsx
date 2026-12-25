import { Suspense, useMemo, useRef } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import type { Group, Object3D } from 'three';
import { CARNIVAL_KIT_URLS } from '../preload-racetrack-assets.js';
import { DecorationBoundary } from './CarnivalVenueEnhancements.js';

type Props = { showcase?: boolean; paused: boolean; reducedMotion: boolean };
const height = 1.29;
const ignorePointer = () => {};

export function LeaderCrown(props: Props) {
  return <DecorationBoundary><Suspense fallback={null}><CrownModel {...props} /></Suspense></DecorationBoundary>;
}

function CrownModel({ paused, reducedMotion, showcase }: Props) {
  const { scene } = useGLTF(CARNIVAL_KIT_URLS[0]);
  const crown = useMemo(() => {
    const instance: Object3D | undefined = scene.getObjectByName('prop_leader_crown')?.clone();
    instance?.traverse(node => {
      node.raycast = ignorePointer;
      node.castShadow = node.receiveShadow = false;
    });
    return instance;
  }, [scene]);
  const root = useRef<Group>(null);
  const time = useRef(0);
  useFrame(({ frameloop }, delta) => {
    if (!root.current) return;
    if (reducedMotion) time.current = 0;
    else if (!paused && (frameloop === 'always' || showcase)) time.current += Math.min(.1, delta);
    root.current.position.y = height + .045 * Math.sin(time.current * 3);
    root.current.rotation.y = time.current * 1.25;
  });
  return crown ? <group ref={root} raycast={ignorePointer} position-y={height} scale={.72}>
    <primitive object={crown} dispose={null} />
  </group> : null;
}
