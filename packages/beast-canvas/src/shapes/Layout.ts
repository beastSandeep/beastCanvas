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

  /**
   * Creates a new `Layout`.
   *
   * **Options**
   * - `layout?`: Always `true` on `Layout` (use `new Group({ layout: true, ... })` to toggle).
   *
   * **Inherited from `NodeOptions`**
   * - `name?`: Human-readable label shown in Scene Graph, `BBox` overlay, and `Debug` logs.
   * - `x?`: World/local X coordinate (px) or reactive getter `() => ...`. Default: `0`
   * - `y?`: World/local Y coordinate (px, +Y is up) or reactive getter `() => ...`. Default: `0`
   * - `z?`: World/local Z coordinate (+Z is toward camera) or reactive getter `() => ...`. Default: `0`
   * - `rotationX?`: Rotation around the X axis in degrees. Default: `0`
   * - `rotationY?`: Rotation around the Y axis in degrees. Default: `0`
   * - `rotationZ?`: Rotation around the Z axis in degrees (CW positive) or reactive getter `() => ...`. Default: `0`
   * - `rotation?`: Shorthand alias for `rotationZ` in degrees or reactive getter `() => ...`. Default: `0`
   * - `scale?`: Uniform scale multiplier, `[sx, sy?, sz?]`, `{ x, y?, z? }`, or 3D `Vector3`. Default: `1`
   * - `pivot?`: Local pivot (`[px, py?, pz?]`, uniform `number`, `{ x, y?, z? }`, or `Vector3`) around which rotation and scaling occur. Default: `(0, 0, 0)`
   * - `opacity?`: Opacity in `[0, 1]` or reactive getter `() => ...`. Multiplies down to all child nodes. Default: `1`
   * - `visible?`: Toggle visibility without removing from the scene graph (supports reactive `() => boolean`). Default: `true`
   * - `renderOrder?`: Draw order bias in the transparent pass (lower draws earlier, e.g. `-1`). Default: `0`
   * - `grow?`: CSS `flex-grow` weight when placed inside a `Layout` or `Group({ layout: true })`. Default: `0`
   * - `margin?`: CSS margin shorthand (`all`, `[v, h]`, or `[top, right, bottom, left]`) inside a flex layout. Default: `0`
   *
   * **Inherited from `ShapeOptions`**
   * - `mask?`: Optional mask texture or shape whose alpha/luminance clips this shape via WebGL2 FBO masking.
   * - `invertMask?`: When `true`, cuts a hole using the mask instead of clipping inside it. Default: `false`
   *
   * **Inherited from `flexLayout`**
   * - `direction?`: CSS flex-direction (`"row" | "row-reverse" | "column" | "column-reverse"`). Defaults to `"row"`.
   * - `gap?`: Space between children: uniform number or `[columnGap, rowGap]`. Defaults to `20`.
   * - `padding?`: CSS padding: `all`, `[vertical, horizontal]`, or `[top, right, bottom, left]`. Defaults to `0`.
   * - `width?`: Explicit container width (auto-fits children when omitted).
   * - `height?`: Explicit container height (auto-fits children when omitted).
   * - `justifyContent?`: CSS `justify-content` along the main axis. Defaults to `"center"`.
   * - `alignItems?`: CSS `align-items` along the cross axis. Defaults to `"center"`.
   * - `alignContent?`: CSS `align-content` when wrapping across multiple lines. Defaults to `"center"`.
   * - `wrap?`: CSS `flex-wrap`. Defaults to `"nowrap"`.
   * - `offsetX?`: Horizontal origin anchor in `-1..1` (`-1` = left, `0` = center, `1` = right). Defaults to `0`.
   * - `offsetY?`: Vertical origin anchor in `-1..1` (`-1` = top, `0` = center, `1` = bottom). Defaults to `0`.
   *
   * **Inherited from `GroupOptions`**
   * - `children?`: Child nodes attached to this group immediately on construction.
   */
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
