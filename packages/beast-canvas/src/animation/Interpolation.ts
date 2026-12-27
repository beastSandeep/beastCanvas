import { clamp01, cubicBezier, Easing, EasingFn, lerp, registerEasingDerivative, spring, SpringOptions } from "./easing";
import { ThreadGenerator } from "./Thread";

export type EasingName = keyof typeof Easing;
export type EasingInput = EasingFn | EasingName | (string & {});

export interface InterpolationTweenOptions {
  /** Easing function, built-in `Easing` name, or custom name registered via `Interpolation.registerEasing()`. */
  ease?: EasingInput;
  /** Interpolation mode for scalar tweens (`"linear"`, `"log"`, or `"angle"`). @default "linear" */
  mode?: "linear" | "log" | "angle";
  /** Optional callback fired once when the tween reaches `to`. */
  onComplete?: () => void;
}

const customEasings = new Map<string, EasingFn>();

/**
 * Centralized `Interpolation` class for Beast Canvas.
 *
 * Used internally and by scene authors for:
 * - Scalar, logarithmic (`logLerp`), angular, vector (`vec2`/`vec3`), and smart `value()` interpolation
 * - Built-in & custom user-defined easing functions (`registerEasing`, `bezier`, `spring`, `steps`, `mirror`, `reverse`)
 * - A universal `Interpolation.tween(...)` generator for any property
 *
 * ```ts
 * // Logarithmic camera zoom (feels uniform at every scale!)
 * const z = Interpolation.logLerp(0.5, 4.0, t);
 *
 * // Register your own easing function globally
 * Interpolation.registerEasing("snappy", Interpolation.bezier(0.2, 0.9, 0.1, 1));
 * const y = Interpolation.remap(progress, 0, 1, -200, 200, "snappy");
 * ```
 */
export class Interpolation {
  /** Direct access to all built-in normalized easing curves. */
  static readonly Easing = Easing;

  // -------------------------------------------------------------------------
  // Core scalar interpolation helpers
  // -------------------------------------------------------------------------

  /** Clamps `value` into `[min, max]`. */
  static clamp(value: number, min: number, max: number): number {
    return value < min ? min : value > max ? max : value;
  }

  /** Clamps `t` into `[0, 1]`. */
  static clamp01(t: number): number {
    return clamp01(t);
  }

  /** Standard linear interpolation: `from + (to - from) * t`. */
  static lerp(from: number, to: number, t: number): number {
    return lerp(from, to, t);
  }

  /**
   * Logarithmic interpolation ideal for camera zoom and perceptual scaling:
   * `exp(lerp(log(from), log(to), t))`.
   * Produces uniform perceived speed across orders of magnitude (unlike linear `lerp`).
   */
  static logLerp(from: number, to: number, t: number): number {
    const a = Math.max(1e-6, from);
    const b = Math.max(1e-6, to);
    return Math.exp(lerp(Math.log(a), Math.log(b), t));
  }

  /** Computes the normalized factor `t` where `lerp(from, to, t) === value`. */
  static inverseLerp(from: number, to: number, value: number): number {
    const span = to - from;
    return Math.abs(span) <= 1e-8 ? 0 : clamp01((value - from) / span);
  }

  /** Maps `value` from `[inMin, inMax]` into `[outMin, outMax]`, optionally shaped by an easing curve. */
  static remap(
    value: number,
    inMin: number,
    inMax: number,
    outMin: number,
    outMax: number,
    easing: EasingInput = Easing.linear,
  ): number {
    const u = Interpolation.inverseLerp(inMin, inMax, value);
    return lerp(outMin, outMax, Interpolation.ease(u, easing));
  }

  /** Smooth Hermite interpolation between `edge0` and `edge1`. */
  static smoothstep(edge0: number, edge1: number, x: number): number {
    const t = Interpolation.inverseLerp(edge0, edge1, x);
    return t * t * (3 - 2 * t);
  }

  /** Shortest-arc angular interpolation in degrees (handles `350° -> 10°` cleanly). */
  static angle(fromDeg: number, toDeg: number, t: number): number {
    const delta = ((((toDeg - fromDeg) % 360) + 540) % 360) - 180;
    return fromDeg + delta * t;
  }

  // -------------------------------------------------------------------------
  // Vector & generic interpolation helpers
  // -------------------------------------------------------------------------

  /** Linearly interpolates two 2D vectors/tuples. */
  static vec2(
    from: readonly [number, number],
    to: readonly [number, number],
    t: number,
  ): [number, number] {
    return [lerp(from[0], to[0], t), lerp(from[1], to[1], t)];
  }

  /** Linearly interpolates two 3D vectors/tuples. */
  static vec3(
    from: readonly [number, number, number],
    to: readonly [number, number, number],
    t: number,
  ): [number, number, number] {
    return [lerp(from[0], to[0], t), lerp(from[1], to[1], t), lerp(from[2], to[2], t)];
  }

  /**
   * Smart interpolator for numbers or equal-length numeric tuples (position, scale, rotation, RGBA).
   * Pass an optional `easing` to shape `t` before interpolating.
   */
  static value<T extends number | readonly number[]>(
    from: T,
    to: T,
    t: number,
    easing: EasingInput = Easing.linear,
  ): T {
    const k = Interpolation.ease(t, easing);
    if (typeof from === "number" && typeof to === "number") {
      return lerp(from, to, k) as T;
    }
    const a = from as readonly number[];
    const b = to as readonly number[];
    const len = Math.min(a.length, b.length);
    const out = new Array<number>(len);
    for (let i = 0; i < len; i++) {
      out[i] = lerp(a[i], b[i], k);
    }
    return out as unknown as T;
  }

  // -------------------------------------------------------------------------
  // Easing resolution, custom registry & combinators
  // -------------------------------------------------------------------------

  /**
   * Registers a custom named easing function globally so it can be referenced anywhere
   * via `Interpolation.getEasing(name)`, `Interpolation.ease(t, name)`, or `Interpolation.tween(...)`.
   */
  static registerEasing(name: string, fn: EasingFn, derivative?: EasingFn): EasingFn {
    customEasings.set(name, fn);
    if (derivative) {
      registerEasingDerivative(fn, derivative);
    }
    return fn;
  }

  /** Returns all custom easing names registered via `Interpolation.registerEasing()`. */
  static listCustomEasings(): string[] {
    return Array.from(customEasings.keys());
  }

  /** Resolves an easing function from a function, custom registry name, or built-in `Easing` name. */
  static getEasing(input: EasingInput = Easing.linear): EasingFn {
    if (typeof input === "function") return input;
    const custom = customEasings.get(input);
    if (custom) return custom;
    const builtin = (Easing as Record<string, EasingFn>)[input];
    if (builtin) return builtin;
    throw new Error(`Unknown easing "${input}". Register it with Interpolation.registerEasing().`);
  }

  /** Evaluates an easing function or name at clamped progress `t` in `[0, 1]`. */
  static ease(t: number, easing: EasingInput = Easing.linear): number {
    return Interpolation.getEasing(easing)(clamp01(t));
  }

  /** Wraps a user-defined easing function and optionally registers its derivative. */
  static customEasing(fn: EasingFn, derivative?: EasingFn): EasingFn {
    if (derivative) {
      registerEasingDerivative(fn, derivative);
    }
    return fn;
  }

  /** Creates a CSS-style cubic-bezier easing curve (`cubicBezier(x1, y1, x2, y2)`). */
  static bezier(x1: number, y1: number, x2: number, y2: number): EasingFn {
    return cubicBezier(x1, y1, x2, y2);
  }

  /** Creates a damped harmonic spring easing curve. */
  static spring(options?: SpringOptions): EasingFn {
    return spring(options);
  }

  /** Creates a stepped easing function with `count` discrete jumps. */
  static steps(count: number, mode: "start" | "end" = "end"): EasingFn {
    const n = Math.max(1, Math.round(count));
    return (t: number) => {
      const c = clamp01(t);
      if (c >= 1) return 1;
      return mode === "start" ? Math.ceil(c * n) / n : Math.floor(c * n) / n;
    };
  }

  /** Reverses an easing curve (turns ease-in into ease-out and vice versa). */
  static reverse(easing: EasingInput): EasingFn {
    const fn = Interpolation.getEasing(easing);
    return (t: number) => 1 - fn(1 - clamp01(t));
  }

  /** Mirrors an easing curve into a symmetric in-out pair. */
  static mirror(easing: EasingInput): EasingFn {
    const fn = Interpolation.getEasing(easing);
    return (t: number) => {
      const c = clamp01(t);
      return c < 0.5 ? fn(c * 2) * 0.5 : 1 - fn((1 - c) * 2) * 0.5;
    };
  }

  /** Composes two easings (`outer(inner(t))`). */
  static compose(inner: EasingInput, outer: EasingInput): EasingFn {
    const f1 = Interpolation.getEasing(inner);
    const f2 = Interpolation.getEasing(outer);
    return (t: number) => f2(f1(clamp01(t)));
  }

  // -------------------------------------------------------------------------
  // Universal generator tween helper
  // -------------------------------------------------------------------------

  /**
   * Universal generator tween for any scalar property:
   * supports `"linear"`, `"log"` (camera zoom / perceptual scale), and `"angle"` (shortest arc).
   */
  static *tween(
    from: number,
    to: number,
    duration: number,
    onUpdate: (value: number) => void,
    options: InterpolationTweenOptions = {},
  ): ThreadGenerator {
    const easeFn = Interpolation.getEasing(options.ease ?? Easing.easeInOutCubic);
    const mode = options.mode ?? "linear";
    const dur = Math.max(1e-6, duration);
    const evalAt = (k: number) =>
      mode === "log"
        ? Interpolation.logLerp(from, to, k)
        : mode === "angle"
          ? Interpolation.angle(from, to, k)
          : lerp(from, to, k);

    let elapsed = 0;
    while (elapsed < dur) {
      onUpdate(evalAt(easeFn(clamp01(elapsed / dur))));
      elapsed += yield;
    }
    onUpdate(to);
    options.onComplete?.();
  }
}
