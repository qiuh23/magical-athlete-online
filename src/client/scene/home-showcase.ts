import { ORIGINAL_CHARACTERS } from '../../shared/characters.js';
import { PLAYER_COLORS } from '../../shared/constants.js';
import { boardPoint } from './math.js';

export const SHOWCASE_ROSTER = ORIGINAL_CHARACTERS;
export const SHOWCASE_SQUADS = [
  ['centaur', 'banana', 'blimp', 'alchemist', 'baba-yaga', 'cheerleader'],
  ['hare', 'leaptoad', 'inchworm', 'suckerfish', 'copycat', 'party-animal'],
  ['genius', 'mastermind', 'hypnotist', 'magician', 'rocket-scientist', 'dicemonger'],
  ['duelist', 'skipper', 'legs', 'coach', 'stickler', 'heckler'],
  ['egg', 'gunk', 'huge-baby', 'mouth', 'flip-flop', 'scoocher'],
  ['sisyphus', 'romantic', 'twin', 'third-wheel', 'lackey', 'lovable-loser'],
] as const;
export function pickNextShowcaseSquad(currentIndex: number) {
  return (currentIndex + 1) % SHOWCASE_SQUADS.length;
}

export const STATIC_FRAME_SECONDS = 9.2;
const LOOP_SECONDS = 24;
const names = new Map(SHOWCASE_ROSTER.map(card => [card.id, card.nameZh]));
type Point = [number, number, number];
export type ShowcaseAnimation = 'idle' | 'move' | 'skill' | 'fall' | 'recover';
export interface ShowcaseRacer {
  characterId: string;
  tileProgress: number;
  position: Point;
  yaw: number;
  pitch: number;
  roll: number;
  hopY: number;
  animation: ShowcaseAnimation;
  color: string;
  fallen: boolean;
  sprinting: boolean;
  leading: boolean;
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
function ease(t: number) {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
}

// Distances in tiles. The second runner stalls on the bend while the third gains
// the inside line. Negative marks occupy the extended starting grid.
const times = [0, 4, 8, 10, 13, 16, 20, 21.3];
const marks = [
  [0,     5.2, 11.4, 14.6, 18.2, 22,   29,   29.8],
  [-.45,  4.4, 11.8, 11.9, 15.4, 21.4, 28.6, 29.7],
  [-.5,   4.5, 10.7, 13.7, 18.6, 23.4, 30,   30.2],
  [-.95,  3.9, 10.2, 13.5, 17.7, 21.4, 28.1, 29.1],
  [-1.4,  3.4,  8.9,  9.8, 14.0, 20.3, 27.8, 28.9],
  [-1.45, 3.6,  9.8, 12.8, 17.3, 21.9, 28.8, 29.5],
];
const lanes = [0, -.8, .8, 0, -.8, .8];
const tiles = Array.from({ length: 31 }, (_, i) => boardPoint(i, false, 'mild'));

// Monotone Hermite interpolation preserves pace between marks, braking to
// rest at the grid and finish. A small slope on either side eases into a fall.
function tangent(row: number[], i: number) {
  if (i === 0 || i === times.length - 1) return 0;
  const before = (row[i] - row[i - 1]) / (times[i] - times[i - 1]);
  const after = (row[i + 1] - row[i]) / (times[i + 1] - times[i]);
  return 2 * before * after / (before + after);
}
function distanceAt(t: number, row: number[]) {
  const end = times.findIndex(time => time > t);
  if (end < 0) return row[row.length - 1];
  const i = end - 1, duration = times[end] - times[i], u = (t - times[i]) / duration;
  return mix(row[i], row[end], ease(u)) + duration * u * (1 - u) *
    ((1 - u) * tangent(row, i) - u * tangent(row, end));
}

function trackPose(distance: number, lane: number) {
  // Join the two parallel straights around the open end of the U. Lane
  // ellipses keep their order through the victory lap and onto the next grid.
  if (distance > 30) {
    const finish = tiles[30], start = tiles[0];
    if (distance >= 33) {
      return { x: mix(finish[0], start[0], (distance - 33) / 3), z: start[2] - lane, yaw: Math.PI / 2 };
    }
    const angle = (distance - 30) * Math.PI / 3;
    const rx = 1.8 + lane, rz = (finish[2] - start[2]) / 2 + lane;
    return { x: finish[0] - rx * Math.sin(angle), z: (finish[2] + start[2]) / 2 + rz * Math.cos(angle),
      yaw: -Math.PI / 2 - Math.atan2(rz * Math.sin(angle), rx * Math.cos(angle)) };
  }
  const index = clamp(Math.floor(distance), 0, 29);
  const a = tiles[index], b = tiles[index + 1], u = distance - index;
  // Round each right angle using the adjacent tile centres as the endpoints
  // of a quadratic bend. The lane normal follows its continuous tangent.
  const corner = distance < 13.5 ? 12 : 15;
  let x = mix(a[0], b[0], u), z = mix(a[2], b[2], u);
  let dx = b[0] - a[0], dz = b[2] - a[2];
  if (Math.abs(distance - corner) < 1) {
    const t = (distance - corner + 1) / 2;
    const before = tiles[corner - 1], mid = tiles[corner], after = tiles[corner + 1];
    const ax = mix(before[0], mid[0], t), az = mix(before[2], mid[2], t);
    const bx = mix(mid[0], after[0], t), bz = mix(mid[2], after[2], t);
    x = mix(ax, bx, t);
    z = mix(az, bz, t);
    dx = bx - ax;
    dz = bz - az;
  }
  const yaw = Math.atan2(dx, dz);
  return { x: x + Math.cos(yaw) * lane, z: z - Math.sin(yaw) * lane, yaw };
}

function racerAt(characterId: string, i: number, t: number): ShowcaseRacer {
  const row = marks[i], lane = lanes[i], distance = distanceAt(t, row);
  const regroup = ease((t - 21.3) / 2.7);
  const pose = trackPose(mix(distance, 36 + row[0], regroup), lane);
  const fallen = i === 1 && t >= 8 && t < 10;
  const recovering = i === 1 && t >= 10 && t < 11;
  const sprinting = i === 2 && t >= 12 && t < 20;
  const stride = ease(t / .8) * (1 - ease((t - 20) / 1.3)) + Math.sin(Math.PI * regroup);
  const tilt = i === 1 ? ease((t - 8) / .6) * (1 - ease(t - 10)) : 0;
  const burst = i === 2 ? ease(t - 12) * (1 - ease(t - 19)) : 0;
  const hopY = (.07 + .045 * burst) * stride * (1 - tilt) * Math.sin(t * 8 + i) ** 2;
  const animation = fallen ? 'fall' : recovering ? 'recover' : sprinting ? 'skill' : stride > .025 ? 'move' : 'idle';
  return { characterId, tileProgress: mix(clamp(distance, 0, 30), 0, regroup),
    position: [pose.x, tiles[0][1] + .02 + hopY + .26 * tilt, pose.z], yaw: pose.yaw,
    pitch: .13 * stride * (1 - tilt), roll: tilt * 1.12, hopY, animation,
    color: PLAYER_COLORS[i], fallen, sprinting, leading: false };
}

const calls = [
  [0, '冲出起跑线领跑全场！'], [1, '贴着内道追上来了！'],
  [1, '脚底一滑，摔了个跟头！'], [2, '弯道发力，抢到前面了！'],
  [2, '甩开大步，向终点冲刺！'], [2, '率先撞线，彩屑飞起来啦！'],
] as const;

export function evaluateHomeShowcase(elapsedSeconds: number, squad: readonly string[]) {
  const time = ((elapsedSeconds % LOOP_SECONDS) + LOOP_SECONDS) % LOOP_SECONDS;
  const racers = squad.map((id, i) => racerAt(id, i, time));
  const leader = racers.reduce((a, b) => a.tileProgress >= b.tileProgress ? a : b);
  leader.leading = true;
  const [speaker, call] = calls[Math.floor(time / 4)];
  const spotlightCharacterId = squad[speaker];
  const focusPoint: Point = [0, tiles[0][1] + .6, 0];
  for (const racer of racers) {
    // Average each runner's heading as well as their position for bend preview.
    focusPoint[0] += (racer.position[0] + .75 * Math.sin(racer.yaw)) / racers.length;
    focusPoint[2] += (racer.position[2] + .75 * Math.cos(racer.yaw)) / racers.length;
  }
  return { racers, spotlightCharacterId, tickerText: names.get(spotlightCharacterId) + call,
    focusPoint, celebrating: time >= 20, staticFrameSeconds: STATIC_FRAME_SECONDS };
}
