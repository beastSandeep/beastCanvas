import { clamp01, Easing, EasingFn, lerp } from "../animation/easing";
import type { ShapeAnimateAPI } from "../animation/presets";
import { CallableSignal, createNumberSignal, NumberSignal, Signal, SignalProp } from "../animation/signal";
import { ThreadGenerator } from "../animation/Thread";
import { BBox } from "../core/BBox";
import {
  attachColorTweenMethods,
  Color,
  ColorTweenMethods,
  FillInput,
  Gradient,
  SolidColorInput,
} from "../core/Color";
import { GLContext } from "../core/GLContext";
import { Material } from "../core/Material";
import { Matrix4 } from "../core/math/Matrix";
import { Texture2D } from "../core/Texture2D";
import { PostProcess } from "../renderer/PostProcess";
import { ShaderInput } from "../renderer/CustomShader";
import { ViewMode } from "../renderer/Lighting";
import { ProceduralTexture } from "../textures/ProceduralTexture";
import { Node, NodeOptions } from "./Node";

export type BlendMode =
  | "normal"
  | "add"
  | "multiply"
  | "screen"
  | "subtract"
  | "darken"
  | "lighten"
  | "difference"
  | "xor"
  | "source-in"
  | "source-out"
  | "destination-in"
  | "destination-out";

export type SurfaceTextureInput =
  | Texture2D
  | ProceduralTexture
  | HTMLCanvasElement
  | HTMLImageElement
  | ImageBitmap
  | null;

export type MaskChannel = "alpha" | "luma" | "red";

export type MaskInput =
  | Texture2D
  | ProceduralTexture
  | HTMLCanvasElement
  | HTMLImageElement
  | ImageBitmap
  | Shape
  | null;

export interface ShapeOptions extends NodeOptions {
  /** Composite blend mode used when drawing this shape. @default "normal" */
  blendMode?: BlendMode;
  /** Alias for `blendMode` matching Canvas2D `globalCompositeOperation` terminology. */
  composite?: BlendMode;
  /** Optional 2D surface texture (`Textures.marble()`, canvas, or image) applied to `Rect`, `Circle`, or `Txt`. */
  fillTexture?: SurfaceTextureInput;
  /** Optional UV repeat tiling `[rx, ry]` for `fillTexture`. @default [1, 1] */
  fillTextureRepeat?: [number, number];
  /** Optional mask texture or shape whose alpha/luminance clips this shape via WebGL2 FBO masking. */
  mask?: MaskInput;
  /** Which channel to sample from `mask` (defaults to `"alpha"` for `Shape` and `"luma"` for textures). */
  maskChannel?: MaskChannel;
  /** When `true`, cuts a hole using the mask instead of clipping inside it. @default false */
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
   * a `ProceduralTexture` / `Texture2D`, or reactive getter `() => Color.lerp(...)`.
   */
  fill?: SignalProp<FillInput> | ProceduralTexture | Texture2D;
  /** Border / outline color or reactive getter `() => ...`. */
  stroke?: SignalProp<SolidColorInput>;
  /** Outline stroke width in pixels. @default 0 */
  strokeWidth?: number;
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
  /** Optional mask texture or shape clipping this shape via WebGL2 masking. */
  mask: MaskInput;
  /** Optional override for which mask channel is sampled (`"alpha" | "luma" | "red"`). */
  maskChannel: MaskChannel | undefined;
  /** Invert the mask so it cuts a hole out of this shape. */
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
  private _animate: ShapeAnimateAPI | null = null;
  private static _animateFactory: ((shape: Shape) => ShapeAnimateAPI) | null = null;

  /** Registers the factory powering `shape.animate.*` (avoids circular import with `presets.ts`). */
  static registerAnimateFactory(factory: (shape: Shape) => ShapeAnimateAPI): void {
    Shape._animateFactory = factory;
  }

  /**
   * Built-in animation presets bound directly to this shape:
   * - `yield* box.animate.fadeIn(0.5)`
   * - `yield* box.animate.popIn(0.6)`
   * - `yield* box.animate.slideIn("left", 120, 0.5)`
   */
  get animate(): ShapeAnimateAPI {
    if (!this._animate) {
      if (!Shape._animateFactory) {
        throw new Error("Shape.animate presets are not initialized.");
      }
      this._animate = Shape._animateFactory(this);
    }
    return this._animate;
  }

  /**
   * Animatable fill color/gradient signal with direct channel & perceptual tweens:
   * - `shape.fill()` reads
   * - `shape.fill("#38bdf8")` sets immediately
   * - `yield* shape.fill("#38bdf8", 0.5, ease)` tweens smoothly
   * - `yield* shape.fill.hue(220, 0.6)` / `.saturate()` / `.contrast()` / `.r()` / `.g()` / `.mix()`
   */
  readonly fill: CallableSignal<FillInput, this> & ColorTweenMethods;
  /**
   * Animatable stroke color signal with direct channel & perceptual tweens:
   * - `shape.stroke()` reads
   * - `shape.stroke("#ffffff")` sets immediately
   * - `yield* shape.stroke("#ffffff", 0.5, ease)` tweens smoothly
   * - `yield* shape.stroke.hue(220, 0.6)` / `.saturate()` / `.contrast()` / `.r()` / `.g()` / `.mix()`
   */
  readonly stroke: CallableSignal<SolidColorInput, this> & ColorTweenMethods;
  private reactiveFill: (() => FillInput) | null = null;
  private reactiveStroke: (() => SolidColorInput) | null = null;
  readonly strokeWidth: NumberSignal<this>;

  /**
   * Creates a new `Shape`.
   *
   * **Options**
   * - `blendMode?`: Composite blend mode used when drawing this shape. Default: `"normal"`
   * - `composite?`: Alias for `blendMode` matching Canvas2D `globalCompositeOperation` terminology.
   * - `fillTexture?`: Optional 2D surface texture (`Textures.marble()`, canvas, or image) applied to `Rect`, `Circle`, or `Txt`.
   * - `fillTextureRepeat?`: Optional UV repeat tiling `[rx, ry]` for `fillTexture`. Default: `[1, 1]`
   * - `mask?`: Optional mask texture or shape whose alpha/luminance clips this shape via WebGL2 FBO masking.
   * - `maskChannel?`: Which channel to sample from `mask` (defaults to `"alpha"` for `Shape` and `"luma"` for textures).
   * - `invertMask?`: When `true`, cuts a hole using the mask instead of clipping inside it. Default: `false`
   * - `shaders?`: Custom GLSL fragment shader string or `{ fragment, uniforms }` applied to this shape.
   * - `viewMode?`: Per-object 3D view mode override (`null` inherits global `renderer.viewMode`). - `"solid"` — Blinn-Phong lit shading - `"solid-wire"` — shaded solid + crisp wireframe overlay - `"wireframe"` — edge mesh only (quad-only on `Cube` & `Cylinder`) - `"vertex"` — vertex point cloud - `"normals"` — RGB surface normal debug view
   * - `material?`: Optional 3D `Material` holding PBR/Phong texture maps (`albedoMap`, `normalMap`, `roughnessMap`, `metalnessMap`, `aoMap`, `emissiveMap`, `specularMap`, `alphaMap`).
   * - `fill?`: Solid color (`"#38bdf8"`, `"rgb(56,189,248)"`), `Color.linear(...)`, `Color.radial(...)`, a `ProceduralTexture` / `Texture2D`, or reactive getter `() => Color.lerp(...)`.
   * - `stroke?`: Border / outline color or reactive getter `() => ...`.
   * - `strokeWidth?`: Outline stroke width in pixels. Default: `0`
   *
   * **Inherited from `NodeOptions`**
   * - `name?`: Human-readable label shown in Scene Graph, `BBox` overlay, and `Debug` logs.
   * - `position?`: Optional position shorthand (`[x, y?, z?]`, `{ x, y?, z? }`, `Vector2`/`Vector3`) or reactive getter `() => ...`.
   * - `polar?`: Optional polar/spherical coordinate initializer (`{ r, tX/theta/t, tY/phi, center }`), backed by `position`.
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
   */
  constructor(options: ShapeOptions = {}) {
    super(options);
    const optFill = options.fill;
    let initialFill: FillInput;
    if (optFill instanceof ProceduralTexture || optFill instanceof Texture2D) {
      initialFill = Color.rgba(1, 1, 1, 1);
      this.fillTexture = optFill;
    } else if (typeof optFill === "function") {
      this.reactiveFill = optFill as () => FillInput;
      initialFill = this.reactiveFill();
      this.fillTexture = options.fillTexture ?? null;
    } else {
      initialFill = optFill ?? Color.rgba(1, 1, 1, 1);
      this.fillTexture = options.fillTexture ?? null;
    }

    let initialStroke: SolidColorInput;
    if (typeof options.stroke === "function") {
      this.reactiveStroke = options.stroke as () => SolidColorInput;
      initialStroke = this.reactiveStroke();
    } else {
      initialStroke = options.stroke ?? Color.rgba(0, 0, 0, 0);
    }

    const rawFillAccessor = new Signal<FillInput>(initialFill, (a, b, t) =>
      Color.lerpFill(a, b, t, "oklch"),
    ).accessor(this);

    this.fill = attachColorTweenMethods(
      rawFillAccessor,
      () => {
        const cur = rawFillAccessor();
        return cur instanceof Gradient ? Color.rgba(1, 1, 1, 1) : Color.solid(cur);
      },
      (next) => {
        rawFillAccessor(next);
      },
    );

    const rawStrokeAccessor = new Signal<SolidColorInput>(initialStroke, (a, b, t) =>
      Color.lerp(a, b, t),
    ).accessor(this);

    this.stroke = attachColorTweenMethods(
      rawStrokeAccessor,
      () => Color.solid(rawStrokeAccessor()),
      (next) => {
        rawStrokeAccessor(next);
      },
    );

    this.strokeWidth = createNumberSignal<this>(options.strokeWidth ?? 0, this);
    this.blendMode = options.composite ?? options.blendMode ?? "normal";
    this.mask = options.mask ?? null;
    this.maskChannel = options.maskChannel;
    this.invertMask = options.invertMask ?? false;
    this.shaders = options.shaders ?? null;
    this.viewMode = options.viewMode ?? null;
    this.material = options.material ?? null;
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
    if (src instanceof ProceduralTexture) {
      const tex = src.render(ctx, src.speed() !== 0 ? ctx.time : 0);
      gl.activeTexture(gl.TEXTURE0 + unit);
      if (!tex) {
        gl.bindTexture(gl.TEXTURE_2D, null);
        return false;
      }
      gl.bindTexture(gl.TEXTURE_2D, tex);
      return true;
    }
    if (src instanceof Texture2D) {
      gl.bindTexture(gl.TEXTURE_2D, src.handle);
      return true;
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

  override syncReactiveProps(): void {
    super.syncReactiveProps();
    if (this.reactiveFill) this.fill(this.reactiveFill());
    if (this.reactiveStroke) this.stroke(this.reactiveStroke());
  }

  /** Whether this shape can write to the depth buffer in the opaque pass. */
  isOpaque(_worldOpacity = this.opacity()): boolean {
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

  private _anchor(dxSign: number, dySign: number) {
    const evalPos = (): [number, number] => {
      const [hw, hh] = this.getHalfSize();
      return [
        this.position.x() + dxSign * hw * Math.abs(this.scale.x()),
        this.position.y() + dySign * hh * Math.abs(this.scale.y()),
      ];
    };
    const moveEdgeTo = (pt: [number, number]) => {
      const [hw, hh] = this.getHalfSize();
      this.position.set(
        pt[0] - dxSign * hw * Math.abs(this.scale.x()),
        pt[1] - dySign * hh * Math.abs(this.scale.y()),
        this.position.z(),
      );
    };
    let reactiveGetter: (() => [number, number]) | null = null;
    const fn = ((val?: [number, number] | (() => [number, number])) => {
      if (val === undefined) return reactiveGetter ? reactiveGetter() : evalPos();
      if (typeof val === "function") {
        reactiveGetter = val;
        moveEdgeTo(val());
      } else {
        reactiveGetter = null;
        moveEdgeTo(val);
      }
      return fn;
    }) as {
      (): [number, number];
      (value: [number, number]): typeof fn;
      (getter: () => [number, number]): typeof fn;
      readonly x: number;
      readonly y: number;
      readonly 0: number;
      readonly 1: number;
    };
    Object.defineProperties(fn, {
      x: { get: () => evalPos()[0], enumerable: true },
      y: { get: () => evalPos()[1], enumerable: true },
      0: { get: () => evalPos()[0], enumerable: true },
      1: { get: () => evalPos()[1], enumerable: true },
    });
    return fn;
  }

  private _anchors?: {
    Center: ReturnType<Shape["_anchor"]>;
    Top: ReturnType<Shape["_anchor"]>;
    Bottom: ReturnType<Shape["_anchor"]>;
    Left: ReturnType<Shape["_anchor"]>;
    Right: ReturnType<Shape["_anchor"]>;
    TopLeft: ReturnType<Shape["_anchor"]>;
    TopRight: ReturnType<Shape["_anchor"]>;
    BottomLeft: ReturnType<Shape["_anchor"]>;
    BottomRight: ReturnType<Shape["_anchor"]>;
  };

  private getAnchors() {
    if (!this._anchors) {
      this._anchors = {
        Center: this._anchor(0, 0),
        Top: this._anchor(0, 1),
        Bottom: this._anchor(0, -1),
        Left: this._anchor(-1, 0),
        Right: this._anchor(1, 0),
        TopLeft: this._anchor(-1, 1),
        TopRight: this._anchor(1, 1),
        BottomLeft: this._anchor(-1, -1),
        BottomRight: this._anchor(1, -1),
      };
    }
    return this._anchors;
  }

  get Center() { return this.getAnchors().Center; }
  get Top() { return this.getAnchors().Top; }
  get Bottom() { return this.getAnchors().Bottom; }
  get Left() { return this.getAnchors().Left; }
  get Right() { return this.getAnchors().Right; }
  get TopLeft() { return this.getAnchors().TopLeft; }
  get TopRight() { return this.getAnchors().TopRight; }
  get BottomLeft() { return this.getAnchors().BottomLeft; }
  get BottomRight() { return this.getAnchors().BottomRight; }

  /** Returns this shape's current solid fill color as a `Color` instance (or its first stop if gradient). */
  fillColor(): Color {
    const cur = this.fill();
    if (cur instanceof Gradient) {
      return Color.rgba(...cur.stops[0].color);
    }
    return Color.solid(cur);
  }

  /** Deterministic opacity flicker (great for neon signs, holograms, glitches). */
  *flicker(intensity = 0.55, frequency = 18, seed = 1337, duration = 1.2): ThreadGenerator {
    const baseOp = this.opacity();
    let elapsed = 0;
    while (elapsed < duration) {
      const pulse = Math.sin(elapsed * frequency * Math.PI * 2 + seed) * 0.5 + 0.5;
      const dip = pulse > 0.65 ? intensity : 0;
      this.opacity(clamp01(baseOp * (1 - dip)));
      elapsed += yield;
    }
    this.opacity(baseOp);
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
    yield* this.fill(to, duration, ease);
  }

  /** GPU noise-threshold dissolve reveal (`1 -> 0`) using `this.fx.dissolve`. */
  *dissolveIn(duration = 0.8, ease: EasingFn = Easing.easeOutCubic): ThreadGenerator {
    this.opacity(1);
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
    this.opacity(0);
    this.position.y(targetY - distance);
    let elapsed = 0;
    while (elapsed < duration) {
      const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
      this.position.y(lerp(targetY - distance, targetY, p));
      this.opacity(clamp01(p * 1.4));
      elapsed += yield;
    }
    this.position.y(targetY);
    this.opacity(1);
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

  /**
   * Releases GPU resources owned by this shape (`fillTexture`, `material`, `mask`),
   * clears reactive color getters, and recursively disposes children.
   * Safe to call multiple times.
   */
  override dispose(): void {
    if (this.fillTexture && typeof (this.fillTexture as { dispose?: () => void }).dispose === "function") {
      (this.fillTexture as { dispose: () => void }).dispose();
    }
    this.fillTexture = null;
    this.material?.dispose();
    this.material = null;
    if (this.mask && !(this.mask instanceof Shape) && typeof (this.mask as { dispose?: () => void }).dispose === "function") {
      (this.mask as { dispose: () => void }).dispose();
    }
    this.mask = null;
    this.reactiveFill = null;
    this.reactiveStroke = null;
    super.dispose();
  }

  /** Renders this shape using its computed world `model` matrix and `worldOpacity`. */
  abstract draw(
    ctx: GLContext,
    model: Matrix4,
    viewProj: Matrix4,
    worldOpacity?: number,
  ): void;
}
