import test from 'node:test';
import assert from 'node:assert/strict';
import type { Racer } from '../src/shared/types.js';
import { pawnOccupancy } from '../src/client/scene/camera.js';
import { overtakeWaypoints, pawnRoute, strideLift, strideProgress } from '../src/client/scene/pawn-motion.js';
import { boardPoint, TILE } from '../src/client/scene/math.js';

test('forward and backward routes keep exact endpoints and rounded corners inside the track', () => {
  for (const compact of [false, true]) for (const reverse of [false, true]) {
    const positions = [10, 11, 12, 13, 14, 15, 16, 17]; if (reverse) positions.reverse();
    const points = positions.map(position => boardPoint(position, compact)), route = pawnRoute(points);
    const start = route.getPointAt(0), end = route.getPointAt(1);
    assert.equal(start.x, points[0]![0]); assert.equal(start.z, points[0]![2]);
    assert.ok(end.distanceTo(pawnRoute([points.at(-1)!]).getPointAt(0)) < 1e-10);
    for (let step = 0; step <= 200; step++) {
      const point = route.getPointAt(step / 200);
      assert.ok(points.some(centre => Math.hypot(point.x - centre[0], point.z - centre[2]) <= TILE * .6), 'curved motion stays on its numbered route');
    }
  }
});
test('small strides land softly and acceleration eases into and out of the route', () => {
  assert.equal(strideProgress(0), 0); assert.equal(strideProgress(1), 1);
  assert.ok(strideProgress(.001) < .00001); assert.ok(1 - strideProgress(.999) < .00001);
  for (let step = 0; step <= 6; step++) {
    assert.ok(strideLift(step / 6, 6) < 1e-10);
    assert.ok(strideLift((step + .001) / 6, 6) < .000001);
  }
  for (let step = 0; step <= 100; step++) assert.ok(strideLift(step / 100, 6) <= .075);
});

const racer = (id: string, position: number, eliminated = false) => ({ id, position, eliminated }) as Racer;
const movingRacer = racer('runner', 1);
const startOffset = { x: .25, z: -.33 }, endOffset = { x: -.41, z: .27 };
const overtake = { path: [1, 2, 3], movingRacer, compact: false, track: 'mild' as const, startOffset, endOffset };

test('overtaking preserves both occupancy endpoints and leaves empty and eliminated cells centered', () => {
  for (const compact of [false, true]) {
    const [first, middle, last] = overtakeWaypoints({ ...overtake, compact, racers: [movingRacer, racer('out', 2, true)] });
    const [a, b, c] = overtake.path.map(node => boardPoint(node, compact));
    assert.deepEqual(first, [a![0] + startOffset.x, a![1], a![2] + startOffset.z]);
    assert.deepEqual(middle, b);
    assert.deepEqual(last, [c![0] + endOffset.x, c![1], c![2] + endOffset.z]);
  }
});

test('occupied waypoints arc perpendicular to the route and away from the resident side', () => {
  // A three-racer cluster occupies two uneven rows with a nonzero mean Z.
  const residents = ['one', 'two', 'three'].map(id => racer(id, 2));
  const racers = [movingRacer, ...residents];
  const [first, shifted, last] = overtakeWaypoints({ ...overtake, racers });
  const [centerX, centerY, centerZ] = boardPoint(2, false);
  const dx = shifted![0] - centerX, dz = shifted![2] - centerZ;
  const tangent = [boardPoint(3, false)[0] - boardPoint(1, false)[0], boardPoint(3, false)[2] - boardPoint(1, false)[2]];
  const residentZ = residents.reduce((sum, resident) => sum + pawnOccupancy(resident, racers, 2).z, 0);
  assert.ok(dz * residentZ < 0);
  assert.ok(shifted![1] > centerY && shifted![1] <= centerY + .2);
  assert.ok(Math.abs(dx * tangent[0]! + dz * tangent[1]!) < 1e-12);
  assert.ok(Math.hypot(dx, dz) >= .50 && Math.hypot(dx, dz) <= .60);
  const empty = overtakeWaypoints({ ...overtake, racers: [] });
  assert.deepEqual([first, last], [empty[0], empty.at(-1)]);
});

test('linear and bridge routes keep subtle deterministic deflection within narrow clearance', () => {
  for (const track of ['mild', 'bridges'] as const) {
    const options = { ...overtake, track, linear: true, racers: [movingRacer, racer('centered', 2)] };
    const points = overtakeWaypoints(options);
    assert.deepEqual(overtakeWaypoints(options), points);
    const center = boardPoint(2, false, track);
    const shift = Math.hypot(points[1]![0] - center[0], points[1]![2] - center[2]);
    assert.ok(shift > 0 && shift <= .20, `${track}: ${shift}`);
    assert.ok(points[1]![1] > center[1] && points[1]![1] <= center[1] + .2);
  }
});
