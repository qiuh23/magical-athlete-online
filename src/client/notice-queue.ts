interface NoticeQueueOptions<T> {
  show: (item: T | null) => void;
  key: (item: T) => string | number;
  duration: (item: T) => number;
  delay?: number;
  now?: () => number;
}

export class NoticeQueue<T> {
  private current: T | null = null;
  private pending: T[] = [];
  private paused = false;
  private destroyed = false;
  private generation = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private deadline = 0;
  private next?: { remaining: number; run: () => void };

  constructor(private readonly options: NoticeQueueOptions<T>) {}

  push(item: T) {
    if (this.destroyed) return;
    const { key, delay = 0 } = this.options;
    const id = key(item);
    if ((this.current !== null && key(this.current) === id) || this.pending.some(value => key(value) === id)) return;
    this.pending.push(item);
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
    const wasVisible = this.current !== null;
    this.current = null;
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
    const { duration, show } = this.options;
    this.current = this.pending.shift() ?? null;
    if (this.current !== null) this.schedule(duration(this.current), () => this.advance());
    show(this.current);
  }
}

export function createToastQueue(show: (text: string | null) => void, now?: () => number) {
  return new NoticeQueue({ show, key: (text: string) => text.trim(), duration: () => 3600, now });
}

/** Count each new log once, even when snapshots overlap or trim old entries. */
export function createUnreadLogTracker() {
  let latest = 0;
  let unread = 0;
  return {
    sync(logs: readonly { id: number }[]) {
      latest = logs.at(-1)?.id ?? 0;
      unread = 0;
      return unread;
    },
    update(logs: readonly { id: number }[]) {
      for (const { id } of logs) {
        if (id <= latest) continue;
        latest = id;
        unread++;
      }
      return unread;
    },
    markRead() {
      unread = 0;
      return unread;
    },
  };
}
