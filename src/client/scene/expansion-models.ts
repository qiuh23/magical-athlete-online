import { CHARACTERS, ORIGINAL_CHARACTERS } from '../../shared/characters.js';

export const SCULPT_VERSION = 'phase6-20261202';

const originalRoster = ORIGINAL_CHARACTERS.map(({ id }) => [id, 'original'] as const);
const expansionRoster = CHARACTERS.flatMap(({ id, edition }) =>
  edition && edition !== 'original' ? [[id, edition] as const] : [],
);
expansionRoster.push(['bite-mark-were', 'second-wind'], ['hog-knight-hog', 'second-wind']);

function modelUrls(roster: readonly (readonly [string, string])[], suffix: string) {
  return Object.fromEntries(roster.map(([id, pack]) =>
    [id, `/models/${pack}/${id}${suffix}.glb?v=${SCULPT_VERSION}`],
  ));
}

export const originalModels = modelUrls(originalRoster, '');
export const originalEconomyModels = modelUrls(originalRoster, '-economy');
export const expansionModels = modelUrls(expansionRoster, '');
export const expansionEconomyModels = modelUrls(expansionRoster, '-economy');

export function characterModelUrl(id: string, lowQuality: boolean) {
  if (id === 'banana') return `/models/banana/banana${lowQuality ? '-economy' : ''}.glb?v=${SCULPT_VERSION}`;
  const expansion = lowQuality ? expansionEconomyModels : expansionModels;
  if (Object.hasOwn(expansion, id)) return expansion[id]!;
  const original = lowQuality ? originalEconomyModels : originalModels;
  return Object.hasOwn(original, id) ? original[id]! : '';
}
