import { IS_CN_SITE } from './site-edition.js';
import { useLayoutEffect, useState } from 'react';

export interface RaceHudSafeArea {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
  picker?: Pick<RaceHudSafeArea, 'top' | 'bottom' | 'left' | 'right'>;
}

export interface HudMeasuredRects {
  viewportWidth: number;
  viewportHeight: number;
  viewportLeft?: number;
  viewportTop?: number;
  stageWidth?: number;
  stageHeight?: number;
  northBottom?: number;
  statusBottom?: number;
  southTop?: number;
}

export function computeHudSafeArea(rects: HudMeasuredRects): RaceHudSafeArea {
  const vw = Math.round(rects.viewportWidth);
  const vh = Math.round(rects.viewportHeight);
  const viewportTop = rects.viewportTop ?? 0;
  const viewportBottom = viewportTop + rects.viewportHeight;
  const viewportLeft = rects.viewportLeft ?? 0;
  const hiddenBottom = Math.max(0, (rects.stageHeight ?? viewportBottom) - viewportBottom);
  const hiddenRight = Math.max(0, (rects.stageWidth ?? viewportLeft + rects.viewportWidth) - viewportLeft - rects.viewportWidth);
  const cap = Math.round(vh * 0.16);
  const top = Math.min(cap, Math.ceil(Math.max(0, (rects.northBottom ?? viewportTop + 52) - viewportTop, (rects.statusBottom ?? 0) - viewportTop)));
  const bottom = Math.min(cap, Math.ceil(Math.max(0, viewportBottom - (rects.southTop ?? viewportBottom - 56))));
  const side = vw <= 640 ? 8 : 16;
  return {
    top: Math.ceil(viewportTop + top),
    bottom: Math.ceil(hiddenBottom + bottom),
    left: Math.ceil(viewportLeft + side),
    right: Math.ceil(hiddenRight + side),
    width: Math.max(160, vw - side * 2),
    height: Math.max(180, vh - top - bottom),
  };
}

type Rect = Pick<DOMRectReadOnly, 'left' | 'top' | 'width' | 'height'>;
type VisualViewportRect = Pick<VisualViewport, 'offsetLeft' | 'offsetTop' | 'width' | 'height'>;
export function intersectHudViewport(stage: Rect, viewport: VisualViewportRect): Rect {
  const x = (screenX: number) => Math.max(0, Math.min(stage.width, screenX - stage.left));
  const y = (screenY: number) => Math.max(0, Math.min(stage.height, screenY - stage.top));
  const left = x(viewport.offsetLeft), top = y(viewport.offsetTop);
  return { left, top, width: x(viewport.offsetLeft + viewport.width) - left, height: y(viewport.offsetTop + viewport.height) - top };
}

const PUBLISHED_VARS = ['--race-status-bottom', '--race-tl-width', '--race-tr-width', '--race-br-width', '--race-status-width'] as const;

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
    const visualViewport = window.visualViewport;
    const observed = new Set<Element>();
    let raf = 0;

    const publish = (name: typeof PUBLISHED_VARS[number] | '--race-chat-height', value: number) => {
      const next = `${Math.ceil(value)}px`;
      if (style.getPropertyValue(name) !== next) style.setProperty(name, next);
    };
    const update = () => {
      const stage = document.querySelector('.immersive-race');
      const elements = {
        stage,
        left: stage?.querySelector('.race-corner-tl'),
        status: stage?.querySelector('.race-status-slot'),
        right: stage?.querySelector('.race-corner-tr'),
        order: stage?.querySelector('.race-order-dock'),
        action: stage?.querySelector('.race-corner-br'),
        choice: stage?.querySelector('.race-choice-dock'),
        ...(!IS_CN_SITE && {
          chat: document.querySelector('.room-community.in-race'),
          chatPanel: document.querySelector('.room-community.in-race .room-chat'),
          chatNotice: document.querySelector('.room-community.in-race .chat-notice-region'),
        }),
      };
      const mounted = new Set(Object.values(elements).filter(element => element != null));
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
      if (!stage) return;
      const { left, status, right, order, action, choice } = elements;
      const stageRect = stage.getBoundingClientRect();
      const viewport = intersectHudViewport(stageRect, visualViewport ?? {
        offsetLeft: 0, offsetTop: 0, width: window.innerWidth, height: window.innerHeight,
      });
      const viewportBottom = viewport.top + viewport.height;
      const localY = (screenY: number) => Math.max(viewport.top, Math.min(viewportBottom, screenY - stageRect.top));
      const leftRect = left?.getBoundingClientRect(), rightRect = right?.getBoundingClientRect();
      const northBottom = localY(Math.max(leftRect?.bottom ?? stageRect.top, rightRect?.bottom ?? stageRect.top));
      // The brief skip summary is also out of flow and never shrinks the camera.
      const statusRect = status?.getBoundingClientRect();
      const statusBottom = localY(statusRect?.bottom ?? stageRect.top);
      const orderRect = order?.getBoundingClientRect();
      const actionRect = action?.getBoundingClientRect();
      const southTop = localY(Math.min(orderRect?.top ?? stageRect.bottom, actionRect?.top ?? stageRect.bottom));
      const height = Math.max(orderRect?.height ?? 0, actionRect?.height ?? 0);
      const cameraSouthTop = !IS_CN_SITE && (root.dataset.raceChatOpen === 'true' || root.dataset.chatKeyboard === 'true')
        ? viewportBottom - (height ? height + 12 : 0)
        : southTop;
      publish('--race-status-bottom', Math.max(northBottom, statusBottom));
      if (!IS_CN_SITE) {
        const anchor = elements.chat?.getBoundingClientRect();
        const adjacent = (elements.chatPanel ?? elements.chatNotice)?.getBoundingClientRect();
        publish('--race-chat-height', anchor ? anchor.bottom - (adjacent?.top ?? anchor.top) : 0);
      }
      publish('--race-tl-width', leftRect?.width ?? 38);
      publish('--race-tr-width', rightRect?.width ?? 148);
      publish('--race-br-width', actionRect?.width ?? 160);
      publish('--race-status-width', statusRect?.width ?? 0);

      const next = computeHudSafeArea({
        viewportWidth: viewport.width, viewportHeight: viewport.height, viewportLeft: viewport.left, viewportTop: viewport.top,
        stageWidth: stageRect.width, stageHeight: stageRect.height, northBottom, statusBottom, southTop: cameraSouthTop,
      });
      // The camera caps HUD margins for framing. The picker needs the full dock clearance.
      const picker = {
        top: Math.ceil(Math.max(northBottom, statusBottom)),
        bottom: Math.ceil(stageRect.height - Math.min(southTop, localY(choice?.getBoundingClientRect().top ?? stageRect.bottom))),
        left: next.left,
        right: next.right,
      };
      setSafeArea(previous => previous.top === next.top && previous.bottom === next.bottom
        && previous.left === next.left && previous.right === next.right && previous.width === next.width && previous.height === next.height
        && previous.picker?.top === picker.top && previous.picker?.bottom === picker.bottom
        && previous.picker?.left === picker.left && previous.picker?.right === picker.right ? previous : { ...next, picker });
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
    if (!IS_CN_SITE) rootObserver.observe(root, { attributeFilter: ['data-race-chat-open', 'data-chat-keyboard', 'data-chat-compact'] });
    window.addEventListener('resize', schedule);
    visualViewport?.addEventListener('resize', schedule);
    visualViewport?.addEventListener('scroll', schedule);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      mounting.disconnect();
      rootObserver.disconnect();
      window.removeEventListener('resize', schedule);
      visualViewport?.removeEventListener('resize', schedule);
      visualViewport?.removeEventListener('scroll', schedule);
      if (!IS_CN_SITE) style.removeProperty('--race-chat-height');
      for (const name of PUBLISHED_VARS) style.removeProperty(name);
    };
  }, [immersive, round]);

  return safeArea;
}
