import assert from 'node:assert/strict';
import test from 'node:test';
import { handleRaceKeyDown, type RaceKeyboardContext } from '../src/client/race-keyboard.js';
import type { GameAction, PendingChoiceView } from '../src/shared/types.js';

const choice: PendingChoiceView = {
  id: 'r1:c5', playerId: 'me', kind: 'flip-flop', title: '选择交换位置', optional: true,
  options: [{ id: 'r1', label: '换位' }, { id: 'r2', label: '另一个目标' }, { id: 'skip', label: '不换' }],
};

function keyboard() {
  const actions: GameAction[] = [], commands: string[] = [], dismissed: string[] = [];
  const state = { picker: false, detail: false, collapsed: false };
  const context: RaceKeyboardContext = {
    canRoll: false, busy: false, settingsOpen: false, modalOpen: false,
    act: action => actions.push(action),
    selectOption: id => {
      context.selectedOptionId = id;
      if (id !== undefined) state.collapsed = false;
      else dismissed.push('selection');
    },
    closeCellPicker: () => {
      if (!state.picker) return false;
      state.picker = false; dismissed.push('picker'); return true;
    },
    closeDockDetail: () => {
      if (!state.detail) return false;
      state.detail = false; dismissed.push('detail'); return true;
    },
    collapseDock: () => {
      if (state.collapsed || !context.pendingChoice) return false;
      state.collapsed = true; dismissed.push('dock'); return true;
    },
    commandCamera: kind => commands.push(kind),
  };
  const press = (key: string, overrides: Partial<KeyboardEvent> = {}) => {
    let prevented = false;
    const event = { key, preventDefault() { prevented = true; }, ...overrides } as KeyboardEvent;
    const handled = handleRaceKeyDown(event, context);
    assert.equal(handled, prevented);
    return handled;
  };
  return { actions, commands, context, dismissed, press, state };
}

function target(selector: string, choiceId?: string, testId?: string): EventTarget {
  const element = {
    closest: (query: string) => query.split(/,\s*/).includes(selector) ? element : null,
    hasAttribute: (name: string) => choiceId !== undefined && name === 'data-choice-target',
    getAttribute: (name: string) => (name === 'data-choice-target' ? choiceId : name === 'data-testid' ? testId : null) ?? null,
  };
  return element as unknown as EventTarget;
}

test('Space rolls only when actionable and yields to native controls and the race menu', () => {
  const { actions, context, press } = keyboard();
  assert.equal(press(' '), false);
  context.canRoll = true;
  for (const selector of ['button', 'a', 'summary', '.race-menu-panel']) {
    assert.equal(press(' ', { target: target(selector) }), false);
    assert.equal(press('Enter', { target: target(selector) }), false);
  }
  assert.equal(press(' '), true);
  assert.equal(press(' ', { repeat: true }), true);
  context.busy = true;
  assert.equal(press(' '), false);
  context.busy = false; context.pendingChoice = choice;
  assert.equal(press(' '), false);
  assert.deepEqual(actions, [{ type: 'roll' }]);
});

test('arrows wrap through choices and open the dock; Enter requires a valid preselection', () => {
  const { actions, context, press, state } = keyboard();
  assert.equal(press('ArrowRight'), false);
  context.pendingChoice = choice; state.collapsed = true;
  assert.equal(press('Enter'), false);
  assert.deepEqual(actions, []);
  assert.equal(press('ArrowLeft'), true);
  assert.equal(context.selectedOptionId, 'skip');
  assert.equal(state.collapsed, false);
  press('ArrowRight'); assert.equal(context.selectedOptionId, 'r1');
  press('ArrowRight'); assert.equal(context.selectedOptionId, 'r2');
  press('ArrowLeft'); assert.equal(context.selectedOptionId, 'r1');
  assert.equal(press('Enter', { target: target('button', 'r1') }), true);
  context.busy = true;
  assert.equal(press('ArrowRight'), false);
  press('Enter');
  context.busy = false; context.selectedOptionId = 'stale';
  assert.equal(press('Enter'), false);
  assert.deepEqual(actions, [{ type: 'choose', choiceId: 'r1:c5', optionId: 'r1' }]);
});

test('Enter yields to the focused option and confirmation buttons when they should activate natively', () => {
  const { actions, context, press } = keyboard();
  context.pendingChoice = choice;
  const otherOption = target('button', 'r2');
  assert.equal(press('Enter', { target: otherOption }), false, 'a focused option can activate before preselection');
  context.selectedOptionId = 'r1';
  assert.equal(press('Enter', { target: otherOption }), false, 'the focused option takes priority over a different preselection');
  assert.equal(press('Enter', { target: target('button', 'r1', 'choice-confirm') }), false);
  assert.deepEqual(actions, []);
  assert.equal(press('Enter'), true, 'focus outside a control confirms the preselection');
  assert.deepEqual(actions, [{ type: 'choose', choiceId: choice.id, optionId: 'r1' }]);
});

test('arrow navigation from a focused option moves focus to the newly selected option', () => {
  const { context, press } = keyboard();
  const focused: string[] = [];
  context.pendingChoice = choice;
  context.selectedOptionId = 'r1';
  context.focusOption = id => focused.push(id);
  assert.equal(press('ArrowRight', { target: target('button', 'r1') }), true);
  assert.equal(context.selectedOptionId, 'r2');
  assert.deepEqual(focused, ['r2']);
});

test('Shift+Space and shortcuts inside the race menu yield without invoking race actions', () => {
  const { actions, commands, context, press } = keyboard();
  context.canRoll = true;
  assert.equal(press(' ', { shiftKey: true }), false);
  context.pendingChoice = choice;
  for (const key of ['ArrowRight', 'r', 'o']) assert.equal(press(key, { target: target('.race-menu-panel') }), false);
  assert.equal(context.selectedOptionId, undefined);
  assert.deepEqual(actions, []);
  assert.deepEqual(commands, []);
});

test('Escape lets the menu close first, then dismisses one layer per press', () => {
  const { context, dismissed, press, state } = keyboard();
  context.pendingChoice = choice; context.selectedOptionId = 'r1';
  context.settingsOpen = true; state.picker = true; state.detail = true;
  assert.equal(press('Escape'), false);
  context.settingsOpen = false;
  for (const [index, layer] of ['picker', 'detail', 'selection', 'dock'].entries()) {
    assert.equal(press('Escape'), true);
    assert.equal(dismissed.length, index + 1);
    assert.equal(dismissed.at(-1), layer);
  }
  assert.equal(state.collapsed, true);
  assert.equal(press('Escape'), false);
});

test('camera keys ignore editable targets, IME, modifiers, prevented events and modals', () => {
  const { commands, context, press } = keyboard();
  for (const selector of ['input', 'textarea', 'select', '[contenteditable]']) assert.equal(press('R', { target: target(selector) }), false);
  for (const event of [{ metaKey: true }, { ctrlKey: true }, { altKey: true }, { isComposing: true }, { keyCode: 229 }, { defaultPrevented: true }]) assert.equal(press('O', event), false);
  context.modalOpen = true;
  assert.equal(press('R'), false);
  context.modalOpen = false;
  for (const key of ['r', 'R', 'o', 'O']) assert.equal(press(key), true);
  assert.deepEqual(commands, ['self', 'self', 'overview', 'overview']);
});
