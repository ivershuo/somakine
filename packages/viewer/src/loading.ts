export interface AssetLoadQueueOptions {
  concurrency?: number;
}

interface QueueEntry<T> {
  key: string;
  priority: number;
  sequence: number;
  task: () => Promise<T> | T;
  resolve: (value: T | PromiseLike<T>) => void;
  reject: (reason?: unknown) => void;
  promise: Promise<T>;
}

/**
 * Small, framework-neutral queue for de-duplicating and bounding asset work.
 * The task includes both the resolver and the decode/parse step, so a limit
 * protects the browser from opening an unbounded number of fetch/parse jobs.
 */
export class AssetLoadQueue {
  readonly concurrency: number;
  private active = 0;
  private sequence = 0;
  private closed = false;
  private readonly queue: QueueEntry<unknown>[] = [];
  private readonly pending = new Map<string, Promise<unknown>>();

  constructor(options: AssetLoadQueueOptions = {}) {
    const concurrency = options.concurrency ?? 3;
    if (!Number.isInteger(concurrency) || concurrency < 1) {
      throw new TypeError("Somakine asset loading concurrency must be a positive integer");
    }
    this.concurrency = concurrency;
  }

  enqueue<T>(key: string, task: () => Promise<T> | T, priority = 0): Promise<T> {
    if (this.closed) return Promise.reject(new Error("Somakine asset loading queue is closed"));
    const existing = this.pending.get(key) as Promise<T> | undefined;
    if (existing) {
      const queued = this.queue.find((entry) => entry.key === key);
      if (queued) queued.priority = Math.max(queued.priority, priority);
      return existing;
    }

    let resolve!: (value: T | PromiseLike<T>) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((resolvePromise, rejectPromise) => {
      resolve = resolvePromise;
      reject = rejectPromise;
    });
    const entry: QueueEntry<T> = {
      key,
      priority,
      sequence: this.sequence++,
      task,
      resolve,
      reject,
      promise,
    };
    this.pending.set(key, promise);
    this.queue.push(entry as QueueEntry<unknown>);
    this.drain();
    return promise;
  }

  /** Reject queued work. Running tasks are left to observe their own abort signal. */
  close(reason = new Error("Somakine asset loading queue is closed")): void {
    if (this.closed) return;
    this.closed = true;
    const queued = this.queue.splice(0);
    for (const entry of queued) {
      this.pending.delete(entry.key);
      entry.reject(reason);
    }
  }

  private drain(): void {
    if (this.closed) return;
    this.queue.sort((left, right) => right.priority - left.priority || left.sequence - right.sequence);
    while (this.active < this.concurrency && this.queue.length > 0) {
      const entry = this.queue.shift()!;
      this.active += 1;
      Promise.resolve()
        .then(entry.task)
        .then(entry.resolve, entry.reject)
        .finally(() => {
          this.active -= 1;
          if (this.pending.get(entry.key) === entry.promise) this.pending.delete(entry.key);
          this.drain();
        });
    }
  }
}
