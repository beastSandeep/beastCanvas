import {
  clamp01,
  Easing,
  EasingFn,
  getEasingDerivative,
  integrateEasingDerivative,
  lerp,
} from "./easing";

import { Thread, ThreadGenerator } from "./Thread";

export type UpdateCallback = (dt: number, elapsed: number) => void;

export interface TaskHandle {
  /** Cancels the running `Thread` and any parallel child threads it spawned. */
  cancel(): void;
  /** Whether the thread has finished or been cancelled. */
  readonly finished: boolean;
}

export interface AnimationOptions {
  /** Target frame rate in frames per second (e.g. `30`, `60`). `null`/`undefined` runs uncapped at monitor refresh rate. */
  fps?: number | null;
  /** Maximum delta time (seconds) per frame to prevent jumps on tab switch (defaults to `0.1`). */
  maxDt?: number;
  /** Start the `requestAnimationFrame` loop immediately upon construction (defaults to `false`). */
  autoStart?: boolean;
  /** Optional per-frame update callback `(dt, elapsed) => void`. */
  onUpdate?: UpdateCallback;
}

export interface TweenOptions {
  /** Starting numeric value (defaults to `0`). */
  from?: number;
  /** Target numeric value (defaults to `1`). */
  to?: number;
  /** Tween duration in seconds. */
  duration: number;
  /** Delay in seconds before the tween begins (defaults to `0`). */
  delay?: number;
  /** Easing curve (defaults to `Easing.linear`). */
  ease?: EasingFn;
  /** Optional explicit derivative `df/dt` for `ease` (auto-resolved for built-ins and `cubicBezier`). */
  derivative?: EasingFn;
  /** Repeat indefinitely after reaching `duration` (defaults to `false`). */
  loop?: boolean;
  /** Reverse direction on every loop cycle when `loop` is `true` (defaults to `false`). */
  yoyo?: boolean;
  /**
   * Called every step with:
   * - `value`: current eased value integrated from the easing derivative
   * - `progress`: normalized progress in `[0..1]`
   * - `delta`: incremental change this step (`value - prevValue`) for additive motion
   * - `velocity`: instantaneous derivative rate in `units / second`
   */
  onUpdate: (value: number, progress: number, delta: number, velocity: number) => void;
  /** Called once when a non-looping tween finishes. */
  onComplete?: () => void;
}

export interface TweenHandle {
  /** Cancels the tween before completion. */
  cancel(): void;
  /** Whether the tween has completed or been cancelled. */
  readonly finished: boolean;
}

export interface DelayHandle {
  /** Cancels the scheduled callback before it fires. */
  cancel(): void;
}

interface ActiveTween {
  from: number;
  to: number;
  duration: number;
  delayRemaining: number;
  elapsed: number;
  value: number;
  prevProgress: number;
  dfdt: EasingFn;
  loop: boolean;
  yoyo: boolean;
  reversed: boolean;
  finished: boolean;
  onUpdate: (value: number, progress: number, delta: number, velocity: number) => void;
  onComplete?: () => void;
}

interface ActiveDelay {
  remaining: number;
  cancelled: boolean;
  callback: () => void;
}

/**
 * Frame loop controller with FPS pacing, `dt` clamping, `onUpdate` listeners,
 * clock-synced `delay()`, and derivative-integrated `tween()` scheduling.
 */
export class Animation {
  private _fps: number | null = null;
  private maxDt: number;
  private accumulator = 0;
  private _running = false;
  private _elapsed = 0;
  private lastTime = 0;
  private rafId: number | null = null;

  private listeners = new Set<UpdateCallback>();
  private tweens = new Set<ActiveTween>();
  private delays = new Set<ActiveDelay>();
  private threads = new Set<Thread>();

  /**
   * Creates a new `Animation`.
   *
   * **Options**
   * - `fps?`: Target frame rate in frames per second (e.g. `30`, `60`). `null`/`undefined` runs uncapped at monitor refresh rate.
   * - `maxDt?`: Maximum delta time (seconds) per frame to prevent jumps on tab switch (defaults to `0.1`).
   * - `autoStart?`: Start the `requestAnimationFrame` loop immediately upon construction (defaults to `false`).
   * - `onUpdate?`: Optional per-frame update callback `(dt, elapsed) => void`.
   */
  constructor(options: AnimationOptions = {}) {
    this.maxDt = options.maxDt ?? 0.1;
    this.fps = options.fps ?? null;
    if (options.onUpdate) {
      this.listeners.add(options.onUpdate);
    }
    if (options.autoStart) {
      this.play();
    }
  }

  /** Target FPS cap, or `null` when uncapped (native monitor refresh rate). */
  get fps(): number | null {
    return this._fps;
  }

  set fps(value: number | null) {
    this._fps = value !== null && Number.isFinite(value) && value > 0 ? value : null;
    this.accumulator = 0;
  }

  /** Target interval in seconds (`1 / fps`), or `0` when uncapped. */
  get frameInterval(): number {
    return this._fps !== null ? 1 / this._fps : 0;
  }

  /** Whether the `requestAnimationFrame` loop is currently active. */
  get running(): boolean {
    return this._running;
  }

  /** Total active animation time in seconds. */
  get elapsed(): number {
    return this._elapsed;
  }

  /** Starts or resumes the `requestAnimationFrame` loop. */
  play(): this {
    if (this._running) return this;
    this._running = true;
    this.accumulator = 0;
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
    return this;
  }

  /** Pauses the loop while preserving `elapsed`, active tweens, and timers. */
  pause(): this {
    this._running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    return this;
  }

  /** Stops the loop, resets `elapsed` to `0`, and clears all active tweens and delays. */
  stop(): this {
    this.pause();
    this._elapsed = 0;
    this.accumulator = 0;
    for (const tween of this.tweens) {
      tween.finished = true;
    }
    for (const item of this.delays) {
      item.cancelled = true;
    }
    for (const thread of this.threads) {
      thread.cancel();
    }
    this.tweens.clear();
    this.delays.clear();
    this.threads.clear();
    return this;
  }

  /**
   * Starts a `Thread` running a generator coroutine (`yield*` sequential, `yield` parallel).
   */
  run(taskOrFactory: ThreadGenerator | (() => ThreadGenerator)): TaskHandle {
    const thread = new Thread(taskOrFactory);
    this.threads.add(thread);

    return {
      cancel: () => {
        thread.cancel();
        this.threads.delete(thread);
      },
      get finished() {
        return thread.finished;
      },
    };
  }

  /** Registers a per-frame callback and returns an unsubscribe function. */
  onUpdate(callback: UpdateCallback): () => void {
    this.listeners.add(callback);
    return () => {
      this.listeners.delete(callback);
    };
  }

  /**
   * Schedules a numeric tween whose value and delta are integrated from the
   * easing curve's derivative (`df/dt`).
   */
  tween(options: TweenOptions): TweenHandle {
    const ease = options.ease ?? Easing.linear;
    const from = options.from ?? 0;

    const entry: ActiveTween = {
      from,
      to: options.to ?? 1,
      duration: options.duration,
      delayRemaining: Math.max(options.delay ?? 0, 0),
      elapsed: 0,
      value: from,
      prevProgress: 0,
      dfdt: options.derivative ?? getEasingDerivative(ease),
      loop: options.loop ?? false,
      yoyo: options.yoyo ?? false,
      reversed: false,
      finished: false,
      onUpdate: options.onUpdate,
      onComplete: options.onComplete,
    };

    this.tweens.add(entry);

    return {
      cancel: () => {
        entry.finished = true;
        this.tweens.delete(entry);
      },
      get finished() {
        return entry.finished;
      },
    };
  }

  /** Schedules a one-shot callback after `seconds` of active animation time. */
  delay(seconds: number, callback: () => void): DelayHandle {
    const entry: ActiveDelay = {
      remaining: Math.max(seconds, 0),
      cancelled: false,
      callback,
    };
    this.delays.add(entry);

    return {
      cancel: () => {
        entry.cancelled = true;
        this.delays.delete(entry);
      },
    };
  }

  /**
   * Advances the animation clock by `dt` seconds (clamped to `maxDt`).
   * Can be called manually for deterministic frame stepping without `play()`.
   */
  step(dt: number): this {
    const clampedDt = Math.min(Math.max(dt, 0), this.maxDt);
    this._elapsed += clampedDt;

    // Step 1: Advance one-shot delay timers
    for (const item of [...this.delays]) {
      if (item.cancelled) continue;
      item.remaining -= clampedDt;
      if (item.remaining <= 0) {
        item.cancelled = true;
        this.delays.delete(item);
        item.callback();
      }
    }

    // Step 2: Advance active derivative-integrated tweens
    for (const tw of [...this.tweens]) {
      if (tw.finished) continue;
      this.stepTween(tw, clampedDt);
    }

    // Step 3: Advance active cooperative `Thread`s (handles both yield* and parallel yield)
    for (const thread of [...this.threads]) {
      if (!thread.step(clampedDt)) {
        this.threads.delete(thread);
      }
    }

    // Step 4: Notify frame listeners (e.g. renderer.render)
    for (const listener of [...this.listeners]) {
      listener(clampedDt, this._elapsed);
    }

    return this;
  }

  private stepTween(tw: ActiveTween, dt: number): void {
    let stepDt = dt;

    if (tw.delayRemaining > 0) {
      tw.delayRemaining -= stepDt;
      if (tw.delayRemaining > 0) return;
      // Carry any leftover delta time past the delay boundary into the tween
      stepDt = -tw.delayRemaining;
      tw.delayRemaining = 0;
    }

    if (tw.duration <= 0) {
      const delta = tw.to - tw.value;
      tw.value = tw.to;
      tw.prevProgress = 1;
      tw.finished = true;
      this.tweens.delete(tw);
      tw.onUpdate(tw.to, 1, delta, 0);
      tw.onComplete?.();
      return;
    }

    const span = tw.to - tw.from;
    tw.elapsed += stepDt;

    if (tw.elapsed >= tw.duration) {
      if (!tw.loop) {
        const finalProgress = tw.reversed ? 0 : 1;
        const finalValue = tw.reversed ? tw.from : tw.to;
        const delta = finalValue - tw.value;
        const dir = tw.reversed ? -1 : 1;
        const velocity = (span * tw.dfdt(finalProgress) * dir) / tw.duration;

        tw.elapsed = tw.duration;
        tw.value = finalValue;
        tw.prevProgress = finalProgress;
        tw.finished = true;
        this.tweens.delete(tw);
        tw.onUpdate(finalValue, finalProgress, delta, velocity);
        tw.onComplete?.();
        return;
      }

      // Handle loop wrap-around cleanly for both sawtooth and yoyo modes
      const oldValue = tw.value;
      let cycles = 0;
      while (tw.elapsed >= tw.duration) {
        tw.elapsed -= tw.duration;
        cycles++;
        if (tw.yoyo) {
          tw.reversed = !tw.reversed;
        }
      }

      const rawT = clamp01(tw.elapsed / tw.duration);
      const nextProgress = tw.reversed ? 1 - rawT : rawT;

      if (tw.yoyo && cycles === 1) {
        // Continuous turnaround across 0 or 1 boundary: integrate both legs
        const boundary = tw.reversed ? 1 : 0;
        const df =
          integrateEasingDerivative(tw.dfdt, tw.prevProgress, boundary) +
          integrateEasingDerivative(tw.dfdt, boundary, nextProgress);
        const delta = span * df;
        tw.value += delta;
        tw.prevProgress = nextProgress;
        const dir = tw.reversed ? -1 : 1;
        const velocity = (span * tw.dfdt(nextProgress) * dir) / tw.duration;
        tw.onUpdate(tw.value, nextProgress, delta, velocity);
        return;
      }

      // Sawtooth wrap or multi-cycle skip: integrate fresh from 0 to nextProgress
      const nextValue = lerp(tw.from, tw.to, integrateEasingDerivative(tw.dfdt, 0, nextProgress));
      const delta = nextValue - oldValue;
      tw.value = nextValue;
      tw.prevProgress = nextProgress;
      const dir = tw.reversed ? -1 : 1;
      const velocity = (span * tw.dfdt(nextProgress) * dir) / tw.duration;
      tw.onUpdate(tw.value, nextProgress, delta, velocity);
      return;
    }

    const rawT = clamp01(tw.elapsed / tw.duration);
    const nextProgress = tw.reversed ? 1 - rawT : rawT;

    // Integrate df/dt over [prevProgress, nextProgress] to compute delta & new value
    const df = integrateEasingDerivative(tw.dfdt, tw.prevProgress, nextProgress);
    const delta = span * df;
    tw.value += delta;
    tw.prevProgress = nextProgress;

    const dir = tw.reversed ? -1 : 1;
    const velocity = (span * tw.dfdt(nextProgress) * dir) / tw.duration;
    tw.onUpdate(tw.value, nextProgress, delta, velocity);
  }

  private tick = (now: number): void => {
    if (!this._running) return;
    const rawDt = Math.min(Math.max((now - this.lastTime) / 1000, 0), this.maxDt);
    this.lastTime = now;

    if (this._fps !== null) {
      const interval = 1 / this._fps;
      this.accumulator += rawDt;

      // 0.5ms jitter tolerance avoids skipping frames when display refresh aligns closely (e.g. 60Hz -> 30fps)
      if (this.accumulator + 0.0005 < interval) {
        if (this._running) {
          this.rafId = requestAnimationFrame(this.tick);
        }
        return;
      }

      const steps = Math.max(1, Math.floor((this.accumulator + 0.0005) / interval));
      const stepDt = steps * interval;
      this.accumulator -= stepDt;
      this.step(stepDt);
    } else {
      this.step(rawDt);
    }

    // Re-check _running in case a listener or tween callback called pause()/stop()
    if (this._running) {
      this.rafId = requestAnimationFrame(this.tick);
    }
  };
}
