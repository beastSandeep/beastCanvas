import { clamp01, Easing, EasingFn, lerp } from "../animation/easing";
import { Signal } from "../animation/signal";
import { ThreadGenerator } from "../animation/Thread";
import {
  AlignContent,
  AlignItems,
  FlexWrap,
  GapInput,
  JustifyContent,
  LayoutDirection,
  normalizeGap,
  SpacingInput,
} from "./flexLayout";
import { Group, GroupOptions } from "./Group";
import { Shape } from "./Shape";

export type {
  AlignContent,
  AlignItems,
  FlexWrap,
  GapInput,
  JustifyContent,
  LayoutDirection,
  SpacingInput,
};

export interface LayoutOptions extends Omit<GroupOptions, "layout"> {
  /** Always `true` on `Layout` (use `new Group({ layout: true, ... })` to toggle). */
  layout?: boolean;
}

/**
 * CSS Flexbox auto-layout container (sugar for `new Group({ layout: true, ... })`).
 * Adds animatable `gapSignal`, `gapTo()`, `insert()`, and `removeAnimated()`.
 */
export class Layout extends Group {
  readonly gapSignal: Signal<number>;

  constructor(options: LayoutOptions = {}) {
    const [colG] = normalizeGap(options.gap ?? 20);
    super({ ...options, layout: options.layout ?? true });
    this.gapSignal = new Signal(colG);
  }

  override get gap(): number {
    return this.gapSignal.get();
  }

  override set gap(value: GapInput) {
    const [colG, rowG] = normalizeGap(value);
    this.gapSignal.set(colG);
    this._layoutGap = Array.isArray(value) ? [colG, rowG] : colG;
    if (this.layout) this.applyLayout();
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
      const next = lerp(from, target, ease(clamp01(elapsed / Math.max(1e-6, duration))));
      this.gapSignal.set(next);
      this._layoutGap = Array.isArray(this._layoutGap) ? [next, this._layoutGap[1]] : next;
      this.applyLayout();
      elapsed += yield;
    }
    this.gapSignal.set(target);
    this._layoutGap = Array.isArray(this._layoutGap) ? [target, this._layoutGap[1]] : target;
    this.applyLayout();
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
    shape.opacity(0);
    shape.scale.set(0, 0, 1);

    let elapsed = 0;
    while (elapsed < duration) {
      const raw = clamp01(elapsed / Math.max(1e-6, duration));
      const p = ease(raw);
      shape.scale.set(p, p, 1);
      shape.opacity(clamp01(raw * 2));
      this.applyLayout();
      elapsed += yield;
    }
    shape.scale.set(1, 1, 1);
    shape.opacity(1);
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
      shape.opacity(p);
      this.applyLayout();
      elapsed += yield;
    }
    this.remove(shape);
  }
}
