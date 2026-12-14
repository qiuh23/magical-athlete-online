import {
  createContext, useCallback, useContext, useLayoutEffect, useMemo, useReducer, useRef, useState, type ReactNode,
} from 'react';
import type { EventLogFocusFilter } from '../EventLog.js';
import { ModalCount } from '../Modal.js';
import { DiscardUnsavedModal } from '../chrome/ConfirmModals.js';
import { hasUnsavedChanges, isSubmittingPanel } from '../race-menu-dismissal.js';

export type ModalEntry =
  | { kind: 'home-entry'; mode: 'create' | 'join' | 'practice' }
  | { kind: 'home-directory' }
  | { kind: 'home-settings' }
  | { kind: 'rules' }
  | { kind: 'rename' }
  | { kind: 'manual-copy'; value: string }
  | { kind: 'character-detail'; id: string; racerId?: string; roomCode?: string; round?: number }
  | { kind: 'scores' }
  | { kind: 'event-log'; focus?: EventLogFocusFilter | null }
  | { kind: 'track-details' }
  | { kind: 'confirm-lobby-return' }
  | { kind: 'confirm-leave-room' }
  | { kind: 'confirm-end-room' }
  | { kind: 'confirm-kick-player'; playerId: string; playerName: string }
  | { kind: 'confirm-transfer-host'; playerId: string; playerName: string }
  | { kind: 'confirm-discard-unsaved'; title?: string; message?: string; onConfirm: () => void };

export type DrawerKind = 'room-menu' | null;
export type BoardPopoverKind = 'minimap' | 'order' | null;
export type MenuYieldAlert = { choiceId: string; label: string } | null;

export interface OverlayState {
  readonly modalStack: readonly ModalEntry[];
  readonly modalDepth: number;
  readonly drawer: DrawerKind;
  readonly boardPopover: BoardPopoverKind;
  readonly menuYieldAlert: MenuYieldAlert;
}

export const initialOverlayState: OverlayState = {
  modalStack: [], modalDepth: 0, drawer: null, boardPopover: null, menuYieldAlert: null,
};

export type OverlayAction =
  | { type: 'OPEN_MODAL'; modal: ModalEntry }
  | { type: 'CLOSE_MODAL' }
  | { type: 'OPEN_DRAWER'; drawer: NonNullable<DrawerKind> }
  | { type: 'CLOSE_DRAWER' }
  | { type: 'OPEN_BOARD_POPOVER'; popover: NonNullable<BoardPopoverKind> }
  | { type: 'CLOSE_BOARD_POPOVER' }
  | { type: 'SET_MENU_YIELD_ALERT'; alert: MenuYieldAlert }
  | { type: 'RESET_FOR_ROOM' };

// Only T2 pushes a stack. T4 transitions are exclusive and run after the
// drawer guard. A T3 decision can notify the drawer without unmounting it.
export function overlayReducer(state: OverlayState, action: OverlayAction): OverlayState {
  switch (action.type) {
    case 'OPEN_MODAL': {
      const stack = state.modalStack;
      const previous = stack.at(-1)?.kind === action.modal.kind ? stack.slice(0, -1) : stack;
      const modalStack = [...previous, action.modal];
      return { ...state, modalStack, modalDepth: modalStack.length };
    }
    case 'CLOSE_MODAL': {
      if (!state.modalStack.length) return state;
      const modalStack = state.modalStack.slice(0, -1);
      return { ...state, modalStack, modalDepth: modalStack.length };
    }
    case 'OPEN_DRAWER':
      return { ...state, drawer: action.drawer, boardPopover: null };
    case 'CLOSE_DRAWER':
      return { ...state, drawer: null, menuYieldAlert: null };
    case 'OPEN_BOARD_POPOVER':
      return { ...state, drawer: null, menuYieldAlert: null, boardPopover: action.popover };
    case 'CLOSE_BOARD_POPOVER':
      return { ...state, boardPopover: null };
    case 'SET_MENU_YIELD_ALERT':
      return state.drawer === 'room-menu' ? { ...state, menuYieldAlert: action.alert } : state;
    case 'RESET_FOR_ROOM':
      return initialOverlayState;
  }
}

export interface OverlayManager extends OverlayState {
  openModal: (modal: ModalEntry) => void;
  closeModal: () => void;
  openDrawer: (drawer: NonNullable<DrawerKind>) => void;
  requestCloseDrawer: (panelEl?: HTMLElement | null, afterClose?: () => void) => boolean;
  openBoardPopover: (popover: NonNullable<BoardPopoverKind>, panelEl?: HTMLElement | null) => boolean;
  closeBoardPopover: () => void;
  setMenuYieldAlert: (alert: MenuYieldAlert) => void;
  resetForRoom: () => void;
}

const OverlayContext = createContext<OverlayManager | null>(null);
export function useOverlay(): OverlayManager {
  const overlay = useContext(OverlayContext);
  if (!overlay) throw new Error('useOverlay requires an OverlayProvider');
  return overlay;
}

interface OverlayProviderProps {
  children: ReactNode;
  /** Change on room switch or terminal exit, never on a new turn. */
  roomKey?: string | null;
  /** Pass null when the own choice completes. */
  ownChoice?: MenuYieldAlert;
  renderModal?: (entry: ModalEntry, close: () => void) => ReactNode;
}

const alreadyCounted = () => {};

/** All drawer exits, including switches to an inspection popover, go through this guard. */
export function guardDrawerExit(panel: HTMLElement | null, dispatch: (action: OverlayAction) => void, afterClose?: () => void): boolean {
  if (isSubmittingPanel(panel)) return false;
  const finish = () => {
    dispatch({ type: 'CLOSE_DRAWER' });
    afterClose?.();
  };
  if (!hasUnsavedChanges(panel)) {
    finish();
    return true;
  }
  dispatch({
    type: 'OPEN_MODAL',
    modal: {
      kind: 'confirm-discard-unsaved',
      onConfirm: () => {
        dispatch({ type: 'CLOSE_MODAL' });
        if (!isSubmittingPanel(panel)) finish();
      },
    },
  });
  return false;
}

export function OverlayProvider({ children, roomKey, ownChoice, renderModal }: OverlayProviderProps) {
  const [state, dispatch] = useReducer(overlayReducer, initialOverlayState);
  const [standaloneDepth, setStandaloneDepth] = useState(0);
  const countStandalone = useCallback((delta: number) => setStandaloneDepth(depth => depth + delta), []);
  const openModal = useCallback((modal: ModalEntry) => dispatch({ type: 'OPEN_MODAL', modal }), []);
  const closeModal = useCallback(() => dispatch({ type: 'CLOSE_MODAL' }), []);
  const resetForRoom = useCallback(() => dispatch({ type: 'RESET_FOR_ROOM' }), []);
  const setMenuYieldAlert = useCallback((alert: MenuYieldAlert) => dispatch({ type: 'SET_MENU_YIELD_ALERT', alert }), []);

  const previousRoom = useRef(roomKey);
  useLayoutEffect(() => {
    if (previousRoom.current !== roomKey) resetForRoom();
    previousRoom.current = roomKey;
  }, [roomKey, resetForRoom]);
  const choiceId = ownChoice?.choiceId;
  const label = ownChoice?.label;
  const trackChoice = ownChoice !== undefined;
  useLayoutEffect(() => {
    if (!trackChoice) return;
    setMenuYieldAlert(choiceId !== undefined && label !== undefined ? { choiceId, label } : null);
  }, [choiceId, label, trackChoice, setMenuYieldAlert]);

  const requestCloseDrawer = useCallback<OverlayManager['requestCloseDrawer']>((panelEl, afterClose) => {
    const panel = panelEl ?? (typeof document !== 'undefined' ? document.getElementById('presentation-settings-panel') : null);
    return guardDrawerExit(panel, dispatch, afterClose);
  }, []);

  const manager = useMemo<OverlayManager>(() => ({
    ...state,
    modalDepth: state.modalDepth + standaloneDepth,
    openModal, closeModal, requestCloseDrawer, setMenuYieldAlert, resetForRoom,
    openDrawer: drawer => dispatch({ type: 'OPEN_DRAWER', drawer }),
    openBoardPopover: (popover, panelEl) => {
      const open = () => dispatch({ type: 'OPEN_BOARD_POPOVER', popover });
      if (state.drawer) return requestCloseDrawer(panelEl, open);
      open();
      return true;
    },
    closeBoardPopover: () => dispatch({ type: 'CLOSE_BOARD_POPOVER' }),
  }), [state, standaloneDepth, openModal, closeModal, requestCloseDrawer, setMenuYieldAlert, resetForRoom]);

  // Keep each dialog mounted under its successor for native focus restoration.
  // Standalone dialogs (including T1 voting) contribute separately to the
  // depth observed by T5 chat and the home stage, even across a room reset.
  return <OverlayContext.Provider value={manager}>
    <ModalCount.Provider value={countStandalone}>{children}</ModalCount.Provider>
    <ModalCount.Provider value={alreadyCounted}>
      {state.modalStack.map((entry, index) => (
        <ManagedDialog key={`${index}:${entry.kind}`} entry={entry} close={closeModal} renderModal={renderModal} />
      ))}
    </ModalCount.Provider>
  </OverlayContext.Provider>;
}

function ManagedDialog({ entry, close, renderModal }: {
  entry: ModalEntry;
  close: () => void;
  renderModal?: OverlayProviderProps['renderModal'];
}) {
  if (!renderModal && entry.kind === 'confirm-discard-unsaved') return <DiscardUnsavedModal {...entry} onClose={close} />;
  return renderModal?.(entry, close) ?? null;
}
