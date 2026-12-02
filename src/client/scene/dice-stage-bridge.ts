import type { ReactNode } from 'react';
import type { PresentationClock } from '../presentation-clock.js';
import type { DiceThrowPlayback } from './dice-rendering.js';

export interface DiceStageFrame {
  children: ReactNode;
  clock: PresentationClock;
  paused: boolean;
  finalPose: boolean;
  playback: DiceThrowPlayback;
  durationMs: number;
  onRendered: () => void;
  onFailure: () => void;
}

export class DiceStageBridge {
  readonly slotRef: { current: HTMLDivElement | null } = { current: null };
  private frame: DiceStageFrame | null = null;
  private readonly listeners = new Set<() => void>();

  readonly read = () => this.frame;
  readonly isRolling = () => this.frame !== null && !this.frame.paused && !this.frame.finalPose;
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  publish(frame: DiceStageFrame | null) {
    if (this.frame === frame) return;
    this.frame = frame;
    for (const listener of this.listeners) listener();
  }
}

type Rect = Pick<DOMRectReadOnly, 'left' | 'top' | 'width' | 'height'>;
type RenderRect = [x: number, y: number, width: number, height: number];
export function diceStageViewport(slot: Rect, canvas: Rect, renderWidth = canvas.width, renderHeight = canvas.height) {
  if (slot.width <= 0 || slot.height <= 0 || canvas.width <= 0 || canvas.height <= 0) return;
  // Three takes logical pixels and applies the renderer pixel ratio itself.
  const sx = renderWidth / canvas.width, sy = renderHeight / canvas.height;
  const left = (slot.left - canvas.left) * sx, top = (slot.top - canvas.top) * sy;
  const width = slot.width * sx, height = slot.height * sy;
  const bottom = renderHeight - top - height;
  const clippedX = Math.max(0, left), clippedY = Math.max(0, bottom);
  const clippedWidth = Math.min(renderWidth, left + width) - clippedX;
  const clippedHeight = Math.min(renderHeight, bottom + height) - clippedY;
  if (clippedWidth <= 0 || clippedHeight <= 0) return;
  const viewport: RenderRect = [left, bottom, width, height];
  const scissor: RenderRect = [clippedX, clippedY, clippedWidth, clippedHeight];
  return { viewport, scissor };
}
