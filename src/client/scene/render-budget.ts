import type { WebGLRenderer } from 'three';

export const RENDER_TIERS = {
  cinematic: { pixels: 2_800_000, gtao: 12, pd: 8, msaa4: 2_000_000 },
  standard: { pixels: 1_800_000, gtao: 9, pd: 8, msaa4: 1_400_000 },
  smooth: { pixels: 1_200_000, gtao: 0, pd: 0, msaa4: 0 },
} as const;
export type QualityTier = keyof typeof RENDER_TIERS;
type Viewport = { lowQuality: boolean; compact: boolean; width: number; height: number; devicePixelRatio: number };

export function resolveQualityTier({ lowQuality, compact, width, height }: Viewport): QualityTier {
  if (lowQuality) return 'smooth';
  return compact || width < 1200 || height < 720 ? 'standard' : 'cinematic';
}

export function computeBudgetedDpr(view: Viewport): number {
  const limit = view.lowQuality ? 1 : view.compact ? 1.25 : 1.5;
  const native = Number.isFinite(view.devicePixelRatio) ? Math.max(1, view.devicePixelRatio) : 1;
  const pixels = Math.max(1, view.width) * Math.max(1, view.height);
  // A 4K CSS viewport already exceeds every budget at 1x. Only the hard cap
  // can take the backing store below CSS resolution, including in economy.
  return Math.min(limit, native, Math.sqrt(RENDER_TIERS[resolveQualityTier(view)].pixels / pixels));
}

export function halfFloatContext(gl: WebGLRenderer) {
  const context = gl.getContext();
  if (!gl.capabilities.isWebGL2 || !('getInternalformatParameter' in context)) return null;
  return context.getExtension('EXT_color_buffer_half_float') || context.getExtension('EXT_color_buffer_float')
    ? context : null;
}

export function probeSupportedMsaaSamples(gl: WebGLRenderer): number[] {
  try {
    const ctx = halfFloatContext(gl);
    if (!ctx) return [];
    const samples: Int32Array = ctx.getInternalformatParameter(ctx.RENDERBUFFER, ctx.RGBA16F, ctx.SAMPLES);
    return [...new Set(samples)].filter(n => Number.isInteger(n) && n > 0 && n <= 4).sort((a, b) => b - a);
  } catch {
    return [];
  }
}

export function selectSafeMsaaSamples(gl: WebGLRenderer, physicalPixels: number, tier: QualityTier): number {
  if (tier === 'smooth') return 0;
  const limit = physicalPixels > RENDER_TIERS[tier].msaa4 ? 2 : 4;
  return probeSupportedMsaaSamples(gl).find(n => n <= limit) ?? 0;
}

export function probeSafeMsaaSamples(gl: WebGLRenderer) {
  return selectSafeMsaaSamples(gl, 0, 'cinematic');
}
