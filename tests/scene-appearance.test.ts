import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SCENE_APPEARANCES, sceneAppearance } from '../src/client/scene-appearance.js';

test('local scene selection exposes auto plus fixed real light modes; missing/invalid preferences default to auto', () => {
  assert.deepEqual(SCENE_APPEARANCES.map(option=>option.value),['auto','day','dusk','night']);
  assert.equal(SCENE_APPEARANCES[0].label, '自动（约9分钟）');
  for(const value of ['auto','day','dusk','night'])assert.equal(sceneAppearance(value),value);
  for(const value of [null,'','noon','Night'])assert.equal(sceneAppearance(value),'auto');
});
test('existing race menu passes local appearance to the real scene without a new overlay or room action', () => {
  const app = readFileSync('src/client/App.tsx', 'utf8');
  const race = readFileSync('src/client/views/RaceView.tsx', 'utf8');
  const menu = readFileSync('src/client/chrome/RoomMenuDrawer.tsx', 'utf8');
  const preferences = readFileSync('src/client/useUiPreferences.ts', 'utf8');
  assert.match(race, /<Board3D[^>]*appearanceMode=\{appearanceMode\}/);
  assert.match(menu, /<div className="presentation-settings">\s*<label>场景光照<select[^>]*aria-label="场景光照"/);
  assert.match(preferences, /localStorage.setItem\('magical-athlete:scene-appearance', appearanceMode\)/);
  assert.match(menu, /value=\{appearanceMode\} onChange=\{event => applySetting\(setAppearanceMode, sceneAppearance\(event.target.value\)\)\}/);
  for (const source of [app, race, menu, preferences]) assert.doesNotMatch(source, /act\(\{[^}]*appearanceMode/);
});
