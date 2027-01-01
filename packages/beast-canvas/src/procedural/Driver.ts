import { EvaluationContext } from "./state";

export interface DriverOptions<TSource = number, TTarget = TSource> {
  /** Reads the driving source value (e.g. `() => circle.position.x()`). */
  source: (context: EvaluationContext) => TSource;
  /** Optional mathematical mapping function (e.g. `(x) => x * 0.5`). */
  map?: (value: TSource, context: EvaluationContext) => TTarget;
  /** Writes the mapped value onto the target property (e.g. `(v) => rect.rotation.z(v)`). */
  target: (value: TTarget, context: EvaluationContext) => void;
  /** Toggle driver without removing it. @default true */
  enabled?: boolean;
}

/**
 * Connects one property's evaluated value to another property deterministically per frame.
 *
 * @example
 * ```ts
 * const rotDriver = new Driver({
 *   source: () => circle.position.x(),
 *   map: (x) => x * 0.5,
 *   target: (angle) => rect.rotation.z(angle),
 * });
 * ```
 */
export class Driver<TSource = number, TTarget = TSource> {
  enabled: boolean;
  private sourceFn: (context: EvaluationContext) => TSource;
  private mapFn?: (value: TSource, context: EvaluationContext) => TTarget;
  private targetFn: (value: TTarget, context: EvaluationContext) => void;

  /**
   * Creates a new `Driver`.
   *
   * **Options**
   * - `source`: Reads the driving source value (e.g. `() => circle.position.x()`).
   * - `map?`: Optional mathematical mapping function (e.g. `(x) => x  0.5`).
   * - `target`: Writes the mapped value onto the target property (e.g. `(v) => rect.rotation.z(v)`).
   * - `enabled?`: Toggle driver without removing it. Default: `true`
   */
  constructor(options: DriverOptions<TSource, TTarget>) {
    this.sourceFn = options.source;
    this.mapFn = options.map;
    this.targetFn = options.target;
    this.enabled = options.enabled ?? true;
  }

  evaluate(context: EvaluationContext): void {
    if (!this.enabled) return;
    const raw = this.sourceFn(context);
    const value = this.mapFn ? this.mapFn(raw, context) : (raw as unknown as TTarget);
    this.targetFn(value, context);
  }
}

/** Ordered collection of `Driver` bindings evaluated together. */
export class DriverGroup {
  private drivers: Driver<unknown, unknown>[] = [];

  add<TSource, TTarget>(driver: Driver<TSource, TTarget> | DriverOptions<TSource, TTarget>): this {
    const instance = driver instanceof Driver ? driver : new Driver(driver);
    this.drivers.push(instance as Driver<unknown, unknown>);
    return this;
  }

  evaluate(context: EvaluationContext): void {
    for (let i = 0; i < this.drivers.length; i++) {
      this.drivers[i].evaluate(context);
    }
  }

  clear(): this {
    this.drivers.length = 0;
    return this;
  }
}
