import type { PresentationKind } from '../../presentation.js';

const rest = { scaleX: 1, scaleY: 1, scaleZ: 1, wobbleZ: 0 };
const smooth = (u: number) => u * u * (3 - 2 * u);

export function evaluatePawnComicSquash(beatKind: PresentationKind | undefined, t: number, reducedMotion: boolean) {
  if (reducedMotion || !Number.isFinite(t)) return rest;
  if (beatKind === 'trip' && t > .05 && t < .85) {
    const u = (t - .05) / .8;
    const recoil = Math.sin(u * Math.PI * 5) * (1 - u) ** 2;
    const scaleY = 1 - .13 * recoil, width = 1 / Math.sqrt(scaleY);
    return { scaleX: width, scaleY, scaleZ: width, wobbleZ: .18 * recoil };
  }
  if ((beatKind === 'move' || beatKind === 'warp' || beatKind === 'swap') && t > .78 && t < 1) {
    const scaleY = t < .85 ? 1 - .14 * smooth((t - .78) / .07)
      : t < .93 ? .86 + .2 * smooth((t - .85) / .08)
      : 1.06 - .06 * smooth((t - .93) / .07);
    const width = 1 / Math.sqrt(scaleY);
    return { scaleX: width, scaleY, scaleZ: width, wobbleZ: 0 };
  }
  return rest;
}
