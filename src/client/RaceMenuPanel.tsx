import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from './Icons.js';
import { canDismissRaceMenu, installRaceMenuDismissal } from './race-menu-dismissal.js';

export function RaceMenuPanel({ children, onClose, requestClose, title = '比赛菜单', toggleSelector = '[data-testid="presentation-settings"]', className }: {
  children: ReactNode;
  onClose: () => void;
  requestClose?: (panel: HTMLElement | null, afterClose: () => void) => boolean;
  title?: string;
  toggleSelector?: string;
  className?: string;
}) {
  const panel = useRef<HTMLElement>(null), closeButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(true), close = useRef<(restore?: boolean) => boolean>(() => false);
  close.current = (restore = true) => {
    const finish = () => { restoreFocus.current = restore; onClose(); };
    if (requestClose) return requestClose(panel.current, finish);
    if (!canDismissRaceMenu(panel.current)) return false;
    finish();
    return true;
  };
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const node = panel.current!;
    closeButton.current?.focus({ preventScroll: true });
    const remove = installRaceMenuDismissal(node, document.querySelector(toggleSelector), reason => close.current(reason !== 'outside'));
    return () => {
      remove();
      if (restoreFocus.current && (node.contains(document.activeElement) || document.activeElement === document.body) && previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [toggleSelector]);
  return <aside ref={panel} className={className ? `race-menu-panel ${className}` : 'race-menu-panel'} id="presentation-settings-panel" aria-labelledby="race-menu-title" tabIndex={-1}>
    <div className="race-menu-panel-header"><h2 id="race-menu-title">{title}</h2><button ref={closeButton} type="button" className="close-button" onClick={() => close.current()} aria-label={`关闭${title}`}><Icon kind="close" /></button></div>
    <div className="race-menu-panel-scroll">{children}</div>
  </aside>;
}
