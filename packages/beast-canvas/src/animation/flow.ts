import { clamp01, Easing, EasingFn, lerp } from "./easing";
import { DaemonThreadGenerator, markDaemon, Thread, ThreadGenerator } from "./Thread";

export type { ThreadGenerator, ThreadYield } from "./Thread";

/** Callable getter/setter matching `SignalVector3` / `Vector3` axes. */
export type AxisAccessor<T = unknown> = {
  (): number;
  (value: number): T;
};

/**
 * Pauses the current thread for `seconds` of animation time.
 *
 * Usage: `yield* waitFor(0.5);`
 */
export function* waitFor(seconds: number): ThreadGenerator {
  let elapsed = 0;
  while (elapsed < seconds) {
    elapsed += yield;
  }
}

/**
 * Delays running `task` by `seconds` of animation time (matching Motion Canvas `delay()`).
 *
 * ```ts
 * yield* all(
 *   circle.position([0, 0], 0.5, Easing.easeOutBack),
 *   delay(0.2, rect.height(100, 0.5, Easing.easeInExpo)),
 * );
 * ```
 */
export function* delay(
  seconds: number,
  task?: ThreadGenerator | undefined | null | false,
): ThreadGenerator {
  if (seconds > 0) {
    yield* waitFor(seconds);
  }
  if (task) {
    yield* task;
  }
}

/**
 * Runs multiple generator animations in parallel until ALL of them (and any
 * child threads they fork via `yield`) finish. Safely ignores `undefined`/`null`/`false`.
 */
export function all(
  ...tasks: Array<ThreadGenerator | undefined | null | false>
): ThreadGenerator {
  const active = tasks.filter((t): t is ThreadGenerator => Boolean(t));
  const allDaemon =
    active.length > 0 && active.every((t) => Boolean((t as DaemonThreadGenerator).__daemon));
  const gen = (function* (): ThreadGenerator {
    const threads = active.map((t) => new Thread(t)).filter((th) => th.step(0));
    while (threads.length > 0) {
      const dt = yield;
      for (let i = threads.length - 1; i >= 0; i--) {
        if (!threads[i].step(dt)) {
          threads.splice(i, 1);
        }
      }
    }
  })();
  return allDaemon ? markDaemon(gen) : gen;
}

/**
 * Runs multiple generator animations in parallel and finishes as soon as the FIRST one completes.
 * Safely ignores `undefined`/`null`/`false`.
 */
export function* any(
  ...tasks: Array<ThreadGenerator | undefined | null | false>
): ThreadGenerator {
  const active = tasks.filter((t): t is ThreadGenerator => Boolean(t));
  if (active.length === 0) return;
  const threads = active.map((t) => new Thread(t));
  for (const th of threads) {
    if (!th.step(0)) return;
  }
  while (true) {
    const dt = yield;
    for (const th of threads) {
      if (!th.step(dt)) return;
    }
  }
}

/**
 * Runs generator animations sequentially one after another.
 */
export function* chain(...tasks: ThreadGenerator[]): ThreadGenerator {
  for (const task of tasks) {
    const th = new Thread(task);
    let alive = th.step(0);
    while (alive) {
      const dt = yield;
      alive = th.step(dt);
    }
  }
}

/**
 * Starts each generator staggered by `delaySeconds` and runs active ones concurrently.
 */
export function* sequence(delaySeconds: number, ...tasks: ThreadGenerator[]): ThreadGenerator {
  const running: Thread[] = [];
  let nextIdx = 0;
  let elapsed = 0;

  while (nextIdx < tasks.length || running.length > 0) {
    while (nextIdx < tasks.length && elapsed >= nextIdx * delaySeconds) {
      const th = new Thread(tasks[nextIdx++]);
      if (th.step(0)) {
        running.push(th);
      }
    }

    if (nextIdx >= tasks.length && running.length === 0) break;

    const dt = yield;
    elapsed += dt;
    for (let i = running.length - 1; i >= 0; i--) {
      if (!running[i].step(dt)) {
        running.splice(i, 1);
      }
    }
  }
}

/**
 * Repeats a generator factory `count` times (pass `Infinity` to loop forever).
 */
export function* loop(count: number, factory: (index: number) => ThreadGenerator): ThreadGenerator {
  for (let i = 0; i < count; i++) {
    const th = new Thread(factory(i));
    let alive = th.step(0);
    while (alive) {
      const dt = yield;
      alive = th.step(dt);
    }
  }
}

/**
 * Generic eased tween coroutine over `duration` seconds.
 */
export function* tweenTo(
  duration: number,
  onUpdate: (eased: number, raw: number) => void,
  ease: EasingFn = Easing.easeInOutCubic,
): ThreadGenerator {
  let elapsed = 0;
  while (elapsed < duration) {
    const raw = duration <= 0 ? 1 : clamp01(elapsed / duration);
    onUpdate(ease(raw), raw);
    elapsed += yield;
  }
  onUpdate(ease(1), 1);
}

/**
 * Tweens a numeric axis directly (`rect.position.x`, `rect.rotation.y`, etc.).
 */
export function* animateAxis(
  axis: AxisAccessor,
  to: number,
  duration: number,
  ease: EasingFn = Easing.easeInOutCubic,
): ThreadGenerator {
  const from = axis();
  yield* tweenTo(
    duration,
    (eased) => {
      axis(lerp(from, to, eased));
    },
    ease,
  );
}

/**
 * Runs `onFrame(time, progress, dt)` every frame for `duration` seconds without
 * writing a manual `while (elapsed < duration)` loop in your scene.
 */
export function* play(
  duration: number,
  onFrame: (time: number, progress: number, dt: number) => void,
): ThreadGenerator {
  const safeDur = Math.max(1e-6, duration);
  let elapsed = 0;
  let dt = 0;
  while (elapsed < duration) {
    onFrame(elapsed, Math.min(1, elapsed / safeDur), dt);
    dt = yield;
    elapsed += dt;
  }
  onFrame(duration, 1, dt);
}
