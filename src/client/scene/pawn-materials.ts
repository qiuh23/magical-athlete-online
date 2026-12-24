import { LatheGeometry, MeshPhysicalMaterial, MeshStandardMaterial, Vector2 } from 'three';
import { createStandeeGeometry, createStandeePortrait, createStandeeTrim } from './loading-standee.js';

// Hash four lattice corners together. The two Z slices use the same XY offsets.
const toyNoise = /* glsl */ `
  vec4 toyHash(vec4 n) {
    n = fract(n * 0.1031);
    n *= n + 33.33;
    return fract(n * (n + n));
  }

  float toyValueNoise(vec3 p) {
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float cell = dot(floor(p), vec3(1.0, 157.0, 113.0));
    vec4 xy = cell + vec4(0.0, 1.0, 157.0, 158.0);
    vec4 corners = mix(toyHash(xy), toyHash(xy + 113.0), f.z);
    vec2 rows = mix(corners.xz, corners.yw, f.x);
    return mix(rows.x, rows.y, f.y) * 2.0 - 1.0;
  }

  float toySurfaceGrain() {
    float coarse = toyValueNoise(vToyLocalPos * 26.0);
    float fine = toyValueNoise(vToyLocalPos * 68.0);
    // Blend faint YZ, ZX and XY brush strokes over the volumetric grain.
    vec3 weights = vToyLocalNormal * vToyLocalNormal;
    weights /= max(dot(weights, vec3(1.0)), 1e-6);
    vec3 brush = sin(vToyLocalPos.yzx * 68.0 + vToyLocalPos.zxy * 9.0 + coarse);
    return coarse * 0.56 + fine * 0.36 + dot(weights, brush) * 0.08;
  }
`;

function applyToySurface(material: MeshStandardMaterial, lowQuality: boolean, tiered: boolean, paper: boolean, ink: boolean) {
  const key = `toy-surface-v2:${lowQuality}:${tiered}:${paper}:${ink}`;
  material.customProgramCacheKey = () => key;
  material.onBeforeCompile = shader => {
    const varyings = 'varying vec3 vToyLocalPos;\n'
      + (lowQuality ? '' : 'varying vec3 vToyLocalNormal;\n')
      + (tiered ? 'varying float vMatTier;\n' : '');
    // Bind-pose attributes stay attached even when the skinned vertices move.
    shader.vertexShader = varyings + (tiered ? 'attribute float _mat_tier;\n' : '') + shader.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vToyLocalPos = position;
        ${lowQuality ? '' : 'vToyLocalNormal = normal;'}
        ${tiered ? 'vMatTier = _mat_tier;' : ''}`);
    const tierRoughness = tiered
      ? `roughnessFactor = vMatTier >= 0.70 ? ${lowQuality ? '0.18' : '0.16'} : vMatTier >= 0.35 ? 0.82 : ${lowQuality ? '0.44' : '0.42'};`
      : '';
    shader.fragmentShader = varyings + (lowQuality ? '' : toyNoise) + shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float footAo = mix(0.84, 1.0, smoothstep(0.0, 0.22, vToyLocalPos.y));
        diffuseColor.rgb *= footAo;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        ${tierRoughness}`);
    if (lowQuality) return;

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <normal_fragment_begin>', `
        float toyGrain = toySurfaceGrain();
        roughnessFactor = clamp(roughnessFactor + 0.055 * toyGrain, 0.12, 0.96);
        #include <normal_fragment_begin>`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 grainSlope = vec3(dFdx(toyGrain), dFdy(toyGrain), 0.0);
        vec3 toyNormal = normal - 0.045 * grainSlope;
        normal = dot(toyNormal, toyNormal) > 1e-8 ? normalize(toyNormal) : vec3(0.0, 0.0, 1.0);`)
      .replace('#include <clearcoat_normal_fragment_begin>', `#include <clearcoat_normal_fragment_begin>
        #ifdef USE_CLEARCOAT
          clearcoatNormal = normal;
        #endif`)
      .replace('#include <opaque_fragment>', `
        float toyRim = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 3.2);
        float toyLuma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        outgoingLight += vec3(1.0, 0.94, 0.84) * (0.07 * toyRim * toyLuma);
        #include <opaque_fragment>`);

    if (tiered) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
         #ifdef USE_CLEARCOAT
           material.clearcoat = vMatTier >= 0.70 ? 0.68 : vMatTier >= 0.35 ? 0.06 : 0.42;
           float tierClearcoatRoughness = vMatTier >= 0.70 ? 0.14 : vMatTier >= 0.35 ? 0.85 : 0.28;
           material.clearcoatRoughness = min(tierClearcoatRoughness + geometryRoughness, 1.0);
         #endif
         #ifdef IOR
           float tierSpec = vMatTier >= 0.70 ? 0.90 : vMatTier >= 0.35 ? 0.24 : 0.52;
           material.specularF90 = mix(tierSpec, 1.0, metalnessFactor);
           material.specularColor = vec3(pow2((material.ior - 1.0) / (material.ior + 1.0))) * tierSpec;
           material.specularColorBlended = mix(material.specularColor, diffuseColor.rgb, metalnessFactor);
         #endif`);
    }
  };
}

/** The existing GLB palette remains the source of every character's identity. */
function toySurface(source: MeshStandardMaterial, lowQuality: boolean, tiered: boolean) {
  const paper = source.name === 'toy-paper' || source.name === 'toy-sw-paper' || source.name.endsWith('-matte');
  const ink = source.name === 'toy-ink' || source.name === 'toy-sw-ink' || source.name === 'toy-sw-dark';
  const material = lowQuality ? new MeshStandardMaterial().copy(source) : new MeshPhysicalMaterial();
  if (material instanceof MeshPhysicalMaterial) {
    // Copy the authored standard PBR channels, without sharing mutable material
    // state or assuming every character uses the old texture-free palette.
    MeshStandardMaterial.prototype.copy.call(material, source);
    // StandardMaterial.copy resets defines; retain the physical shader branch
    // needed by clearcoat and specularIntensity below.
    material.defines = { STANDARD: '', PHYSICAL: '' };
    material.clearcoat = paper ? .14 : ink ? .36 : .42;
    material.clearcoatRoughness = paper ? .52 : ink ? .26 : .28;
    material.specularIntensity = .52;
  }
  material.name = `${source.name}-${lowQuality ? 'matte' : 'satin'}`;
  material.roughness = Math.max(paper ? .76 : ink ? .60 : .66, Math.min(.9, source.roughness));
  material.metalness = Math.min(.15, Math.max(0, source.metalness));
  applyToySurface(material, lowQuality, tiered, paper, ink);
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
      material = lowQuality ? new MeshStandardMaterial() : new MeshPhysicalMaterial({ clearcoat: cap ? .16 : .40, clearcoatRoughness: cap ? .48 : .24, specularIntensity: .65 });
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
