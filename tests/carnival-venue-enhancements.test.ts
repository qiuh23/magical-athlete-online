import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BoxGeometry, type BufferGeometry, Color, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Raycaster, Texture, TorusGeometry, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { TRACKS, type TrackId } from '../src/shared/tracks.js';
import { expansionOutline } from '../src/client/scene/expansion-layout.js';
import { isNaturalMap } from '../src/client/scene/environment/layout.js';
import { boardPoint, trackNodeIds } from '../src/client/scene/math.js';
import { activeMechanismLayout } from '../src/client/scene/mechanisms/layout.js';
import { fullCoveragePlacements } from '../src/client/scene/environment/full-coverage.js';
import { tileTheme } from '../src/client/scene/environment/tile-finish.js';
import { carnivalPreloadUrls } from '../src/client/scene/preload-racetrack-assets.js';
import { planCarnivalVenue, venueClearance, whirlyPortalAnchors, type VenueOptions } from '../src/client/scene/carnival/venue-layout.js';
import { buildCarnivalBatches } from '../src/client/scene/carnival/CarnivalVenueEnhancements.js';
import { buildWhirlyAccents } from '../src/client/scene/carnival/WhirlyEnhancements.js';
import { crowdTime, spectatorWave } from '../src/client/scene/carnival/spectators.js';

function kitLoader() {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  // Override the built-in WebP plugin before it tries to decode via browser APIs.
  loader.register(() => ({ name: 'EXT_texture_webp', loadTexture: async () => new Texture() }));
  return loader;
}

const tracks = Object.keys(TRACKS) as TrackId[];
const tiers = [
  { compact: false, lowQuality: false }, { compact: true, lowQuality: false },
  { compact: false, lowQuality: true }, { compact: true, lowQuality: true },
];
function scene<T>(mechanisms: boolean, run: () => T) {
  const previous = globalThis.window;
  try {
    Object.assign(globalThis, { window: { location: { search: mechanisms ? '?environment=1&mechanisms=1' : '' } } });
    return run();
  } finally {
    if (previous === undefined) Reflect.deleteProperty(globalThis, 'window');
    else Object.assign(globalThis, { window: previous });
  }
}

function checkLayout(options: VenueOptions) {
  const { track, compact, mode, mechanismsActive, reversed } = options;
  const plan = planCarnivalVenue(options);
  assert.deepEqual(plan, planCarnivalVenue(options));
  const { props, rails } = plan;
  const { trackClear, sceneryClear, gates, edges } = venueClearance(options);
  const { scale } = activeMechanismLayout(track);
  const rotate = compact && mode !== 'home';
  const points = trackNodeIds(track).map(n => boardPoint(n, rotate, track));
  for (const p of [...props, ...rails]) {
    assert.ok([...p.position, p.yaw, ...('size' in p ? [p.size] : [p.length, p.rise])].every(Number.isFinite));
    const [x, , z] = p.position;
    const disc = { x: rotate ? z : x, z: rotate ? -x : z, r: .001 };
    assert.ok(sceneryClear(disc));
    const gap = Math.min(...points.map(([a, , b]) => Math.hypot(x - a, z - b)));
    if ('name' in p && p.name.startsWith('prop_tile_')) {
      const [a, , b] = boardPoint(p.node!, rotate, track);
      assert.ok(Math.abs(Math.abs(x - a) - .86) < 1e-6 && Math.abs(Math.abs(z - b) - .86) < 1e-6);
      assert.ok(gap > .79);
      for (const [u, v] of edges) {
        const dx = v[0] - u[0], dz = v[2] - u[2];
        const t = Math.min(1, Math.max(0, ((disc.x - u[0]) * dx + (disc.z - u[2]) * dz) / (dx * dx + dz * dz || 1)));
        assert.ok(Math.hypot(disc.x - u[0] - dx * t, disc.z - u[2] - dz * t) > .70);
      }
    } else {
      assert.ok(gap / scale >= 1.35, JSON.stringify(p));
      assert.ok(trackClear(disc), JSON.stringify(p));
    }
  }
  for (const [i, gate] of gates.entries()) {
    const name = Boolean(i) !== Boolean(reversed) ? 'prop_confetti_cannon' : 'prop_start_light';
    const pair = props.filter(p => p.name === name);
    assert.equal(pair.length, 2);
    assert.ok((pair[0].position[rotate ? 2 : 0] - gate.position[0]) * (pair[1].position[rotate ? 2 : 0] - gate.position[0]) < 0);
  }
  assert.equal(props.filter(p => p.name === 'prop_trophy_stand').length, 1);
  for (const name of ['prop_parasol', 'prop_speaker_post', 'prop_corner_bumper', 'prop_toy_shrub']) assert.ok(props.some(p => p.name === name));
  assert.deepEqual(props.filter(p => p.name.startsWith('prop_tile')).map(p => p.node), Object.keys(TRACKS[track].specials).map(Number));
  if (mechanismsActive) for (const { anchor, matrix } of fullCoveragePlacements(track, rotate)) {
    const parts = props.filter(p => p.anchor === anchor.id);
    assert.equal(parts.length, ['trip', 'punch'].includes(anchor.kind) ? 4 : 3, anchor.id);
    const base = parts.find(p => p.name === 'mech_hazard_collar')!;
    const top = parts.find(p => p.name === 'mech_status_beacon')!;
    const inverse = matrix.clone().invert();
    const local = new Vector3(...base.position).applyMatrix4(inverse);
    assert.ok(Math.abs(local.y + 1.25) < 1e-6 && local.z > 1.1);
    assert.ok(new Vector3(...top.position).applyMatrix4(inverse).y + .26 < 0);
    const tile = new Vector3(...boardPoint(anchor.node, rotate, track));
    const cabinet = new Vector3(anchor.kind === 'punch' ? -.58 : 0, 0, anchor.kind === 'punch' ? 1.9 : anchor.kind === 'trip' ? 1.62 : 1.65).applyMatrix4(matrix);
    const marker = props.find(p => p.node === anchor.node && !p.anchor)!;
    assert.ok(cabinet.sub(tile).dot(new Vector3(...marker.position).sub(tile)) < 1e-5);
  } else assert.ok(props.every(p => !p.anchor));
  return props.length;
}

for (const label of [...tracks, 'home'] as const) test(label + ' has deterministic safe landmarks and tiered density', () => {
  const track = label === 'home' ? 'mild' : label;
  for (const enabled of [false, true]) scene(enabled, () => {
    for (const reversed of [false, true]) {
      const counts = tiers.map(tier => checkLayout({
        track, ...tier, reversed, mode: label === 'home' ? 'home' : 'race',
        mechanismsActive: enabled && activeMechanismLayout(track).lift > 0, fallback: !enabled
      }));
      assert.ok(counts[0] > counts[1] && counts[1] > counts[2]);
      assert.equal(counts[2], counts[3]);
    }
  });
});

test('ground props fit the turf, authored island or a single seating deck through their full width', async () => {
  const loader = kitLoader();
  const load = async (url: string) => {
    const { scene } = await loader.parseAsync(Uint8Array.from(readFileSync('public' + url)).buffer, '');
    scene.updateMatrixWorld(true);
    return scene;
  };
  const kit = await load(carnivalPreloadUrls(false)[0]);
  // Sample the silhouette of each actual GLB, including both ends of long props.
  const outlines = new Map(kit.children.map(source => {
    const vertices: Vector3[] = [];
    source.traverse(mesh => {
      if (!(mesh instanceof Mesh)) return;
      const pos = mesh.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) vertices.push(new Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld));
    });
    const rim = Array.from({ length: 32 }, (_, i) => {
      const axis = new Vector3(Math.cos(i * Math.PI / 16), 0, Math.sin(i * Math.PI / 16));
      return vertices.reduce((a, b) => a.dot(axis) > b.dot(axis) ? a : b);
    });
    return [source.name, [...new Set(rim)]];
  }));
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0));
  for (const track of tracks) {
    const island = isNaturalMap(track) ? await load('/models/environment-rebuilt-v2/' + track + '_base.glb') : null;
    for (const enabled of [true, false]) for (const raised of [true, false]) scene(raised, () => {
      const { scale, lift } = activeMechanismLayout(track);
      const cap = expansionOutline(track, 1.42).getPoints(5);
      for (const reversed of [true, false]) for (const tier of tiers) {
        const options = { track, ...tier, reversed, mechanismsActive: enabled && !!lift, fallback: !enabled };
        const { seating } = venueClearance(options);
        const { props } = planCarnivalVenue(options);
        for (const name of ['prop_confetti_cannon', 'prop_start_light']) {
          assert.equal(props.filter(p => p.name === name).length, 2, track + ' ' + name);
        }
        for (const p of props) {
          if (p.anchor || p.node !== undefined) continue;
          const world = new Matrix4().makeRotationY(p.yaw).setPosition(...p.position).scale(new Vector3().setScalar(p.size));
          if (tier.compact) world.premultiply(new Matrix4().makeRotationY(Math.PI / 2));
          const rim = outlines.get(p.name)!.map(v => v.clone().applyMatrix4(world));
          const label = track + ' ' + JSON.stringify(p);
          if (!island && p.name === 'prop_trophy_stand') assert.ok(rim.every(v => Math.abs(v.z) < 1.8 * scale), label);
          const supported = rim.every(({ x, z }) => {
            if (island && enabled) {
              ray.ray.origin.set(x / scale, 1, z / scale);
              return ray.intersectObject(island.children[0]).length > 0;
            }
            if (!island && (Math.abs(x) >= 17.09 * scale || Math.abs(z) >= 4.90 * scale)) return false;
            return (!lift && !island) || cap.every((a, i) => {
              const b = cap[(i + 1) % cap.length];
              return (b.x - a.x) * (z + a.y) + (b.y - a.y) * (x - a.x) >= 0;
            });
          });
          if (supported) continue;
          assert.ok(enabled && p.position[1] === seating.ground, label);
          const paved = seating.promenades.some(({ a, b, width }) => {
            const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
            return rim.every(({ x, z }) => {
              const u = ((x - a[0]) * dx + (z - a[1]) * dz) / length;
              return u > 0 && u < length && Math.abs((x - a[0]) * dz - (z - a[1]) * dx) < width * length / 2;
            });
          });
          assert.ok(paved || (island && seating.bays.some(bay => rim.every(v => {
            const local = v.clone().sub(new Vector3(bay.x, 0, bay.z)).applyAxisAngle(new Vector3(0, 1, 0), -bay.yaw);
            return (Math.abs(local.x) < 3.325 && Math.abs(local.z - .35) < 2.1)
              || (bay.yaw < -1 && Math.abs(local.x) < .6 && Math.abs(local.z - 2.5) < 1.2);
          }))), label);
        }
      }
    });
  }
});

test('expanded spacing keeps every cabinet represented and every post outside the protected radius', () => {
  scene(true, () => {
    for (const spacing of [2.05, 2.6, 3, 4.7]) {
      window.location.search = '?environment=1&mechanisms=1&mechanismSpacing=' + spacing;
      for (const track of tracks) {
        const { scale, lift } = activeMechanismLayout(track);
        if (!lift) continue;
        const { props } = planCarnivalVenue({ track, compact: false, lowQuality: false, mechanismsActive: true });
        assert.equal(props.filter(p => p.name === 'mech_status_beacon').length, Object.keys(TRACKS[track].specials).length);
        const points = trackNodeIds(track).map(n => boardPoint(n, false, track));
        for (const p of props.filter(p => p.anchor)) {
          assert.ok(points.every(([x, , z]) => Math.hypot(x - p.position[0], z - p.position[2]) / scale >= 1.35));
        }
      }
    }
  });
});

test('six reciprocal portal pairs, two halos each, tiered pearls and static rest', () => {
  for (const enabled of [true, false]) scene(enabled, () => {
    for (const tier of tiers) {
      const anchors = whirlyPortalAnchors(tier.compact);
      assert.equal(anchors.length, 12);
      assert.equal(new Set(anchors.map(a => a.color)).size, 6);
      for (const { node, partner, color, position } of anchors) {
        const special = TRACKS['whirly-world'].specials[node];
        assert.equal(special.to, partner);
        assert.equal(color, tileTheme(special, node).rim);
        assert.deepEqual(position, boardPoint(node, tier.compact, 'whirly-world'));
        assert.ok(anchors.some(p => p.node === partner && p.partner === node && p.color === color));
      }
      const { rails } = planCarnivalVenue({ ...tier, track: 'whirly-world', mechanismsActive: enabled, fallback: !enabled });
      assert.ok(rails.length > 0);
      for (const reducedMotion of [false, true]) {
        const kit = buildWhirlyAccents({ ...tier, rails, reducedMotion });
        const rings = kit.root.getObjectByName('portal-spirals') as InstancedMesh;
        const pearls = kit.root.getObjectByName('portal-pearls') as InstancedMesh | undefined;
        const still = tier.lowQuality || reducedMotion;
        assert.equal(rings.count, 24);
        assert.equal(pearls?.count ?? 0, still ? 0 : tier.compact ? 36 : 72);
        assert.equal((rings.material as MeshStandardMaterial).emissiveIntensity, .55);
        if (pearls) assert.equal((pearls.material as MeshStandardMaterial).emissiveIntensity, .65);
        const rest = rings.instanceMatrix.array.slice();
        kit.sample(1.3);
        assert.equal(rest.every((v, i) => v === rings.instanceMatrix.array[i]), still);
        anchors.forEach(({ position }, i) => {
          const center = new Vector3(...position);
          const matrix = new Matrix4();
          for (const j of [0, 1]) {
            rings.getMatrixAt(2 * i + j, matrix);
            assert.ok(Math.abs(matrix.elements[13] - center.y - (j ? .28 : .10)) < 1e-5);
            const radius = matrix.getMaxScaleOnAxis();
            assert.ok(Math.abs(radius - (j ? .88 : .78)) < 1e-5);
            assert.ok(rings.geometry instanceof TorusGeometry);
            const tube = rings.geometry.parameters.tube * radius;
            assert.ok(tube >= .036 && tube <= .044);
            const normal = new Vector3(0, 0, 1).transformDirection(matrix);
            assert.ok(Math.abs(normal.y - Math.cos((j ? 14 : 0) * Math.PI / 180)) < 1e-5);
          }
          const inverse = matrix.invert();
          if (pearls) for (let k = 0; k < pearls.count / anchors.length; k++) {
            const bead = new Matrix4();
            pearls.getMatrixAt(i * pearls.count / anchors.length + k, bead);
            const local = new Vector3().setFromMatrixPosition(bead).applyMatrix4(inverse);
            assert.ok(Math.abs(local.z) < 1e-5 && Math.abs(local.length() - 1) < 1e-5);
          }
        });
        kit.sample();
        assert.deepEqual(rings.instanceMatrix.array, rest);
        kit.dispose();
      }
    }
  });
});

test('idle and paused crowds restore exact per-bay matrices after a cheer', () => {
  const geo = new BoxGeometry(), mat = new MeshStandardMaterial(), mesh = new InstancedMesh(geo, mat, 2);
  const bases = [new Matrix4().makeTranslation(3, .24, -5), new Matrix4().makeRotationY(-Math.PI / 2).setPosition(17, 1.38, 1)];
  bases.forEach((m, i) => mesh.setMatrixAt(i, m));
  const rest = mesh.instanceMatrix.array.slice(), wave = spectatorWave([mesh], bases);
  for (const [motion, loop] of [[{}, 'demand'], [{ paused: true }, 'always'], [{ reducedMotion: true }, 'always']] as const) {
    wave(Math.PI / 10, true);
    assert.ok(Math.abs(mesh.instanceMatrix.array[13] - rest[13] - .11) < 1e-5);
    assert.notEqual(mesh.instanceMatrix.array[17], rest[17]);
    wave(crowdTime(motion, loop, 2), false);
    assert.deepEqual(mesh.instanceMatrix.array, rest);
  }
  mesh.dispose(); geo.dispose(); mat.dispose();
});

test('scalar preload keys match both GLBs and batches preserve source geometry, materials and rest poses', async () => {
  const paths = ['/models/carnival-v1/carnival-props-kit.glb', '/models/carnival-v1/mechanism-accents-kit.glb'];
  assert.deepEqual(carnivalPreloadUrls(false), paths.slice(0, 1));
  assert.deepEqual(carnivalPreloadUrls(true), paths);
  for (const path of paths) {
    const loader = kitLoader();
    const { scene: source } = await loader.parseAsync(Uint8Array.from(readFileSync('public' + path)).buffer, '');
    for (const lowQuality of [false, true]) {
      const { props } = scene(true, () => planCarnivalVenue({ track: 'wild', compact: false, lowQuality, mechanismsActive: true }));
      const kit = buildCarnivalBatches(source, props, lowQuality);
      if (path === paths[0]) assert.equal(kit.root.getObjectByName('carnival-footings'), undefined);
      const borrowed = new Set<Texture>();
      let disposed = false;
      const onDispose = () => { disposed = true; };
      const rest = kit.root.children.map(m => (m as InstancedMesh).instanceMatrix.array.slice());
      kit.sample(.15, true, 0, new Set(['wild:1']));
      let changed = false;
      kit.root.children.forEach((m, i) => {
        assert.ok(m instanceof InstancedMesh);
        assert.equal(m.castShadow, !lowQuality);
        assert.equal(m.receiveShadow, !lowQuality);
        assert.notEqual(m.raycast, InstancedMesh.prototype.raycast);
        assert.ok(m.instanceMatrix.array.every(Number.isFinite));
        if (m.name === 'carnival-footings') return;
        const original = source.getObjectByName(m.name);
        assert.ok(original instanceof Mesh);
        assert.equal(m.geometry, original.geometry);
        assert.notEqual(m.material, original.material);
        assert.ok(m.material instanceof MeshStandardMaterial && original.material instanceof MeshStandardMaterial);
        if (original.material.roughnessMap) {
          assert.equal(m.material.roughness, 1);
          for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap'] as const) {
            const tex = m.material[key];
            assert.ok(tex && tex === original.material[key] && tex.anisotropy === 8);
            borrowed.add(tex);
          }
        } else {
          assert.equal(m.material.roughness, original.material.roughness);
        }
        if (m.name === 'mech_status_beacon_bulb') {
          const hot = new Color(), idle = new Color();
          m.getColorAt(0, hot); m.getColorAt(1, idle);
          assert.ok(hot.r > idle.r);
          changed = true;
        }
        if (m.name.startsWith('prop_confetti_cannon') && rest[i].some((n, j) => n !== m.instanceMatrix.array[j])) changed = true;
      });
      assert.ok(changed);
      if (path === paths[0]) {
        const lenses = kit.root.children.filter((m): m is InstancedMesh<BufferGeometry, MeshStandardMaterial> =>
          m instanceof InstancedMesh && m.name.startsWith('prop_start_light') && ['red', 'yellow', 'go'].includes(m.material.name));
        for (const [i, lens] of ['red', 'yellow', 'go'].entries()) {
          kit.sample(undefined, false, i + .5);
          assert.deepEqual(lenses.filter(m => m.material.emissiveIntensity > 0).map(m => m.material.name), [lens]);
        }
      }
      kit.sample(undefined, false, 3);
      kit.root.children.forEach((m, i) => assert.deepEqual((m as InstancedMesh).instanceMatrix.array, rest[i]));
      assert.ok(borrowed.size >= 3);
      for (const tex of borrowed) tex.addEventListener('dispose', onDispose);
      kit.dispose();
      for (const tex of borrowed) tex.removeEventListener('dispose', onDispose);
      assert.equal(disposed, false);
    }
  }
});

test('kit bounds clear the authored fixtures through 17 samples of each display cycle', async () => {
  const { Box3 } = await import('three');
  const { createDisplayMechanism, DISPLAY_URLS } = await import('../src/client/scene/environment/full-coverage.js');
  const loader = kitLoader();
  const load = (url: string) => loader.parseAsync(Uint8Array.from(readFileSync('public' + url)).buffer, '');
  const bounds = new Map<string, InstanceType<typeof Box3>>();
  for (const url of carnivalPreloadUrls(true)) {
    for (const source of (await load(url)).scene.children) bounds.set(source.name, new Box3().setFromObject(source, true));
  }
  const cache = new Map<string, Awaited<ReturnType<typeof load>>>();
  for (const track of tracks) {
    const mounts = scene(true, () => fullCoveragePlacements(track));
    if (!mounts.length) continue;
    const placements = scene(true, () => [false, true].flatMap(reversed => tiers.slice(0, 3).flatMap(tier => {
      const { props } = planCarnivalVenue({ track, ...tier, reversed, mechanismsActive: true });
      return props.map(p => {
        const world = new Matrix4().makeRotationY(p.yaw).setPosition(...p.position).scale(new Vector3().setScalar(p.size));
        if (tier.compact) world.premultiply(new Matrix4().makeRotationY(Math.PI / 2));
        return { world, name: p.name };
      });
    })));
    for (const { anchor, variant, matrix } of mounts) {
      if (!cache.has(variant)) cache.set(variant, await load(DISPLAY_URLS[variant]));
      const asset = cache.get(variant)!;
      const model = createDisplayMechanism(variant, asset.scene, asset.animations[0], false, anchor.id);
      const inverse = matrix.clone().invert();
      // Allow the authored 2 mm sole tolerance at a shared support plane.
      const local = placements.map(({ name, world }) => ({
        name, box: bounds.get(name)!.clone()
          .applyMatrix4(new Matrix4().multiplyMatrices(inverse, world)).expandByScalar(-.002)
      }));
      try {
        for (let step = 0; step <= 16; step++) {
          model.sample(step / 16, true);
          model.object.updateMatrixWorld(true);
          model.object.traverseVisible(mesh => {
            if (!(mesh instanceof Mesh)) return;
            const part = new Box3().setFromObject(mesh, true);
            const collision = local.find(p => part.intersectsBox(p.box));
            assert.ok(!collision, anchor.id + ' ' + mesh.name + ' ' + collision?.name);
          });
        }
      } finally { model.dispose(); }
    }
  }
});
