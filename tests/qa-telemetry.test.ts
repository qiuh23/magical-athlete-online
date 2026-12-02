import assert from 'node:assert/strict';
import test from 'node:test';
import { isQaTelemetryEnabled } from '../src/client/scene/qa-telemetry.js';

test('QA telemetry is off in a clean environment and for non-qualifying flag values', () => {
  assert.equal(isQaTelemetryEnabled(), false);
  assert.equal(isQaTelemetryEnabled({ search: '?qa=0&debug=true', storage: 'true', flag: false, webdriver: false }), false);
  assert.equal(isQaTelemetryEnabled({ search: '?unrelated=qa%3D1' }), false);
});

test('each QA opt-in independently enables telemetry', () => {
  for (const env of [{ search: '?qa=1' }, { search: '?debug=1' }, { storage: '1' }, { flag: true }, { webdriver: true }]) {
    assert.equal(isQaTelemetryEnabled(env), true, JSON.stringify(env));
  }
});
