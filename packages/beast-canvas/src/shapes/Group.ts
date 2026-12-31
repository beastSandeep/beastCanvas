import { clamp01, Easing, EasingFn, lerp } from "../animation/easing";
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
  offsetX: number;
  offsetY: number;

  protected _layoutGap: GapInput;
  protected computedWidth = 0;
  protected computedHeight = 0;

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
    this.offsetX = options.offsetX ?? 0;
    this.offsetY = options.offsetY ?? 0;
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
      offsetX: this.offsetX,
      offsetY: this.offsetY,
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
