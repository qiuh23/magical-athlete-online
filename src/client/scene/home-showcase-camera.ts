import type { ShowcaseRacer } from './home-showcase.js';

export type ShowcaseLayout = 'compact' | 'landscape' | 'wide';

export function showcaseFraming(layout: ShowcaseLayout, width: number, height: number) {
  const compact = layout === 'compact', sideDock = layout === 'landscape';
  const top = sideDock ? 88 : compact ? 148 : Math.min(156, width * .052 + 70);
  const bottom = sideDock ? 60 : compact ? 196 : 216;
  const fov = compact ? 42 : 34;
  // The same clear rectangle drives both the shifted projection and its fit.
  return { fov, offsetX: sideDock ? width * .24 : 0, offsetY: (bottom - top) / 2,
    halfWidth: sideDock ? .22 * width : .46 * width,
    halfHeight: Math.max(24, (height - top - bottom) / 2),
    focalLength: height / (2 * Math.tan(fov * Math.PI / 360)), restDistance: sideDock || compact ? 12 : 16 };
}

export function showcaseFitDistance(racers: readonly ShowcaseRacer[], focus: { x: number; y: number; z: number },
  yaw: number, elevation: number, framing: ReturnType<typeof showcaseFraming>) {
  const sinYaw = Math.sin(yaw), cosYaw = Math.cos(yaw);
  const sinEl = Math.sin(elevation), cosEl = Math.cos(elevation);
  let required = 0;
  for (const { position: [x, y, z] } of racers) {
    const dx = x - focus.x, dz = z - focus.z, dy = y + .7 - focus.y;
    const forward = dx * sinYaw + dz * cosYaw;
    const depth = forward * cosEl + dy * sinEl;
    const horizontal = Math.abs(dx * cosYaw - dz * sinYaw) + .58;
    const vertical = Math.abs(dy * cosEl - forward * sinEl) + .95;
    required = Math.max(required, depth + .65 + framing.focalLength *
      Math.max(horizontal / framing.halfWidth, vertical / framing.halfHeight));
  }
  return required;
}
