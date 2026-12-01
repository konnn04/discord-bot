/**
 * Lightweight per-guild async concurrency queue for heavy AI tasks
 * (image generation, SVG rendering, web search, crawling).
 *
 * Keeps Discord responsive: when heavy tasks run, the bot can send an immediate
 * Quick Reply with optional queue position, execute up to `maxConcurrent` heavy
 * tasks per guild in FIFO order, and dispatch a Follow-up message upon completion.
 */
export class HeavyTaskQueue {
  private readonly running = new Map<string, number>();
  private readonly waiters = new Map<string, Array<() => void>>();

  constructor(private readonly maxConcurrentPerGuild = 2) {}

  /**
   * Acquires a concurrency slot for `guildId`.
   * Calls `onQueued(position)` if the task must wait behind running heavy tasks.
   */
  async run<T>(
    guildId: string,
    fn: () => Promise<T>,
    onQueued?: (position: number) => Promise<void> | void,
  ): Promise<T> {
    const active = this.running.get(guildId) ?? 0;

    if (active >= this.maxConcurrentPerGuild) {
      const queue = this.waiters.get(guildId) ?? [];
      this.waiters.set(guildId, queue);
      const position = queue.length + 1;
      if (onQueued) {
        await Promise.resolve(onQueued(position)).catch(() => {});
      }
      await new Promise<void>((resolve) => {
        queue.push(resolve);
      });
    } else {
      this.running.set(guildId, active + 1);
    }

    try {
      return await fn();
    } finally {
      const queue = this.waiters.get(guildId);
      if (queue && queue.length > 0) {
        const next = queue.shift()!;
        if (queue.length === 0) this.waiters.delete(guildId);
        // Transfer the running slot directly to the next waiter
        next();
      } else {
        const cur = (this.running.get(guildId) ?? 1) - 1;
        if (cur <= 0) this.running.delete(guildId);
        else this.running.set(guildId, cur);
      }
    }
  }
}

let _heavyQueue: HeavyTaskQueue | null = null;
export function getHeavyTaskQueue(): HeavyTaskQueue {
  if (!_heavyQueue) _heavyQueue = new HeavyTaskQueue(2);
  return _heavyQueue;
}
