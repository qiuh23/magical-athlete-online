import { LatheGeometry, MeshPhysicalMaterial, MeshStandardMaterial, Vector2 } from 'three';
import { createStandeeGeometry, createStandeePortrait, createStandeeTrim } from './loading-standee.js';

function applyMaterialTiers(material: MeshStandardMaterial, lowQuality: boolean) {
  material.customProgramCacheKey = () => lowQuality ? 'toy-tier-standard-v1' : 'toy-tier-physical-v1';
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute float _mat_tier;\nvarying float vMatTier;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMatTier = _mat_tier;');
    const glossy = lowQuality ? '0.18' : '0.16';
    const satin = lowQuality ? '0.44' : '0.42';
    shader.fragmentShader = 'varying float vMatTier;\n' + shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = vMatTier >= 0.70 ? ${glossy} : vMatTier >= 0.35 ? 0.82 : ${satin};`);
    if (!lowQuality) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
         #ifdef USE_CLEARCOAT
           material.clearcoat = vMatTier >= 0.70 ? 0.60 : vMatTier >= 0.35 ? 0.0 : 0.18;
           float tierClearcoatRoughness = vMatTier >= 0.70 ? 0.12 : vMatTier >= 0.35 ? 0.90 : 0.34;
           material.clearcoatRoughness = min( max( tierClearcoatRoughness, 0.0525 ) + geometryRoughness, 1.0 );
         #endif
         #ifdef IOR
           float tierSpec = vMatTier >= 0.70 ? 0.90 : vMatTier >= 0.35 ? 0.24 : 0.56;
           material.specularF90 = mix( tierSpec, 1.0, metalnessFactor );
           material.specularColor = min( pow2( ( material.ior - 1.0 ) / ( material.ior + 1.0 ) ) * vec3( 1.0 ), vec3( 1.0 ) ) * tierSpec;
           material.specularColorBlended = mix( material.specularColor, diffuseColor.rgb, metalnessFactor );
         #endif`);
    }
  };
}

/** The existing GLB palette remains the source of every character's identity. */
function toySurface(source: MeshStandardMaterial, lowQuality: boolean, tiered: boolean) {
  const paper = source.name === 'toy-paper' || source.name === 'toy-sw-paper';
  const ink = source.name === 'toy-ink' || source.name === 'toy-sw-ink' || source.name === 'toy-sw-dark';
  const material = lowQuality ? new MeshStandardMaterial().copy(source) : new MeshPhysicalMaterial();
  if (material instanceof MeshPhysicalMaterial) {
    // Copy the authored standard PBR channels, without sharing mutable material
    // state or assuming every character uses the old texture-free palette.
    MeshStandardMaterial.prototype.copy.call(material, source);
    // StandardMaterial.copy resets defines; retain the physical shader branch
    // needed by clearcoat and specularIntensity below.
    material.defines = { STANDARD: '', PHYSICAL: '' };
    material.clearcoat = .18;
    material.clearcoatRoughness = .55;
    material.specularIntensity = .45;
  }
  material.name = `${source.name}-${lowQuality ? 'matte' : 'satin'}`;
  material.roughness = Math.max(paper ? .76 : ink ? .60 : .66, Math.min(.9, source.roughness));
  material.metalness = Math.min(.15, Math.max(0, source.metalness));
  if (tiered) applyMaterialTiers(material, lowQuality);
  return material;
}

/** Cache ownership is independent of mounted racers, like useGLTF's geometry cache. */
export class ToyResourceCache {
  private palette = new WeakMap<MeshStandardMaterial, Map<string, MeshStandardMaterial>>();
  private materials = new Set<MeshStandardMaterial>();
  private bases = new Map<boolean, { body: LatheGeometry; cap: LatheGeometry }>();
  private outlines = new Map<boolean, LatheGeometry>();
  private outlineMaterials = new Map<boolean, MeshStandardMaterial>();
  private ownership = new Map<string, MeshStandardMaterial>();

  private standeeShapes?: ReturnType<typeof createStandeeGeometry>;
  private standeePaper?: MeshStandardMaterial;
  private standeeTrims = new Map<string, ReturnType<typeof createStandeeTrim>>();
  private standeePortraits = new Map<string, ReturnType<typeof createStandeePortrait>>();

  standee(characterId: string, color: string) {
    this.standeeShapes ??= createStandeeGeometry();
    this.standeePaper ??= new MeshStandardMaterial({ color: '#fff8ea', roughness: .72 });
    let trim = this.standeeTrims.get(color);
    if (!trim) {
      trim = createStandeeTrim(color);
      this.standeeTrims.set(color, trim);
    }
    let portrait = this.standeePortraits.get(characterId);
    if (!portrait) {
      portrait = createStandeePortrait(characterId);
      this.standeePortraits.set(characterId, portrait);
    }
    return { geometry: this.standeeShapes, paper: this.standeePaper, trim, portrait };
  }

  characterMaterial(source: MeshStandardMaterial, lowQuality: boolean, tiered = false) {
    let variants = this.palette.get(source);
    if (!variants) { variants = new Map(); this.palette.set(source, variants); }
    const key = `${lowQuality}:${tiered}`;
    let material = variants.get(key);
    if (!material) {
      material = toySurface(source, lowQuality, tiered);
      variants.set(key, material);
      this.materials.add(material);
    }
    return material;
  }

  baseGeometry(lowQuality: boolean) {
    let geometry = this.bases.get(lowQuality);
    if (!geometry) {
      // A turned, radiused profile gives the ownership band a soft rim without
      // adding separate trim meshes. Both quality tiers keep the same silhouette.
      const lathe = (profile: [number, number][]) => new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), lowQuality ? 12 : 24);
      geometry = {
        body: lathe([[0, 0], [.278, 0], [.305, .009], [.323, .027], [.33, .048], [.33, .078], [.321, .1], [.303, .115], [0, .115]]),
        cap: lathe([[0, .113], [.258, .113], [.277, .118], [.286, .129], [.286, .145], [.277, .157], [.257, .162], [0, .162]]),
      };
      this.bases.set(lowQuality, geometry);
    }
    return geometry;
  }

  baseOutlineGeometry(lowQuality: boolean) {
    let geometry = this.outlines.get(lowQuality);
    if (!geometry) {
      const profile = [[.324, .002], [.336, .002], [.342, .009], [.342, .018], [.334, .026], [.324, .026], [.324, .002]];
      geometry = new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), lowQuality ? 12 : 24);
      this.outlines.set(lowQuality, geometry);
    }
    return geometry;
  }

  baseOutlineMaterial(lowQuality: boolean) {
    let material = this.outlineMaterials.get(lowQuality);
    if (!material) {
      material = new MeshStandardMaterial({ name: 'ownership-ink', color: '#1e242b', roughness: .58, metalness: .05 });
      this.outlineMaterials.set(lowQuality, material);
      this.materials.add(material);
    }
    return material;
  }

  baseMaterial(color: string, lowQuality: boolean, cap = false) {
    const key = `${cap ? 'cap' : color}:${lowQuality}`;
    let material = this.ownership.get(key);
    if (!material) {
      material = lowQuality ? new MeshStandardMaterial() : new MeshPhysicalMaterial({ clearcoat: cap ? .08 : .18, clearcoatRoughness: .55, specularIntensity: .65 });
      material.color.set(cap ? '#fff6df' : color);
      material.roughness = cap ? .66 : .5;
      material.metalness = 0;
      material.name = `ownership-${key}`;
      this.ownership.set(key, material);
      this.materials.add(material);
    }
    return material;
  }

  /** Only the cache owner may release shared resources; never dispose GLB inputs. */
  dispose() {
    this.materials.forEach(material => material.dispose());
    this.bases.forEach(({ body, cap }) => { body.dispose(); cap.dispose(); });
    this.outlines.forEach(geometry => geometry.dispose());
    this.outlines.clear();
    this.outlineMaterials.clear();
    this.materials.clear(); this.bases.clear(); this.ownership.clear();
    this.palette = new WeakMap();
    if (this.standeeShapes) Object.values(this.standeeShapes).forEach(geometry => geometry.dispose());
    this.standeePaper?.dispose();
    this.standeeTrims.forEach(({ foot, rim }) => { foot.dispose(); rim.dispose(); });
    this.standeePortraits.forEach(portrait => portrait.dispose());
    this.standeeShapes = undefined;
    this.standeePaper = undefined;
    this.standeeTrims.clear();
    this.standeePortraits.clear();
  }
}

export const toyResources = new ToyResourceCache();

// Keep resources while useGLTF keeps its source scene cached. A hot replacement
// owns a new cache and must release the previous module's GPU resources.
(import.meta as ImportMeta & { hot?: { dispose(callback: () => void): void } }).hot?.dispose(() => toyResources.dispose());
