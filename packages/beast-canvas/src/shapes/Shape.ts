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

export type BlendMode =
  | "normal"
  | "add"
  | "multiply"
  | "screen"
  | "subtract"
  | "darken"
  | "lighten"
  | "xor"
  | "source-in"
  | "source-out"
  | "destination-in"
  | "destination-out";

export type SurfaceTextureInput = HTMLCanvasElement | HTMLImageElement | ImageBitmap | null;

export interface ShapeOptions extends NodeOptions {
  /** Composite blend mode used when drawing this shape. @default "normal" */
  blendMode?: BlendMode;
  /** Alias for `blendMode` matching Canvas2D `globalCompositeOperation` terminology. */
  composite?: BlendMode;
  /** Optional 2D surface texture (`Textures.marble()`, canvas, or image) applied to `Rect`, `Circle`, or `Txt`. */
  fillTexture?: SurfaceTextureInput;
  /** Optional UV repeat tiling `[rx, ry]` for `fillTexture`. @default [1, 1] */
  fillTextureRepeat?: [number, number];
  /** Optional mask shape whose alpha clips this shape via WebGL2 FBO masking. */
  mask?: Shape | null;
  /** When `true`, cuts a hole using the mask shape instead of clipping inside it. @default false */
  invertMask?: boolean;
  /**
   * Custom GLSL fragment shader string or `{ fragment, uniforms }` applied to this shape.
   * @example shaders: { fragment: myShader, uniforms: { myFloat: 0.5 } }
   */
  shaders?: ShaderInput;
  /**
   * Per-object 3D view mode override (`null` inherits global `renderer.viewMode`).
   * - `"solid"` — Blinn-Phong lit shading
   * - `"solid-wire"` — shaded solid + crisp wireframe overlay
   * - `"wireframe"` — edge mesh only (quad-only on `Cube` & `Cylinder`)
   * - `"vertex"` — vertex point cloud
   * - `"normals"` — RGB surface normal debug view
   */
  viewMode?: ViewMode | null;
  /**
   * Optional 3D `Material` holding PBR/Phong texture maps
   * (`albedoMap`, `normalMap`, `roughnessMap`, `metalnessMap`, `aoMap`, `emissiveMap`, `specularMap`, `alphaMap`).
   * @example material: Material.metallic("#cbd5e1", 0.2)
   */
  material?: Material | null;
  /**
   * Solid color (`"#38bdf8"`, `"rgb(56,189,248)"`), `Color.linear(...)`, `Color.radial(...)`,
   * or reactive getter `() => Color.lerp(...)`.
   */
  fill?: SignalProp<FillInput>;
  /** Border / outline color or reactive getter `() => ...`. */
  stroke?: SignalProp<SolidColorInput>;
  /** Outline stroke width in pixels. @default 0 */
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
  /** Optional 2D texture applied to `Rect`, `Circle`, or `Txt` (e.g. `Textures.marble()`). */
  fillTexture: SurfaceTextureInput;
  /** UV tiling `[rx, ry]` when `fillTexture` is set. */
  fillTextureRepeat: [number, number];
  private _surfaceTex: WebGLTexture | null = null;
  private _surfaceTexOwner: GLContext | null = null;
  private _surfaceTexSource: SurfaceTextureInput = null;
  private _surfaceTexDirty = false;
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
    this.blendMode = options.composite ?? options.blendMode ?? "normal";
    this.mask = options.mask ?? null;
    this.invertMask = options.invertMask ?? false;
    this.shaders = options.shaders ?? null;
    this.viewMode = options.viewMode ?? null;
    this.material = options.material ?? null;
    this.fillTexture = options.fillTexture ?? null;
    this.fillTextureRepeat = options.fillTextureRepeat ?? [1, 1];
  }

  get composite(): BlendMode {
    return this.blendMode;
  }

  set composite(value: BlendMode) {
    this.blendMode = value;
  }

  /** Forces re-upload of `fillTexture` on the next draw (call only if you mutate a canvas texture in-place). */
  markFillTextureDirty(): this {
    this._surfaceTexDirty = true;
    return this;
  }

  /**
   * Binds this shape's optional `fillTexture` onto WebGL2 texture unit `unit` (defaults to `TEXTURE1`).
   * Uploads once and reuses the GPU texture across frames to minimize CPU->GPU bandwidth.
   */
  protected bindSurfaceTexture(ctx: GLContext, unit = 1): boolean {
    const src = this.fillTexture;
    const gl = ctx.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    if (!src) {
      gl.bindTexture(gl.TEXTURE_2D, null);
      return false;
    }
    if (
      !this._surfaceTex ||
      this._surfaceTexOwner !== ctx ||
      this._surfaceTexSource !== src ||
      this._surfaceTexDirty
    ) {
      if (!this._surfaceTex || this._surfaceTexOwner !== ctx) {
        this._surfaceTex = gl.createTexture();
        this._surfaceTexOwner = ctx;
      }
      gl.bindTexture(gl.TEXTURE_2D, this._surfaceTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      } catch {
        gl.bindTexture(gl.TEXTURE_2D, null);
        return false;
      }
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      this._surfaceTexSource = src;
      this._surfaceTexDirty = false;
      return true;
    }
    gl.bindTexture(gl.TEXTURE_2D, this._surfaceTex);
    return true;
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

  /** Smoothly tweens position `(x, y, z)` to the given coordinates. */
  *moveTo(
    x: number,
    y: number,
    z = this.position.z(),
    duration = 0.5,
    ease: EasingFn = Easing.easeInOutCubic,
  ): ThreadGenerator {
    const sx = this.position.x();
    const sy = this.position.y();
    const sz = this.position.z();
    let elapsed = 0;
    while (elapsed < duration) {
      const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
      this.position.set(lerp(sx, x, p), lerp(sy, y, p), lerp(sz, z, p));
      elapsed += yield;
    }
    this.position.set(x, y, z);
  }

  /** Smoothly tweens rotation in degrees (a single number targets Z; a tuple targets `[x, y, z]`). */
  *rotateTo(
    target: number | [number, number, number],
    duration = 0.5,
    ease: EasingFn = Easing.easeInOutCubic,
  ): ThreadGenerator {
    const rx0 = this.rotation.x();
    const ry0 = this.rotation.y();
    const rz0 = this.rotation.z();
    const rx1 = Array.isArray(target) ? target[0] : rx0;
    const ry1 = Array.isArray(target) ? target[1] : ry0;
    const rz1 = Array.isArray(target) ? target[2] : target;
    let elapsed = 0;
    while (elapsed < duration) {
      const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
      this.rotation.set(lerp(rx0, rx1, p), lerp(ry0, ry1, p), lerp(rz0, rz1, p));
      elapsed += yield;
    }
    this.rotation.set(rx1, ry1, rz1);
  }

  /** Smoothly tweens uniform scale `(scale.x, scale.y, scale.z)` to `target`. */
  *scaleTo(
    target: number,
    duration = 0.5,
    ease: EasingFn = Easing.easeInOutCubic,
  ): ThreadGenerator {
    const sx = this.scale.x();
    const sy = this.scale.y();
    const sz = this.scale.z();
    let elapsed = 0;
    while (elapsed < duration) {
      const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
      this.scale.set(lerp(sx, target, p), lerp(sy, target, p), lerp(sz, target, p));
      elapsed += yield;
    }
    this.scale.set(target, target, target);
  }

  /** Smoothly tweens solid `stroke` color to `target` using `Color.lerp()`. */
  *strokeTo(
    target: SolidColorInput,
    duration = 0.6,
    ease: EasingFn = Easing.easeInOutCubic,
  ): ThreadGenerator {
    const from = this.stroke;
    let elapsed = 0;
    while (elapsed < duration) {
      const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
      this.stroke = Color.lerp(from, target, p);
      elapsed += yield;
    }
    this.stroke = target;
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

  /** Deterministic opacity flicker (great for neon signs, holograms, glitches). */
  *flicker(intensity = 0.55, frequency = 18, seed = 1337, duration = 1.2): ThreadGenerator {
    const baseOp = this.opacity;
    let elapsed = 0;
    while (elapsed < duration) {
      const pulse = Math.sin(elapsed * frequency * Math.PI * 2 + seed) * 0.5 + 0.5;
      const dip = pulse > 0.65 ? intensity : 0;
      this.opacity = clamp01(baseOp * (1 - dip));
      elapsed += yield;
    }
    this.opacity = baseOp;
  }

  /** Smoothly cycles this shape's hue using `this.fx.hue`. */
  *colorCycle(speedDegPerSec = 120, duration = 3.0): ThreadGenerator {
    const baseHue = this.fx.hue();
    let elapsed = 0;
    while (elapsed < duration) {
      this.fx.hue(baseHue + elapsed * speedDegPerSec);
      elapsed += yield;
    }
    this.fx.hue(baseHue);
  }

  /** Smoothly shifts fill color from current (or `from`) to `to`. */
  *colorShift(
    to: SolidColorInput,
    duration = 0.8,
    ease: EasingFn = Easing.easeInOutCubic,
  ): ThreadGenerator {
    yield* this.fillTo(to, duration, ease);
  }

  /** GPU noise-threshold dissolve reveal (`1 -> 0`) using `this.fx.dissolve`. */
  *dissolveIn(duration = 0.8, ease: EasingFn = Easing.easeOutCubic): ThreadGenerator {
    this.opacity = 1;
    let elapsed = 0;
    while (elapsed < duration) {
      const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
      this.fx.dissolve(1 - p);
      elapsed += yield;
    }
    this.fx.dissolve(0);
  }

  /** GPU noise-threshold dissolve exit (`0 -> 1`) using `this.fx.dissolve`. */
  *dissolveOut(duration = 0.8, ease: EasingFn = Easing.easeInCubic): ThreadGenerator {
    let elapsed = 0;
    while (elapsed < duration) {
      const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
      this.fx.dissolve(p);
      elapsed += yield;
    }
    this.fx.dissolve(1);
  }

  /** Smooth vertical/horizontal reveal combining slide + fade. */
  *reveal(distance = 48, duration = 0.65, ease: EasingFn = Easing.easeOutCubic): ThreadGenerator {
    const targetY = this.position.y();
    this.opacity = 0;
    this.position.y(targetY - distance);
    let elapsed = 0;
    while (elapsed < duration) {
      const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
      this.position.y(lerp(targetY - distance, targetY, p));
      this.opacity = clamp01(p * 1.4);
      elapsed += yield;
    }
    this.position.y(targetY);
    this.opacity = 1;
  }

  /** Smooth horizontal scale wipe reveal/hide. */
  *wipe(mode: "in" | "out" = "in", duration = 0.6, ease: EasingFn = Easing.easeInOutCubic): ThreadGenerator {
    const baseSx = Math.abs(this.scale.x()) || 1;
    let elapsed = 0;
    while (elapsed < duration) {
      const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
      const k = mode === "in" ? p : 1 - p;
      this.scale.x(Math.max(0.0001, baseSx * k));
      elapsed += yield;
    }
    this.scale.x(mode === "in" ? baseSx : 0);
  }

  /** Boolean **subtract** (`this − other`): cuts `other`'s silhouette cleanly out of this shape using WebGL2 masking. */
  subtract(other: Shape): this {
    this.mask = other;
    this.invertMask = true;
    return this;
  }

  /** Boolean **intersect** (`this ∩ other`): keeps only the overlapping region between this shape and `other`. */
  intersect(other: Shape): this {
    this.mask = other;
    this.invertMask = false;
    return this;
  }

  /** Clears any active boolean mask (`subtract` / `intersect`) on this shape. */
  clearBoolean(): this {
    this.mask = null;
    this.invertMask = false;
    return this;
  }

  /** Applies a boolean operation (`"union"`, `"subtract"`, `"intersect"`) directly with another shape. */
  boolean(other: Shape, op: "union" | "subtract" | "intersect"): this {
    if (op === "subtract") return this.subtract(other);
    if (op === "intersect") return this.intersect(other);
    // For "union", clear mask and keep both shapes visible together (attach as sibling or render together)
    return this.clearBoolean();
  }

  /** Renders this shape using its computed world `model` matrix and `worldOpacity`. */
  abstract draw(
    ctx: GLContext,
    model: Matrix4,
    viewProj: Matrix4,
    worldOpacity?: number,
  ): void;
}
