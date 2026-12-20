import { clamp01, Easing, EasingFn, lerp } from "../animation/easing";
import { SignalProp } from "../animation/signal";
import { ThreadGenerator } from "../animation/Thread";
import { BBox } from "../core/BBox";
import { Color, FillInput, SolidColorInput } from "../core/Color";
import { GLContext } from "../core/GLContext";
import { Material } from "../core/Material";
import { Matrix4 } from "../core/math/Matrix";
import { PostProcess } from "../renderer/PostProcess";
import { ShaderInput } from "../renderer/CustomShader";
import { ViewMode } from "../renderer/Lighting";
import { Node, NodeOptions } from "./Node";

export type BlendMode = "normal" | "add" | "multiply" | "screen" | "subtract";

export interface ShapeOptions extends NodeOptions {
  /** Composite blend mode (defaults to `"normal"`). */
  blendMode?: BlendMode;
  /** Optional mask shape whose alpha clips this shape. */
  mask?: Shape | null;
  /** Invert the mask alpha (cut a hole out of this shape). Defaults to `false`. */
  invertMask?: boolean;
  /** Optional custom GLSL fragment shader (or `{ fragment, uniforms }`) applied to this shape. */
  shaders?: ShaderInput;
  /** Optional per-object 3D view mode override (`"solid" | "wireframe" | "vertex" | "normals"`). */
  viewMode?: ViewMode | null;
  /** Optional 3D `Material` with PBR/Phong texture maps (albedo, normal, roughness, metalness, AO, emissive, specular, alpha). */
  material?: Material | null;
  /** Solid color or gradient (or reactive getter `() => ...`). */
  fill?: SignalProp<FillInput>;
  /** Border / line color (or reactive getter `() => ...`). */
  stroke?: SignalProp<SolidColorInput>;
  lineWidth?: number;
}

/**
 * Base class for every renderable 2D/3D shape and container (`Group`).
 *
 * Extends `Node` (which extends `Transform`) so users write:
 *   `rect.position.x(100)`, `rect.rotation.y(45)`, `rect.scale.set(2, 2, 1)`, `rect.pivot.set(-50, 0, 0)`
 */
export abstract class Shape extends Node {
  /** Parent container (`Group`) if nested, or `null` at scene root. */
  declare parent: Shape | null;
  /** Child shapes that inherit this node's transform and opacity. */
  declare readonly children: Shape[];
  /** Composite blend mode used when drawing this shape. */
  blendMode: BlendMode;
  /** Optional mask shape clipping this shape via WebGL2 alpha masking. */
  mask: Shape | null;
  /** Invert the mask alpha so the mask cuts a hole out of this shape. */
  invertMask: boolean;
  /** Optional custom GLSL fragment shader applied to this shape. */
  shaders: ShaderInput;
  /** Optional per-object 3D view mode override (`null` inherits global `renderer.viewMode`). */
  viewMode: ViewMode | null;
  /** Optional 3D `Material` holding PBR/Phong texture maps. */
  material: Material | null;
  /**
   * Per-shape WebGL2 effects (`shape.fx.bloom(1, 0.5)`, `shape.fx.blur(0.6, 0.4)`,
   * `shape.fx.glitch(0.5, 0.3)`). Applied ONLY to this shape, not the entire scene.
   */
  readonly fx = new PostProcess();

  private _fill: SignalProp<FillInput>;
  private _stroke: SignalProp<SolidColorInput>;
  lineWidth: number;

  constructor(options: ShapeOptions = {}) {
    super(options);
    this._fill = options.fill ?? Color.rgba(1, 1, 1, 1);
    this._stroke = options.stroke ?? Color.rgba(0, 0, 0, 0);
    this.lineWidth = options.lineWidth ?? 0;
    this.blendMode = options.blendMode ?? "normal";
    this.mask = options.mask ?? null;
    this.invertMask = options.invertMask ?? false;
    this.shaders = options.shaders ?? null;
    this.viewMode = options.viewMode ?? null;
    this.material = options.material ?? null;
  }

  get fill(): FillInput {
    return typeof this._fill === "function" ? this._fill() : this._fill;
  }

  set fill(value: SignalProp<FillInput>) {
    this._fill = value;
  }

  get stroke(): SolidColorInput {
    return typeof this._stroke === "function" ? this._stroke() : this._stroke;
  }

  set stroke(value: SignalProp<SolidColorInput>) {
    this._stroke = value;
  }

  /** Whether this shape can write to the depth buffer in the opaque pass. */
  isOpaque(_worldOpacity = this.opacity): boolean {
    void _worldOpacity;
    return false;
  }

  /** Returns the world-space 2D `BBox` around this shape. */
  getBBox(): BBox {
    return BBox.fromShape(this as unknown as Parameters<typeof BBox.fromShape>[0]);
  }

  /** Local half-extents `[halfWidth, halfHeight]` used by anchor helpers (`top`, `bottom`, `left`, `right`). */
  protected getHalfSize(): [number, number] {
    return [0, 0];
  }

  /** World-ish anchor point at the center of this shape. */
  center(): { x: number; y: number } {
    return { x: this.position.x(), y: this.position.y() };
  }

  /** Anchor point at the top edge of this shape. */
  top(): { x: number; y: number } {
    const [, hh] = this.getHalfSize();
    return { x: this.position.x(), y: this.position.y() + hh * Math.abs(this.scale.y()) };
  }

  /** Anchor point at the bottom edge of this shape. */
  bottom(): { x: number; y: number } {
    const [, hh] = this.getHalfSize();
    return { x: this.position.x(), y: this.position.y() - hh * Math.abs(this.scale.y()) };
  }

  /** Anchor point at the left edge of this shape. */
  left(): { x: number; y: number } {
    const [hw] = this.getHalfSize();
    return { x: this.position.x() - hw * Math.abs(this.scale.x()), y: this.position.y() };
  }

  /** Anchor point at the right edge of this shape. */
  right(): { x: number; y: number } {
    const [hw] = this.getHalfSize();
    return { x: this.position.x() + hw * Math.abs(this.scale.x()), y: this.position.y() };
  }

  /** Smoothly tweens uniform scale `(scale.x, scale.y)` to `target`. */
  *scaleTo(
    target: number,
    duration = 0.5,
    ease: EasingFn = Easing.easeInOutCubic,
  ): ThreadGenerator {
    const sx = this.scale.x();
    const sy = this.scale.y();
    let elapsed = 0;
    while (elapsed < duration) {
      const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
      this.scale.x(lerp(sx, target, p));
      this.scale.y(lerp(sy, target, p));
      elapsed += yield;
    }
    this.scale.x(target);
    this.scale.y(target);
  }

  /** Smoothly tweens solid `fill` color to `target` using `Color.lerp()`. */
  *fillTo(
    target: SolidColorInput,
    duration = 0.6,
    ease: EasingFn = Easing.easeInOutCubic,
  ): ThreadGenerator {
    const from =
      typeof this.fill === "object" && this.fill !== null && "stops" in this.fill
        ? Color.rgba(1, 1, 1, 1)
        : (this.fill as SolidColorInput);
    let elapsed = 0;
    while (elapsed < duration) {
      const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
      this.fill = Color.lerp(from, target, p);
      elapsed += yield;
    }
    this.fill = target;
  }

  /** Smoothly tweens `opacity` to `target`. */
  *opacityTo(
    target: number,
    duration = 0.5,
    ease: EasingFn = Easing.easeInOutCubic,
  ): ThreadGenerator {
    const from = this.opacity;
    let elapsed = 0;
    while (elapsed < duration) {
      const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
      this.opacity = lerp(from, target, p);
      elapsed += yield;
    }
    this.opacity = target;
  }

  /** Renders this shape using its computed world `model` matrix and `worldOpacity`. */
  abstract draw(
    ctx: GLContext,
    model: Matrix4,
    viewProj: Matrix4,
    worldOpacity?: number,
  ): void;
}
