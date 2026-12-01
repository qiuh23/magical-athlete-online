// Usage: node scripts/rebuild-soft-track-tile.mjs [source.glb] [output-directory]
// The default source is the original, uncompressed approved full tile in Git.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Box3, BufferGeometry, Float32BufferAttribute, Group, Mesh, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const repository = fileURLToPath(new URL('../', import.meta.url));
const directory = 'public/models/mechanisms';
const filename = 'approved_soft_track_tile';
const sourceRevision = '7fc66bad8346769427e88bb40e9b4bc562da0fec';
const [sourcePath, destination = join(repository, directory)] = process.argv.slice(2);
const source = sourcePath ? readFileSync(sourcePath) : execFileSync(
  'git', ['show', `${sourceRevision}:${directory}/${filename}.glb`], { cwd: repository },
);
const parse = bytes => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  .parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');

globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then(result => { this.result = result; this.onloadend(); });
  }
};

const [X, Y, Z] = [0, 1, 2];
const axes = [X, Y, Z];
const signs = [-1, 1];
const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const get = (v, axis) => v.getComponent(axis);
const set = (v, axis, value) => v.setComponent(axis, value);
const point = (attribute, i) => new Vector3().fromBufferAttribute(attribute, i);
const exact = value => Math.round(value * 1e7) / 1e7;

function sourcePart(mesh, range) {
  const { position, normal, uv } = mesh.geometry.attributes;
  const positions = [], normals = [], uvs = [], indices = [];
  for (let i = range.vertexStart; i < range.vertexStart + range.vertexCount; i++) {
    positions.push(point(position, i).applyMatrix4(mesh.matrixWorld));
    normals.push(point(normal, i).transformDirection(mesh.matrixWorld));
    uvs.push([uv.getX(i), uv.getY(i)]);
  }
  for (let i = range.indexStart; i < range.indexStart + range.indexCount; i++) {
    const index = mesh.geometry.index.getX(i) - range.vertexStart;
    assert(index >= 0 && index < positions.length, range.name);
    indices.push(index);
  }
  const bounds = new Box3().setFromPoints(positions);
  bounds.min.fromArray(bounds.min.toArray().map(exact));
  bounds.max.fromArray(bounds.max.toArray().map(exact));
  return { ...range, positions, normals, uvs, indices, bounds };
}

// Measure the inset where the main flat face meets the rounded source bevel.
function bevelInsets({ bounds, positions }) {
  const size = bounds.getSize(new Vector3()), center = bounds.getCenter(new Vector3());
  return axes.map(axis => {
    const insets = [];
    for (const perpendicular of axes.filter(other => other !== axis)) {
      for (const side of [bounds.min, bounds.max]) {
        const face = positions.filter(v => Math.abs(get(v, perpendicular) - get(side, perpendicular)) < 2e-6);
        if (face.length < 3) continue;
        const reach = Math.max(...face.map(v => Math.abs(get(v, axis) - get(center, axis))));
        insets.push(get(size, axis) / 2 - reach);
      }
    }
    return Math.max(0, Math.min(...insets, get(size, axis) * .48));
  });
}

function faceBuilder(center) {
  const geometry = { positions: [], normals: [], uvs: [], indices: [] };
  function face(points, uvForPoint = () => [0, 0]) {
    const start = geometry.positions.length;
    const normal = points[1].clone().sub(points[0]).cross(points[2].clone().sub(points[0])).normalize();
    const faceCenter = points.reduce((sum, p) => sum.add(p), new Vector3()).multiplyScalar(1 / points.length);
    if (normal.dot(faceCenter.sub(center)) < 0) {
      points.reverse();
      normal.negate();
    }
    assert(normal.lengthSq() > .99, 'Degenerate face');
    geometry.positions.push(...points);
    geometry.normals.push(...points.map(() => normal));
    geometry.uvs.push(...points.map(uvForPoint));
    for (let i = 1; i < points.length - 1; i++) geometry.indices.push(start, start + i, start + i + 1);
  }
  return { geometry, face };
}

function chamferBox(part, economy, { omitBottom = false, omitInnerClipFace = false } = {}) {
  const { bounds } = part;
  const center = bounds.getCenter(new Vector3()), half = bounds.getSize(new Vector3()).multiplyScalar(.5);
  const insets = bevelInsets(part);
  const { face, geometry } = faceBuilder(center);
  const joint = (direction, pinnedAxes) => new Vector3(...direction.map((side, axis) =>
    get(center, axis) + side * (get(half, axis) - (pinnedAxes.includes(axis) ? 0 : insets[axis])),
  ));
  if (economy) {
    // One octagonal cross-section keeps the rail bevel along its long axis.
    // Clips extrude along X so their hidden inward face can be dropped.
    const along = omitInnerClipFace ? X : axes.reduce((a, b) => get(half, a) >= get(half, b) ? a : b);
    const [u, v] = axes.filter(axis => axis !== along);
    const ring = side => corners.flatMap(([a, b], i) => {
      const direction = [];
      direction[along] = side;
      direction[u] = a;
      direction[v] = b;
      const pins = i % 2 ? [v, u] : [u, v];
      return pins.map(pin => joint(direction, [along, pin]));
    });
    const back = ring(-1), front = ring(1);
    if (!omitInnerClipFace || center.x < 0) face([...back]);
    if (!omitInnerClipFace || center.x > 0) face([...front]);
    for (let i = 0; i < back.length; i++) {
      const next = (i + 1) % back.length;
      face([back[i], back[next], front[next], front[i]]);
    }
    return geometry;
  }
  for (const axis of axes) for (const side of signs) {
    if (omitBottom && axis === Y && side === -1) continue;
    const [u, v] = axes.filter(other => other !== axis);
    face(corners.map(([a, b]) => {
      const direction = [];
      direction[axis] = side; direction[u] = a; direction[v] = b;
      return joint(direction, [axis]);
    }));
  }
  for (const a of axes) for (const b of axes.slice(a + 1)) {
    const c = axes.find(axis => axis !== a && axis !== b);
    for (const sa of signs) for (const sb of signs) {
      const direction = [], other = [];
      direction[a] = other[a] = sa; direction[b] = other[b] = sb;
      direction[c] = -1; other[c] = 1;
      face([joint(direction, [a]), joint(other, [a]), joint(other, [b]), joint(direction, [b])]);
    }
  }
  for (const x of signs) for (const y of signs) for (const z of signs) {
    face(axes.map(axis => joint([x, y, z], [axis])));
  }
  return geometry;
}

function fastener(part, economy) {
  const { bounds, positions } = part;
  const center = bounds.getCenter(new Vector3()), half = bounds.getSize(new Vector3()).multiplyScalar(.5);
  const outward = Math.sign(center.z);
  const front = outward > 0 ? bounds.max.z : bounds.min.z;
  const back = outward > 0 ? bounds.min.z : bounds.max.z;
  const cap = positions.filter(v => Math.abs(v.z - front) < 1e-6);
  const radius = Math.max(...cap.map(v => Math.hypot(v.x - center.x, v.y - center.y)));
  const { face, geometry } = faceBuilder(center);
  const sides = economy ? 8 : 10;
  const angles = Array.from({ length: sides }, (_, i) => (Math.PI * 2 * i) / sides);
  const yReach = Math.max(...angles.map(angle => Math.sin(angle)));
  const ring = (z, scale) => Array.from({ length: sides }, (_, i) => {
    const angle = angles[i];
    return new Vector3(center.x + Math.cos(angle) * half.x * scale, center.y + Math.sin(angle) / yReach * half.y * scale, z);
  });
  const rings = [ring(back, 1)];
  if (!economy) rings.push(ring(front - outward * Math.min(half.z, half.x - radius), 1));
  rings.push(ring(front, economy ? 1 : radius / half.x));
  for (let level = 1; level < rings.length; level++) for (let i = 0; i < sides; i++) {
    const a = rings[level - 1], b = rings[level], next = (i + 1) % sides;
    // Unwrap the last side through u=1 so the seam keeps its own UV vertices.
    face([a[i], a[next], b[next], b[i]], v => [
      (v === a[i] || v === b[i] ? i : i + 1) / sides,
      (v.z - back) / (front - back),
    ]);
  }
  face([...rings.at(-1)], v => [
    .5 + (v.x - center.x) / (2 * half.x), .5 + (v.y - center.y) / (2 * half.y),
  ]);
  return geometry;
}

function gripTick(part, economy) {
  const { min, max } = part.bounds;
  const { face, geometry } = faceBuilder(part.bounds.getCenter(new Vector3()));
  const level = y => corners.map(([x, z]) => new Vector3(x < 0 ? min.x : max.x, y, z < 0 ? min.z : max.z));
  const bottom = level(min.y), top = level(max.y);
  face([...top]);
  if (!economy) face([...bottom]);
  for (let i = 0; i < 4; i++) {
    const next = (i + 1) % 4;
    face([bottom[i], bottom[next], top[next], top[i]]);
  }
  return geometry;
}

function decimate(part, economy) {
  if (part.name.includes('_axle_fastener')) return fastener(part, economy);
  if (part.name.includes('_joint_clip')) return chamferBox(part, economy, { omitInnerClipFace: true });
  if (part.name.includes('_grip_tick')) return gripTick(part, economy);
  if (part.name.includes('_diagonal_rib')) return part;
  if (part.name.endsWith('_cap')) {
    // Snap the exported top's transform noise to the standing datum. The cap
    // underside is inside the assembly. Keep the side walls and compact ranges.
    assert.equal(part.bounds.max.y, 0);
    const kept = [];
    const remap = new Map();
    const indices = [];
    for (let i = 0; i < part.indices.length; i += 3) {
      const triangle = part.indices.slice(i, i + 3);
      if (triangle.every(index => Math.abs(part.positions[index].y - part.bounds.min.y) < 1e-7)) continue;
      for (const index of triangle) {
        if (!remap.has(index)) { remap.set(index, kept.length); kept.push(index); }
        indices.push(remap.get(index));
      }
    }
    const positions = kept.map(i => {
      const point = part.positions[i];
      if (Math.abs(point.y) < 1e-7) point.y = 0;
      return point;
    });
    return { positions, normals: kept.map(i => part.normals[i]), uvs: kept.map(i => part.uvs[i]), indices };
  }
  if (part.name.endsWith('_inset_grip')) return chamferBox(part, false, { omitBottom: true });
  assert.match(part.name, /_(belly|index_back|index_bracket|corner_strut|side_(lower|upper)_rail)\d*$/);
  return chamferBox(part, economy);
}

function rebuildBatch(mesh, economy) {
  const positions = [], normals = [], uvs = [], indices = [], ranges = [];
  for (const range of mesh.userData.staticSourceParts) {
    const part = decimate(sourcePart(mesh, range), economy);
    ranges.push({
      name: range.name, hadUV: range.hadUV, vertexStart: positions.length / 3, vertexCount: part.positions.length,
      indexStart: indices.length, indexCount: part.indices.length,
    });
    indices.push(...part.indices.map(i => i + positions.length / 3));
    for (const v of part.positions) positions.push(...v);
    for (const n of part.normals) normals.push(...n);
    for (const uv of part.uvs) uvs.push(...uv);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  const batch = new Mesh(geometry, mesh.material);
  batch.name = mesh.name;
  batch.userData.staticSourceParts = ranges;
  return batch;
}

const { scene } = await parse(source);
scene.updateMatrixWorld(true);
const meshes = [];
scene.traverse(node => { if (node instanceof Mesh) meshes.push(node); });
assert.equal(meshes.length, 5);
assert.equal(meshes.flatMap(mesh => mesh.userData.staticSourceParts).length, 37);

const temporary = mkdtempSync('/tmp/rebuild-soft-track-tile-');
try {
  const outputs = [];
  for (const economy of [false, true]) {
    const root = new Group();
    root.name = 'Approved_static_track_material_batches';
    root.add(...meshes.map(mesh => rebuildBatch(mesh, economy)));
    const triangles = root.children.reduce((sum, mesh) => sum + mesh.geometry.index.count / 3, 0);
    assert(triangles <= (economy ? 1000 : 2000));
    const input = join(temporary, 'tile.glb'), output = join(temporary, 'compressed.glb');
    writeFileSync(input, Buffer.from(await new GLTFExporter().parseAsync(root, { binary: true })));
    execFileSync('pnpm', ['--package=@gltf-transform/cli@4.5.1', 'dlx', 'gltf-transform', 'meshopt-lossless',
      input, output, '--config', join(repository, 'scripts/meshopt-lossless.config.mjs')], { cwd: repository, stdio: 'inherit' });
    const bytes = readFileSync(output);
    const decoded = await parse(bytes);
    const bounds = new Box3().setFromObject(decoded.scene, true);
    assert(bounds.min.distanceTo(new Vector3(-1, -.405, -1.44)) < 1e-6);
    assert(bounds.max.distanceTo(new Vector3(1, .005, 1.21)) < 1e-6);
    const target = resolve(destination, `${filename}${economy ? '_economy' : ''}.glb`);
    outputs.push({ target, bytes, triangles });
  }
  for (const { target, bytes, triangles } of outputs) {
    writeFileSync(target, bytes);
    console.log(`${target}: ${triangles} triangles, ${bytes.length} bytes`);
  }
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
