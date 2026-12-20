import { clamp01, Easing, EasingFn, lerp } from "./easing";
import { ThreadGenerator } from "./Thread";

/**
 * Value or reactive getter (`radius` or `() => radius() * 2`).
 */
export type SignalProp<T> = T | (() => T);

/**
 * A `ThreadGenerator` returned by signal tweens that supports Motion Canvas-style
 * chaining:
 * ```ts
 * yield* radius(4, 2).to(3, 2);
 * yield* rect.position.x(200, 1).wait(0.5).to(0, 1);
 * ```
 */
export interface TweenGenerator<T = number> extends ThreadGenerator {
  to(target: T, duration: number, ease?: EasingFn): TweenGenerator<T>;
  wait(duration: number): TweenGenerator<T>;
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
  | { kind: "to"; target: T; duration: number; ease: EasingFn }
  | { kind: "wait"; duration: number };

function buildTweenGenerator<T>(
  signal: Signal<T>,
  steps: TweenStep<T>[],
): TweenGenerator<T> {
  function* runner(): ThreadGenerator {
    for (const step of steps) {
      if (step.kind === "wait") {
        let elapsed = 0;
        while (elapsed < step.duration) {
          elapsed += yield;
        }
        continue;
      }

      const from = signal.get();
      let elapsed = 0;
      while (elapsed < step.duration) {
        const raw = step.duration <= 0 ? 1 : clamp01(elapsed / step.duration);
        signal.set(signal.interpolate(from, step.target, step.ease(raw)));
        elapsed += yield;
      }
      signal.set(step.target);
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
  });
  return tween;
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

  /** Reads the current value. */
  get(): T {
    return this.value;
  }

  /** Sets the value immediately and notifies subscribers. */
  set(next: T): this {
    this.value = next;
    for (const sub of this.subscribers) {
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

/** Creates a callable numeric `Signal` accessor. */
export function createNumberSignal<TOwner = void>(
  initial: number,
  owner?: TOwner,
): NumberSignal<TOwner> {
  return new Signal<number>(initial).accessor(owner);
}

/**
 * 3D vector whose `.x`, `.y`, and `.z` properties are callable `Signal`s.
 * Keeps `core/math/Vector.ts` untouched while enabling:
 *   - `yield* rect.position.x(200, 1.0)` (sequential)
 *   - `yield* rect.position.x(200, 1.0).to(0, 1.0)` (chained)
 *   - `yield  rect.rotation.y(180, 1.0)` (parallel)
 */
export class SignalVector3 {
  readonly xSignal: Signal<number>;
  readonly ySignal: Signal<number>;
  readonly zSignal: Signal<number>;

  readonly x: NumberSignal<this>;
  readonly y: NumberSignal<this>;
  readonly z: NumberSignal<this>;

  constructor(x = 0, y = 0, z = 0) {
    this.xSignal = new Signal(x);
    this.ySignal = new Signal(y);
    this.zSignal = new Signal(z);

    this.x = this.xSignal.accessor(this);
    this.y = this.ySignal.accessor(this);
    this.z = this.zSignal.accessor(this);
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
}
