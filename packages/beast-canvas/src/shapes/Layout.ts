import { clamp01, Easing, EasingFn, lerp } from "../animation/easing";
import { Signal } from "../animation/signal";
import { ThreadGenerator } from "../animation/Thread";
import { Group, GroupOptions } from "./Group";
import { Shape } from "./Shape";

export type LayoutDirection = "row" | "column";

export interface LayoutOptions extends GroupOptions {
  /** Flex direction (defaults to `"row"`). */
  direction?: LayoutDirection;
  /** Gap between adjacent children (defaults to `20`). */
  gap?: number;
  /** Inner padding (defaults to `0`). */
  padding?: number;
}

/**
 * Motion Canvas-style auto-layout container (`row` or `column`).
 * Automatically arranges child shapes centered around the container origin
 * with animatable `gap`, `insert()`, and `removeAnimated()`.
 */
export class Layout extends Group {
  direction: LayoutDirection;
  padding: number;
  readonly gapSignal: Signal<number>;

  constructor(options: LayoutOptions = {}) {
    super(options);
    this.direction = options.direction ?? "row";
    this.padding = options.padding ?? 0;
    this.gapSignal = new Signal(options.gap ?? 20);
  }

  get gap(): number {
    return this.gapSignal.get();
  }

  set gap(value: number) {
    this.gapSignal.set(value);
    this.applyLayout();
  }

  /** Smoothly tweens `gap` to `target` over `duration` seconds. */
  *gapTo(
    target: number,
    duration = 0.6,
    ease: EasingFn = Easing.easeInOutCubic,
  ): ThreadGenerator {
    const from = this.gapSignal.get();
    let elapsed = 0;
    while (elapsed < duration) {
      this.gapSignal.set(lerp(from, target, ease(clamp01(elapsed / Math.max(1e-6, duration)))));
      this.applyLayout();
      elapsed += yield;
    }
    this.gapSignal.set(target);
    this.applyLayout();
  }

  override add(...shapes: Shape[]): this {
    super.add(...shapes);
    this.applyLayout();
    return this;
  }

  override remove(shape: Shape): this {
    super.remove(shape);
    this.applyLayout();
    return this;
  }

  /** Inserts `shape` at `index` and animates it popping in while siblings reflow. */
  *insert(
    shape: Shape,
    index = this.children.length,
    duration = 0.5,
    ease: EasingFn = Easing.easeOutBack,
  ): ThreadGenerator {
    const clampedIdx = Math.max(0, Math.min(this.children.length, index));
    if (shape.parent) shape.parent.remove(shape);
    shape.parent = this;
    this.children.splice(clampedIdx, 0, shape);
    shape.opacity = 0;
    shape.scale.set(0, 0, 1);

    let elapsed = 0;
    while (elapsed < duration) {
      const raw = clamp01(elapsed / Math.max(1e-6, duration));
      const p = ease(raw);
      shape.scale.set(p, p, 1);
      shape.opacity = clamp01(raw * 2);
      this.applyLayout();
      elapsed += yield;
    }
    shape.scale.set(1, 1, 1);
    shape.opacity = 1;
    this.applyLayout();
  }

  /** Smoothly shrinks and removes a child shape while siblings reflow. */
  *removeAnimated(
    shape: Shape,
    duration = 0.5,
    ease: EasingFn = Easing.easeInCubic,
  ): ThreadGenerator {
    const startSx = shape.scale.x();
    const startSy = shape.scale.y();
    let elapsed = 0;
    while (elapsed < duration) {
      const raw = clamp01(elapsed / Math.max(1e-6, duration));
      const p = 1 - ease(raw);
      shape.scale.set(startSx * p, startSy * p, 1);
      shape.opacity = p;
      this.applyLayout();
      elapsed += yield;
    }
    this.remove(shape);
  }

  override syncReactiveProps(): void {
    super.syncReactiveProps();
    this.applyLayout();
  }

  applyLayout(): void {
    const n = this.children.length;
    if (n === 0) return;

    const gap = this.gapSignal.get();
    const sizes = this.children.map((ch) => {
      const rec = ch as unknown as Record<string, unknown>;
      const w = (typeof rec.width === "number" ? rec.width : typeof rec.radius === "number" ? rec.radius * 2 : 80) * Math.abs(ch.scale.x());
      const h = (typeof rec.height === "number" ? rec.height : typeof rec.radius === "number" ? rec.radius * 2 : 80) * Math.abs(ch.scale.y());
      return this.direction === "row" ? w : h;
    });

    const total = sizes.reduce((sum, s) => sum + s, 0) + gap * Math.max(0, n - 1);
    let cursor = -total * 0.5;

    for (let i = 0; i < n; i++) {
      const center = cursor + sizes[i] * 0.5;
      if (this.direction === "row") {
        this.children[i].position.x(center);
        this.children[i].position.y(0);
      } else {
        this.children[i].position.x(0);
        this.children[i].position.y(-center);
      }
      cursor += sizes[i] + gap;
    }
  }
}
