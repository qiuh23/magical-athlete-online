import { CHARACTERS } from '../../shared/characters.js';

export const SCULPT_VERSION = 'phase6-20261202';

const expansionRoster = CHARACTERS.flatMap(({ id, edition }) =>
  edition && edition !== 'original' ? [[id, edition] as const] : [],
);
expansionRoster.push(['bite-mark-were', 'second-wind'], ['hog-knight-hog', 'second-wind']);

function modelUrls(suffix: string) {
  return Object.fromEntries(expansionRoster.map(([id, pack]) =>
    [id, `/models/${pack}/${id}${suffix}.glb?v=${SCULPT_VERSION}`],
  ));
}

export const expansionModels = modelUrls('');
export const expansionEconomyModels = modelUrls('-economy');

export const ORIGINAL_MODEL_URL = `/models/toy-racers.glb?v=${SCULPT_VERSION}`;
export const ORIGINAL_ECONOMY_URL = `/models/toy-racers-economy.glb?v=${SCULPT_VERSION}`;

export function characterModelUrl(id: string, lowQuality: boolean) {
  if (id === 'banana') return `/models/banana/banana${lowQuality ? '-economy' : ''}.glb?v=${SCULPT_VERSION}`;
  const expansion = lowQuality ? expansionEconomyModels : expansionModels;
  if (Object.hasOwn(expansion, id)) return expansion[id]!;
  return lowQuality ? ORIGINAL_ECONOMY_URL : ORIGINAL_MODEL_URL;
}
