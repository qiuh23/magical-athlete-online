export function hasUnsavedChanges(panel?: HTMLElement | null): boolean {
  return !!panel?.querySelector('[data-unsaved="true"]');
}

export function isSubmittingPanel(panel?: HTMLElement | null): boolean {
  return !!panel?.querySelector('[data-submitting="true"]');
}

/** All exits share this guard, including menu shortcuts opening another view. */
export function canDismissRaceMenu(panel: HTMLElement | null, confirmDiscard: (message: string) => boolean = message => window.confirm(message)) {
  if (isSubmittingPanel(panel)) return false;
  return !hasUnsavedChanges(panel) || confirmDiscard('放弃未保存的修改？');
}

export type RaceMenuDismissReason = 'keyboard' | 'outside';
export const PROTECTED_MENU_OUTSIDE_SELECTOR = '.floating-roll, [data-testid="roll-button"], [data-testid="enter-turn-now"], [data-testid="skill-choice"], .race-choice-dock, .route-choice-overlay, [data-choice-target], [data-board-choice-active="true"] canvas';

export function isProtectedRaceActionTarget(target: EventTarget | null): boolean {
  const element = target as Element | null;
  return typeof element?.closest === 'function' && !!element.closest(PROTECTED_MENU_OUTSIDE_SELECTOR);
}

const consume = (event: Event) => { event.preventDefault(); event.stopImmediatePropagation(); };

export function guardNextPointerClick(doc: Document, pointerId: number | undefined) {
  const capture = { capture: true };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const matches = (event: MouseEvent & { pointerId?: number }) => pointerId === undefined || event.pointerId === undefined || event.pointerId === pointerId;
  const swallow = (event: MouseEvent) => {
    if (event.detail === 0 || !matches(event)) return;
    disarm();
    consume(event);
  };
  const release = (event: PointerEvent) => {
    if (matches(event) && timer === undefined) timer = setTimeout(disarm, 400);
  };
  const disarm = () => {
    clearTimeout(timer);
    doc.removeEventListener('click', swallow, capture);
    doc.removeEventListener('pointerup', release, capture);
    doc.removeEventListener('pointercancel', release, capture);
    doc.removeEventListener('pointerdown', disarm, capture);
  };
  doc.addEventListener('click', swallow, capture);
  doc.addEventListener('pointerup', release, capture);
  doc.addEventListener('pointercancel', release, capture);
  doc.addEventListener('pointerdown', disarm, capture);
  return disarm;
}

// A nonmodal menu leaves board input and normal Tab navigation available.
export function installRaceMenuDismissal(panel: HTMLElement, trigger: HTMLElement | null, dismiss: (reason: RaceMenuDismissReason) => boolean, doc: Document = document) {
  const hasModal = () => !!doc.querySelector('[aria-modal="true"], dialog[open]');
  let cancelClickGuard: (() => void) | undefined;
  const outside = (event: PointerEvent) => {
    cancelClickGuard?.();
    if (hasModal() || !event.target || panel.contains(event.target as Node) || trigger?.contains(event.target as Node)) return;
    const protectedAction = isProtectedRaceActionTarget(event.target);
    if (protectedAction) cancelClickGuard = guardNextPointerClick(doc, event.pointerId);
    if (!dismiss('outside') || protectedAction) consume(event);
  };
  const key = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.keyCode === 229
      || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || hasModal()) return;
    event.preventDefault(); event.stopPropagation(); dismiss('keyboard');
  };
  doc.addEventListener('pointerdown', outside, true); doc.addEventListener('keydown', key);
  return () => { doc.removeEventListener('pointerdown', outside, true); doc.removeEventListener('keydown', key); };
}
