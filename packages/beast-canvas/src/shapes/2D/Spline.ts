import { createNumberSignal, NumberSignal } from "../../animation/signal";
import { Color, SolidColorInput, Vec2 } from "../../core/Color";
import { toVec2, Vec2Like } from "../../core/vecLike";
import { Easing, EasingFn } from "../../animation/easing";
import { play } from "../../animation/flow";
import type { ThreadGenerator } from "../../animation/Thread";
import { GLContext } from "../../core/GLContext";
import { Matrix4 } from "../../core/math/Matrix";
import { Program } from "../../core/Program";
import { VertexArray } from "../../core/VertexArray";
import { Shape, ShapeOptions } from "../Shape";

const QUAD_VERT = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aUv;

uniform mat4 uMVP;
uniform vec2 uSize;
uniform vec2 uCenter;

out vec2 vUv;

void main() {
  vUv = aUv;
  vec2 pos = aPos * uSize + uCenter;
  gl_Position = uMVP * vec4(pos, 0.0, 1.0);
}
`;

const QUAD_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
uniform sampler2D uTex;
uniform float uOpacity;

out vec4 fragColor;

void main() {
  vec4 tex = texture(uTex, vUv);
  float alpha = tex.a * uOpacity;
  if (alpha <= 0.001) discard;
  fragColor = vec4(tex.rgb, alpha);
}
`;

interface QuadGPU {
  program: Program;
  vao: VertexArray;
}

const quadCache = new WeakMap<GLContext, QuadGPU>();

function getQuadGPU(ctx: GLContext): QuadGPU {
  let cached = quadCache.get(ctx);
  if (cached) return cached;
  const vbo = ctx.buffer(
    "vertex",
    new Float32Array([
      -0.5, -0.5, 0, 1,
      0.5, -0.5, 1, 1,
      0.5, 0.5, 1, 0,
      -0.5, 0.5, 0, 0,
    ]),
    "static",
  );
  const ibo = ctx.buffer("index", new Uint16Array([0, 1, 2, 0, 2, 3]), "static");
  const vao = ctx
    .vertexArray()
    .setAttribute(0, { buffer: vbo, size: 2, stride: 16, offset: 0 })
    .setAttribute(1, { buffer: vbo, size: 2, stride: 16, offset: 8 })
    .setIndexBuffer(ibo);
  cached = { program: ctx.program(QUAD_VERT, QUAD_FRAG), vao };
  quadCache.set(ctx, cached);
  return cached;
}

export interface SplineGradientOptions {
  /** Starting color at `t = 0`. */
  start: SolidColorInput;
  /** Ending color at `t = 1`. */
  end: SolidColorInput;
  /** Optional middle color at `t = 0.5`. */
  mid?: SolidColorInput;
  /** Fade opacity smoothly to 0 at both ends of the curve. @default false */
  fadeEnds?: boolean;
}

export interface SplineWaveConfig {
  /** Horizontal span of the wave in world units. */
  width: number;
  /** Peak vertical amplitude in world units. */
  amplitude: number;
  /** Number of full wave cycles across `width`. */
  frequency: number;
  /** Wave phase shift in radians. */
  phase: number;
  /** Number of control points along the wave. */
  segments: number;
}

export interface SplineWaveOptions extends Omit<SplineOptions, "points"> {
  /** Horizontal span of the wave in world units. @default 900 */
  width?: number;
  /** Peak vertical amplitude in world units. @default 48 */
  amplitude?: number;
  /** Number of full wave cycles across `width`. @default 2.5 */
  frequency?: number;
  /** Wave phase shift in radians (animate to flow smoothly). @default 0 */
  phase?: number;
  /** Number of control points along the wave. @default 32 */
  segments?: number;
}

export interface SplineOptions extends ShapeOptions {
  /** Control points in local coordinates, accepting `[x, y]`, `{ x, y }`, `Vector2`, or scalars. */
  points: Vec2Like[];
  /** Close the curve smoothly back to the first point. @default false */
  closed?: boolean;
  /** Catmull-Rom tension (`0` = tight linear, `0.5` = classic smooth, `1` = loose). @default 0.5 */
  tension?: number;
  /** Canvas raster resolution multiplier for crisp curves. @default 1.5 */
  resolution?: number;
  /** Extra blur radius in pixels (for soft bokeh, ribbons, or petals). @default 0 */
  blur?: number;
  /** Optional canvas padding in pixels around control points. @default 24 */
  padding?: number;
  /** Optional gradient stroke/fill with optional fading ends. */
  gradient?: SplineGradientOptions;
  /** Taper ribbon width down to zero at both ends (`strokeWidth` controls peak center width). @default false */
  taper?: boolean;
}

function catmullRomPoint(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number, tension: number): Vec2 {
  const s = tension;
  const t2 = t * t;
  const t3 = t2 * t;
  const m1x = s * (p2[0] - p0[0]);
  const m1y = s * (p2[1] - p0[1]);
  const m2x = s * (p3[0] - p1[0]);
  const m2y = s * (p3[1] - p1[1]);

  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + t;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;

  return [
    h00 * p1[0] + h10 * m1x + h01 * p2[0] + h11 * m2x,
    h00 * p1[1] + h10 * m1y + h01 * p2[1] + h11 * m2y,
  ];
}

/**
 * Smooth **Catmull-Rom Spline** shape supporting filled/stroked open or closed curves,
 * optional soft blur, and deterministic path sampling (`getPointAt`, `getTangentAt`, `getAngleAt`).
 */
export class Spline extends Shape {
  points: Vec2[];
  closed: boolean;
  readonly tension: NumberSignal<this>;
  resolution: number;
  readonly blur: NumberSignal<this>;
  padding: number;
  gradient: SplineGradientOptions | null;
  taper: boolean;

  private tex: WebGLTexture | null = null;
  private texOwner: GLContext | null = null;
  private canvas: HTMLCanvasElement | null;
  private c2d: CanvasRenderingContext2D | null;
  private dirty = true;
  private cachedW = 1;
  private cachedH = 1;
  private cachedCx = 0;
  private cachedCy = 0;
  private mvp = new Matrix4();
  private waveConfig: SplineWaveConfig | null = null;

  /**
   * Animatable wave phase signal in radians:
   * - `wave.phase()` reads the current phase
   * - `wave.phase(Math.PI)` sets it immediately
   * - `yield* wave.phase(Math.PI * 4, 2, Easing.linear)` animates it smoothly
   */
  readonly phase: NumberSignal<this>;
  /** Animatable wave peak amplitude signal (for `Spline.wave()`). */
  readonly amplitude: NumberSignal<this>;
  /** Animatable wave cycle frequency signal (for `Spline.wave()`). */
  readonly frequency: NumberSignal<this>;

  /**
   * Creates a new `Spline`.
   *
   * **Options**
   * - `points`: Control points in local coordinates, accepting `[x, y]`, `{ x, y }`, `Vector2`, or scalars.
   * - `closed?`: Close the curve smoothly back to the first point. Default: `false`
   * - `tension?`: Catmull-Rom tension (`0` = tight linear, `0.5` = classic smooth, `1` = loose). Default: `0.5`
   * - `resolution?`: Canvas raster resolution multiplier for crisp curves. Default: `1.5`
   * - `blur?`: Extra blur radius in pixels (for soft bokeh, ribbons, or petals). Default: `0`
   * - `padding?`: Optional canvas padding in pixels around control points. Default: `24`
   * - `gradient?`: Optional gradient stroke/fill with optional fading ends.
   * - `taper?`: Taper ribbon width down to zero at both ends (`strokeWidth` controls peak center width). Default: `false`
   *
   * **Inherited from `ShapeOptions`**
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
  constructor(options: SplineOptions) {
    super({
      name: options.name ?? "Spline",
      ...options,
      fill: options.fill ?? Color.rgba(0, 0, 0, 0),
    });
    this.points = options.points.map((p) => toVec2(p));
    this.closed = options.closed ?? false;
    this.tension = createNumberSignal<this>(options.tension ?? 0.5, this);
    this.resolution = Math.max(0.5, Math.min(3, options.resolution ?? 1.5));
    this.blur = createNumberSignal<this>(Math.max(0, options.blur ?? 0), this);
    this.padding = Math.max(8, options.padding ?? 24);
    this.gradient = options.gradient ?? null;
    this.taper = options.taper ?? false;
    this.canvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
    this.c2d = this.canvas ? this.canvas.getContext("2d") : null;

    this.phase = createNumberSignal<this>(0, this);
    this.amplitude = createNumberSignal<this>(0, this);
    this.frequency = createNumberSignal<this>(1, this);
  }

  /** Creates a smooth flowing sine wave `Spline` with optional gradient, fading ends, taper, and animatable `phase`/`amplitude`/`frequency` signals. */
  static wave(options: SplineWaveOptions = {}): Spline {
    const config: SplineWaveConfig = {
      width: options.width ?? 900,
      amplitude: options.amplitude ?? 48,
      frequency: options.frequency ?? 2.5,
      phase: options.phase ?? 0,
      segments: Math.max(4, Math.round(options.segments ?? 32)),
    };
    const pts = Spline.buildWavePoints(config);
    const spline = new Spline({
      ...options,
      points: pts,
      closed: false,
    });
    spline.waveConfig = config;
    spline.phase(config.phase);
    spline.amplitude(config.amplitude);
    spline.frequency(config.frequency);
    return spline;
  }

  /** Syncs any animated `phase`, `amplitude`, or `frequency` signal changes into `this.points`. */
  override syncReactiveProps(): void {
    super.syncReactiveProps();
    if (!this.waveConfig) return;
    const p = this.phase();
    const a = this.amplitude();
    const f = this.frequency();
    if (
      p !== this.waveConfig.phase ||
      a !== this.waveConfig.amplitude ||
      f !== this.waveConfig.frequency
    ) {
      this.waveConfig.phase = p;
      this.waveConfig.amplitude = a;
      this.waveConfig.frequency = f;
      Spline.buildWavePoints(this.waveConfig, this.points);
      this.dirty = true;
    }
  }

  private static buildWavePoints(config: SplineWaveConfig, out?: Vec2[]): Vec2[] {
    const { width, amplitude, frequency, phase, segments } = config;
    const count = segments + 1;
    const pts = out && out.length === count ? out : new Array<Vec2>(count);
    for (let i = 0; i < count; i++) {
      const t = i / segments;
      const x = (t - 0.5) * width;
      const y = Math.sin(t * frequency * Math.PI * 2 + phase) * amplitude;
      if (pts[i]) {
        pts[i][0] = x;
        pts[i][1] = y;
      } else {
        pts[i] = [x, y];
      }
    }
    return pts;
  }

  /** Returns the current wave configuration if created via `Spline.wave()`, or `null`. */
  getWaveConfig(): Readonly<SplineWaveConfig> | null {
    if (!this.waveConfig) return null;
    return {
      ...this.waveConfig,
      phase: this.phase(),
      amplitude: this.amplitude(),
      frequency: this.frequency(),
    };
  }

  /**
   * Updates the wave phase in radians and marks the spline dirty for re-rasterization.
   * You can also call the animatable signal directly: `wave.phase(target, duration, ease)`.
   */
  setPhase(phase: number): this {
    if (!this.waveConfig) return this;
    this.phase(phase);
    if (this.waveConfig.phase === phase) return this;
    this.waveConfig.phase = phase;
    Spline.buildWavePoints(this.waveConfig, this.points);
    this.dirty = true;
    return this;
  }

  /** Updates any subset of wave parameters (`width`, `amplitude`, `frequency`, `phase`, `segments`). */
  setWave(partial: Partial<SplineWaveConfig>): this {
    if (!this.waveConfig) return this;
    const next: SplineWaveConfig = {
      width: partial.width ?? this.waveConfig.width,
      amplitude: partial.amplitude ?? this.amplitude(),
      frequency: partial.frequency ?? this.frequency(),
      phase: partial.phase ?? this.phase(),
      segments: Math.max(4, Math.round(partial.segments ?? this.waveConfig.segments)),
    };
    this.waveConfig = next;
    this.phase(next.phase);
    this.amplitude(next.amplitude);
    this.frequency(next.frequency);
    this.points = Spline.buildWavePoints(next, this.points);
    this.dirty = true;
    return this;
  }

  /**
   * Deterministically scrolls the wave's `phase` at `speedRadPerSec` radians/second
   * for `duration` seconds. Works identically in live playback and frame-by-frame export.
   */
  *animatePhase(speedRadPerSec = Math.PI * 2, duration = 2): ThreadGenerator {
    const startPhase = this.phase();
    yield* play(duration, (elapsed) => {
      this.setPhase(startPhase + elapsed * speedRadPerSec);
    });
  }

  /** Tweens the wave's `phase` from its current value to `targetPhase` over `duration` seconds. */
  *phaseTo(
    targetPhase: number,
    duration: number,
    easing: EasingFn = Easing.easeInOutCubic,
  ): ThreadGenerator {
    yield* this.phase(targetPhase, duration, easing);
  }

  /** Marks the cached spline texture dirty so it re-rasterizes on next draw. */
  markDirty(): this {
    this.dirty = true;
    return this;
  }

  /** Updates control points and marks the spline dirty. */
  setPoints(points: Vec2[]): this {
    this.points = points.map((p) => [p[0], p[1]]);
    this.dirty = true;
    return this;
  }

  /** Evaluates a point along the spline at normalized progress `t ∈ [0, 1]`. */
  getPointAt(t: number): Vec2 {
    const pts = this.points;
    const n = pts.length;
    if (n === 0) return [0, 0];
    if (n === 1) return [pts[0][0], pts[0][1]];

    const clamped = this.closed ? ((t % 1) + 1) % 1 : Math.max(0, Math.min(1, t));
    const segCount = this.closed ? n : n - 1;
    const scaled = clamped * segCount;
    const seg = Math.min(segCount - 1, Math.floor(scaled));
    const localT = scaled - seg;

    const get = (i: number): Vec2 => {
      if (this.closed) return pts[(i + n) % n];
      return pts[Math.max(0, Math.min(n - 1, i))];
    };
    return catmullRomPoint(get(seg - 1), get(seg), get(seg + 1), get(seg + 2), localT, this.tension());
  }

  /** Returns the normalized direction tangent vector at `t ∈ [0, 1]`. */
  getTangentAt(t: number): Vec2 {
    const eps = 0.002;
    const a = this.getPointAt(t - eps);
    const b = this.getPointAt(t + eps);
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    return [dx / len, dy / len];
  }

  /** Returns the tangent orientation angle in degrees at `t ∈ [0, 1]`. */
  getAngleAt(t: number): number {
    const [tx, ty] = this.getTangentAt(t);
    return (Math.atan2(ty, tx) * 180) / Math.PI;
  }

  private rasterize(): void {
    const pts = this.points;
    if (!this.c2d || pts.length < 2) return;

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const samples = Math.max(32, pts.length * 16);
    const sampled: Vec2[] = [];
    for (let i = 0; i <= samples; i++) {
      const p = this.getPointAt(i / samples);
      sampled.push(p);
      if (p[0] < minX) minX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] > maxY) maxY = p[1];
    }

    // Stabilize bounding box for animated Spline.wave() so scrolling phase never jitters vertically
    if (this.waveConfig) {
      const hw = this.waveConfig.width * 0.5;
      const amp = Math.abs(this.waveConfig.amplitude);
      minX = Math.min(minX, -hw);
      maxX = Math.max(maxX, hw);
      minY = Math.min(minY, -amp);
      maxY = Math.max(maxY, amp);
    }

    const pad = this.padding + this.strokeWidth() + this.blur() * 2.5;
    const w = Math.max(8, Math.ceil(maxX - minX + pad * 2));
    const h = Math.max(8, Math.ceil(maxY - minY + pad * 2));
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;

    this.cachedW = w;
    this.cachedH = h;
    this.cachedCx = cx;
    this.cachedCy = cy;

    const pw = Math.max(4, Math.round(w * this.resolution));
    const ph = Math.max(4, Math.round(h * this.resolution));
    if (!this.canvas) return;
    this.canvas.width = pw;
    this.canvas.height = ph;

    const c2d = this.c2d;
    c2d.setTransform(this.resolution, 0, 0, this.resolution, 0, 0);
    c2d.clearRect(0, 0, w, h);
    c2d.lineJoin = "round";
    c2d.lineCap = "round";
    if (this.blur() > 0.1) {
      c2d.filter = `blur(${this.blur().toFixed(1)}px)`;
    } else {
      c2d.filter = "none";
    }

    const toCss = (rgba: [number, number, number, number], alphaMul = 1) =>
      `rgba(${Math.round(rgba[0] * 255)},${Math.round(rgba[1] * 255)},${Math.round(rgba[2] * 255)},${rgba[3] * alphaMul})`;

    const buildPaint = (): string | CanvasGradient | null => {
      if (this.gradient) {
        const p0 = sampled[0];
        const pN = sampled[sampled.length - 1];
        const grad = c2d.createLinearGradient(
          p0[0] - cx + w * 0.5,
          h * 0.5 - (p0[1] - cy),
          pN[0] - cx + w * 0.5,
          h * 0.5 - (pN[1] - cy),
        );
        const cStart = Color.toRGBA(this.gradient.start);
        const cEnd = Color.toRGBA(this.gradient.end);
        const fade = this.gradient.fadeEnds ? 0 : 1;
        grad.addColorStop(0, toCss(cStart, fade));
        if (this.gradient.fadeEnds) grad.addColorStop(0.14, toCss(cStart, 1));
        if (this.gradient.mid) {
          grad.addColorStop(0.5, toCss(Color.toRGBA(this.gradient.mid), 1));
        }
        if (this.gradient.fadeEnds) grad.addColorStop(0.86, toCss(cEnd, 1));
        grad.addColorStop(1, toCss(cEnd, fade));
        return grad;
      }
      return null;
    };

    const paint = buildPaint();

    // World +Y is up, Canvas2D +Y is down
    if (this.taper && !this.closed && sampled.length >= 3 && this.strokeWidth() > 0) {
      // Build variable-width tapered ribbon polygon (0 -> peak -> 0)
      const leftPts: Vec2[] = [];
      const rightPts: Vec2[] = [];
      for (let i = 0; i < sampled.length; i++) {
        const t = i / (sampled.length - 1);
        const widthHere = Math.sin(t * Math.PI) * this.strokeWidth() * 0.5;
        const prev = sampled[Math.max(0, i - 1)];
        const next = sampled[Math.min(sampled.length - 1, i + 1)];
        const dx = next[0] - prev[0];
        const dy = next[1] - prev[1];
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        leftPts.push([sampled[i][0] + nx * widthHere, sampled[i][1] + ny * widthHere]);
        rightPts.push([sampled[i][0] - nx * widthHere, sampled[i][1] - ny * widthHere]);
      }
      c2d.beginPath();
      for (let i = 0; i < leftPts.length; i++) {
        const sx = leftPts[i][0] - cx + w * 0.5;
        const sy = h * 0.5 - (leftPts[i][1] - cy);
        if (i === 0) c2d.moveTo(sx, sy);
        else c2d.lineTo(sx, sy);
      }
      for (let i = rightPts.length - 1; i >= 0; i--) {
        c2d.lineTo(rightPts[i][0] - cx + w * 0.5, h * 0.5 - (rightPts[i][1] - cy));
      }
      c2d.closePath();
      const fillFallback = this.stroke() ?? this.fill();
      c2d.fillStyle = paint ?? toCss(Color.toRGBA((fillFallback ?? "#ffffff") as SolidColorInput));
      c2d.fill();
    } else {
      c2d.beginPath();
      for (let i = 0; i < sampled.length; i++) {
        const sx = sampled[i][0] - cx + w * 0.5;
        const sy = h * 0.5 - (sampled[i][1] - cy);
        if (i === 0) c2d.moveTo(sx, sy);
        else c2d.lineTo(sx, sy);
      }
      if (this.closed) c2d.closePath();

      if (this.fill()) {
        const rgba = Color.toRGBA(this.fill() as SolidColorInput);
        if (rgba[3] > 0.001) {
          c2d.fillStyle = paint ?? toCss(rgba);
          c2d.fill();
        }
      }
      if (this.stroke() && this.strokeWidth() > 0) {
        const rgba = Color.toRGBA(this.stroke() as SolidColorInput);
        if (rgba[3] > 0.001) {
          c2d.strokeStyle = paint ?? toCss(rgba);
          c2d.lineWidth = this.strokeWidth();
          c2d.stroke();
        }
      }
    }
    this.dirty = false;
  }

  protected override getHalfSize(): [number, number] {
    return [this.cachedW * 0.5, this.cachedH * 0.5];
  }

  override draw(
    ctx: GLContext,
    model: Matrix4,
    viewProj: Matrix4,
    worldOpacity = this.opacity(),
  ): void {
    const gl = ctx.gl;
    if (!this.canvas) return;
    this.syncReactiveProps();
    if (this.dirty || !this.tex || this.texOwner !== ctx) {
      this.rasterize();
      if (!this.tex || this.texOwner !== ctx) {
        this.tex = gl.createTexture();
        this.texOwner = ctx;
      }
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        this.canvas as HTMLCanvasElement,
      );
    }

    const { program, vao } = getQuadGPU(ctx);
    this.mvp.set(viewProj).multiply(model);

    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(
      gl.SRC_ALPHA,
      gl.ONE_MINUS_SRC_ALPHA,
      gl.ONE,
      gl.ONE_MINUS_SRC_ALPHA,
    );
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);

    program.use();
    program.setUniforms({
      uMVP: this.mvp,
      uSize: [this.cachedW, this.cachedH],
      uCenter: [this.cachedCx, this.cachedCy],
      uTex: 0,
      uOpacity: worldOpacity,
    });

    vao.bind();
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
  }
}
