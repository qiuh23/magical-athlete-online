import { useLayoutEffect, useState } from 'react';

export interface RaceHudSafeArea {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
}

export interface HudMeasuredRects {
  viewportWidth: number;
  viewportHeight: number;
  northBottom?: number;
  statusBottom?: number;
  southTop?: number;
}

export function computeHudSafeArea(rects: HudMeasuredRects): RaceHudSafeArea {
  const vw = Math.round(rects.viewportWidth);
  const vh = Math.round(rects.viewportHeight);
  const cap = Math.round(vh * 0.16);
  const top = Math.min(cap, Math.ceil(Math.max(0, rects.northBottom ?? 52, rects.statusBottom ?? 0)));
  const bottom = Math.min(cap, Math.ceil(Math.max(0, vh - (rects.southTop ?? vh - 56))));
  const side = vw <= 640 ? 8 : 16;
  return {
    top,
    bottom,
    left: side,
    right: side,
    width: Math.max(160, vw - side * 2),
    height: Math.max(180, vh - top - bottom),
  };
}

const PUBLISHED_VARS = ['--race-status-bottom', '--race-chat-height', '--race-tr-width', '--race-status-width'] as const;

/** Only measure the controls that stay on the board. Popovers are out of flow. */
export function useRaceHudGeometry(immersive: boolean, round?: number): RaceHudSafeArea {
  const [safeArea, setSafeArea] = useState(() => computeHudSafeArea({
    viewportWidth: typeof window === 'undefined' ? 1232 : window.innerWidth,
    viewportHeight: typeof window === 'undefined' ? 708 : window.innerHeight,
  }));

  useLayoutEffect(() => {
    if (!immersive) return;
    const root = document.documentElement;
    const style = root.style;
    const observed = new Set<Element>();
    let raf = 0;

    const queryElements = () => ({
      left: document.querySelector('.race-corner-tl'),
      status: document.querySelector('.race-status-slot'),
      right: document.querySelector('.race-corner-tr'),
      order: document.querySelector('.race-order-dock'),
      action: document.querySelector('.race-corner-br'),
      chat: document.querySelector('.room-community.in-race'),
      chatPanel: document.querySelector('.room-chat'),
    });
    const publish = (name: typeof PUBLISHED_VARS[number], value: number) => {
      const next = `${Math.ceil(value)}px`;
      if (style.getPropertyValue(name) !== next) style.setProperty(name, next);
    };
    const update = () => {
      const elements = queryElements();
      const mounted = new Set(Object.values(elements).filter(element => element !== null));
      for (const element of observed) {
        if (mounted.has(element)) continue;
        observer.unobserve(element);
        observed.delete(element);
      }
      for (const element of mounted) {
        if (observed.has(element)) continue;
        observer.observe(element);
        observed.add(element);
      }
      const { left, status, right, order, action, chat, chatPanel } = elements;
      const vh = window.visualViewport?.height ?? window.innerHeight;
      const vw = window.visualViewport?.width ?? window.innerWidth;
      const north = Math.max(left?.getBoundingClientRect().bottom ?? 0, right?.getBoundingClientRect().bottom ?? 0);
      // The brief skip summary is also out of flow and never shrinks the camera.
      const statusRect = status?.getBoundingClientRect();
      const statusBottom = statusRect?.bottom ?? 0;
      const orderRect = order?.getBoundingClientRect();
      const actionRect = action?.getBoundingClientRect();
      const height = Math.max(orderRect?.height ?? 0, actionRect?.height ?? 0);
      const south = root.dataset.raceChatOpen === 'true' || root.dataset.chatKeyboard === 'true'
        ? vh - (height ? height + 12 : 0)
        : Math.min(orderRect?.top ?? vh, actionRect?.top ?? vh);
      publish('--race-status-bottom', Math.max(north, statusBottom));
      publish('--race-chat-height', Math.max(chat?.getBoundingClientRect().height ?? 0, chatPanel?.getBoundingClientRect().height ?? 0));
      publish('--race-tr-width', right?.getBoundingClientRect().width ?? 148);
      publish('--race-status-width', statusRect?.width ?? 0);

      const next = computeHudSafeArea({ viewportWidth: vw, viewportHeight: vh, northBottom: north, statusBottom, southTop: south });
      setSafeArea(previous => previous.top === next.top && previous.bottom === next.bottom
        && previous.left === next.left && previous.width === next.width && previous.height === next.height ? previous : next);
    };
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(update);
    };
    const observer = new ResizeObserver(schedule);
    const mounting = new MutationObserver(schedule);
    const rootObserver = new MutationObserver(schedule);
    update();
    mounting.observe(document.body, { childList: true, subtree: true });
    rootObserver.observe(root, { attributeFilter: ['data-race-chat-open', 'data-chat-keyboard', 'data-chat-compact'] });
    window.addEventListener('resize', schedule);
    window.visualViewport?.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      mounting.disconnect();
      rootObserver.disconnect();
      window.removeEventListener('resize', schedule);
      window.visualViewport?.removeEventListener('resize', schedule);
      for (const name of PUBLISHED_VARS) style.removeProperty(name);
    };
  }, [immersive, round]);

  return safeArea;
}
