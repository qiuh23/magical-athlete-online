import { useLayoutEffect, useState } from 'react';

export interface RaceHudSafeArea {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
  minimapBottom: number;
}

export interface HudMeasuredRects {
  viewportWidth: number;
  viewportHeight: number;
  northBottom?: number;
  statusBottom?: number;
  minimapBottom?: number;
  minimapWidth?: number;
  southTop?: number;
  orderHeight?: number;
  chatHeight?: number;
}

/** Pure safe-area calculation for both live DOM observers and unit tests. */
export function computeHudSafeArea(rects: HudMeasuredRects): RaceHudSafeArea {
  const vw = Math.max(320, Math.round(rects.viewportWidth));
  const vh = Math.max(240, Math.round(rects.viewportHeight));
  const north = Math.max(0, Math.ceil(rects.northBottom ?? 56));
  const statusBottom = Math.max(north, Math.ceil(rects.statusBottom ?? north));
  const minimapBottom = Math.max(north, Math.ceil(rects.minimapBottom ?? 90)) + 12;
  // Reserve the true top chrome band (capped so the board stays readable on short landscape screens).
  const top = Math.min(Math.round(vh * 0.34), Math.max(north + 8, Math.min(statusBottom, minimapBottom)));
  const southFromTop = rects.southTop !== undefined ? Math.max(0, Math.ceil(vh - rects.southTop)) : Math.ceil(rects.orderHeight ?? 76) + 20;
  const bottom = Math.min(Math.round(vh * 0.36), Math.max(56, southFromTop + 8));
  const compact = vw <= 640;
  const left = compact ? 12 : 20;
  const right = compact ? 12 : Math.min(Math.round(vw * 0.22), Math.max(20, Math.ceil((rects.minimapWidth ?? 0) * 0.25) + 20));
  return {
    top,
    bottom,
    left,
    right,
    width: Math.max(160, vw - left - right),
    height: Math.max(180, vh - top - bottom),
    minimapBottom,
  };
}

const DEFAULT_SAFE_AREA: RaceHudSafeArea = {
  top: 72,
  bottom: 96,
  left: 20,
  right: 20,
  width: 1200,
  height: 600,
  minimapBottom: 120,
};

const PUBLISHED_VARS = [
  '--race-minimap-bottom',
  '--race-hud-height',
  '--race-status-bottom',
  '--race-north-height',
  '--race-south-height',
  '--race-chat-height',
  '--race-chat-order-height',
  '--race-chat-clear-top',
] as const;

/** Single geometry publisher for the Safe-Area HUD Shell and 3D CameraRig.
 * ChoiceDock is deliberately excluded from south measurements so opening or
 * collapsing a decision never shifts chat or camera clearance abruptly. */
export function useRaceHudGeometry(immersive: boolean, round?: number): RaceHudSafeArea {
  const [safeArea, setSafeArea] = useState<RaceHudSafeArea>(() =>
    typeof window === 'undefined'
      ? DEFAULT_SAFE_AREA
      : computeHudSafeArea({ viewportWidth: window.innerWidth, viewportHeight: window.innerHeight }),
  );

  useLayoutEffect(() => {
    if (!immersive) return;
    const root = document.documentElement;
    const style = root.style;
    const observed = new Set<Element>();
    const observer = new ResizeObserver(() => schedule());
    let raf = 0;

    const queryElements = () => ({
      hud: document.querySelector<HTMLElement>('.race-hud-top'),
      status: document.querySelector<HTMLElement>('.race-status-stack'),
      map: document.querySelector<HTMLElement>('[data-testid="board-minimap"]'),
      order: document.querySelector<HTMLElement>('.floating-racers'),
      roll: document.querySelector<HTMLElement>('.floating-roll'),
      chat: document.querySelector<HTMLElement>('[data-testid="room-community"]'),
      chatPanel: document.querySelector<HTMLElement>('[data-testid="room-chat"]'),
    });

    const update = () => {
      const { hud, status, map, order, roll, chat, chatPanel } = queryElements();
      const hudRect = hud?.getBoundingClientRect();
      const statusRect = status?.getBoundingClientRect();
      const mapRect = map?.getBoundingClientRect();
      const orderRect = order?.getBoundingClientRect();
      const rollRect = roll?.getBoundingClientRect();
      const chatRect = chat?.getBoundingClientRect();
      const chatPanelRect = chatPanel?.getBoundingClientRect();
      const measuredChatHeight = Math.max(chatRect?.height ?? 0, chatPanelRect?.height ?? 0);

      if (hudRect) style.setProperty('--race-hud-height', `${Math.ceil(hudRect.height)}px`);
      if (statusRect) style.setProperty('--race-status-bottom', `${Math.ceil(statusRect.bottom)}px`);
      if (orderRect) style.setProperty('--race-chat-order-height', `${Math.ceil(orderRect.height)}px`);
      if (measuredChatHeight > 0) style.setProperty('--race-chat-height', `${Math.ceil(measuredChatHeight)}px`);

      const vh = window.visualViewport?.height ?? window.innerHeight;
      const vw = window.visualViewport?.width ?? window.innerWidth;
      const southCandidates = [orderRect?.top, rollRect?.top].filter((v): v is number => v !== undefined && v > vh * 0.45);
      const southTop = southCandidates.length ? Math.min(...southCandidates) : undefined;

      const next = computeHudSafeArea({
        viewportWidth: vw,
        viewportHeight: vh,
        northBottom: hudRect?.bottom,
        statusBottom: statusRect?.bottom,
        minimapBottom: mapRect?.bottom,
        minimapWidth: mapRect?.width,
        southTop,
        orderHeight: orderRect?.height,
        chatHeight: chatRect?.height,
      });

      style.setProperty('--race-minimap-bottom', `${next.minimapBottom}px`);
      style.setProperty('--race-north-height', `${next.top}px`);
      style.setProperty('--race-south-height', `${next.bottom}px`);
      const clearTop = Math.max(
        orderRect && orderRect.bottom < vh * 0.5 ? orderRect.bottom : 0,
        mapRect?.bottom ?? 0,
        statusRect?.bottom ?? 0,
      );
      style.setProperty('--race-chat-clear-top', `${Math.ceil(clearTop) + 12}px`);

      setSafeArea(prev =>
        prev.top === next.top &&
        prev.bottom === next.bottom &&
        prev.left === next.left &&
        prev.right === next.right &&
        prev.width === next.width &&
        prev.height === next.height &&
        prev.minimapBottom === next.minimapBottom
          ? prev
          : next,
      );
    };

    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(update);
    };

    const attach = () => {
      const elements = Object.values(queryElements()).filter((el): el is HTMLElement => !!el);
      const activeSet = new Set<Element>(elements);
      for (const prev of [...observed]) {
        if (!activeSet.has(prev)) {
          observer.unobserve(prev);
          observed.delete(prev);
        }
      }
      for (const el of elements) {
        if (!observed.has(el)) {
          observed.add(el);
          observer.observe(el);
        }
      }
      update();
      return !!(queryElements().map && queryElements().hud);
    };

    const mounting = new MutationObserver(() => {
      attach();
      schedule();
    });
    const rootObserver = new MutationObserver(() => {
      schedule();
    });
    attach();
    mounting.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] });
    rootObserver.observe(root, { attributes: true, attributeFilter: ['data-race-chat-open', 'data-chat-keyboard', 'data-chat-compact'] });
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
