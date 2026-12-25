import { Color } from 'three';
import { ATHLETE_LIGHT_PRESETS, type AthleteLightMode } from '../StudioLightingV7.js';
const modes=['day','dusk','night'] as const;
const presetColors = modes.map(mode => {
  const { sky, ground, key, fill } = ATHLETE_LIGHT_PRESETS[mode];
  return { skyColor: new Color(sky), ground: new Color(ground), key: new Color(key), fill: new Color(fill) };
});
type VenueLightingState = { phase: number; venue: number; nightFactor: number };
const lightingColors = new WeakMap<VenueLightingState, typeof presetColors[number]>();
function colorsFor(state: VenueLightingState) {
  let colors = lightingColors.get(state);
  if (!colors) {
    colors = { skyColor: new Color(), ground: new Color(), key: new Color(), fill: new Color() };
    lightingColors.set(state, colors);
  }
  return colors;
}
/** Night remains a lit sporting venue. Local white pools do the main work;
 * modest broad fill keeps pawns and idle mechanisms readable between pools. */
export const VENUE_NIGHT_FLOOR={ambient:.05,hemi:.28,env:.28,keyPower:.42,fillPower:.18} as const;
export const VENUE_LIGHT_ONSET_PHASE=.8;
/** Keep most daylight fully off, then ease into the existing dusk/night levels. */
export function venueFixtureNightFactor(value:number){
 const p=Math.max(0,Math.min(2,value)),smooth=(t:number)=>t*t*(3-2*t);
 if(p<=VENUE_LIGHT_ONSET_PHASE)return 0;
 return p<=1?.12*smooth((p-VENUE_LIGHT_ONSET_PHASE)/(1-VENUE_LIGHT_ONSET_PHASE)):.12+.88*smooth(p-1);
}
const phase=(mode:AthleteLightMode|number)=>typeof mode==='number'?Math.max(0,Math.min(2,mode)):modes.indexOf(mode);
export function createVenueLightingState(mode: AthleteLightMode | number): VenueLightingState {
  const state = { phase: phase(mode), venue: 0, nightFactor: 0 };
  colorsFor(state);
  return state;
}
/** One interruptible phase drives all lights. Output colors are reused on the next step. */
export function stepVenueLighting(state:VenueLightingState,mode:AthleteLightMode|number,ready:boolean,delta:number,paused=false){
  const target=phase(mode),step=paused?0:Math.min(.05,Math.max(0,delta))*1.8;
  const approach=(a:number,b:number)=>a+Math.sign(b-a)*Math.min(Math.abs(b-a),step);
  state.phase=approach(state.phase,target);state.venue=approach(state.venue,ready?1:0);
  const lower = Math.min(1, Math.floor(state.phase)), upper = lower + 1, mix = state.phase - lower;
  const from = modes[lower]!, to = modes[upper]!;
  const a=ATHLETE_LIGHT_PRESETS[from],b=ATHLETE_LIGHT_PRESETS[to],lerp=(x:number,y:number)=>x+(y-x)*mix;
  const aColors = presetColors[lower]!, bColors = presetColors[upper]!, colors = colorsFor(state);
  colors.skyColor.lerpColors(aColors.skyColor, bColors.skyColor, mix);
  colors.ground.lerpColors(aColors.ground, bColors.ground, mix);
  colors.key.lerpColors(aColors.key, bColors.key, mix);
  colors.fill.lerpColors(aColors.fill, bColors.fill, mix);
  state.nightFactor=venueFixtureNightFactor(state.phase);
  const fixtureFactor=state.nightFactor*state.venue,number=(key:'exposure'|'ambient'|'hemi'|'env'|'keyPower'|'fillPower'|'shadow')=>lerp(a[key],b[key]);
  return {sky:{from,to,mix},nightFactor:fixtureFactor,active:state.phase!==target||state.venue!==(ready?1:0),
    exposure:number('exposure'),
    ...Object.fromEntries((Object.keys(VENUE_NIGHT_FLOOR) as (keyof typeof VENUE_NIGHT_FLOOR)[]).map(key=>[key,number(key)+(VENUE_NIGHT_FLOOR[key]-ATHLETE_LIGHT_PRESETS.night[key])*fixtureFactor])) as typeof VENUE_NIGHT_FLOOR,
    shadow:number('shadow'),
    ...colors};
}

/** Disabled zero-output lights must not enter the renderer's local shadow pass. */
export function applyVenueSpotState(light:{intensity:number;visible:boolean},intensity:number,nightFactor:number){
 const factor=Math.max(0,Math.min(1,nightFactor));light.intensity=intensity*factor;light.visible=factor>0;
}
