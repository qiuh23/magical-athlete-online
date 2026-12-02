import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { GameEvent } from '../src/shared/types.js';
import type { PresentationBeat } from '../src/client/presentation.js';
import {
  characterArchetype, evaluateSemanticPose, resolvePawnAnimationIntent, toSculptClipName,
  type PawnAnimationIntent, type PawnArchetype,
} from '../src/client/scene/pawn-motion-semantics.js';

const archetypes: PawnArchetype[] = ['biped', 'quadruped', 'wheeled', 'soft', 'multi'];
const intents = ['charge', 'cast', 'hit', 'celebrate'] as const;
const identity = { liftY: 0, scaleX: 1, scaleY: 1, scaleZ: 1, pitch: 0, yaw: 0, roll: 0 };

function intent(kind: PresentationBeat['kind'], id = 'actor', options: {
  event?: GameEvent['type']; targets?: string[]; affected?: boolean; fallPhase?: 'trip' | 'recover' | 'down';
} = {}) {
  const beat: PresentationBeat = {
    kind, key: kind, source: 'actor', targets: options.targets ?? ['target'],
    events: options.event ? [{ type: options.event, id: 1, text: '' }] : [],
    durationMs: 1000, motions: [],
  };
  return resolvePawnAnimationIntent({ beat, racer: { id }, affected: options.affected ?? true, fallPhase: options.fallPhase });
}

test('confirmed beat intents distinguish the roller, effect source, impacted target and scorer', () => {
  assert.equal(intent('dice'), 'charge');
  assert.equal(intent('duel-dice', 'target'), 'charge');
  assert.equal(intent('score'), 'celebrate');
  assert.equal(intent('finish'), 'celebrate');
  assert.equal(intent('eliminate', 'target'), 'hit');
  assert.equal(intent('move'), 'move');
  assert.equal(intent('dice', 'actor', { affected: false, fallPhase: 'trip' }), 'idle');
  assert.equal(intent('skill', 'target', { fallPhase: 'trip' }), 'fall');
  assert.equal(intent('move', 'actor', { fallPhase: 'recover' }), 'recover');
  for (const kind of ['skill', 'swap', 'warp'] as const) {
    assert.equal(intent(kind, 'actor', { targets: ['actor'] }), 'cast');
    assert.equal(intent(kind, 'actor', { event: 'move' }), 'cast');
    for (const event of ['trip', 'eliminate', 'push', 'move', 'ability'] as const) {
      assert.equal(intent(kind, 'target', { event }), 'hit');
    }
    assert.equal(intent(kind, 'target', { event: 'turn' }), 'idle');
    assert.equal(intent(kind, 'bystander', { event: 'move' }), 'idle');
  }
});

test('the authored motion archetypes resolve for the full sculpt roster', () => {
  const registry = JSON.parse(readFileSync('scripts/sculpt/character-registry.json', 'utf8')) as { id: string }[];
  assert.ok(registry.length >= 151);
  for (const { id } of registry) assert.ok(archetypes.includes(characterArchetype(id)), id);
  assert.deepEqual(['coach', 'centaur', 'scoocher', 'gunk', 'extra-mile-heads'].map(characterArchetype), archetypes);
  assert.equal(characterArchetype('future-character'), 'biped');
});

test('all twenty semantic curves are distinct and settle cleanly into the five-clip contract', () => {
  const samples = [];
  for (const archetype of archetypes) {
    for (const intent of intents) {
      const poses = [.12, .29, .46, .67, .89].map(phase => evaluateSemanticPose(archetype, intent, phase));
      assert.ok(poses.some(pose => JSON.stringify(pose) !== JSON.stringify(identity)));
      assert.ok(poses.every(pose => pose.liftY >= 0 && pose.scaleX > 0 && pose.scaleY > 0 && pose.scaleZ > 0));
      samples.push(JSON.stringify(poses));
      for (const phase of [-.01, 0, 1, 1.01, NaN]) assert.deepEqual(evaluateSemanticPose(archetype, intent, phase), identity);
      assert.equal(toSculptClipName(intent), 'skill');
    }
    for (const intent of ['idle', 'move', 'fall', 'recover'] satisfies PawnAnimationIntent[]) {
      assert.deepEqual(evaluateSemanticPose(archetype, intent, .45), identity);
      assert.equal(toSculptClipName(intent), intent);
    }
  }
  assert.equal(new Set(samples).size, 20);
});
