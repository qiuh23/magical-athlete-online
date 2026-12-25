import { Color, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial,
  type BufferGeometry, type Texture } from 'three';
import { TRACKS, type TrackId } from '../../../shared/tracks.js';
import { boardPoint, TILE } from '../math.js';
import { stadiumTileAsset, type StadiumCoreAssetName, type StadiumCoreModels } from './models.js';

export interface TileKit {
  top: BufferGeometry; startTop: BufferGeometry; box: BufferGeometry;
  grain: Texture; trackRubber?: { normal: Texture };
  ink: MeshStandardMaterial; mint: MeshStandardMaterial; coral: MeshStandardMaterial; gold: MeshStandardMaterial;
}

export function tileGroups(track: TrackId) {
  const groups = new Map<StadiumCoreAssetName, number[]>();
  for (let index = 0; index <= 30; index++) {
    const name = stadiumTileAsset(index, track) as StadiumCoreAssetName;
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name)!.push(index);
  }
  return groups;
}

function tileColor(index: number, track: TrackId, reversed: boolean, source?: Color) {
  const special = TRACKS[track].specials[index];
  if (index === 0 || index === 30) return new Color((index === 0) !== reversed ? '#438674' : '#ee785e');
  if (special?.kind === 'arrow' && (special.move ?? 0) < 0) return new Color('#b69bd1');
  // Authored GLB albedos differ from the procedural palette.
  return source ?? new Color(special?.kind === 'star' ? '#f1c552' : special?.kind === 'trip' ? '#ee785e'
    : special?.kind === 'arrow' ? '#74c7af' : '#efd29c');
}

function configureSurface(material: MeshStandardMaterial, pulse: { value: number }) {
  material.color.set(0xffffff);
  material.emissive.set(0);
  material.customProgramCacheKey = () => 'classic-tile-pulse-v1';
  material.onBeforeCompile = shader => {
    shader.uniforms.uTriggerPulse = pulse;
    shader.vertexShader = `attribute float aTileTrigger;
      varying vec3 vTileEmission;
      ${shader.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      vTileEmission = instanceColor * aTileTrigger;`);
    shader.fragmentShader = `uniform float uTriggerPulse;
      varying vec3 vTileEmission;
      ${shader.fragmentShader}`.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += vTileEmission * uTriggerPulse;`);
  };
}

// A single edge draw retains each bar's original roughness, metalness and gold clearcoat.
function edgeBars(kit: TileKit, track: TrackId) {
  const entries = Array.from({ length: 31 }, (_, i) => i).filter(i => TRACKS[track].specials[i]);
  if (!entries.length) return;
  const geometry = kit.box.clone(), material = kit.gold.clone();
  material.color.set(0xffffff);
  const finish = new InstancedBufferAttribute(new Float32Array(entries.length * 3), 3);
  geometry.setAttribute('aEdgeFinish', finish);
  material.customProgramCacheKey = () => 'classic-edge-finish-v1';
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec3 aEdgeFinish; varying vec3 vEdgeFinish;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEdgeFinish = aEdgeFinish;');
    shader.fragmentShader = 'varying vec3 vEdgeFinish;\n' + shader.fragmentShader
      .replace('#include <lights_physical_fragment>', `roughnessFactor = vEdgeFinish.x;
        metalnessFactor = vEdgeFinish.y;
        #include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat = vEdgeFinish.z;
        #endif`);
  };
  const bars = new InstancedMesh(geometry, material, entries.length);
  entries.forEach((index, i) => {
    const special = TRACKS[track].specials[index]!;
    const src = special.kind === 'trip' ? kit.coral : special.kind === 'star' ? kit.gold : (special.move ?? 0) < 0 ? kit.ink : kit.mint;
    const [x,y,z] = boardPoint(index, false);
    bars.setMatrixAt(i, new Matrix4().makeScale(.065, .045, .7).setPosition(x + .79, y + .025, z));
    bars.setColorAt(i, src.color);
    finish.setXYZ(i, src.roughness, src.metalness, src instanceof MeshPhysicalMaterial ? src.clearcoat : 0);
  });
  bars.raycast = () => {};
  return bars;
}

export function buildTrackTiles(kit: TileKit, track: TrackId, reversed: boolean, lowQuality: boolean, models?: StadiumCoreModels) {
  const root = new Group(), pulse = { value: 0 };
  const surfaces: { indices: number[]; trigger: InstancedBufferAttribute }[] = [];
  const owned: { dispose(): void }[] = [];
  const add = (indices: number[], source: BufferGeometry, node?: Mesh) => {
    const original = node?.material instanceof MeshStandardMaterial ? node.material : undefined;
    const surface = !node || original?.name.startsWith('tile_surface_');
    // Only surfaces need a private attribute. Never modify a cached GLTF or kit geometry.
    const geometry = surface ? source.clone() : source;
    const cap = !node ? new MeshStandardMaterial({ roughness: .76, roughnessMap: lowQuality ? null : kit.grain })
      : surface ? original!.clone() : undefined;
    const material = cap ?? node!.material;
    const mesh = new InstancedMesh(geometry, material, indices.length);
    mesh.userData.tileIndices = indices;
    mesh.name = node?.name ?? 'classic-cap';
    mesh.castShadow = !!node;
    mesh.receiveShadow = true;
    mesh.raycast = () => {};
    owned.push(mesh);
    if (cap) {
      const trigger = new InstancedBufferAttribute(new Float32Array(indices.length), 1);
      geometry.setAttribute('aTileTrigger', trigger);
      surfaces.push({ indices, trigger });
      cap.normalMap = kit.trackRubber?.normal ?? null;
      cap.normalScale.set(.38, .38);
      configureSurface(cap, pulse);
      owned.push(geometry, cap);
    }
    indices.forEach((index, i) => {
      const [x,y,z] = boardPoint(index, false);
      const matrix = new Matrix4().makeTranslation(x - (index === 0 ? TILE * 1.5 : 0), y - (node ? .195 : .0225), z);
      if (node) matrix.multiply(node.matrixWorld);
      mesh.setMatrixAt(i, matrix);
      if (surface) mesh.setColorAt(i, tileColor(index, track, reversed, original?.color));
    });
    mesh.computeBoundingSphere();
    root.add(mesh);
  };
  if (models && !lowQuality) {
    const groups = tileGroups(track);
    // The shipped gold, mint and coral GLBs have byte-identical moulds and
    // finishes under the coloured cap. The asset test checks all attributes,
    // transforms and material properties before allowing this extra sharing.
    const coloured = ['athlete_tile_coral', 'athlete_tile_mint', 'athlete_tile_gold'] as const;
    const mouldIndices = coloured.flatMap(name => groups.get(name) ?? []);
    for (const [name, indices] of groups) {
      const source = models[name];
      source.updateMatrixWorld(true);
      source.traverse(node => {
        if (!(node instanceof Mesh)) return;
        const sharedMould = coloured.some(asset => asset === name) && node.material instanceof MeshStandardMaterial
          && ['cream', 'ink', 'line'].includes(node.material.name);
        if (sharedMould && name !== 'athlete_tile_coral') return;
        add(sharedMould ? mouldIndices : indices, node.geometry, node);
      });
    }
  } else {
    add([0], kit.startTop);
    add(Array.from({ length: 30 }, (_, i) => i + 1), kit.top);
    const bars = edgeBars(kit, track);
    if (bars) {
      root.add(bars);
      owned.push(bars, bars.geometry, bars.material);
    }
  }
  let active = false;
  return {
    root, surfaces, pulse,
    setTriggered(triggered: ReadonlySet<number>) {
      active = false;
      for (const { indices, trigger } of surfaces) {
        let changed = false;
        indices.forEach((index, i) => {
          const value = Number(triggered.has(index));
          if (value) active = true;
          if (trigger.getX(i) !== value) { trigger.setX(i, value); changed = true; }
        });
        if (changed) trigger.needsUpdate = true;
      }
      if (!active && pulse.value) pulse.value = 0;
    },
    sample(elapsed: number) { if (active) pulse.value = .16 + Math.sin(elapsed * 8) * .09; },
    dispose() { for (const resource of owned) resource.dispose(); },
  };
}
