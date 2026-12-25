import { useLayoutEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { halfFloatContext, RENDER_TIERS, resolveQualityTier, selectSafeMsaaSamples, type QualityTier } from './render-budget.js';
export { probeSafeMsaaSamples } from './render-budget.js';

type Props = {
  cameraMode: 'orthographic' | 'perspective';
  lowQuality: boolean;
  compact: boolean;
  reducedMotion: boolean;
};

export function patchOrthographicGtaoShader(fragmentShader: string): string {
  const line = 'vec3 viewDir = normalize(-viewPos.xyz);';
  if (fragmentShader.split(line).length !== 2) {
    throw new Error('Unexpected GTAOShader viewDir declaration. Check the Three.js r186 orthographic patch.');
  }
  return fragmentShader.replace(line, `#if PERSPECTIVE_CAMERA == 1
    ${line}
  #else
    vec3 viewDir = vec3(0.0, 0.0, 1.0);
  #endif`);
}

export function applyHalfResGtaoSetSize(gtaoPass: GTAOPass): void {
  // Both addPass and setSize supply physical pixels, including the current DPR.
  const resize = gtaoPass.setSize.bind(gtaoPass);
  gtaoPass.setSize = (w, h) => resize(Math.max(1, Math.floor(w * .5)), Math.max(1, Math.floor(h * .5)));
}

function isDecal(material: THREE.Material) {
  return material.transparent && !material.depthWrite;
}

export function shouldExcludeFromGtao(object: THREE.Object3D): boolean {
  if (object.userData.skyEnvironment || object.userData.gtaoExclude ||
      object.name === 'floodlight-soft-beams' || object.name === 'PawnContact') return true;
  if (!(object instanceof THREE.Mesh)) return false;
  const { material } = object;
  return Array.isArray(material) ? material.length > 0 && material.every(isDecal) : isDecal(material);
}

class StadiumGtaoPass extends GTAOPass {
  private readonly hidden: THREE.Object3D[] = [];

  override render(...args: Parameters<GTAOPass['render']>) {
    const [renderer] = args;
    const previousOverride = this.scene.overrideMaterial;
    const autoUpdate = renderer.shadowMap.autoUpdate;
    try {
      // The beauty pass already updated the shadow maps. Also take ownership of
      // lines and points, since r186's own visibility cache isn't exception-safe.
      renderer.shadowMap.autoUpdate = false;
      this.scene.traverse(object => {
        if (object.visible && (shouldExcludeFromGtao(object) || object instanceof THREE.Points ||
            object instanceof THREE.Line || 'isLine2' in object)) {
          this.hidden.push(object);
          object.visible = false;
        }
      });
      super.render(...args);
    } finally {
      for (const object of this.hidden) object.visible = true;
      this.hidden.length = 0;
      this.scene.overrideMaterial = previousOverride;
      renderer.shadowMap.autoUpdate = autoUpdate;
    }
  }
}

export function applyHalfResBloomSetSize(bloom: UnrealBloomPass) {
  const resize = bloom.setSize.bind(bloom);
  bloom.setSize = (w, h) => resize(Math.max(1, Math.floor(w * .5)), Math.max(1, Math.floor(h * .5)));
}

// r186 RenderPass writes its *read* argument. Adapt it to normal write/swap
// semantics so the next pass sees the resolved HDR texture in readBuffer.
class BeautyPass extends RenderPass {
  override needsSwap = true;
  override render(...[gl, write, read, delta, mask]: Parameters<RenderPass['render']>) {
    const stats = this.scene.userData.__frameStats;
    const before = stats && gl.info.render.calls;
    super.render(gl, read, write, delta, mask);
    if (stats) stats.beauty = gl.info.render.calls - before;
  }
}

export function renderComposerFrame(composer: EffectComposer) {
  composer.writeBuffer = composer.renderTarget1;
  composer.readBuffer = composer.renderTarget2;
  composer.render();
}

export function resizeComposer(composer: EffectComposer, width: number, height: number, dpr: number) {
  // r186 setPixelRatio calls setSize itself. Commit the whole tuple together.
  const internal = composer as EffectComposer & { _width: number; _height: number; _pixelRatio: number };
  if (internal._width === width && internal._height === height && internal._pixelRatio === dpr) return;
  internal._pixelRatio = dpr;
  composer.setSize(width, height);
}

/** All grading happens in linear HDR. OutputPass alone applies AgX and sRGB. */
class CinematicGradePass extends ShaderPass {
  constructor() {
    super({
      name: 'CinematicGradePass',
      uniforms: {
        tDiffuse: { value: null }, uTexel: { value: new THREE.Vector2() },
        uTilt: { value: false }, uNightFactor: { value: 0 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }`,
      fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D tDiffuse;
        uniform vec2 uTexel;
        uniform bool uTilt;
        uniform float uNightFactor;
        void main() {
          vec4 base = texture2D(tDiffuse, vUv);
          vec3 color = base.rgb;
          float edge = smoothstep(0.38, 0.50, abs(vUv.y - 0.5));
          if (uTilt && edge > 0.0) {
            vec2 d = uTexel * (1.65 * edge);
            vec3 blur = texture2D(tDiffuse, vUv + d).rgb + texture2D(tDiffuse, vUv - d).rgb
                      + texture2D(tDiffuse, vUv + vec2(d.x, -d.y)).rgb
                      + texture2D(tDiffuse, vUv + vec2(-d.x, d.y)).rgb;
            color = mix(color, blur * 0.25, 0.65 * edge);
          }
          vec3 graded = pow(max(color, vec3(0.0)) / 0.18, vec3(1.07)) * 0.18;
          float luma = max(0.0, dot(graded, vec3(0.2126, 0.7152, 0.0722)));
          graded = max(vec3(0.0), mix(vec3(luma), graded, mix(1.18, 1.12, uNightFactor)));
          float mid = 4.0 * luma / ((1.0 + luma) * (1.0 + luma));
          vec3 tint = mix(vec3(0.042, 0.012, -0.026), vec3(-0.018, 0.002, 0.032), uNightFactor);
          graded *= 1.0 + tint * mid;
          vec2 p = 2.0 * vUv - 1.0;
          graded *= 1.0 - 0.08 * smoothstep(0.30, 2.0, dot(p, p));
          gl_FragColor = vec4(graded, base.a);
        }`,
    });
  }

  override setSize(width: number, height: number) {
    this.uniforms.uTexel.value.set(1 / Math.max(1, width), 1 / Math.max(1, height));
  }
}

export function disposeComposerGraph(composer: EffectComposer, renderTarget = composer.renderTarget1): void {
  for (const pass of composer.passes) {
    pass.dispose();
    if (pass instanceof GTAOPass) {
      // r186 disposes pdMaterial and normalMaterial itself, but misses these two.
      pass.gtaoMaterial.dispose();
      pass.blendMaterial.dispose();
    }
    if (pass instanceof UnrealBloomPass) pass.materialHighPassFilter.dispose();
  }
  // EffectComposer owns the supplied target and its clone, but not its passes.
  if (renderTarget !== composer.renderTarget1 && renderTarget !== composer.renderTarget2) renderTarget.dispose();
  composer.dispose();
}

export function createComposerGraph(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera,
  mode: Props['cameraMode'], tier: QualityTier, compact: boolean, physicalPixels: number) {
  if (tier === 'smooth') return null;
  if (!halfFloatContext(gl)) return null;
  const renderTarget = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, depthBuffer: true, samples: selectSafeMsaaSamples(gl, physicalPixels, tier),
  });
  let composer: EffectComposer | undefined;
  try {
    composer = new EffectComposer(gl, renderTarget);
    const clone = composer.renderTarget2;
    composer.readBuffer = composer.renderTarget2 = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType, samples: 0, depthBuffer: false,
    });
    clone.dispose();
    composer.addPass(new BeautyPass(scene, camera));
    const gtao = new StadiumGtaoPass(scene, camera, 1, 1);
    applyHalfResGtaoSetSize(gtao);
    composer.addPass(gtao);
    const gtaoSamples = compact ? 8 : RENDER_TIERS[tier].gtao;
    gtao.updateGtaoMaterial({ samples: gtaoSamples });
    gtao.updatePdMaterial({ samples: RENDER_TIERS[tier].pd });
    if (mode === 'orthographic') {
      gtao.gtaoMaterial.fragmentShader = patchOrthographicGtaoShader(gtao.gtaoMaterial.fragmentShader);
      gtao.gtaoMaterial.needsUpdate = true;
    }
    gtao.blendIntensity = .58;
    const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), .05, .30, 2.25);
    applyHalfResBloomSetSize(bloom);
    composer.addPass(bloom);
    const grade = new CinematicGradePass();
    composer.addPass(grade);
    composer.addPass(new OutputPass());
    return { composer, bloom, grade, clearColor: new THREE.Color() };
  } catch (error) {
    if (composer) disposeComposerGraph(composer, renderTarget);
    else renderTarget.dispose();
    throw error;
  }
}

export function scheduleSceneWarmup(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  let cancelled = false, raf: number | undefined, idle: number | undefined;
  const compile = () => {
    if (cancelled) return;
    try {
      if (!gl.getContext().isContextLost()) void gl.compileAsync?.(scene, camera)?.catch(() => {});
    } catch { /* Optional on unsupported drivers and test renderers. */ }
  };
  const schedule = () => {
    if (cancelled) return;
    if (typeof requestIdleCallback === 'function') idle = requestIdleCallback(compile, { timeout: 500 });
    else compile();
  };
  if (typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(schedule);
  else void Promise.resolve().then(schedule);
  return () => {
    cancelled = true;
    if (raf !== undefined && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
    if (idle !== undefined && typeof cancelIdleCallback === 'function') cancelIdleCallback(idle);
  };
}

/** Priority 1 owns every main frame, including economy and GPU fallback frames.
 * The priority 2 dice overlay draws separately into the default framebuffer. */
export function CinematicPostProcessing({ cameraMode, lowQuality, compact, reducedMotion }: Props) {
  const { gl, scene, camera, size, viewport: { dpr }, invalidate } = useThree();
  const graph = useRef<ReturnType<typeof createComposerGraph>>(null);

  useLayoutEffect(() => {
    scene.userData.__mainRenderAuthority = true;
    return () => { delete scene.userData.__mainRenderAuthority; };
  }, [scene]);

  const tier = resolveQualityTier({ ...size, devicePixelRatio: dpr, lowQuality, compact });
  const pixels = size.width * size.height * dpr * dpr;
  const overThreshold = pixels > RENDER_TIERS[tier].msaa4;
  const dimensions = useRef({ size, dpr, pixels });
  useLayoutEffect(() => { dimensions.current = { size, dpr, pixels }; }, [size, dpr, pixels]);

  useLayoutEffect(() => {
    let cancelWarmup: (() => void) | undefined;
    const dispose = () => {
      cancelWarmup?.();
      if (graph.current) disposeComposerGraph(graph.current.composer);
      graph.current = null;
    };
    const rebuild = () => {
      dispose();
      const current = dimensions.current;
      try {
        graph.current = createComposerGraph(gl, scene, camera, cameraMode, tier, compact, current.pixels);
        if (graph.current) resizeComposer(graph.current.composer, current.size.width, current.size.height, current.dpr);
      } catch (error) {
        dispose();
        console.warn('[CinematicPostProcessing] Setup failed, using direct rendering.', error);
      }
      cancelWarmup = scheduleSceneWarmup(gl, scene, camera);
      invalidate();
    };
    rebuild();
    gl.domElement.addEventListener?.('webglcontextrestored', rebuild);
    return () => {
      gl.domElement.removeEventListener?.('webglcontextrestored', rebuild);
      dispose();
    };
  }, [gl, scene, camera, cameraMode, tier, compact, overThreshold, invalidate]);

  useLayoutEffect(() => {
    if (graph.current) {
      const { composer } = graph.current;
      try {
        resizeComposer(composer, size.width, size.height, dpr);
      } catch (error) {
        graph.current = null;
        disposeComposerGraph(composer);
        console.warn('[CinematicPostProcessing] Resize failed, using direct rendering.', error);
      }
    }
    invalidate();
  }, [size.width, size.height, dpr, invalidate]);

  useFrame(() => {
    const current = graph.current;
    if (!lowQuality && current && !gl.getContext().isContextLost()) {
      const { composer, bloom, grade, clearColor } = current;
      const autoClear = gl.autoClear, alpha = gl.getClearAlpha();
      gl.getClearColor(clearColor);
      try {
        const night = THREE.MathUtils.clamp(Number(scene.userData.__venueNightFactor ?? 0), 0, 1);
        bloom.threshold = THREE.MathUtils.lerp(2.25, 1.65, night);
        bloom.strength = THREE.MathUtils.lerp(.05, .13, night);
        grade.uniforms.uNightFactor.value = night;
        grade.uniforms.uTilt.value = !compact && !reducedMotion;
        renderComposerFrame(composer);
        return;
      } catch (error) {
        graph.current = null;
        gl.setRenderTarget(null);
        gl.autoClear = autoClear;
        gl.setClearColor(clearColor, alpha);
        disposeComposerGraph(composer);
        console.warn('[CinematicPostProcessing] Pass failed, using direct rendering.', error);
      }
    }
    const stats = scene.userData.__frameStats;
    const before = stats && gl.info.render.calls;
    gl.render(scene, camera);
    if (stats) stats.beauty = gl.info.render.calls - before;
  }, 1);
  return null;
}
