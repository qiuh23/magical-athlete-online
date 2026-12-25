import { useShadowCaster } from '../shadow-cache.js';
import { buildTrackTiles, type TileKit } from './track-tiles.js';
import type { TrackId } from '../../../shared/tracks.js';
import { cheering, crowdTime, spectatorWave, type CrowdMotion } from '../carnival/spectators.js';
import { Suspense, useEffect, useLayoutEffect, useMemo, type ReactNode } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Group as GroupObject, InstancedMesh, Matrix4, Mesh, Object3D, type Group, type MeshStandardMaterial } from 'three';
import { instantiateStadiumModel, STADIUM_CORE_ASSET_NAMES, STADIUM_CORE_URLS, STADIUM_DECOR_ASSET_NAMES, STADIUM_DECOR_URLS, type StadiumCoreModels, type StadiumDecorModels, type StadiumDecorAssetName, type StadiumModels, STADIUM_PLACEMENTS, stadiumDecorPosition, TALL_DECOR } from './models.js';

export function InstancedTrackTiles({ kit, track, reversed, lowQuality, models, triggered }: {
  kit: TileKit; track: TrackId; reversed: boolean; lowQuality: boolean; models?: StadiumCoreModels; triggered: ReadonlySet<number>;
}) {
  const batch = useMemo(() => buildTrackTiles(kit, track, reversed, lowQuality, models), [kit, track, reversed, lowQuality, models]);
  useLayoutEffect(() => { batch.setTriggered(triggered); }, [batch, triggered]);
  useEffect(() => () => batch.dispose(), [batch]);
  useFrame(({ clock }) => batch.sample(clock.elapsedTime));
  return <primitive object={batch.root} dispose={null} />;
}

function useStadiumModels<Name extends string>(names: readonly Name[], urls: string[]) {
  let sources: ReturnType<typeof useGLTF>[] | undefined;
  try { sources = useGLTF(urls); }
  catch (error) {
    if (error && typeof (error as { then?: unknown }).then === 'function') throw error;
  }
  const models = useMemo(() => sources && Object.fromEntries(names.map((name, index) => [name, sources[index]!.scene])) as Record<Name, Group>, [names, sources]);
  useShadowCaster(models);
  return models;
}
type StadiumCoreProps = { children: (models: StadiumCoreModels) => ReactNode; fallback: ReactNode };
function StadiumCore({ children, fallback }: StadiumCoreProps) {
  const models = useStadiumModels(STADIUM_CORE_ASSET_NAMES, STADIUM_CORE_URLS);
  return models ? <group name="stadium-v9-models">{children(models)}</group> : fallback;
}
export function StadiumCoreAssets(props: StadiumCoreProps & { loadDecor: boolean }) {
  useGLTF.preload(STADIUM_CORE_URLS);
  if (props.loadDecor) useGLTF.preload(STADIUM_DECOR_URLS);
  return <Suspense fallback={props.fallback}><StadiumCore {...props} /></Suspense>;
}

type StadiumProps = { children: (models: StadiumModels) => ReactNode; fallback: ReactNode };
function LoadedStadium({ children, fallback }: StadiumProps) {
  const core = useStadiumModels(STADIUM_CORE_ASSET_NAMES, STADIUM_CORE_URLS);
  const decor = useStadiumModels(STADIUM_DECOR_ASSET_NAMES, STADIUM_DECOR_URLS);
  const models = useMemo(() => core && decor && { ...core, ...decor }, [core, decor]);
  return models ? <group name="stadium-v9-models">{children(models)}</group> : fallback;
}

/** The certified mechanism scene consumes the original combined interface. */
export function StadiumAssets(props: StadiumProps) {
  useGLTF.preload(STADIUM_CORE_URLS);
  useGLTF.preload(STADIUM_DECOR_URLS);
  return <Suspense fallback={props.fallback}><LoadedStadium {...props} /></Suspense>;
}

export function StadiumModel({ source, position = [0, 0, 0], rotationY = 0, surfaceColor, surfaceFinish, triggered = false, gateReversed = false }: {
  source: Group; position?: [number, number, number]; rotationY?: number; surfaceColor?: string; surfaceFinish?: Pick<MeshStandardMaterial, 'normalMap' | 'normalScale'>; triggered?: boolean; gateReversed?: boolean;
}) {
  const model = useMemo(() => {
    const built = instantiateStadiumModel(source, surfaceColor, gateReversed);
    if (surfaceFinish) {
      for (const material of built.owned) {
        if (material.name.startsWith('tile_surface_')) {
          material.normalMap = surfaceFinish.normalMap;
          material.normalScale.copy(surfaceFinish.normalScale);
        }
      }
    }
    return built;
  }, [source, surfaceColor, gateReversed, surfaceFinish]);
  useEffect(() => () => model.dispose(), [model]);
  // Consume already-requested frames only. No new animation or invalidate loop.
  useFrame(({ clock }) => { for (const material of model.owned) if (material.name.startsWith('tile_surface_')) material.emissiveIntensity = triggered ? .16 + Math.sin(clock.elapsedTime * 8) * .09 : 0; });
  return <primitive object={model.object} position={position} rotation={[0, rotationY, 0]} dispose={null} />;
}

type DecorProps = CrowdMotion & { showTallDecor: boolean; infieldOnly?: boolean };
function LoadedDecor(props: DecorProps) {
  const models = useStadiumModels(STADIUM_DECOR_ASSET_NAMES, STADIUM_DECOR_URLS);
  return models ? <group name={props.infieldOnly ? 'stadium-v9-models' : 'stadium-v9-decor'}><ResolvedDecor models={models} {...props} /></group> : null;
}

/** Repeated rails/flags share draws by source primitive. */
export function StadiumDecor({ models, ...props }: DecorProps & { models?: StadiumDecorModels }) {
  return models ? <ResolvedDecor models={models} {...props} /> : <LoadedDecor {...props} />;
}

function ResolvedDecor({ models, showTallDecor, infieldOnly=false, ...motion }: DecorProps & { models: StadiumDecorModels }) {
  return <>{decorGroups.filter(([name])=>!infieldOnly||!['athlete_rail_corner','athlete_rail_straight','athlete_pennant'].includes(name)).map(([name, placements]) => TALL_DECOR.has(name) && !showTallDecor ? null
    : <InstancedDecor key={name} source={models[name]} placements={placements} mechanismCandidate={infieldOnly} {...motion}/>)}</>;
}
const byAsset = new Map<StadiumDecorAssetName, typeof STADIUM_PLACEMENTS>();
for (const placement of STADIUM_PLACEMENTS) {
  const name = placement.asset.replace('.glb', '') as StadiumDecorAssetName;
  const placements = byAsset.get(name) ?? []; placements.push(placement); byAsset.set(name, placements);
}
const decorGroups = [...byAsset];
function InstancedDecor({ source, placements,mechanismCandidate=false, ...motion }: CrowdMotion & { source: Group; placements: typeof STADIUM_PLACEMENTS;mechanismCandidate?:boolean }) {
  const group = useMemo(() => {
    const result = new GroupObject(); result.name = placements[0]!.asset.replace('.glb', '');
    source.updateMatrixWorld(true);
    const placement = new Object3D(), matrix = new Matrix4();
    source.traverse(node => {
      if (!(node instanceof Mesh)) return;
      const instances = new InstancedMesh(node.geometry, node.material, placements.length);
      instances.name = node.name;
      instances.castShadow = instances.receiveShadow = true;
      instances.raycast = () => {};
      placements.forEach((entry, index) => {
        placement.position.fromArray(stadiumDecorPosition(entry,mechanismCandidate)); placement.rotation.set(0, entry.rotationY, 0); placement.updateMatrix();
        matrix.multiplyMatrices(placement.matrix, node.matrixWorld); instances.setMatrixAt(index, matrix);
      });
      instances.instanceMatrix.needsUpdate = true;
      instances.computeBoundingSphere();
      result.add(instances);
    });
    return result;
  }, [source, placements,mechanismCandidate]);
  const wave = useMemo(() => group.name==='athlete_spectators_strip'
    ? spectatorWave(group.children.filter((m):m is InstancedMesh=>m instanceof InstancedMesh), placements.map(p=>new Matrix4().makeRotationY(p.rotationY).setPosition(...stadiumDecorPosition(p,mechanismCandidate))))
    : undefined, [group,placements,mechanismCandidate]);
  useFrame(({clock,frameloop})=>wave?.(crowdTime(motion,frameloop,clock.elapsedTime),cheering(motion)));
  useEffect(() => () => { group.traverse(node => { if (node instanceof InstancedMesh) node.dispose(); }); }, [group]);
  return <primitive object={group} dispose={null} />;
}
