import { Component, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { AnimationMixer, LoopOnce, LoopRepeat, Mesh, MeshStandardMaterial, type AnimationClip, type Group } from 'three';
import { SECOND_WIND_CHARACTERS } from '../../shared/second-wind.js';
import { WURSTII_CHARACTERS } from '../../shared/wurstii.js';
import { toyResources } from './pawn-materials.js';
import { AssetRecovery } from './asset-recovery.js';
import { expansionModels } from './expansion-models.js';
import { cloneToyModel, disposeToyModel, resolveCharacterSource } from './toy-model-instance.js';
import { ToyPresentationPlayback, type ToyPresentation } from './toy-presentation.js';

export interface ToyCharacterProps {
  paused?: boolean;
  characterId: string;
  color: string;
  lowQuality?: boolean;
  castShadow?: boolean;
  form?: string;
  mount?: boolean;
  animation?: 'idle' | 'move' | 'skill' | 'fall' | 'recover';
  motionEnabled?: boolean;
  presentation?: ToyPresentation;
}

const MODEL_URL = '/models/toy-racers.glb?v=blimp-surface-face-closed-20261028';
const ECONOMY_URL = '/models/toy-racers-economy.glb?v=blimp-surface-face-closed-20261028';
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
const modelRecovery = createRecovery(MODEL_URL);
const economyRecovery = createRecovery(ECONOMY_URL);
const secondWind = new Set(SECOND_WIND_CHARACTERS.map(character => character.id));
const wurstii = new Set(WURSTII_CHARACTERS.map(character => character.id));
const additionalRecovery = new Map<string, AssetRecovery>();
const warnedMissingRoots = new Set<string>();
function recoveryFor(url: string) {
  if (url === MODEL_URL) return modelRecovery;
  if (url === ECONOMY_URL) return economyRecovery;
  let recovery = additionalRecovery.get(url);
  if (!recovery) { recovery = createRecovery(url); additionalRecovery.set(url, recovery); }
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

function FailedToy({ color, castShadow, revision, recovery }: { color: string; castShadow: boolean; revision: number; recovery: AssetRecovery }) {
  useEffect(() => { recovery.failure(); }, [revision, recovery]);
  return <LoadingToy color={color} castShadow={castShadow} failed />;
}

function CharacterAsset({ revision, recovery, color, url, rootName, ...props }: ToyCharacterProps & { revision: number; recovery: AssetRecovery; url: string; rootName?: string }) {
  let scene: Group;
  let animations: AnimationClip[];
  try {
    // In this pinned drei/fiber version useGLTF is a synchronous suspense-cache
    // accessor. Keep pending promises in Suspense, but handle rejected network
    // reads before fiber's onCaughtError reports them as window errors.
    const asset = useGLTF(url); scene = asset.scene; animations = asset.animations;
  } catch (error) {
    if (error && typeof (error as { then?: unknown }).then === 'function') throw error;
    return <FailedToy color={color} castShadow={!!props.castShadow} revision={revision} recovery={recovery} />;
  }
  return <CharacterModel scene={scene} animations={animations} recovery={recovery} url={url} rootName={rootName} color={color} {...props} />;
}

function CharacterModel({ paused = false, scene, recovery, url, characterId, color, lowQuality = false, castShadow = !lowQuality, rootName, animations, animation = 'idle', motionEnabled = true, presentation }: ToyCharacterProps & { scene: Group; recovery: AssetRecovery; url: string; rootName?: string; animations: AnimationClip[] }) {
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
        object.material = Array.isArray(object.material)
          ? object.material.map(material => material instanceof MeshStandardMaterial ? toyResources.characterMaterial(material, lowQuality) : material)
          : object.material instanceof MeshStandardMaterial ? toyResources.characterMaterial(object.material, lowQuality) : object.material;
      }
    });
    return instance;
  }, [source, castShadow, lowQuality, motionEnabled]);
  const mixer = useMemo(() => model && motionEnabled ? new AnimationMixer(model) : null, [model, motionEnabled]);
  const presentationRef = useRef(presentation); presentationRef.current = presentation;
  const synchronized = useRef<ToyPresentationPlayback | undefined>(undefined);
  useEffect(() => {
    if (!mixer) return;
    const clip = animations.find(clip => clip.name === `${characterId}-${animation}`) ?? animations.find(clip => clip.name === animation);
    if (!clip) return;
    if (presentationRef.current) {
      const playback = new ToyPresentationPlayback(mixer, clip, animation);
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
  if (!model) return <LoadingToy color={color} castShadow={castShadow} failed fallbackReason="missing-root" expectedRoot={expectedRoot} />;
  // Source geometry belongs to useGLTF; satin palette variants to toyResources.
  return <primitive object={model} dispose={null} />;
}

function LoadingToy({ color, castShadow, failed = false, fallbackReason = 'load-error', expectedRoot }: { color: string; castShadow: boolean; failed?: boolean; fallbackReason?: 'load-error' | 'missing-root'; expectedRoot?: string }) {
  const [timedOut, setTimedOut] = useState(false);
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
    <mesh position={[0, 0.38, 0]} castShadow={castShadow}>
      <capsuleGeometry args={[0.18, 0.3, 3, 8]} />
      <meshStandardMaterial color={color} roughness={0.45} />
    </mesh>
    <mesh position={[0, 0.7, 0]} castShadow={castShadow}>
      <sphereGeometry args={[0.2, 12, 8]} />
      <meshStandardMaterial color="#fff6d6" roughness={0.45} />
    </mesh>
  </group>;
}

/** Original toy sculptures: +Y up, +Z face, ground pivot at zero. */
function Sculpture({ paused,characterId, color, lowQuality = false, castShadow = !lowQuality, url, rootName, animation, motionEnabled, presentation }: ToyCharacterProps & {url: string; rootName?: string}) {
  const recovery = recoveryFor(url);
  const revision = useSyncExternalStore(recovery.subscribe, recovery.snapshot, recovery.snapshot);
  const fallback = <LoadingToy color={color} castShadow={castShadow} />;
  return <ModelBoundary key={url} recovery={recovery} revision={revision} fallback={<LoadingToy color={color} castShadow={castShadow} failed />}><Suspense fallback={fallback}><CharacterAsset paused={paused} url={url} rootName={rootName} revision={revision} recovery={recovery} characterId={characterId} color={color} lowQuality={lowQuality} castShadow={castShadow} animation={animation} motionEnabled={motionEnabled} presentation={presentation} /></Suspense></ModelBoundary>;
}

export function ToyCharacter({ paused,characterId, color, lowQuality = false, castShadow = !lowQuality, form, mount, animation, motionEnabled, presentation }: ToyCharacterProps) {
  const geometry = toyResources.baseGeometry(lowQuality);
  const modelId = characterId === 'bite-mark' && form === 'were-mouth' ? 'bite-mark-were' : characterId;
  const url = wurstii.has(characterId) ? `/models/wurstii/${characterId}.glb?v=authored-sculpt-final-20261024` : characterId==='banana' ? `/models/banana/${lowQuality?'banana-economy':'banana'}.glb?v=authored-sculpt-final-20261024` : expansionModels[characterId] ?? (secondWind.has(characterId) ? `/models/second-wind/${modelId}.glb?v=authored-sculpt-final-20261024` : lowQuality ? ECONOMY_URL : MODEL_URL);
  return <group name={`racer-model-${characterId}`} userData={{racerModel:true}}>
    <mesh geometry={geometry.body} material={toyResources.baseMaterial(color, lowQuality)} receiveShadow={!lowQuality} castShadow={castShadow} dispose={null} />
    <mesh geometry={geometry.cap} material={toyResources.baseMaterial(color, lowQuality, true)} receiveShadow={!lowQuality} dispose={null} />
    {mount && <group position={[0, .164, 0]}><Sculpture paused={paused} characterId="hog-knight-hog" rootName="toy_hog-knight-hog" url="/models/second-wind/hog-knight-hog.glb?v=authored-sculpt-final-20261024" color={color} lowQuality={lowQuality} castShadow={castShadow} animation={animation} motionEnabled={motionEnabled} presentation={presentation} /></group>}
    <group position={[0, .164 + (mount ? .34 : 0), mount ? -.07 : 0]} scale={mount ? .7 : 1} userData={{racerMainSculpture:true}}>
      <Sculpture paused={paused} url={url} rootName={`toy_${modelId}`} characterId={characterId} color={color} lowQuality={lowQuality} castShadow={castShadow} animation={animation} motionEnabled={motionEnabled} presentation={presentation} />
    </group>
  </group>;
}
