import { AdditiveBlending, BufferGeometry, Color, Float32BufferAttribute, FrontSide, Mesh, Points, ShaderMaterial, Vector3 } from 'three';
import { venuePoolPhotometry } from './floodlight-pools.js';
import { FLOODLIGHT_COLOR } from './floodlight-color.js';
/** A bounded, soft scattering core, not a ray-marched volume. Actual illumination
 * is still supplied by the existing spots. All eight fixtures share one draw. */
export const BEAM_PROFILE={segments:24,rings:8,startRadius:.16,opacity:.11} as const;
export function createFloodlightBeams(lamps:ReadonlyArray<{receiver:Vector3;target:Vector3}>){
 const positions:number[]=[],normals:number[]=[],uv:number[]=[],indices:number[]=[];
 for(const lamp of lamps){
  const photo=venuePoolPhotometry(lamp.receiver,lamp.target),axis=lamp.target.clone().sub(lamp.receiver).normalize();
  const right=new Vector3().crossVectors(axis,new Vector3(0,1,0));if(right.lengthSq()<.001)right.set(1,0,0);right.normalize();
  const up=new Vector3().crossVectors(right,axis).normalize(),base=positions.length/3;
  for(let ring=0;ring<=BEAM_PROFILE.rings;ring++)for(let i=0;i<=BEAM_PROFILE.segments;i++){
   const t=ring/BEAM_PROFILE.rings,a=i/BEAM_PROFILE.segments*Math.PI*2;
   const radial=right.clone().multiplyScalar(Math.cos(a)).addScaledVector(up,Math.sin(a));
   // Scatter through the bright interior of the real cone up to its
   // central receiver plane; scene depth occludes portions behind the ground.
   const scatteringAngle=photo.angle*(1-photo.penumbra*.7),length=photo.receivingDistance;
   const radius=BEAM_PROFILE.startRadius+Math.tan(scatteringAngle)*length*t;
   const p=lamp.receiver.clone().addScaledVector(axis,length*t).addScaledVector(radial,radius);
   positions.push(...p.toArray());normals.push(...radial.toArray());uv.push(i/BEAM_PROFILE.segments,t);
  }
  for(let r=0;r<BEAM_PROFILE.rings;r++)for(let i=0;i<BEAM_PROFILE.segments;i++){const a=base+r*(BEAM_PROFILE.segments+1)+i,b=a+BEAM_PROFILE.segments+1;indices.push(a,b,a+1,a+1,b,b+1);}
 }
 const geometry=new BufferGeometry();geometry.setAttribute('position',new Float32BufferAttribute(positions,3));geometry.setAttribute('normal',new Float32BufferAttribute(normals,3));geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeBoundingSphere();
 const material = new ShaderMaterial({
  transparent: true, depthWrite: false, depthTest: true, side: FrontSide, blending: AdditiveBlending, toneMapped: false,
  uniforms: {
   uTime: { value: 0 }, nightFactor: { value: 0 },
   beamColor: { value: new Color(FLOODLIGHT_COLOR) }, opacity: { value: BEAM_PROFILE.opacity },
  },
  vertexShader: `
   varying vec2 vUv;
   varying vec3 vNormal, vEye, vWorld;
   void main() {
    vUv = uv;
    vec4 p = modelViewMatrix * vec4(position, 1.0);
    vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
    vNormal = normalMatrix * normal;
    vEye = isOrthographic ? vec3(0.0, 0.0, 1.0) : -p.xyz;
    gl_Position = projectionMatrix * p;
   }`,
  fragmentShader: `
   uniform float nightFactor, opacity, uTime;
   uniform vec3 beamColor;
   varying vec2 vUv;
   varying vec3 vNormal, vEye, vWorld;
   void main() {
    float edge = pow(abs(dot(normalize(vNormal), normalize(vEye))), 2.15);
    float fade = smoothstep(0.0, 0.06, vUv.y) * (1.0 - smoothstep(0.58, 1.0, vUv.y));
    float core = mix(0.25, 1.0, pow(1.0 - vUv.y, 2.0));
    vec3 p = vWorld + vec3(0.047, -0.028, 0.021) * uTime;
    float dustNoise = 0.5 + 0.5 * sin(dot(p, vec3(3.1, 1.9, -2.7))) * cos(dot(p, vec3(-1.3, 4.7, 3.5)));
    float alpha = opacity * nightFactor * edge * fade * core * (0.84 + 0.16 * dustNoise);
    gl_FragColor = vec4(beamColor, alpha);
    #include <colorspace_fragment>
   }`,
 });
 const mesh=new Mesh(geometry,material);mesh.name='floodlight-soft-beams';mesh.visible=false;mesh.raycast=()=>{};mesh.renderOrder=2;
 mesh.userData.gtaoExclude = true;
 let disposed=false;
 return {
  mesh,
  setTime(seconds: number) { material.uniforms.uTime.value = seconds; },
  setNightFactor(value:number){const factor=Math.max(0,Math.min(1,value));material.uniforms.nightFactor.value=factor;mesh.visible=factor>0;},
  dispose(){if(disposed)return;disposed=true;geometry.dispose();material.dispose();},
 };
}

/** Deterministic positions inside the lamp cones. Drift runs only on existing frames. */
export function createStadiumAirMotes(lamps: ReadonlyArray<{receiver: Vector3; target: Vector3}>) {
 const positions: number[] = [];
 for (let i = 0; lamps.length && i < 110; i++) {
  const { receiver, target } = lamps[i % lamps.length];
  const t = .12 + .7 * ((i * .618034) % 1);
  const point = receiver.clone().lerp(target, t);
  const radius = .26 * t * receiver.distanceTo(target) * Math.sqrt((i * .414214) % 1);
  const angle = i * 2.39996;
  positions.push(point.x + radius * Math.cos(angle), point.y, point.z + radius * Math.sin(angle));
 }
 const geometry = new BufferGeometry();
 geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
 const material = new ShaderMaterial({
  depthWrite: false, transparent: true, blending: AdditiveBlending, toneMapped: false,
  uniforms: { uTime: { value: 0 }, nightFactor: { value: 0 }, tint: { value: new Color(FLOODLIGHT_COLOR) } },
  vertexShader: `
   uniform float uTime;
   varying float vLight;
   void main() {
    float seed = dot(position, vec3(3.7, 7.1, 1.9));
    float phase = seed + uTime * (0.31 + 0.09 * sin(seed));
    vec3 drift = vec3(0.13 * sin(phase), 0.21 * cos(phase * 0.7), 0.1 * cos(phase));
    vLight = 0.65 + 0.35 * sin(phase * 1.2);
    gl_PointSize = 2.5 + sin(seed);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position + drift, 1.0);
   }`,
  fragmentShader: `
   uniform vec3 tint;
   uniform float nightFactor;
   varying float vLight;
   void main() {
    float disc = 1.0 - smoothstep(0.05, 0.5, length(gl_PointCoord - 0.5));
    gl_FragColor = vec4(tint, disc * vLight * 0.38 * smoothstep(0.15, 1.0, nightFactor));
    #include <colorspace_fragment>
   }`,
 });
 const points = new Points(geometry, material);
 points.name = 'stadium-air-motes';
 points.userData.gtaoExclude = true;
 points.raycast = () => {};
 points.visible = false;
 points.renderOrder = 3;
 return {
  points,
  update(nightFactor: number, seconds: number) {
   points.visible = nightFactor > 0.15;
   if (!points.visible) return;
   material.uniforms.uTime.value = seconds;
   material.uniforms.nightFactor.value = nightFactor;
  },
  dispose() { geometry.dispose(); material.dispose(); },
 };
}
