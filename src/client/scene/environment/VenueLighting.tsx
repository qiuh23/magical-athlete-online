import { Component, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { markShadowDirty, useShadowCache } from '../shadow-cache.js';
import { getSharedStadiumPmrem } from './stadium-pmrem.js';
import type { TrackId } from '../../../shared/tracks.js';
import type { SceneAppearance } from '../../scene-appearance.js';
import {automaticLightPhase,type RoomLightingClock} from '../../scene-lighting-clock.js';
import {scheduleLightingFrames,lightingFrameDelay} from './lighting-demand.js';
import { createSkyEnvironment, SKY_SOURCE_DIRECTIONS } from '../sky-environment.mjs';
import { activeMechanismLayout } from '../mechanisms/layout.js';
import { FLOODLIGHT_ASSETS, floodlightUrl, buildFloodlightGeometry } from './floodlights.js';
import { createVenueLightingState, stepVenueLighting, applyVenueSpotState } from './venue-lighting-state.js';
import type { EnvironmentModels } from './runtime.js';
import { createFloodlightBeams, createStadiumAirMotes } from './floodlight-beams.js';
import { FLOODLIGHT_COLOR, applyFloodlightColor } from './floodlight-color.js';
import { venuePoolPhotometry, activeVenuePools, VENUE_POOL_BUDGET } from './floodlight-pools.js';
import { selectVenueShadowLamps, assignVenueShadowSlots } from './venue-shadow-slots.js';
const URLS=FLOODLIGHT_ASSETS.map(floodlightUrl);
export function clearFloodlightCache(){useGLTF.clear(URLS);}
class LightBoundary extends Component<{children:ReactNode;onFailure:()=>void},{failed:boolean}>{state={failed:false};static getDerivedStateFromError(){return{failed:true};}componentDidCatch(){this.props.onFailure();}render(){return this.state.failed?null:this.props.children;}}
/** Shared continuous lighting. Optional fixture hardware mounts only after environment readiness. */
export function VenueLighting({track,compact,lowQuality,mode,lightingClock,lightingRunning,fixturesEnabled,paused,onFailure,boardExtent}:{track:TrackId;compact:boolean;lowQuality:boolean;mode:SceneAppearance;lightingClock:RoomLightingClock;lightingRunning:boolean;fixturesEnabled:boolean;paused:boolean;onFailure:()=>void;boardExtent:{width:number;depth:number;x:number;z:number}}){
  const {gl,scene,camera,invalidate,frameloop}=useThree(),[ready,setReady]=useState(false);
  const sun = useShadowCache([track, compact, lowQuality, fixturesEnabled, ready, boardExtent.width, boardExtent.depth, boardExtent.x, boardExtent.z].join('|'));
  const [restored, setRestored] = useState(0);
  useEffect(() => {
    const restore = () => setRestored(n => n + 1);
    gl.domElement.addEventListener('webglcontextrestored', restore);
    return () => gl.domElement.removeEventListener('webglcontextrestored', restore);
  }, [gl]);
  const state=useRef(createVenueLightingState(mode==='auto'?automaticLightPhase(lightingClock.now()):mode)),factor=useRef({nightFactor:0}),sky=useRef<ReturnType<typeof createSkyEnvironment>|undefined>(undefined);
  const ambient=useRef<THREE.AmbientLight>(null),hemi=useRef<THREE.HemisphereLight>(null),key=useRef<THREE.DirectionalLight>(null),fill=useRef<THREE.DirectionalLight>(null);
  const keyTarget=useMemo(()=>new THREE.Object3D(),[]),ownedEnvironment=useRef<THREE.Texture|null>(null),lastExposure=useRef<number|undefined>(undefined),lastEnvironmentIntensity=useRef<number|undefined>(undefined);
  const environments = useRef<{ day: THREE.Texture | null; night: THREE.Texture | null }>({ day: null, night: null });
  const extent=Math.max(boardExtent.width,boardExtent.depth)/2+5;
  useEffect(()=>{scene.add(keyTarget);return()=>{scene.remove(keyTarget);};},[scene,keyTarget]);
  useEffect(()=>{
    const controller=createSkyEnvironment({THREE,scene,camera,style:'physical',profile:'athlete',starMode:'diorama',lowQuality,state:{from:'day',to:'day',mix:0},directions:SKY_SOURCE_DIRECTIONS.athlete});sky.current=controller;invalidate();
    return()=>{controller.dispose();if(sky.current===controller)sky.current=undefined;};
  },[scene,camera,invalidate]);
  useEffect(()=>{sky.current?.setQuality(lowQuality);invalidate();},[lowQuality,mode,ready,paused,invalidate]);
  useEffect(()=>{if(mode!=='auto'||!lightingRunning||paused||frameloop!=='demand')return;return scheduleLightingFrames(invalidate,lightingFrameDelay(lowQuality));},[mode,lightingRunning,paused,lowQuality,invalidate,frameloop]);
  useEffect(()=>{
    const previous={exposure:gl.toneMappingExposure,mapping:gl.toneMapping,colorSpace:gl.outputColorSpace,shadowType:gl.shadowMap.type};
    gl.outputColorSpace=THREE.SRGBColorSpace;gl.toneMapping = THREE.AgXToneMapping;gl.shadowMap.type=THREE.PCFShadowMap;markShadowDirty(scene);invalidate();
    return()=>{if(gl.toneMappingExposure===lastExposure.current)gl.toneMappingExposure=previous.exposure;if (gl.toneMapping === THREE.AgXToneMapping) gl.toneMapping = previous.mapping;if(gl.outputColorSpace===THREE.SRGBColorSpace)gl.outputColorSpace=previous.colorSpace;if(gl.shadowMap.type===THREE.PCFShadowMap)gl.shadowMap.type=previous.shadowType;};
  },[gl,scene,invalidate]);
  useEffect(() => {
    const previous = { map: scene.environment, intensity: scene.environmentIntensity };
    let dayTarget: THREE.WebGLRenderTarget | undefined, nightTarget: THREE.WebGLRenderTarget | undefined;
    if (!lowQuality) {
      try {
        dayTarget = getSharedStadiumPmrem(gl, 'day');
        nightTarget = getSharedStadiumPmrem(gl, 'night');
      } catch (error) {
        console.warn('[VenueLighting] Environment unavailable; direct lighting retained.', error);
      }
    }
    const day = dayTarget?.texture ?? null, night = nightTarget?.texture ?? day;
    environments.current = { day, night };
    scene.environment = ownedEnvironment.current = factor.current.nightFactor >= .45 ? night : day;
    scene.environmentIntensity = lastEnvironmentIntensity.current = 0;
    invalidate();
    return () => {
      if (scene.environment === ownedEnvironment.current) {
        scene.environment = previous.map;
        if (scene.environmentIntensity === lastEnvironmentIntensity.current) scene.environmentIntensity = previous.intensity;
      }
      delete scene.userData.__venueNightFactor;
      ownedEnvironment.current = null;
      environments.current = { day: null, night: null };
    };
  }, [gl, scene, lowQuality, invalidate, restored]);
  useEffect(()=>{if(!key.current)return;const c=key.current.shadow.camera;c.left=-extent;c.right=extent;c.top=extent;c.bottom=-extent;c.far=Math.max(65,extent*4);c.updateProjectionMatrix();markShadowDirty(scene);invalidate();},[extent,scene,invalidate]);
  useFrame((_,delta)=>{
    const preset=stepVenueLighting(state.current,mode==='auto'?automaticLightPhase(lightingClock.now()):mode,ready&&fixturesEnabled,delta,paused);factor.current.nightFactor=preset.nightFactor;
    sky.current?.update({camera,state:preset.sky});
    const direction=sky.current?.getLightingState().direction;
    if (direction) sun.current.copy(direction);
    if(key.current&&direction){keyTarget.position.set(boardExtent.x,0,boardExtent.z);keyTarget.updateMatrixWorld();key.current.target=keyTarget;key.current.position.copy(direction).multiplyScalar(Math.max(28,extent*2)).add(keyTarget.position);key.current.color.copy(preset.key);key.current.intensity=preset.keyPower;key.current.shadow.intensity=preset.shadow;}
    if(ambient.current)ambient.current.intensity=preset.ambient;
    if(hemi.current){hemi.current.color.copy(preset.skyColor);hemi.current.groundColor.copy(preset.ground);hemi.current.intensity=preset.hemi;}
    if(fill.current){fill.current.color.copy(preset.fill);fill.current.intensity=preset.fillPower;}
    gl.toneMappingExposure=preset.exposure;lastExposure.current=preset.exposure;
    scene.userData.__venueNightFactor = preset.nightFactor;
    if (scene.environment === ownedEnvironment.current) {
      const { day, night } = environments.current;
      const map = preset.nightFactor >= 0.45 ? night : day;
      if (map !== ownedEnvironment.current) scene.environment = ownedEnvironment.current = map;
      scene.environmentIntensity = lastEnvironmentIntensity.current = map && !lowQuality ? preset.env : 0;
    }
    // Auto demand frames are bounded by the scoped scheduler; manual catch-up is finite.
    if(preset.active&&!paused&&(mode!=='auto'||!lightingRunning)&&!document.hidden)invalidate();
  },-2);
  const failed=useCallback(()=>{setReady(false);onFailure();},[onFailure]);
  return <>
    <ambientLight ref={ambient}/><hemisphereLight ref={hemi}/>
    <directionalLight ref={key} castShadow={!lowQuality} shadow-mapSize={compact?[1024,1024]:[2048,2048]} shadow-camera-near={.5} shadow-camera-far={Math.max(65,extent*4)} shadow-normalBias={.018} shadow-bias={-.00012} shadow-radius={compact?.7:1.4}/>
    <directionalLight ref={fill} position={[8,8,-7]}/>
    <LightBoundary key={`${track}:${fixturesEnabled}`} onFailure={failed}><Suspense fallback={null}>{fixturesEnabled&&<VenueFixtures {...{track,compact,lowQuality,factor}} onReady={setReady}/>}</Suspense></LightBoundary>
  </>;
}
function VenueFixtures({track,compact,lowQuality,factor,onReady}:{track:TrackId;compact:boolean;lowQuality:boolean;factor:React.RefObject<{nightFactor:number}>;onReady:(ready:boolean)=>void}){
  const loaded=useGLTF(URLS),{invalidate,scene,camera}=useThree();
  const selection=useRef<string[]>([]),selectionClock=useRef(1),sample=new THREE.Vector3(),projected=new THREE.Vector3();
  const models=useMemo(()=>Object.fromEntries(FLOODLIGHT_ASSETS.map((name,i)=>[name,loaded[i]!.scene])) as EnvironmentModels,[loaded]);
  const {scale,lift}=activeMechanismLayout(track),options=useMemo(()=>({scale,lift,lowQuality}),[scale,lift,lowQuality]);
  const [kit,setKit]=useState<{geometry:ReturnType<typeof buildFloodlightGeometry>;spots:{light:THREE.SpotLight;intensity:number}[];beams:ReturnType<typeof createFloodlightBeams>;motes?:ReturnType<typeof createStadiumAirMotes>}>();
  useEffect(()=>{
    const geometry=buildFloodlightGeometry(track,models,options),spots=activeVenuePools(geometry.layout,lowQuality).map((lamp,i)=>{
      const photo=venuePoolPhotometry(lamp.receiver,lamp.target,lowQuality),light=new THREE.SpotLight(FLOODLIGHT_COLOR,0,photo.distance,photo.angle,photo.penumbra,photo.decay);light.visible=false;light.name=`local-spot:${lamp.id}`;light.position.copy(lamp.receiver);light.target.position.copy(lamp.target);light.castShadow=i<VENUE_POOL_BUDGET[lowQuality?'economy':'full'].shadows;light.shadow.camera.near=.15;light.shadow.camera.far=photo.distance;light.shadow.normalBias=.009;light.shadow.bias=-.00008;light.shadow.radius=1.5;geometry.root.add(light,light.target);return{light,intensity:photo.intensity};
    });selection.current=[];selectionClock.current=1;applyFloodlightColor(geometry.lenses);const beams=createFloodlightBeams(geometry.layout);geometry.root.add(beams.mesh);
    const motes = lowQuality ? undefined : createStadiumAirMotes(geometry.layout);
    if (motes) geometry.root.add(motes.points);
    setKit({geometry,spots,beams,motes});onReady(true);invalidate();
    return()=>{geometry.root.removeFromParent();onReady(false);spots.forEach(({light})=>light.dispose());beams.dispose();motes?.dispose();geometry.dispose();};
  },[track,models,options,lowQuality,onReady,invalidate]);
  // Rotation and shadow resolution are the only compact-dependent properties.
  // Keep the beam/mote buffers and both spot targets attached across resizes.
  useEffect(() => {
    if (!kit) return;
    for (const { light } of kit.spots) light.shadow.mapSize.set(compact?512:1024,compact?512:1024);
    selectionClock.current = 1;
    markShadowDirty(scene);
    invalidate();
  }, [kit, compact, scene, invalidate]);
  useFrame(({clock},delta)=>{if(!kit)return;
    const { nightFactor } = factor.current;
    if (nightFactor > 0) kit.beams.setTime(clock.elapsedTime);
    kit.motes?.update(nightFactor, clock.elapsedTime);
    selectionClock.current+=delta;
    if(!lowQuality&&factor.current.nightFactor>0&&selectionClock.current>=.4){
      selectionClock.current=0;const points:THREE.Vector3[]=[];kit.geometry.root.updateWorldMatrix(true,false);camera.updateWorldMatrix(true,false);
      scene.traverse(object=>{if(!object.userData.racerModel||points.length>=16)return;sample.set(0,.8,0);object.localToWorld(sample);projected.copy(sample).project(camera);if(Math.abs(projected.x)>1.1||Math.abs(projected.y)>1.1||Math.abs(projected.z)>1)return;points.push(kit.geometry.root.worldToLocal(sample.clone()));});
      const ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2(0,0),camera);const hit=ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),0),sample);if(hit)points.push(kit.geometry.root.worldToLocal(hit.clone()));
      const lamps=activeVenuePools(kit.geometry.layout,false),next=selectVenueShadowLamps(lamps,points,selection.current,VENUE_POOL_BUDGET.full.shadows);
      if(next.join('|')!==selection.current.join('|')){assignVenueShadowSlots(kit.spots,lamps,next,false);selection.current=next;markShadowDirty(scene);}
    }
    kit.geometry.setNightFactor(factor.current.nightFactor);kit.beams.setNightFactor(factor.current.nightFactor);for (const spot of kit.spots) {
      const visible = spot.light.visible;
      applyVenueSpotState(spot.light,spot.intensity,factor.current.nightFactor);
      if (spot.light.castShadow && visible !== spot.light.visible) markShadowDirty(scene);
    }
  },-1);
  return kit?<group rotation={[0,compact?-Math.PI/2:0,0]}><primitive object={kit.geometry.root} dispose={null}/></group>:null;
}
