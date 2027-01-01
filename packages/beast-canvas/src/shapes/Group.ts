import { clamp01, Easing, EasingFn, lerp } from "../animation/easing";
import { createNumberSignal, NumberSignal } from "../animation/signal";
import { ThreadGenerator } from "../animation/Thread";
import { GLContext } from "../core/GLContext";
import { Matrix4 } from "../core/math/Matrix";
import {
  AlignContent,
  AlignItems,
  applyFlexLayout,
  FlexLayoutProps,
  FlexWrap,
  GapInput,
  JustifyContent,
  LayoutDirection,
  SpacingInput,
} from "./flexLayout";
import type { Node } from "./Node";
import { Shape, ShapeOptions } from "./Shape";

export type GroupOptions = Pick<
  ShapeOptions,
  | "name"
  | "ref"
  | "x"
  | "y"
  | "z"
  | "rotationX"
  | "rotationY"
  | "rotationZ"
  | "rotation"
  | "scale"
  | "pivot"
  | "opacity"
  | "visible"
  | "renderOrder"
  | "mask"
  | "invertMask"
  | "grow"
  | "margin"
> &
  FlexLayoutProps & {
    /** Child nodes attached to this group immediately on construction. */
    children?: Node[];
    /** Enables CSS Flexbox auto-layout on this `Group` (just like Motion Canvas `layout`). @default false */
    layout?: boolean;
  };

/**
 * Hierarchy container that groups multiple shapes together.
 *
 * Moving, rotating, scaling, hiding, or fading a `Group` automatically propagates
 * to every child passed via `children: [...]` or added via `group.add(...)` during `Renderer.render()`.
 * Set `layout: true` to turn any `Group` into a CSS Flexbox container (`direction`, `gap`,
 * `padding`, `justifyContent`, `alignItems`, `wrap`, `offsetX`, `offsetY`).
 */
export type LayoutSignal<T> = {
  (): T;
  (value: T): Group;
  (value: T, duration: number, ease?: EasingFn): ThreadGenerator;
};

function createLayoutSignal<T>(owner: Group, initial: T): LayoutSignal<T> {
  let current = initial;
  const fn = ((...args: [T?, number?, EasingFn?]) => {
    if (args.length === 0) return current;
    const next = args[0] as T;
    if (args.length >= 2 && typeof args[1] === "number") {
      const dur = args[1];
      const ease = args[2] ?? Easing.easeInOutCubic;
      return owner.animateLayout(() => {
        current = next;
      }, dur, ease);
    }
    current = next;
    if (owner.layout) owner.applyLayout();
    return owner;
  }) as LayoutSignal<T>;
  return fn;
}

export class Group extends Shape {
  /** Enables automatic CSS Flexbox arrangement of children when `true`. */
  layout: boolean;
  readonly direction: LayoutSignal<LayoutDirection>;
  padding: SpacingInput;
  width: number | undefined;
  height: number | undefined;
  readonly justifyContent: LayoutSignal<JustifyContent>;
  readonly alignItems: LayoutSignal<AlignItems>;
  readonly alignContent: LayoutSignal<AlignContent>;
  readonly wrap: LayoutSignal<FlexWrap>;
  readonly offsetX: NumberSignal<this>;
  readonly offsetY: NumberSignal<this>;

  protected _layoutGap: GapInput;
  protected computedWidth = 0;
  protected computedHeight = 0;

  /**
   * Creates a new `Group`.
   *
   * **Options**
   * - `children?`: Child nodes attached to this group immediately on construction.
   * - `layout?`: Enables CSS Flexbox auto-layout on this `Group` (just like Motion Canvas `layout`). Default: `false`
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
   */
  constructor(options: GroupOptions = {}) {
    super(options);
    this.layout = options.layout ?? false;
    this.direction = createLayoutSignal<LayoutDirection>(this, options.direction ?? "row");
    this.padding = options.padding ?? 0;
    this.width = options.width;
    this.height = options.height;
    this.justifyContent = createLayoutSignal<JustifyContent>(this, options.justifyContent ?? "center");
    this.alignItems = createLayoutSignal<AlignItems>(this, options.alignItems ?? "center");
    this.alignContent = createLayoutSignal<AlignContent>(this, options.alignContent ?? "center");
    this.wrap = createLayoutSignal<FlexWrap>(this, options.wrap ?? "nowrap");
    this.offsetX = createNumberSignal<this>(options.offsetX ?? 0, this);
    this.offsetY = createNumberSignal<this>(options.offsetY ?? 0, this);
    this._layoutGap = options.gap ?? 20;

    if (options.children?.length) {
      this.add(...options.children);
    }
  }

  get gap(): number {
    return Array.isArray(this._layoutGap) ? this._layoutGap[0] : (this._layoutGap as number);
  }

  set gap(value: GapInput) {
    this._layoutGap = value;
    if (this.layout) this.applyLayout();
  }

  /** Returns the computed bounding size `{ width, height }` including padding. */
  getComputedSize(): { width: number; height: number } {
    return { width: this.computedWidth, height: this.computedHeight };
  }

  /** Computes and applies flexbox positions when `layout` is enabled. */
  applyLayout(): void {
    const size = applyFlexLayout(this.children, {
      direction: this.direction(),
      gap: this._layoutGap,
      padding: this.padding,
      width: this.width,
      height: this.height,
      justifyContent: this.justifyContent(),
      alignItems: this.alignItems(),
      alignContent: this.alignContent(),
      wrap: this.wrap(),
      offsetX: this.offsetX(),
      offsetY: this.offsetY(),
    });
    this.computedWidth = size.width;
    this.computedHeight = size.height;
  }

  override add(...nodes: Node[]): this {
    super.add(...nodes);
    if (this.layout) this.applyLayout();
    return this;
  }

  override remove(node: Node): this {
    super.remove(node);
    if (this.layout) this.applyLayout();
    return this;
  }

  override syncReactiveProps(): void {
    super.syncReactiveProps();
    if (this.layout) this.applyLayout();
  }

  /** Smoothly animates children from their current layout to the result of `mutate()`. */
  *animateLayout(
    mutate: () => void,
    duration = 0.5,
    ease: EasingFn = Easing.easeInOutCubic,
  ): ThreadGenerator {
    const readDim = (ch: Node, key: "width" | "height"): number | null => {
      const prop = (ch as unknown as Record<string, unknown>)[key];
      if (typeof prop === "function") {
        const v = (prop as () => unknown)();
        return typeof v === "number" ? v : null;
      }
      return typeof prop === "number" ? prop : null;
    };
    const writeDim = (ch: Node, key: "width" | "height", val: number | null): void => {
      if (val === null) return;
      const rec = ch as unknown as Record<string, unknown>;
      if (typeof rec[key] === "function") (rec[key] as (v: number) => unknown)(val);
      else rec[key] = val;
    };

    const capture = () =>
      this.children.map((ch) => ({
        ch,
        x: ch.position.x(),
        y: ch.position.y(),
        w: readDim(ch, "width"),
        h: readDim(ch, "height"),
      }));

    const prevLayout = this.layout;
    const from = capture();
    mutate();
    this.layout = true;
    this.applyLayout();
    const to = capture();

    this.layout = false;
    let elapsed = 0;
    while (elapsed < duration) {
      const t = ease(clamp01(elapsed / Math.max(1e-6, duration)));
      for (let i = 0; i < from.length; i++) {
        const a = from[i];
        const b = to[i];
        if (!b || a.ch !== b.ch) continue;
        a.ch.position.x(lerp(a.x, b.x, t));
        a.ch.position.y(lerp(a.y, b.y, t));
        if (a.w !== null && b.w !== null) writeDim(a.ch, "width", lerp(a.w, b.w, t));
        if (a.h !== null && b.h !== null) writeDim(a.ch, "height", lerp(a.h, b.h, t));
      }
      elapsed += yield;
    }

    this.layout = prevLayout;
    if (this.layout) this.applyLayout();
  }

  /** Removes all children from this group. */
  clear(): this {
    for (const child of this.children) {
      child.parent = null;
    }
    this.children.length = 0;
    return this;
  }

  /** A Group draws nothing itself; `Renderer` traverses `this.children`. */
  draw(_ctx: GLContext, _model: Matrix4, _viewProj: Matrix4): void {
    void _ctx;
    void _model;
    void _viewProj;
  }
}
