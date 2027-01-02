import { clamp01, Easing, EasingFn, lerp } from "./easing";
import { Thread, ThreadGenerator } from "./Thread";

/**
 * Value or reactive getter (`radius` or `() => radius() * 2`).
 */
export type SignalProp<T> = T | (() => T);

/**
 * A `ThreadGenerator` returned by signal tweens that supports Motion Canvas-style
 * chaining:
 * ```ts
 * yield* radius(4, 2).to(3, 2);
 * yield* rect.position.x(200, 1).also(rect.opacity(1, 0.5)).wait(0.5).to(0, 1);
 * ```
 */
export interface TweenGenerator<T = number> extends ThreadGenerator {
  to(target: T, duration: number, ease?: EasingFn): TweenGenerator<T>;
  wait(duration: number): TweenGenerator<T>;
  /**
   * Runs additional animations in parallel with the immediately preceding
   * `.to()` / `.wait()` step until all tasks in that step finish.
   * Safely ignores `undefined`/`null`/`false`.
   */
  also(...tasks: Array<ThreadGenerator | undefined | null | false>): TweenGenerator<T>;
}

/**
 * Callable tweenable signal interface:
 *   - `sig()`                        -> read current value
 *   - `sig(100)`                     -> set immediately
 *   - `sig(200, 1.0, ease)`          -> returns a chainable `TweenGenerator`
 */
export interface CallableSignal<T, TOwner = void> {
  (): T;
  (value: T): TOwner;
  (target: T, duration: number, ease?: EasingFn): TweenGenerator<T>;
  /** Saves the current value onto an internal stack (matching Motion Canvas `save()`). */
  save(): void;
  /** Restores the last saved value immediately or tweens back over `duration` seconds. */
  restore(duration?: number, ease?: EasingFn): TweenGenerator<T> | void;
}

type TweenStep<T> =
  | { kind: "to"; target: T; duration: number; ease: EasingFn; also?: ThreadGenerator[] }
  | { kind: "wait"; duration: number; also?: ThreadGenerator[] };

function* runStepWithAlso(
  primary: ThreadGenerator,
  extras?: ThreadGenerator[],
): ThreadGenerator {
  if (!extras || extras.length === 0) {
    yield* primary;
    return;
  }
  const threads = [primary, ...extras].map((t) => new Thread(t)).filter((th) => th.step(0));
  while (threads.length > 0) {
    const dt = yield;
    for (let i = threads.length - 1; i >= 0; i--) {
      if (!threads[i].step(dt)) {
        threads.splice(i, 1);
      }
    }
  }
}

function attachAlso<T>(
  steps: TweenStep<T>[],
  tasks: Array<ThreadGenerator | undefined | null | false>,
): void {
  const active = tasks.filter((t): t is ThreadGenerator => Boolean(t));
  if (active.length === 0 || steps.length === 0) return;
  const last = steps[steps.length - 1];
  if (last.also) {
    last.also.push(...active);
  } else {
    last.also = active;
  }
}

function* runWaitStep(duration: number): ThreadGenerator {
  let elapsed = 0;
  while (elapsed < duration) {
    elapsed += yield;
  }
}

function buildTweenGenerator<T>(
  signal: Signal<T>,
  steps: TweenStep<T>[],
): TweenGenerator<T> {
  function* runToStep(target: T, duration: number, ease: EasingFn): ThreadGenerator {
    const from = signal.get();
    let elapsed = 0;
    while (elapsed < duration) {
      const raw = duration <= 0 ? 1 : clamp01(elapsed / duration);
      signal.set(signal.interpolate(from, target, ease(raw)));
      elapsed += yield;
    }
    signal.set(target);
  }

  function* runner(): ThreadGenerator {
    for (const step of steps) {
      const primary =
        step.kind === "wait"
          ? runWaitStep(step.duration)
          : runToStep(step.target, step.duration, step.ease);
      yield* runStepWithAlso(primary, step.also);
    }
  }

  const gen = runner();
  const tween: TweenGenerator<T> = Object.assign(gen, {
    to(target: T, duration: number, ease: EasingFn = Easing.easeInOutCubic): TweenGenerator<T> {
      steps.push({ kind: "to", target, duration, ease });
      return tween;
    },
    wait(duration: number): TweenGenerator<T> {
      steps.push({ kind: "wait", duration });
      return tween;
    },
    also(...tasks: Array<ThreadGenerator | undefined | null | false>): TweenGenerator<T> {
      attachAlso(steps, tasks);
      return tween;
    },
  });
  return tween;
}

type EffectRunner = () => void;

const effectStack: Array<{ track: (sig: Signal<unknown>) => void }> = [];
const deferredQueue = new Set<EffectRunner>();

/**
 * Flushes all queued `createDeferredEffect()` callbacks once.
 * Called automatically at the start of each rendered frame by `Renderer`.
 */
export function flushDeferredEffects(): void {
  if (deferredQueue.size === 0) return;
  const pending = Array.from(deferredQueue);
  deferredQueue.clear();
  for (const run of pending) {
    run();
  }
}

function createReactiveEffect(fn: () => void, deferred: boolean): () => void {
  let active = true;
  let running = false;
  let unsubs: Array<() => void> = [];

  const cleanupDeps = (): void => {
    for (const u of unsubs) u();
    unsubs = [];
  };

  const schedule = (): void => {
    if (!active || running) return;
    if (deferred) {
      deferredQueue.add(run);
    } else {
      run();
    }
  };

  const run = (): void => {
    if (!active || running) return;
    running = true;
    cleanupDeps();
    const seen = new Set<Signal<unknown>>();
    const tracker = {
      track(sig: Signal<unknown>) {
        if (seen.has(sig)) return;
        seen.add(sig);
        unsubs.push(sig.subscribe(schedule));
      },
    };
    effectStack.push(tracker);
    try {
      fn();
    } finally {
      effectStack.pop();
      running = false;
    }
  };

  // Initial synchronous run to establish dependencies
  run();

  return () => {
    active = false;
    deferredQueue.delete(run);
    cleanupDeps();
  };
}

/**
 * Immediately runs `fn` and re-runs it synchronously whenever any `Signal`
 * read during its execution changes. Returns an `unsubscribe()` cleanup function.
 */
export function createEffect(fn: () => void): () => void {
  return createReactiveEffect(fn, false);
}

/**
 * Immediately runs `fn` once to collect dependencies, then batches re-runs
 * to execute **once** at the end of each frame (`flushDeferredEffects()`) when
 * any tracked `Signal` changed. Returns an `unsubscribe()` cleanup function.
 */
export function createDeferredEffect(fn: () => void): () => void {
  return createReactiveEffect(fn, true);
}

/**
 * Reactive, tweenable value container powering Beast Canvas animations.
 *
 * Works with any type via a custom `lerpFn` (defaults to numeric interpolation for `number`).
 */
export class Signal<T = number> {
  private value: T;
  private saved: T[] = [];
  private lerpFn: (a: T, b: T, t: number) => T;
  private subscribers = new Set<(value: T) => void>();

  constructor(
    initial: T,
    lerpFn: (a: T, b: T, t: number) => T = (a, b, t) =>
      lerp(a as unknown as number, b as unknown as number, t) as unknown as T,
  ) {
    this.value = initial;
    this.lerpFn = lerpFn;
  }

  /** Reads the current value (and registers this signal with any active `createEffect`). */
  get(): T {
    if (effectStack.length > 0) {
      effectStack[effectStack.length - 1].track(this as unknown as Signal<unknown>);
    }
    return this.value;
  }

  /** Sets the value immediately and notifies subscribers. */
  set(next: T): this {
    this.value = next;
    for (const sub of Array.from(this.subscribers)) {
      sub(next);
    }
    return this;
  }

  /** Interpolates between `a` and `b` at normalized progress `t`. */
  interpolate(a: T, b: T, t: number): T {
    return this.lerpFn(a, b, t);
  }

  /** Subscribes to value changes and returns an unsubscribe function. */
  subscribe(listener: (value: T) => void): () => void {
    this.subscribers.add(listener);
    return () => {
      this.subscribers.delete(listener);
    };
  }

  /**
   * Returns a chainable generator coroutine that tweens this signal from its
   * current value (captured lazily when the tween starts) to `target` over
   * `duration` seconds.
   */
  to(target: T, duration: number, ease: EasingFn = Easing.easeInOutCubic): TweenGenerator<T> {
    return buildTweenGenerator(this, [{ kind: "to", target, duration, ease }]);
  }

  /** Pushes the current value onto the save stack (Motion Canvas `save()`). */
  save(): this {
    this.saved.push(this.value);
    return this;
  }

  /** Restores the most recently saved value immediately or tweens back over `duration` seconds. */
  restore(duration?: number, ease: EasingFn = Easing.easeInOutCubic): TweenGenerator<T> | void {
    if (this.saved.length === 0) return;
    const prev = this.saved.pop() as T;
    if (duration !== undefined) {
      return this.to(prev, duration, ease);
    }
    this.set(prev);
  }

  /** Returns a callable Motion Canvas-style accessor bound to this `Signal`. */
  accessor<TOwner = void>(owner?: TOwner): CallableSignal<T, TOwner> {
    const fn = ((
      valueOrTarget?: T,
      duration?: number,
      ease: EasingFn = Easing.easeInOutCubic,
    ): T | TOwner | TweenGenerator<T> => {
      if (valueOrTarget === undefined) {
        return this.get();
      }
      if (duration !== undefined) {
        return this.to(valueOrTarget, duration, ease);
      }
      this.set(valueOrTarget);
      return owner as TOwner;
    }) as CallableSignal<T, TOwner>;
    fn.save = () => {
      this.save();
    };
    fn.restore = (duration?: number, ease?: EasingFn) => this.restore(duration, ease);
    return fn;
  }
}

/**
 * Motion Canvas-style signal factory supporting both writable and computed signals:
 * ```ts
 * const radius = createSignal(3);
 * const area = createSignal(() => Math.PI * radius() * radius());
 *
 * radius();                  // 3
 * area();                    // 28.274...
 * yield* radius(4, 2).to(3, 2);
 * ```
 */
export function createSignal<T>(compute: () => T): () => T;
export function createSignal<T>(
  initial: T,
  lerpFn?: (a: T, b: T, t: number) => T,
): CallableSignal<T, void>;
export function createSignal<T>(
  initialOrCompute: T | (() => T),
  lerpFn?: (a: T, b: T, t: number) => T,
): (() => T) | CallableSignal<T, void> {
  if (typeof initialOrCompute === "function") {
    const compute = initialOrCompute as () => T;
    return () => compute();
  }
  return new Signal<T>(initialOrCompute, lerpFn).accessor();
}

/** Convenience alias for numeric callable signals (`rect.position.x`, `rect.rotation.y`, etc.). */
export type NumberSignal<TOwner = void> = CallableSignal<number, TOwner>;

/** Motion Canvas-style reference holder: `const box = createRef<Rect>()`. */
export interface Reference<T> {
  (): T;
  (value: T): T;
}

/** Creates a lightweight typed reference holder (`createRef<Rect>()`). */
export function createRef<T>(): Reference<T> {
  let current: T | undefined;
  return ((value?: T): T => {
    if (value !== undefined) {
      current = value;
    }
    return current as T;
  }) as Reference<T>;
}

/**
 * Callable array reference matching Motion Canvas `createRefArray<T>()`:
 * pass `ref: items` directly in node options, then iterate/index `items` as a normal `T[]`.
 */
export type ReferenceArray<T> = T[] & {
  (value: T): T;
};

/** Creates a `ReferenceArray<T>` that collects every node assigned via `ref: arr`. */
export function createRefArray<T>(): ReferenceArray<T> {
  const items: T[] = [];
  const fn = (value: T): T => {
    items.push(value);
    return value;
  };
  return new Proxy(fn, {
    get(_target, prop, receiver) {
      if (prop in items || typeof prop === "symbol") {
        const val = Reflect.get(items, prop, items);
        return typeof val === "function" ? val.bind(items) : val;
      }
      return Reflect.get(_target, prop, receiver);
    },
    has(_target, prop) {
      return prop in items || prop in _target;
    },
    ownKeys() {
      return Reflect.ownKeys(items);
    },
    getOwnPropertyDescriptor(_target, prop) {
      return Reflect.getOwnPropertyDescriptor(items, prop);
    },
  }) as unknown as ReferenceArray<T>;
}

/** Creates a callable numeric `Signal` accessor. */
export function createNumberSignal<TOwner = void>(
  initial: number,
  owner?: TOwner,
): NumberSignal<TOwner> {
  return new Signal<number>(initial).accessor(owner);
}

/** Input for `SignalVector3` calls: a uniform `number` (applies to all 3 axes) or `[x, y?, z?]` (omitted axes stay unchanged). */
export type Vec3Input = number | [x: number, y?: number, z?: number];

export interface SignalVector3 {
  /** Reads the current `[x, y, z]` tuple. */
  (): [number, number, number];
  /** Sets provided axes immediately (`y` and `z` are optional and keep their current values). */
  (value: Vec3Input): this;
  /** Tweens provided axes over `duration` seconds (`y` and `z` are optional and keep their current values). */
  (target: Vec3Input, duration: number, ease?: EasingFn): TweenGenerator<Vec3Input>;

  readonly xSignal: Signal<number>;
  readonly ySignal: Signal<number>;
  readonly zSignal: Signal<number>;

  readonly x: NumberSignal<this>;
  readonly y: NumberSignal<this>;
  readonly z: NumberSignal<this>;

  set(x: number, y: number, z: number): this;
  toArray(): [number, number, number];
  /** Saves the current `[x, y, z]` tuple onto an internal stack. */
  save(): this;
  /** Restores the most recently saved `[x, y, z]` tuple immediately or tweens back over `duration` seconds. */
  restore(duration?: number, ease?: EasingFn): TweenGenerator<Vec3Input> | void;
}

export interface SignalVector3Constructor {
  new (x?: number, y?: number, z?: number): SignalVector3;
  readonly prototype: SignalVector3;
}

/**
 * 3D vector whose `.x`, `.y`, and `.z` properties are callable `Signal`s, and which is
 * itself callable for vector get/set/tween operations.
 * Keeps `core/math/Vector.ts` untouched while enabling:
 *   - `rect.position()`                        (read `[x, y, z]`)
 *   - `rect.position([100, 200])`              (instant set, optional `y`/`z`)
 *   - `yield* rect.position([100, 200], 0.8)`  (sequential vector tween)
 *   - `yield* rect.position.x(200, 1.0)`       (single-axis tween)
 *   - `yield* rect.position.x(200, 1.0).to(0, 1.0)` (chained)
 */
class SignalVector3Impl {
  declare readonly xSignal: Signal<number>;
  declare readonly ySignal: Signal<number>;
  declare readonly zSignal: Signal<number>;

  declare readonly x: NumberSignal<SignalVector3>;
  declare readonly y: NumberSignal<SignalVector3>;
  declare readonly z: NumberSignal<SignalVector3>;

  private declare savedVec: Array<[number, number, number]>;

  constructor(x = 0, y = 0, z = 0) {
    const xSignal = new Signal(x);
    const ySignal = new Signal(y);
    const zSignal = new Signal(z);
    const savedVec: Array<[number, number, number]> = [];

    const buildVecTween = (steps: TweenStep<Vec3Input>[]): TweenGenerator<Vec3Input> => {
      function* runVecToStep(target: Vec3Input, duration: number, ease: EasingFn): ThreadGenerator {
        const fromX = xSignal.get();
        const fromY = ySignal.get();
        const fromZ = zSignal.get();
        const tx = typeof target === "number" ? target : target[0];
        const ty = typeof target === "number" ? target : target[1];
        const tz = typeof target === "number" ? target : target[2];
        let elapsed = 0;
        while (elapsed < duration) {
          const raw = duration <= 0 ? 1 : clamp01(elapsed / duration);
          const p = ease(raw);
          xSignal.set(lerp(fromX, tx, p));
          if (ty !== undefined) ySignal.set(lerp(fromY, ty, p));
          if (tz !== undefined) zSignal.set(lerp(fromZ, tz, p));
          elapsed += yield;
        }
        xSignal.set(tx);
        if (ty !== undefined) ySignal.set(ty);
        if (tz !== undefined) zSignal.set(tz);
      }

      function* runner(): ThreadGenerator {
        for (const step of steps) {
          const primary =
            step.kind === "wait"
              ? runWaitStep(step.duration)
              : runVecToStep(step.target, step.duration, step.ease);
          yield* runStepWithAlso(primary, step.also);
        }
      }

      const gen = runner();
      const tween: TweenGenerator<Vec3Input> = Object.assign(gen, {
        to(
          target: Vec3Input,
          duration: number,
          ease: EasingFn = Easing.easeInOutCubic,
        ): TweenGenerator<Vec3Input> {
          steps.push({ kind: "to", target, duration, ease });
          return tween;
        },
        wait(duration: number): TweenGenerator<Vec3Input> {
          steps.push({ kind: "wait", duration });
          return tween;
        },
        also(...tasks: Array<ThreadGenerator | undefined | null | false>): TweenGenerator<Vec3Input> {
          attachAlso(steps, tasks);
          return tween;
        },
      });
      return tween;
    };

    const fn = function (
      valueOrTarget?: Vec3Input,
      duration?: number,
      ease: EasingFn = Easing.easeInOutCubic,
    ): [number, number, number] | SignalVector3 | TweenGenerator<Vec3Input> {
      if (valueOrTarget === undefined) {
        return [xSignal.get(), ySignal.get(), zSignal.get()];
      }
      if (duration !== undefined) {
        return buildVecTween([{ kind: "to", target: valueOrTarget, duration, ease }]);
      }
      if (typeof valueOrTarget === "number") {
        xSignal.set(valueOrTarget);
        ySignal.set(valueOrTarget);
        zSignal.set(valueOrTarget);
        return fn;
      }
      xSignal.set(valueOrTarget[0]);
      if (valueOrTarget[1] !== undefined) ySignal.set(valueOrTarget[1]);
      if (valueOrTarget[2] !== undefined) zSignal.set(valueOrTarget[2]);
      return fn;
    } as unknown as SignalVector3;

    Object.setPrototypeOf(fn, new.target.prototype);
    (fn as unknown as { xSignal: Signal<number> }).xSignal = xSignal;
    (fn as unknown as { ySignal: Signal<number> }).ySignal = ySignal;
    (fn as unknown as { zSignal: Signal<number> }).zSignal = zSignal;
    (fn as unknown as { x: NumberSignal<SignalVector3> }).x = xSignal.accessor(fn);
    (fn as unknown as { y: NumberSignal<SignalVector3> }).y = ySignal.accessor(fn);
    (fn as unknown as { z: NumberSignal<SignalVector3> }).z = zSignal.accessor(fn);
    (fn as unknown as { savedVec: Array<[number, number, number]> }).savedVec = savedVec;

    return fn as unknown as SignalVector3Impl;
  }

  set(x: number, y: number, z: number): this {
    this.xSignal.set(x);
    this.ySignal.set(y);
    this.zSignal.set(z);
    return this;
  }

  toArray(): [number, number, number] {
    return [this.xSignal.get(), this.ySignal.get(), this.zSignal.get()];
  }

  save(): this {
    this.savedVec.push(this.toArray());
    return this;
  }

  restore(duration?: number, ease?: EasingFn): TweenGenerator<Vec3Input> | void {
    if (this.savedVec.length === 0) return;
    const prev = this.savedVec.pop() as [number, number, number];
    if (duration !== undefined) {
      return (this as unknown as SignalVector3)(prev, duration, ease);
    }
    this.set(prev[0], prev[1], prev[2]);
  }
}

export const SignalVector3: SignalVector3Constructor =
  SignalVector3Impl as unknown as SignalVector3Constructor;
