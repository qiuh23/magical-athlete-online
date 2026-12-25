import { useShadowCaster } from '../shadow-cache.js';
import {Component,Suspense,useCallback,useEffect,useMemo,useRef,useState,useSyncExternalStore,type ReactNode} from 'react';
import {useGLTF} from '@react-three/drei';
import {useFrame,useThree} from '@react-three/fiber';
import {Group,Matrix4,Mesh,Quaternion,Vector3} from 'three';
import type {DirectedActor,DirectedPlan} from './directed-mechanism.js';
import {boardPoint} from '../math.js';
import {pawnOccupancy} from '../camera.js';
import {pawnFallPose} from '../pawn-fall.js';
import type {MechanismActorBounds} from '../mechanisms/actor-bounds.js';
import {planTripSweep,type TripSweepPlan} from './trip-sweep.js';
import type {TrackId} from '../../../shared/tracks.js';
import type {Racer} from '../../../shared/types.js';
import type {PresentationBeat} from '../../presentation.js';
import type {PresentationClock} from '../../presentation-clock.js';
import {mechanismActions} from '../mechanisms/events.js';
import {AssetRecovery} from '../asset-recovery.js';
import type {SceneAssetState} from './scene-readiness.js';
import {MechanismPlayback} from '../mechanisms/playback.js';
import {buildDisplayFoundation,createDisplayBatch,createDisplayMechanism,displayTripParkHeight,displayPunchOutlet,DISPLAY_URLS,disposeDisplayFoundation,fullCoveragePlacements,type DisplayPlacement,type DisplayVariant} from './full-coverage.js';
export interface FullCoverageProps{onTripUnavailable?:(key:string,reason:'loading'|'space')=>void;actorBounds?:MechanismActorBounds;track:TrackId;compact:boolean;lowQuality:boolean;racers:Racer[];beat?:PresentationBeat;clock:PresentationClock;startedAt:number;durationMs:number;paused:boolean;reducedMotion:boolean;physicalVisible:(anchor:string)=>boolean;onVariantState?:VariantReporter;onFailure?:()=>void;onReady?:()=>void;outlets?:Map<string,Vector3>}
type VariantReporter = (variant: DisplayVariant, state: SceneAssetState) => void;
type KindProps = FullCoverageProps & { variant: DisplayVariant; placements: DisplayPlacement[]; report: VariantReporter };
type AssemblyFailure = (error: unknown) => void;
const recoveries = new Map<string, AssetRecovery>();

function recoveryFor(variant: DisplayVariant) {
  const url = DISPLAY_URLS[variant];
  let recovery = recoveries.get(url);
  if (!recovery) {
    recovery = new AssetRecovery({
      clearCache: () => useGLTF.clear(url),
      isOnline: () => navigator.onLine,
      watchOnline: listener => {
        window.addEventListener('online', listener);
        return () => window.removeEventListener('online', listener);
      },
    });
    recoveries.set(url, recovery);
  }
  return recovery;
}

class KindBoundary extends Component<{
  revision: number; fallback: ReactNode; children: (fail: AssemblyFailure) => ReactNode; onFailure: AssemblyFailure;
}, { revision: number; failed: boolean }> {
  state = { revision: this.props.revision, failed: false };
  static getDerivedStateFromProps(props: {revision: number}, state: {revision: number}) {
    return props.revision === state.revision ? null : { revision: props.revision, failed: false };
  }
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { this.props.onFailure(error); }
  fail: AssemblyFailure = error => {
    this.setState({ failed: true });
    this.props.onFailure(error);
  };
  render() { return this.state.failed ? this.props.fallback : this.props.children(this.fail); }
}

/** Every category loads independently and reuses the existing content-addressed
 * useGLTF cache. No actor, environment or pad readiness controls visual coverage. */
export function FullCoverageMechanismLayer(props:FullCoverageProps){
 const placements=useMemo(()=>fullCoveragePlacements(props.track,props.compact),[props.track,props.compact]);
 const variants=useMemo(()=>[...new Set(placements.map(p=>p.variant))].map(variant=>({variant,items:placements.filter(p=>p.variant===variant)})),[placements]);
 const loaded=useMemo(()=>new Set<DisplayVariant>(),[variants,props.lowQuality]);
 const report=useCallback<VariantReporter>((variant,state)=>{
  props.onVariantState?.(variant,state);
  if(state==='ready'){
   loaded.add(variant);
   if(loaded.size===variants.length)props.onReady?.();
  }else{
   loaded.delete(variant);
   if(state==='failed')props.onFailure?.();
  }
 },[variants,loaded,props.onVariantState,props.onReady,props.onFailure]);
 useEffect(()=>{if(!variants.length)props.onReady?.();},[variants,props.onReady]);
 return <group name="complete-special-tile-hardware">{variants.map(({variant,items})=>
  <RecoveringKind key={variant} {...props} variant={variant} placements={items} report={report}/>
 )}</group>;
}
function RecoveringKind(props: KindProps) {
  const { variant, placements, report } = props;
  const recovery = recoveryFor(variant);
  const revision = useSyncExternalStore(recovery.subscribe, recovery.snapshot, recovery.snapshot);
  const assemblyFailed = (error: unknown) => {
    // The download succeeded. Disarm any online retry left by a previous rejection.
    recovery.success();
    console.warn(`[mechanism ${variant}] ${error instanceof Error ? error.message : String(error)}`);
    report(variant, 'failed');
  };
  return <KindBoundary revision={revision} onFailure={assemblyFailed} fallback={<LoadingOutline placements={placements}/>}>
    {fail => <Suspense fallback={<KindPlaceholder variant={variant} placements={placements} report={report}/>}>
      <LoadedKind {...props} revision={revision} recovery={recovery} fail={fail}/>
    </Suspense>}
  </KindBoundary>;
}

function KindPlaceholder({variant, placements, report, failedLoad, revision}:
  Pick<KindProps, 'variant' | 'placements' | 'report'> & { failedLoad?: AssetRecovery; revision?: number }) {
  useEffect(() => {
    failedLoad?.failure();
    report(variant, failedLoad ? 'failed' : 'loading');
  }, [variant, report, failedLoad, revision]);
  return <LoadingOutline placements={placements}/>;
}

type ModelProps = KindProps & { recovery: AssetRecovery; fail: AssemblyFailure };
function LoadedKind({revision, ...props}: ModelProps & { revision: number }) {
  const { variant, recovery } = props;
  let asset;
  try {
    asset = useGLTF(DISPLAY_URLS[variant]);
  } catch (error) {
    if (error && typeof (error as Promise<unknown>).then === 'function') throw error;
    return <KindPlaceholder {...props} failedLoad={recovery} revision={revision}/>;
  }
  return <KindModel {...props} asset={asset}/>;
}

type ModelAsset = { scene: Group; animations: import('three').AnimationClip[] };
function buildKindAssembly(props:ModelProps & {asset:ModelAsset}, actions:ReturnType<typeof mechanismActions>){
 const {variant,placements,track,lowQuality,racers,beat,compact,actorBounds,onTripUnavailable,asset}=props;
 const activeIds=new Set(actions.map(a=>a.anchor.id));
  const root=new Group(),models:ReturnType<typeof createDisplayMechanism>[]=[],foundations:Group[]=[],batches:{mesh:ReturnType<typeof createDisplayBatch>;local:Matrix4;placements:DisplayPlacement[]}[]=[],active:{placement:DisplayPlacement;holder:Group;model:ReturnType<typeof createDisplayMechanism>;outlet?:Vector3;plan?:TripSweepPlan;directed?:DirectedPlan[];directionAttempted?:boolean;aborted?:boolean}[]=[];
  // Wild5 has an individual static-foot adapter and park, so it is never silently
  // batched with another native trip's different transforms.
  const groups=(variant==='trip'||variant==='telescopic-trip')?placements.map(p=>[p]):[placements];
  const dispose=()=>{models.forEach(m=>m.dispose());batches.forEach(b=>b.mesh.dispose());foundations.forEach(disposeDisplayFoundation);};
  try{
   for(const group of groups){const idle=group.filter(p=>!activeIds.has(p.anchor.id));
    const source=createDisplayMechanism(variant,asset.scene,asset.animations[0],lowQuality,group[0]?.anchor.id,displayTripParkHeight(group[0]!,track,compact));models.push(source);source.sample(0);
    if(idle.length)source.object.traverse(n=>{if(!(n instanceof Mesh))return;for(let parent:import('three').Object3D|null=n;parent;parent=parent.parent)if(!parent.visible)return;const mesh=createDisplayBatch(n,idle.length);root.add(mesh);batches.push({mesh,local:n.matrixWorld.clone(),placements:idle});});
    for(const p of group){const foundation=buildDisplayFoundation(p,source.object,compact);foundation.userData.anchor=p.anchor.id;root.add(foundation);foundations.push(foundation);}
    for(const p of group.filter(p=>activeIds.has(p.anchor.id))){const model=createDisplayMechanism(variant,asset.scene,asset.animations[0],lowQuality,p.anchor.id,displayTripParkHeight(p,track,compact)),holder=new Group();holder.name=`coverage-active:${p.anchor.id}`;holder.userData.mechanismAnchor=p.anchor.id;holder.matrixAutoUpdate=false;holder.matrix.copy(p.matrix);holder.add(model.object);root.add(holder);models.push(model);
     let outlet:Vector3|undefined;if(p.anchor.kind==='punch'){model.sample(.22,true);outlet=displayPunchOutlet(model.object).applyMatrix4(p.matrix);model.sample(0);}
     active.push({placement:p,holder,model,outlet});}
   }
  }catch(error){
   // Fiber reports render exceptions as window errors, even when caught by a
   // React boundary. Hand known assembly failures to that boundary on commit.
   dispose();
   return {error};
  }
  let visibility:string|undefined;const matrix=new Matrix4();
  let actorSnapshots:DirectedActor[]|undefined;
  const freezeActors=()=>{
   if(actorSnapshots)return actorSnapshots;if(!actorBounds)return;
   const snapshots=racers.filter(r=>!r.eliminated).map(r=>{
    const node=beat?.motions.find(m=>m.racerId===r.id)?.from??r.position,p=boardPoint(node,compact,track),o=pawnOccupancy(r,racers,node,compact,track),fall=r.tripped?pawnFallPose(1,'down'):undefined;
    const world=new Matrix4().compose(new Vector3(p[0]+o.x,p[1]+.005+(fall?.lift??0)*o.scale,p[2]+o.z),new Quaternion().setFromAxisAngle(new Vector3(1,0,0),fall?.tilt??0),new Vector3(o.scale,o.scale,o.scale));
    return actorBounds.captureParts(r.id,world);
   });
   if(snapshots.every((s):s is DirectedActor=>!!s))actorSnapshots=snapshots;
   return actorSnapshots;
  };
  return{root,active,update(physical:(id:string)=>boolean,t:number,reduced:boolean,registry?:Map<string,Vector3>,sampleTime?:()=>number){const hidden=placements.filter(p=>physical(p.anchor.id)).map(p=>p.anchor.id),key=hidden.join('|');
   if(key!==visibility){visibility=key;for(const batch of batches){let count=0;for(const p of batch.placements)if(!hidden.includes(p.anchor.id)){matrix.multiplyMatrices(p.matrix,batch.local);batch.mesh.setMatrixAt(count++,matrix);}batch.mesh.count=count;batch.mesh.instanceMatrix.needsUpdate=true;}for(const f of foundations)f.visible=!hidden.includes(f.userData.anchor);}
   for(const a of active){
    a.holder.visible=!hidden.includes(a.placement.anchor.id);if(!a.holder.visible)continue;
    if('directional' in a.model&&a.model.directional){
     const rig=a.model.directional;
     if(!a.directionAttempted&&!reduced){
      actorBounds?.enterDirectedBeat(beat?.key??'');
      const ids=[...new Set(actions.filter(action=>action.anchor.id===a.placement.anchor.id).flatMap(action=>action.targets))];
      const identity=JSON.stringify([track,compact,a.placement.anchor.id,ids,racers.map(r=>[r.id,r.position,r.characterId,r.tripped,r.flags])]);
      const cached=actorBounds?.directedPlans.get(identity),snapshots=cached?undefined:freezeActors();
      if(cached||snapshots&&t<=.08){
       const targets=snapshots?.filter(s=>ids.includes(s.id))??[];
       const plan=cached??(targets.length===ids.length?rig.plan(a.placement.matrix,targets,snapshots!):undefined);
       a.directed=plan?[plan]:[];a.directionAttempted=true;if(plan)actorBounds?.directedPlans.set(identity,plan);
       a.holder.userData.directedMechanism=a.directed;
       if(plan?.kind==='punch'&&plan.mode==='directed'){
        rig.sample(plan,.22);const outlet=displayPunchOutlet(a.model.object).applyMatrix4(a.placement.matrix);
        a.outlet=outlet;registry?.set(a.placement.anchor.id,outlet);
       }
      }else if(t>.08){a.directionAttempted=true;a.holder.userData.directionUnavailable='Actor geometry was not ready before deployment';}
     }
     // One complete, slow sequence toward all authorized targets. Visual cues
     // still launch at .22, and authoritative movement still starts at .48.
     if(!reduced&&a.directed?.length)rig.sample(a.directed[0]!,t);
     else a.model.sample(0);
    }else if(a.placement.anchor.kind==='trip'&&actorBounds){
     a.plan??=actorBounds.tripPlans(beat?.key??'').find(plan=>plan.anchor===a.placement.anchor.id);
     if(!a.plan&&!a.aborted&&!reduced&&t>.12){a.aborted=true;a.holder.userData.tripSweepUnavailable='Geometry was not ready before deployment';onTripUnavailable?.(beat?.key??'','loading');}
     if(!a.plan&&!a.aborted&&!reduced){
      const targetIds=new Set(actions.filter(action=>action.anchor.id===a.placement.anchor.id).flatMap(action=>action.targets));
      const relevant=racers.filter(r=>!r.eliminated),snapshots=relevant.map(r=>{
       const p=boardPoint(r.position,compact,track),o=pawnOccupancy(r,racers,r.position,compact,track),fall=r.tripped?pawnFallPose(1,'down'):undefined;
       const world=new Matrix4().compose(new Vector3(p[0]+o.x,p[1]+.005+(fall?.lift??0)*o.scale,p[2]+o.z),new Quaternion().setFromAxisAngle(new Vector3(1,0,0),fall?.tilt??0),new Vector3(o.scale,o.scale,o.scale));
       return actorBounds.capture(r.id,world);
      });
      const targets=snapshots.filter((x):x is NonNullable<typeof x>=>!!x&&targetIds.has(x.id));
      if(targets.length===targetIds.size&&snapshots.every(Boolean)){
       a.plan=planTripSweep(beat?.key??'',a.placement.anchor.id,a.placement.matrix,displayTripParkHeight(a.placement,track,compact),targets,snapshots.filter((x):x is NonNullable<typeof x>=>!!x&&!targetIds.has(x.id)));
       if(a.plan){a.holder.userData.tripSweep=a.plan;if(a.plan.bystanders.length||a.plan.unreached.length){a.aborted=true;a.holder.userData.tripSweepUnavailable='No clear sweep through all authorized targets';onTripUnavailable?.(beat?.key??'','space');}else actorBounds.setTripSweep(a.plan);}
      }else if(t>.12){a.aborted=true;a.holder.userData.tripSweepUnavailable='Actor geometry was not ready before deployment';}
     }
     a.model.sample(reduced?0:t,!reduced&&!!a.plan&&!a.aborted,1,a.plan);
    }else a.model.sample(reduced?0:t,!reduced);
   }
   // A cold plan may use measurable CPU time. Join the shared clock again after
   // all planning, so later Pawn/cue callbacks do not advance past a stale rig.
   const current=sampleTime?.()??t;
   if(current!==t)for(const a of active)if(a.holder.visible&&'directional'in a.model&&a.model.directional&&!reduced&&a.directed?.length)a.model.directional.sample(a.directed[0]!,current);
  },dispose};
}
type KindKit = Extract<ReturnType<typeof buildKindAssembly>, { root: Group }>;
function KindModel(props: ModelProps & { asset: ModelAsset }) {
  const { asset, variant, placements, track, lowQuality, racers, beat, compact, actorBounds, fail } = props;
  const actions = useMemo(() => mechanismActions(track, beat, racers), [track, beat, racers]);
  const signature = [...new Set(actions.map(a => a.anchor.id))].sort().join('|');
  const latest = useRef({ props, actions });
  latest.current = { props, actions };
  const [kit, setKit] = useState<KindKit>();
  // Build inside the effect: StrictMode cleanup disposes exactly its own kit
  // (including InstancedMesh.morphTexture), and the second setup builds a fresh kit.
  useEffect(() => {
    const built = buildKindAssembly(latest.current.props, latest.current.actions);
    if ('error' in built) {
      setKit(undefined);
      fail(built.error);
      return;
    }
    setKit(built);
    return () => {
      built.root.visible = false;
      built.root.removeFromParent();
      built.dispose();
    };
  }, [asset, variant, placements, signature, lowQuality, compact, beat?.key, actorBounds, fail]);
  if (!kit) return <LoadingOutline placements={props.placements}/>;
  return <MountedKind {...props} kit={kit}/>;
}
function MountedKind({kit,variant,report,recovery,outlets,beat,clock,startedAt,durationMs,paused,reducedMotion,physicalVisible}:ModelProps & {kit:KindKit}){
 useShadowCaster(kit);
 const invalidate=useThree(s=>s.invalidate),playback=useMemo(()=>new MechanismPlayback(),[]);
 useEffect(()=>{
  for(const item of kit.active)if(item.outlet)outlets?.set(item.placement.anchor.id,item.outlet);
  return()=>{for(const item of kit.active)if(outlets?.get(item.placement.anchor.id)===item.outlet)outlets?.delete(item.placement.anchor.id);};
 },[kit,outlets]);
 useEffect(()=>{recovery.success();report(variant,'ready');invalidate();},[kit,recovery,report,variant,invalidate]);
 // Original physical drivers sample at priority -1. This display follows their
 // current state so exactly one complete assembly owns the anchor in each frame.
 useFrame(()=>{const sampleTime=()=>playback.sample(beat?.key??'',clock.now(),startedAt,durationMs,paused,reducedMotion);kit.update(physicalVisible,sampleTime(),reducedMotion,outlets,sampleTime);});
 return <primitive key={kit.root.uuid} object={kit.root} dispose={null}/>;
}
/** Only a temporary same-footprint loading silhouette. The original authored
 * GLB replaces each category independently, never an economy-only substitute. */
function LoadingOutline({placements}:{placements:DisplayPlacement[]}){
 return <group name="hardware-loading-outline">{placements.map(p=>{
  const r1=p.variant==='punch-r1', x=r1?-.58:0, z=r1?1.90:1.65;
  // The 1.60 m column sits on the authored R1 foot plane at -1.45.
  const centerY=r1?-.65:-.60;
  return <group key={p.anchor.id} matrix={p.matrix} matrixAutoUpdate={false}>
   <mesh position={[x,centerY,z]}><boxGeometry args={[.55,1.60,.55]}/><meshStandardMaterial color="#527e7a" roughness={.65}/></mesh>
   <mesh position={[x,centerY+1,z]}><boxGeometry args={[1.05,.55,.65]}/><meshStandardMaterial color={p.anchor.kind==='gain'?'#efd17a':p.anchor.kind==='loss'?'#d190b0':p.anchor.kind==='warp'?'#93dce0':'#dc7d65'} roughness={.45}/></mesh>
  </group>;
 })}</group>;
}

export function clearFullCoverageCache(track:TrackId,variants:Iterable<DisplayVariant>=new Set(fullCoveragePlacements(track).map(p=>p.variant))){
 for(const variant of variants)recoveryFor(variant).reset();
}
