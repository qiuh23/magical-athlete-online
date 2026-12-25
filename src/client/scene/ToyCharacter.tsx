import { useShadowCaster } from './shadow-cache.js';
import { Component, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { AnimationMixer, LoopOnce, LoopRepeat, Mesh, MeshStandardMaterial, type AnimationClip, type Group } from 'three';
import { toyResources } from './pawn-materials.js';
import { AssetRecovery } from './asset-recovery.js';
import { characterModelUrl } from './expansion-models.js';
import { characterGltfLru } from './gltf-lru.js';
import { standeeLayout } from './loading-standee.js';
import { cloneToyModel, disposeToyModel, resolveCharacterSource } from './toy-model-instance.js';
import { characterArchetype, evaluateSemanticPose, isSemanticIntent, toSculptClipName, type PawnAnimationIntent } from './pawn-motion-semantics.js';
import { ToyPresentationPlayback, toyPresentationProgress, type ToyPresentation } from './toy-presentation.js';

export interface ToyCharacterProps {
  paused?: boolean;
  characterId: string;
  color: string;
  lowQuality?: boolean;
  castShadow?: boolean;
  form?: string;
  mount?: boolean;
  animation?: PawnAnimationIntent;
  motionEnabled?: boolean;
  presentation?: ToyPresentation;
  onSculptureChange?: () => void;
}

const createRecovery = (url: string) => new AssetRecovery({
  clearCache: () => useGLTF.clear(url),
  isOnline: () => navigator.onLine,
  watchOnline: listener => {
    window.addEventListener('online', listener);
    return () => window.removeEventListener('online', listener);
  },
});
// Each asset has its own failed promise and retry budget. Switching quality
// must not leave the other asset's boundary or successful load in charge.
const recoveries = new Map<string, AssetRecovery>();
const warnedMissingRoots = new Set<string>();
function recoveryFor(url: string) {
  let recovery = recoveries.get(url);
  if (!recovery) { recovery = createRecovery(url); recoveries.set(url, recovery); }
  return recovery;
}

/** Network failures affect only the sculpture, never the board or its controls. */
class ModelBoundary extends Component<{ recovery: AssetRecovery; revision: number; fallback: ReactNode; children: ReactNode }, { revision: number; failed: boolean }> {
  state = { revision: this.props.revision, failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  static getDerivedStateFromProps(props: { revision: number }, state: { revision: number }) {
    return props.revision === state.revision ? null : { revision: props.revision, failed: false };
  }
  componentDidCatch() { this.props.recovery.failure(); }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

function FailedToy({ characterId, color, castShadow, revision, recovery, onSculptureChange }: { characterId: string; color: string; castShadow: boolean; revision: number; recovery: AssetRecovery; onSculptureChange?: () => void }) {
  useEffect(() => { recovery.failure(); }, [revision, recovery]);
  return <LoadingToy characterId={characterId} color={color} castShadow={castShadow} onSculptureChange={onSculptureChange} failed />;
}

function CharacterAsset({ revision, recovery, characterId, color, url, rootName, ...props }: ToyCharacterProps & { revision: number; recovery: AssetRecovery; url: string; rootName?: string }) {
  let scene: Group;
  let animations: AnimationClip[];
  try {
    // In this pinned drei/fiber version useGLTF is a synchronous suspense-cache
    // accessor. Keep pending promises in Suspense, but handle rejected network
    // reads before fiber's onCaughtError reports them as window errors.
    const asset = useGLTF(url); scene = asset.scene; animations = asset.animations;
  } catch (error) {
    if (error && typeof (error as { then?: unknown }).then === 'function') throw error;
    return <FailedToy characterId={characterId} color={color} castShadow={!!props.castShadow} revision={revision} recovery={recovery} onSculptureChange={props.onSculptureChange} />;
  }
  return <CharacterModel characterId={characterId} scene={scene} animations={animations} recovery={recovery} url={url} rootName={rootName} color={color} {...props} />;
}

function CharacterModel({ paused = false, scene, recovery, url, characterId, color, lowQuality = false, castShadow = !lowQuality, rootName, animations, animation = 'idle', motionEnabled = true, presentation, onSculptureChange }: ToyCharacterProps & { scene: Group; recovery: AssetRecovery; url: string; rootName?: string; animations: AnimationClip[] }) {
  const { source, expectedRoot } = useMemo(() => resolveCharacterSource(scene, characterId, rootName), [scene, characterId, rootName]);
  useEffect(() => {
    if (source) {
      recovery.success();
      return;
    }
    const key = JSON.stringify([url, expectedRoot]);
    if (!warnedMissingRoots.has(key)) {
      warnedMissingRoots.add(key);
      console.warn(`Toy character asset ${url} is missing root "${expectedRoot}".`);
    }
  }, [source, recovery, url, expectedRoot]);
  const model = useMemo(() => {
    if (!source) return null;
    const instance = cloneToyModel(source, motionEnabled);
    instance.userData.sculptureState = 'ready';
    instance.traverse(object => {
      if (object instanceof Mesh) {
        object.castShadow = castShadow;
        object.receiveShadow = !lowQuality;
        object.frustumCulled = true;
      }
    });
    return instance;
  }, [source, castShadow, lowQuality, motionEnabled]);
  useLayoutEffect(() => {
    if (!model) return;
    const releases: (() => void)[] = [];
    const restoreMaterials: (() => void)[] = [];
    model.traverse(object => {
      if (!(object instanceof Mesh)) return;
      const original = object.material;
      const tiered = Boolean(object.geometry.attributes._mat_tier);
      const surface = (material: MeshStandardMaterial) => toyResources.characterMaterial(material, lowQuality, tiered, releases);
      object.material = Array.isArray(original)
        ? original.map(material => material instanceof MeshStandardMaterial ? surface(material) : material)
        : original instanceof MeshStandardMaterial ? surface(original) : original;
      restoreMaterials.push(() => { object.material = original; });
    });
    onSculptureChange?.();
    return () => {
      onSculptureChange?.();
      restoreMaterials.forEach(restore => restore());
      releases.forEach(release => release());
    };
  }, [model, lowQuality, onSculptureChange]);
  useShadowCaster(model);
  const mixer = useMemo(() => model && motionEnabled ? new AnimationMixer(model) : null, [model, motionEnabled]);
  const presentationRef = useRef(presentation); presentationRef.current = presentation;
  const synchronized = useRef<ToyPresentationPlayback | undefined>(undefined);
  useEffect(() => {
    if (!mixer) return;
    const clipName = toSculptClipName(animation);
    const clip = animations.find(clip => clip.name === `${characterId}-${clipName}`) ?? animations.find(clip => clip.name === clipName);
    if (!clip) return;
    if (presentationRef.current) {
      const playback = new ToyPresentationPlayback(mixer, clip, clipName);
      synchronized.current = playback; playback.sample(presentationRef.current);
      return () => { if (synchronized.current === playback) synchronized.current = undefined; playback.dispose(); };
    }
    const once = !['idle','move'].includes(animation);
    const action = mixer.clipAction(clip); action.reset(); action.setLoop(once ? LoopOnce : LoopRepeat, once ? 1 : Infinity); action.clampWhenFinished = true; action.fadeIn(.12); action.play(); mixer.update(0);
    return () => { action.fadeOut(.1); };
  }, [mixer, animations, animation, characterId, presentation?.key]);
  useEffect(() => () => {
    if (!model) return;
    mixer?.stopAllAction();
    mixer?.uncacheRoot(model);
    disposeToyModel(model);
  }, [mixer, model]);
  useFrame((_, delta) => {
    if (presentationRef.current) { synchronized.current?.sample(presentationRef.current); return; }
    if (!paused && mixer && animations.length) mixer.update(Math.min(delta, .1));
  });
  if (!model) return <LoadingToy characterId={characterId} color={color} castShadow={castShadow} onSculptureChange={onSculptureChange} failed fallbackReason="missing-root" expectedRoot={expectedRoot} />;
  // Source geometry belongs to useGLTF; satin palette variants to toyResources.
  return <primitive object={model} dispose={null} />;
}

function LoadingToy({ characterId, color, castShadow, failed = false, fallbackReason = 'load-error', expectedRoot, onSculptureChange }: { characterId: string; color: string; castShadow: boolean; failed?: boolean; fallbackReason?: 'load-error' | 'missing-root'; expectedRoot?: string; onSculptureChange?: () => void }) {
  const [timedOut, setTimedOut] = useState(false);
  const [resources, setResources] = useState<ReturnType<typeof toyResources.standee>>();
  const invalidate = useThree(state => state.invalidate);
  useLayoutEffect(() => {
    const releases: (() => void)[] = [];
    const standee = toyResources.standee(characterId, color, releases);
    setResources(standee);
    const unsubscribe = standee.portrait.subscribe(invalidate);
    invalidate();
    return () => { unsubscribe(); releases.forEach(release => release()); };
  }, [characterId, color, invalidate]);
  useLayoutEffect(() => {
    onSculptureChange?.();
    return onSculptureChange;
  }, [failed, timedOut, onSculptureChange]);
  useEffect(()=>{
    if(failed)return;
    // A never-settling loader can use the visible fallback after a bounded
    // wait. A successful late request still replaces it through Suspense.
    const timer=setTimeout(()=>setTimedOut(true),12_000);
    return()=>clearTimeout(timer);
  },[failed]);
  const userData = failed
    ? { sculptureState: 'failed', fallbackReason, ...(expectedRoot === undefined ? {} : { expectedRoot }) }
    : timedOut ? { sculptureState: 'failed', fallbackReason: 'load-timeout' } : { sculptureState: 'pending' };
  return <group name="procedural-racer-fallback" userData={userData}>
    {resources && <StandeeMeshes {...resources} castShadow={castShadow} />}
  </group>;
}

function StandeeMeshes({ geometry, paper, trim, portrait, castShadow }: ReturnType<typeof toyResources.standee> & { castShadow: boolean }) {
  return <>
    <mesh position={standeeLayout.foot} geometry={geometry.foot} material={trim.foot} castShadow={castShadow} dispose={null} />
    <mesh position={standeeLayout.rim} geometry={geometry.rim} material={trim.rim} castShadow={castShadow} dispose={null} />
    <mesh position={standeeLayout.plaque} geometry={geometry.plaque} material={paper} castShadow={castShadow} dispose={null} />
    {portrait.material.map && <>
      <mesh position={standeeLayout.front} geometry={geometry.portrait} material={portrait.material} dispose={null} />
      <mesh position={standeeLayout.back} rotation={[0, Math.PI, 0]} geometry={geometry.portrait} material={portrait.material} dispose={null} />
    </>}
  </>;
}

/** Original toy sculptures: +Y up, +Z face, ground pivot at zero. */
function Sculpture({ paused,characterId, color, lowQuality = false, castShadow = !lowQuality, url, rootName, animation, motionEnabled, presentation, onSculptureChange }: ToyCharacterProps & {url: string; rootName?: string}) {
  const recovery = recoveryFor(url);
  const revision = useSyncExternalStore(recovery.subscribe, recovery.snapshot, recovery.snapshot);
  useEffect(() => {
    characterGltfLru.acquire(url);
    return () => characterGltfLru.release(url);
  }, [url]);
  const fallback = <LoadingToy characterId={characterId} color={color} castShadow={castShadow} onSculptureChange={onSculptureChange} />;
  return <ModelBoundary key={url} recovery={recovery} revision={revision} fallback={<LoadingToy characterId={characterId} color={color} castShadow={castShadow} onSculptureChange={onSculptureChange} failed />}><Suspense fallback={fallback}><CharacterAsset paused={paused} url={url} rootName={rootName} revision={revision} recovery={recovery} characterId={characterId} color={color} lowQuality={lowQuality} castShadow={castShadow} animation={animation} motionEnabled={motionEnabled} presentation={presentation} onSculptureChange={onSculptureChange} /></Suspense></ModelBoundary>;
}

function applySculpturePose(group: Group | null, pose: ReturnType<typeof evaluateSemanticPose>, y: number, scale: number) {
  if (!group) return;
  group.position.y = y + pose.liftY * scale;
  group.rotation.set(pose.pitch, pose.yaw, pose.roll);
  group.scale.set(pose.scaleX * scale, pose.scaleY * scale, pose.scaleZ * scale);
}

export function ToyCharacter({ paused,characterId, color, lowQuality = false, castShadow = !lowQuality, form, mount, animation, motionEnabled, presentation, onSculptureChange }: ToyCharacterProps) {
  const main = useRef<Group>(null);
  const hog = useRef<Group>(null);
  const base = useRef<Mesh>(null);
  const cap = useRef<Mesh>(null);
  useLayoutEffect(() => {
    const releases: (() => void)[] = [];
    base.current!.material = toyResources.baseMaterial(color, lowQuality, false, releases);
    cap.current!.material = toyResources.baseMaterial(color, lowQuality, true, releases);
    return () => releases.forEach(release => release());
  }, [color, lowQuality]);
  const elapsed = useRef(0);
  const hadPose = useRef(false);
  const archetype = characterArchetype(characterId);
  const semantic = motionEnabled !== false && animation !== undefined && isSemanticIntent(animation);
  const baseY = .164 + (mount ? .34 : 0);
  const baseScale = mount ? .7 : 1;
  useLayoutEffect(() => { elapsed.current = 0; }, [animation, characterId, presentation?.key]);
  useLayoutEffect(() => {
    if (semantic || !hadPose.current) return;
    const rest = evaluateSemanticPose(archetype, 'idle', 0);
    applySculpturePose(main.current, rest, baseY, baseScale);
    applySculpturePose(hog.current, rest, .164, 1);
    hadPose.current = false;
  }, [semantic, archetype, baseY, baseScale]);
  useFrame((_, delta) => {
    if (!semantic || paused) return;
    const phase = presentation
      ? toyPresentationProgress(presentation, 'skill')
      : (elapsed.current += Math.min(delta, .1)) / .8;
    if (phase >= 1 && !hadPose.current) return;
    applySculpturePose(main.current, evaluateSemanticPose(archetype, animation, phase), baseY, baseScale);
    if (hog.current) applySculpturePose(hog.current, evaluateSemanticPose('quadruped', animation, phase), .164, 1);
    hadPose.current = phase < 1;
  });
  const geometry = toyResources.baseGeometry(lowQuality);
  const modelId = characterId === 'bite-mark' && form === 'were-mouth' ? 'bite-mark-were' : characterId;
  const url = characterModelUrl(modelId, lowQuality);
  return <group name={`racer-model-${characterId}`} userData={{racerModel:true}}>
    <mesh ref={base} geometry={geometry.body} receiveShadow={!lowQuality} castShadow={castShadow} dispose={null} />
    <mesh geometry={toyResources.baseOutlineGeometry(lowQuality)} material={toyResources.baseOutlineMaterial(lowQuality)} dispose={null} />
    <mesh ref={cap} geometry={geometry.cap} receiveShadow={!lowQuality} dispose={null} />
    {mount && <group position={[0, .164, 0]} ref={hog}><Sculpture paused={paused} characterId="hog-knight-hog" rootName="toy_hog-knight-hog" url={characterModelUrl("hog-knight-hog", lowQuality)} color={color} lowQuality={lowQuality} castShadow={castShadow} animation={animation} motionEnabled={motionEnabled} presentation={presentation} onSculptureChange={onSculptureChange} /></group>}
    <group ref={main} position={[0, .164 + (mount ? .34 : 0), mount ? -.07 : 0]} scale={mount ? .7 : 1} userData={{racerMainSculpture:true}}>
      {url ? <Sculpture paused={paused} url={url} rootName={`toy_${modelId}`} characterId={characterId} color={color} lowQuality={lowQuality} castShadow={castShadow} animation={animation} motionEnabled={motionEnabled} presentation={presentation} onSculptureChange={onSculptureChange} />
        : <LoadingToy characterId={characterId} color={color} castShadow={castShadow} onSculptureChange={onSculptureChange} failed fallbackReason="missing-root" />}
    </group>
  </group>;
}
