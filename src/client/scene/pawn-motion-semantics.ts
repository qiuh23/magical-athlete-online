import type { PresentationBeat } from '../presentation.js';
import type { Racer } from '../../shared/types.js';
import type { ToyAnimation } from './toy-presentation.js';

export type PawnArchetype = 'biped' | 'quadruped' | 'wheeled' | 'soft' | 'multi';
export type PawnAnimationIntent = 'idle' | 'move' | 'fall' | 'recover' | 'charge' | 'cast' | 'hit' | 'celebrate';
type SemanticIntent = 'charge' | 'cast' | 'hit' | 'celebrate';

const archetypes: ReadonlyMap<string, PawnArchetype> = new Map(
  ([
    ['wheeled', ['speed-demon', 'third-wheel', 'show-off', 'leaf-race-car', 'scoocher']],
    ['quadruped', ['centaur', 'leaptoad', 'hog-knight-hog', 'leaf-dark-horse', 'leaf-lonely-wolf', 'wurstii-frogger', 'hopfrog', 'blunderdog']],
    ['soft', ['gunk', 'kraken', 'inchworm', 'mush', 'the-hose', 'leaf-spiteful-spirit', 'leaf-catfish', 'extra-mile-whisper', 'extra-mile-snake-eyes', 'extra-mile-oddball', 'wurstii-magikarp', 'wurstii-piranha-plant', 'tail', 'suckerfish']],
    ['multi', ['twin', 'copycat', 'doppelgangster', 'wurstii-chip-n-dale', 'wurstii-fluffin-puffins', 'extra-mile-dom-and-gary', 'extra-mile-heads']],
  ] as const).flatMap(([archetype, ids]) => ids.map(id => [id, archetype] as const)),
);

export function characterArchetype(characterId: string): PawnArchetype {
  return archetypes.get(characterId) ?? 'biped';
}

export function resolvePawnAnimationIntent({ beat, racer, fallPhase, affected }: {
  beat?: PresentationBeat;
  racer: Pick<Racer, 'id'>;
  fallPhase?: 'trip' | 'recover' | 'down';
  affected: boolean;
}): PawnAnimationIntent {
  if (!affected) return 'idle';
  if (fallPhase === 'trip') return 'fall';
  if (fallPhase === 'recover') return 'recover';
  switch (beat?.kind) {
    case 'move': return 'move';
    case 'dice':
    case 'duel-dice': return 'charge';
    case 'score':
    case 'finish': return 'celebrate';
    case 'eliminate': return 'hit';
    case 'skill':
    case 'swap':
    case 'warp':
      if (beat.source === racer.id) return 'cast';
      if (beat.targets.includes(racer.id) && beat.events.some(event =>
        event.type === 'trip' || event.type === 'eliminate' || event.type === 'push' || event.type === 'move' || event.type === 'ability'
      )) return 'hit';
  }
  return 'idle';
}

export function isSemanticIntent(intent: PawnAnimationIntent): intent is SemanticIntent {
  return intent === 'charge' || intent === 'cast' || intent === 'hit' || intent === 'celebrate';
}

export function toSculptClipName(intent: PawnAnimationIntent): ToyAnimation {
  return isSemanticIntent(intent) ? 'skill' : intent;
}

type Pose = { liftY: number; scaleX: number; scaleY: number; scaleZ: number; pitch: number; yaw: number; roll: number };
const identity: Readonly<Pose> = { liftY: 0, scaleX: 1, scaleY: 1, scaleZ: 1, pitch: 0, yaw: 0, roll: 0 };

// Lift in world units, relative X/Y/Z deformation, then pitch/yaw/roll in radians.
type PoseAmplitude = readonly [lift: number, x: number, y: number, z: number, pitch: number, yaw: number, roll: number];
const poses: Record<PawnArchetype, Record<SemanticIntent, PoseAmplitude>> = {
  biped: {
    charge: [.035, .03, -.09, .03, -.18, .10, -.08],
    cast: [.10, -.025, .08, -.03, .24, .25, -.16],
    hit: [.035, .025, -.08, .04, -.30, -.16, .20],
    celebrate: [.22, -.04, .12, -.035, -.12, .14, .14],
  },
  quadruped: {
    charge: [.012, .035, -.075, .055, -.21, .025, .03],
    cast: [.075, -.025, .05, .07, .33, .07, .08],
    hit: [.025, .04, -.10, .065, -.27, -.05, -.24],
    celebrate: [.16, -.025, .075, .035, .25, .08, .065],
  },
  wheeled: {
    charge: [0, 0, 0, 0, -.10, .075, .025],
    cast: [.025, 0, 0, 0, .16, .20, -.075],
    hit: [.012, 0, 0, 0, -.085, -.32, .13],
    celebrate: [.06, 0, 0, 0, .15, .29, .12],
  },
  soft: {
    charge: [.02, .16, -.25, .12, -.09, .05, .05],
    cast: [.11, -.15, .26, -.11, .14, .12, -.09],
    hit: [.018, .20, -.30, .14, -.16, -.07, .15],
    celebrate: [.18, -.16, .26, -.13, -.08, .06, .10],
  },
  multi: {
    charge: [.022, .09, -.075, .015, -.10, .19, -.16],
    cast: [.07, .12, -.045, -.035, .12, .34, .22],
    hit: [.045, -.12, .035, .09, -.17, -.27, -.30],
    celebrate: [.14, .11, .07, -.04, .09, .27, .23],
  },
};
const bump = (phase: number) => phase > 0 && phase < 1 ? Math.sin(Math.PI * phase) ** 2 : 0;

export function evaluateSemanticPose(archetype: PawnArchetype, intent: PawnAnimationIntent, phase: number): Readonly<Pose> {
  if (!isSemanticIntent(intent) || !(phase > 0 && phase < 1)) return identity;
  const [lift, x, y, z, pitch, yaw, roll] = poses[archetype][intent];
  let weight: number, twist: number, airtime: number;
  switch (intent) {
    case 'charge':
      weight = bump(phase ** 1.35);
      twist = weight;
      airtime = bump((phase - .63) / .37);
      break;
    case 'cast':
      airtime = bump((phase - .20) / .80);
      weight = airtime - .45 * bump(phase / .34);
      twist = airtime - .60 * bump(phase / .34);
      break;
    case 'hit':
      airtime = bump(phase / .57);
      weight = airtime - .28 * bump((phase - .39) / .61);
      twist = weight;
      break;
    case 'celebrate':
      airtime = bump(phase / .59) + .55 * bump((phase - .59) / .41);
      weight = airtime - .35 * bump((phase - .51) / .18);
      twist = bump(phase) * Math.cos(phase * Math.PI);
      break;
  }
  return {
    liftY: lift * airtime,
    scaleX: 1 + x * weight,
    scaleY: 1 + y * weight,
    scaleZ: 1 + z * weight,
    pitch: pitch * weight,
    yaw: yaw * twist,
    roll: roll * twist,
  };
}
