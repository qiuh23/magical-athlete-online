import * as THREE from 'three';
import { SKY_SOURCE_DIRECTIONS } from '../sky-environment.mjs';

/** Linear HDR radiance for reflections only. The visible sky stays camera-aware. */
export function createStadiumPmrem(gl: THREE.WebGLRenderer, variant: 'day' | 'night'): THREE.WebGLRenderTarget {
  const studio = new THREE.Scene();
  const day = variant === 'day';
  const previous = {
    target: gl.getRenderTarget(), face: gl.getActiveCubeFace(), mip: gl.getActiveMipmapLevel(),
    xr: gl.xr.enabled, mapping: gl.toneMapping, autoClear: gl.autoClear,
  };
  // fromScene's capture target belongs to the caller. Keep it reachable if
  // the driver throws during a later blur or filter pass.
  let capture: THREE.WebGLRenderTarget | null = null;
  studio.onBeforeRender = () => { capture = gl.getRenderTarget(); };
  const generator = new THREE.PMREMGenerator(gl);
  const panel = (direction: THREE.Vector3, width: number, height: number, color: string, power: number) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(power), toneMapped: false,
    }));
    studio.add(mesh);
    mesh.position.copy(direction).setLength(10);
    mesh.lookAt(0, 0, 0);
  };
  try {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(30, 48, 32), new THREE.MeshBasicMaterial({
      side: THREE.BackSide, vertexColors: true, toneMapped: false,
    }));
    studio.add(dome);
    const normals = dome.geometry.getAttribute('normal');
    const colors = new THREE.BufferAttribute(new Float32Array(normals.count * 3), 3);
    const zenith = new THREE.Color('#7cb8ea'), horizon = new THREE.Color('#fff0d6');
    const indigo = new THREE.Color('#0c1a38').multiplyScalar(.35);
    const turf = new THREE.Color('#88a474').multiplyScalar(.55);
    const floor = new THREE.Color(day ? '#171e19' : '#060e0c');
    const radiance = new THREE.Color();
    for (let i = 0; i < normals.count; i++) {
      const y = normals.getY(i);
      if (day) {
        radiance.lerpColors(horizon, zenith, THREE.MathUtils.smoothstep(y, 0, 1));
        radiance.lerp(turf, THREE.MathUtils.smoothstep(-y, 0, .2));
      } else radiance.copy(indigo);
      radiance.lerp(floor, THREE.MathUtils.smoothstep(-y, .25, .76));
      colors.setXYZ(i, radiance.r, radiance.g, radiance.b);
    }
    dome.geometry.setAttribute('color', colors);

    if (day) {
      const key = SKY_SOURCE_DIRECTIONS.athlete.day;
      const sun = key instanceof THREE.Vector3 ? key : new THREE.Vector3(...key);
      panel(sun, 7, 5, '#fff0d2', 3.6);
      panel(new THREE.Vector3(-sun.x, 5, -sun.z), 10, 2, '#a8d0ff', 1.7);
      panel(new THREE.Vector3(1, -4, 9), 12, 3, '#dfd0b2', .55);
    } else {
      for (const x of [-1, 1]) for (const z of [-1, 1]) {
        panel(new THREE.Vector3(x, 1.15, z), 4.5, 1.8, '#eef5ff', 5.2);
      }
      panel(new THREE.Vector3(0, .6, -10), 9, 1, '#ffce94', .65);
    }
    return generator.fromScene(studio, .04);
  } catch (error) {
    // Three r186 restores these only when fromScene completes successfully.
    const interrupted = capture ?? gl.getRenderTarget();
    gl.toneMapping = previous.mapping;
    gl.autoClear = previous.autoClear;
    gl.xr.enabled = previous.xr;
    gl.setRenderTarget(previous.target, previous.face, previous.mip);
    if (interrupted && interrupted !== previous.target && interrupted.texture.mapping === THREE.CubeUVReflectionMapping
        && interrupted.depthBuffer) interrupted.dispose();
    throw error;
  } finally {
    for (const mesh of studio.children) {
      if (mesh instanceof THREE.Mesh) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    }
    generator.dispose();
  }
}

type DomeVariant = 'day' | 'night';
const sharedDomes = new WeakMap<THREE.WebGLRenderer, Partial<Record<DomeVariant, THREE.WebGLRenderTarget>>>();

/** Borrowed for the lifetime of the renderer, including parked intervals. */
export function getSharedStadiumPmrem(gl: THREE.WebGLRenderer, variant: DomeVariant) {
  let domes = sharedDomes.get(gl);
  if (!domes) {
    domes = {};
    sharedDomes.set(gl, domes);
  }
  return domes[variant] ??= createStadiumPmrem(gl, variant);
}

export function releaseSharedStadiumPmrem(gl: THREE.WebGLRenderer) {
  const domes = sharedDomes.get(gl);
  if (!domes) return;
  sharedDomes.delete(gl);
  domes.day?.dispose();
  domes.night?.dispose();
}

/** Installed once by the canvas owner. Scene switches keep the cache alive. */
export function observeStadiumRenderer(gl: THREE.WebGLRenderer) {
  const lost = (event: Event) => {
    event.preventDefault();
    releaseSharedStadiumPmrem(gl);
  };
  gl.domElement.addEventListener('webglcontextlost', lost);
  return () => {
    gl.domElement.removeEventListener('webglcontextlost', lost);
    releaseSharedStadiumPmrem(gl);
  };
}
