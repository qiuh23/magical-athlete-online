import { useEffect, type RefObject } from 'react';

export function useStagePopover(
  open: boolean,
  group: RefObject<HTMLElement | null>,
  trigger: RefObject<HTMLButtonElement | null>,
  setOpen: (open: boolean) => void,
) {
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!(event.target instanceof Node) || group.current?.contains(event.target)) return;
      setOpen(false);
      // Tapping the 3D stage canvas to dismiss a popover should not also trigger a pawn click.
      if (event.target instanceof HTMLCanvasElement) {
        const swallow = (click: MouseEvent) => {
          click.preventDefault();
          click.stopPropagation();
          click.stopImmediatePropagation();
        };
        document.addEventListener('click', swallow, { capture: true, once: true });
        setTimeout(() => document.removeEventListener('click', swallow, true), 400);
      }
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
