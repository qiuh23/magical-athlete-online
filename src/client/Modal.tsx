import { createContext, useContext, useId, useLayoutEffect, useRef, type PointerEvent, type ReactNode } from 'react';
import { Icon } from './Icons.js';
import { hasUnsavedChanges, isSubmittingPanel } from './race-menu-dismissal.js';

export const ModalCount = createContext<(delta: number) => void>(() => {});

export function Modal({ title, children, onClose, onUnsavedDismiss, busy = false, dismissible = true, descriptionId, fitVisualViewport = false }: {
  title: string;
  children: ReactNode;
  onClose?: () => void;
  onUnsavedDismiss?: () => void;
  busy?: boolean;
  dismissible?: boolean;
  descriptionId?: string;
  fitVisualViewport?: boolean;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const countModal = useContext(ModalCount);
  const handlers = useRef({ busy, dismissible, onClose, onUnsavedDismiss });
  handlers.current = { busy, dismissible, onClose, onUnsavedDismiss };

  useLayoutEffect(() => {
    const dialog = dialogRef.current!;
    const cancel = (event: Event) => {
      const { dismissible, busy, onUnsavedDismiss } = handlers.current;
      if (!dismissible || busy || isSubmittingPanel(dialog)) {
        event.preventDefault();
        return;
      }
      if (!hasUnsavedChanges(dialog)) return;
      if (onUnsavedDismiss) {
        event.preventDefault();
        onUnsavedDismiss();
      } else if (!window.confirm('放弃未保存的修改？')) {
        event.preventDefault();
      }
    };
    const close = () => {
      if (!dialog.open) handlers.current.onClose?.();
    };
    dialog.addEventListener('cancel', cancel);
    dialog.addEventListener('close', close);
    if (!dialog.open) dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-modal-focus]')?.focus();
    countModal(1);

    const viewport = fitVisualViewport ? window.visualViewport : null;
    const fit = () => {
      if (!viewport) return;
      dialog.style.setProperty('--dialog-viewport-height', `${viewport.height}px`);
      dialog.style.setProperty('--dialog-viewport-top', `${viewport.offsetTop}px`);
    };
    fit();
    viewport?.addEventListener('resize', fit);
    viewport?.addEventListener('scroll', fit);

    return () => {
      dialog.removeEventListener('cancel', cancel);
      dialog.removeEventListener('close', close);
      if (dialog.open) dialog.close();
      viewport?.removeEventListener('resize', fit);
      viewport?.removeEventListener('scroll', fit);
      countModal(-1);
    };
  }, [countModal, fitVisualViewport]);

  const requestClose = () => {
    const dialog = dialogRef.current;
    if (!dialog?.open) return;
    if (typeof dialog.requestClose === 'function') dialog.requestClose();
    else if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
  };
  const outside = (event: PointerEvent<HTMLDialogElement>) => {
    const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
    return event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom;
  };
  const outsidePointer = useRef<number | undefined>(undefined);
  const needsLightDismiss = typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype);
  return <dialog ref={dialogRef} className="modal-panel" data-fit-viewport={fitVisualViewport || undefined} {...({ closedby: dismissible ? 'any' : 'none' } as any)} aria-labelledby={titleId} aria-describedby={descriptionId}
    onPointerDown={needsLightDismiss ? event => {
      outsidePointer.current = event.isPrimary && event.button === 0 && outside(event) ? event.pointerId : undefined;
    } : undefined}
    onPointerUp={needsLightDismiss ? event => {
      const dismiss = outsidePointer.current === event.pointerId && outside(event);
      outsidePointer.current = undefined;
      if (dismiss) requestClose();
    } : undefined}
    onPointerCancel={() => { outsidePointer.current = undefined; }}>
    <div className="modal-header"><h2 id={titleId}>{title}</h2>{dismissible && <button type="button" className="close-button" disabled={busy} onClick={requestClose} aria-label="关闭"><Icon kind="close" /></button>}</div>
    <div className="modal-body">{children}</div>
  </dialog>;
}
