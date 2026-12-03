import { useEffect, useRef, type RefObject } from 'react';
import { guardNextPointerClick } from './race-menu-dismissal.js';

export function useStagePopover(
  open: boolean,
  group: RefObject<HTMLElement | null>,
  trigger: RefObject<HTMLButtonElement | null>,
  setOpen: (open: boolean) => void,
) {
  const cancelClickGuard = useRef<() => void>(undefined);
  // Closing the panel must leave the guard armed through the pointer release.
  useEffect(() => () => cancelClickGuard.current?.(), []);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!(event.target instanceof Node) || group.current?.contains(event.target)) return;
      // Tapping the 3D stage canvas to dismiss a popover should not also trigger a pawn click.
      if (event.target instanceof HTMLCanvasElement) {
        cancelClickGuard.current?.();
        cancelClickGuard.current = guardNextPointerClick(document, event.pointerId);
      }
      setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== 'Escape' || event.isComposing || event.keyCode === 229
        || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
        || document.querySelector('dialog[open], [aria-modal="true"], .race-menu-panel')) return;
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus({ preventScroll: true });
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape, true);
    };
  }, [open, group, trigger, setOpen]);
}
