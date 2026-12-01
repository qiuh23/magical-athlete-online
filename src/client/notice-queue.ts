import type { PresentationBeat } from './presentation.js';

export interface EventNoticeVisibilityInput {
  immersive: boolean;
  phase: string | undefined;
  online: boolean;
  pageVisible: boolean;
  modalCount: number;
  settingsOpen: boolean;
  chatKeyboardOpen: boolean;
  beatObscured: boolean;
  ownChoiceExpanded: boolean;
}

export interface EventNoticeVisibilityResult {
  visible: boolean;
  paused: boolean;
  deferToLogBadge: boolean;
}

export function evaluateEventNoticeVisibility(input: EventNoticeVisibilityInput): EventNoticeVisibilityResult {
  const canShow = input.immersive && input.phase === 'race' && input.online
    && input.modalCount === 0 && !input.settingsOpen;
  const visible = canShow && input.pageVisible && !input.chatKeyboardOpen
    && !input.beatObscured && !input.ownChoiceExpanded;
  return { visible, paused: !visible, deferToLogBadge: canShow && input.ownChoiceExpanded };
}

export function isEventNoticeObscured(beat: PresentationBeat | undefined, showsRaceMoment: (beat: PresentationBeat) => boolean) {
  return !!beat && (beat.kind === 'dice' || beat.kind === 'duel-dice' || !!beat.abilityReveal || showsRaceMoment(beat));
}

interface NoticeQueueOptions<T> {
  show: (item: T | null) => void;
  key: (item: T) => string | number;
  duration: (item: T) => number;
  delay?: number;
  merge?: (batch: T[], omitted: number) => T;
  pendingLimit?: number;
  onPendingChange?: (count: number) => void;
  now?: () => number;
}

export class NoticeQueue<T> {
  private current: T | null = null;
  private pending: T[] = [];
  private omitted = 0;
  private paused = false;
  private destroyed = false;
  private generation = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private deadline = 0;
  private next?: { remaining: number; run: () => void };

  constructor(private readonly options: NoticeQueueOptions<T>) {}

  push(item: T) {
    if (this.destroyed) return;
    const { key, delay = 0, pendingLimit = Infinity } = this.options;
    const id = key(item);
    if ((this.current !== null && key(this.current) === id) || this.pending.some(value => key(value) === id)) return;
    this.pending.push(item);
    if (this.pending.length > pendingLimit) {
      this.pending.shift();
      this.omitted++;
    }
    this.options.onPendingChange?.(this.pending.length + this.omitted);
    if (this.current === null && !this.next && this.pending.length) this.schedule(delay, () => this.advance());
  }

  pause(paused: boolean) {
    if (paused === this.paused || this.destroyed) return;
    this.paused = paused;
    if (!this.next) return;
    if (paused) {
      this.next.remaining = Math.max(0, this.deadline - this.now());
      this.cancelTimer();
    } else {
      this.startTimer();
    }
  }

  clear() {
    this.cancelTimer();
    this.next = undefined;
    this.pending = [];
    this.omitted = 0;
    const wasVisible = this.current !== null;
    this.current = null;
    this.options.onPendingChange?.(0);
    if (wasVisible) this.options.show(null);
  }

  destroy() {
    this.destroyed = true;
    this.clear();
  }

  private now() { return this.options.now?.() ?? performance.now(); }

  private cancelTimer() {
    this.generation++;
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
  }

  private schedule(remaining: number, run: () => void) {
    this.next = { remaining, run };
    if (!this.paused) this.startTimer();
  }

  private startTimer() {
    const next = this.next!;
    const generation = ++this.generation;
    this.deadline = this.now() + next.remaining;
    this.timer = setTimeout(() => {
      if (generation !== this.generation) return;
      this.timer = undefined;
      this.next = undefined;
      next.run();
    }, next.remaining);
  }

  private advance() {
    const { merge, duration, show } = this.options;
    this.current = this.pending.length && merge
      ? merge(this.pending.splice(0), this.omitted)
      : this.pending.shift() ?? null;
    this.omitted = 0;
    this.options.onPendingChange?.(this.pending.length);
    if (this.current !== null) this.schedule(duration(this.current), () => this.advance());
    show(this.current);
  }
}

export function createToastQueue(show: (text: string | null) => void, now?: () => number) {
  return new NoticeQueue({ show, key: (text: string) => text.trim(), duration: () => 3600, now });
}

type PublicNoticeEvent = { id: number; text: string };
export type EventNotice = PublicNoticeEvent & { extraCount: number };

export function createEventQueue(show: (notice: EventNotice | null) => void, now?: () => number, onPendingChange?: (count: number) => void) {
  const seenEventIds = new Set<number>();
  const queue = new NoticeQueue<EventNotice>({
    show,
    now,
    onPendingChange,
    key: event => event.id,
    duration: () => 3600,
    pendingLimit: 40,
    delay: 180,
    merge: (batch, omitted) => ({ ...batch.at(-1)!, extraCount: batch.length - 1 + omitted }),
  });
  return {
    seedSeen(logs: readonly { id: number }[]) {
      for (const { id } of logs) seenEventIds.add(id);
    },
    push(event: PublicNoticeEvent) {
      if (seenEventIds.has(event.id)) return;
      seenEventIds.add(event.id);
      queue.push({ id: event.id, text: event.text, extraCount: 0 });
    },
    pause: (paused: boolean) => queue.pause(paused),
    clear: () => queue.clear(),
    reset() {
      seenEventIds.clear();
      queue.clear();
    },
    destroy() {
      seenEventIds.clear();
      queue.destroy();
    },
  };
}
