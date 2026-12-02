import type { GameAction, PendingChoiceView } from '../shared/types.js';

export interface RaceKeyboardContext {
  canRoll: boolean;
  busy: boolean;
  pendingChoice?: PendingChoiceView;
  selectedOptionId?: string;
  settingsOpen: boolean;
  modalOpen: boolean;
  act: (action: GameAction) => void;
  selectOption: (id: string | undefined) => void;
  focusOption?: (id: string) => void;
  closeCellPicker: () => boolean;
  closeDockDetail: () => boolean;
  collapseDock: () => boolean;
  commandCamera: (kind: 'self' | 'overview') => void;
}

/** pendingChoice is the current private choice, supplied only to its operator. */
export function handleRaceKeyDown(event: KeyboardEvent, context: RaceKeyboardContext): boolean {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229
    || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || context.modalOpen) return false;
  const target = event.target as Element | null;
  const closest = (selector: string) => typeof target?.closest === 'function' ? target.closest(selector) : null;
  if (closest('input, textarea, select, [contenteditable]') || closest('.race-menu-panel')) return false;
  const space = event.key === ' ' || event.key === 'Spacebar' || event.key === 'Space';
  const enter = event.key === 'Enter';
  const control = closest('button, a, summary');
  if (space && control && !control.hasAttribute('data-choice-target')) return false;

  const { pendingChoice, selectedOptionId } = context;
  const selectedIndex = pendingChoice?.options.findIndex(option => option.id === selectedOptionId) ?? -1;
  if (space && context.canRoll && !context.busy && !pendingChoice) {
    event.preventDefault();
    if (!event.repeat) context.act({ type: 'roll' });
    return true;
  }
  if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && !context.busy && pendingChoice?.options.length) {
    event.preventDefault();
    const count = pendingChoice.options.length;
    const right = event.key === 'ArrowRight';
    const next = selectedIndex < 0 ? right ? 0 : count - 1 : (selectedIndex + (right ? 1 : -1) + count) % count;
    const nextId = pendingChoice.options[next]!.id;
    context.selectOption(nextId);
    if (control?.hasAttribute('data-choice-target')) context.focusOption?.(nextId);
    return true;
  }
  if (enter && pendingChoice) {
    if (selectedIndex < 0 || (control && (!control.hasAttribute('data-choice-target')
      || control.getAttribute('data-choice-target') !== selectedOptionId
      || control.getAttribute('data-testid') === 'choice-confirm'))) return false;
    event.preventDefault();
    if (!event.repeat && !context.busy) {
      context.act({ type: 'choose', choiceId: pendingChoice.id, optionId: pendingChoice.options[selectedIndex]!.id });
    }
    return true;
  }
  if (event.key === 'Escape') {
    if (context.settingsOpen || event.repeat) return false;
    const closed = context.closeCellPicker() || context.closeDockDetail();
    if (!closed && selectedIndex >= 0) context.selectOption(undefined);
    else if (!closed && !context.collapseDock()) return false;
    event.preventDefault();
    return true;
  }
  if (event.key.toLowerCase() === 'r' || event.key.toLowerCase() === 'o') {
    event.preventDefault();
    if (!event.repeat) context.commandCamera(event.key.toLowerCase() === 'r' ? 'self' : 'overview');
    return true;
  }
  return false;
}
