/**
 * Generator coroutine stepped once per animation frame.
 *
 * Inside any `makeScene` / `anim.run` generator:
 *   - `yield* rect.position.x(200, 1)` -> sequential (waits until finished)
 *   - `yield  rect.position.x(200, 1)` -> parallel (forks child `Thread` and continues immediately)
 */
export type ThreadYield = void | ThreadGenerator;
export type ThreadGenerator = Generator<ThreadYield, void, number>;

function isGenerator(value: unknown): value is ThreadGenerator {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as ThreadGenerator).next === "function"
  );
}

export type DaemonThreadGenerator = ThreadGenerator & { __daemon?: boolean };

/**
 * Marks a generator as a background/daemon task (e.g. `duration: Infinity` ambient float)
 * so parent threads finish as soon as the main scene and non-daemon children complete.
 */
export function markDaemon(gen: ThreadGenerator): ThreadGenerator {
  (gen as DaemonThreadGenerator).__daemon = true;
  return gen;
}

/**
 * Cooperative animation thread driving a `ThreadGenerator` and any parallel
 * child threads forked via `yield generator`.
 */
export class Thread {
  private generator: ThreadGenerator;
  private children: Thread[] = [];
  private started = false;
  private mainDone = false;
  private cancelled = false;
  readonly daemon: boolean;

  constructor(taskOrFactory: ThreadGenerator | (() => ThreadGenerator)) {
    this.generator = typeof taskOrFactory === "function" ? taskOrFactory() : taskOrFactory;
    this.daemon = Boolean((this.generator as DaemonThreadGenerator).__daemon);
  }

  /** True when the main generator and all non-daemon parallel child threads have completed. */
  get finished(): boolean {
    return (
      this.cancelled ||
      (this.mainDone && (this.children.length === 0 || this.children.every((c) => c.daemon)))
    );
  }

  /** Cancels this thread and all active child threads immediately. */
  cancel(): void {
    this.cancelled = true;
    for (const child of this.children) {
      child.cancel();
    }
    this.children.length = 0;
  }

  /**
   * Advances this thread and all forked parallel child threads by `dt` seconds.
   * Returns `true` if the thread is still running, or `false` once finished.
   */
  step(dt: number): boolean {
    if (this.cancelled) return false;

    // 1. Advance the main coroutine (if still active)
    if (!this.mainDone) {
      let stepDt = this.started ? dt : 0;
      this.started = true;

      // Loop immediately when a generator yields a child generator to fork in parallel
      while (!this.mainDone && !this.cancelled) {
        const result = this.generator.next(stepDt);
        if (result.done) {
          this.mainDone = true;
          break;
        }
        if (isGenerator(result.value)) {
          // Fork yielded generator as a concurrent child thread and prime it at t = 0
          const child = new Thread(result.value);
          if (child.step(0)) {
            this.children.push(child);
          }
          stepDt = 0;
          continue;
        }
        break;
      }
    }

    // 2. Advance all forked parallel child threads
    for (let i = this.children.length - 1; i >= 0; i--) {
      if (!this.children[i].step(dt)) {
        this.children.splice(i, 1);
      }
    }

    return !this.finished;
  }
}

/**
 * Starts a generator coroutine immediately as a standalone `Thread` handle
 * (matching Motion Canvas `spawn`).
 *
 * Pair with `yield* join(task)` or `cancel(task)`.
 */
export function spawn(taskOrFactory: ThreadGenerator | (() => ThreadGenerator)): Thread {
  const thread = new Thread(taskOrFactory);
  thread.step(0);
  return thread;
}

/**
 * Waits until all provided `Thread` handles have finished (matching Motion Canvas `join`).
 */
export function* join(...threads: Thread[]): ThreadGenerator {
  while (threads.some((t) => !t.finished)) {
    const dt = yield;
    for (const t of threads) {
      if (!t.finished) t.step(dt);
    }
  }
}

/**
 * Cancels one or more running `Thread` handles immediately (matching Motion Canvas `cancel`).
 */
export function cancel(...threads: Thread[]): void {
  for (const t of threads) {
    t.cancel();
  }
}
