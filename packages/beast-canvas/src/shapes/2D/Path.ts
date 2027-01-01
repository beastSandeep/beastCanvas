import { clamp01, Easing, EasingFn } from "../../animation/easing";
import { createNumberSignal, NumberSignal, SignalProp } from "../../animation/signal";
import { ThreadGenerator } from "../../animation/Thread";
import { Color, FillInput, Gradient, LinearGradient, RadialGradient, SolidColorInput } from "../../core/Color";
import { GLContext } from "../../core/GLContext";
import { Matrix4 } from "../../core/math/Matrix";
import { Vector2 } from "../../core/math/Vector";
import { Program } from "../../core/Program";
import { toVec2, Vec2Like } from "../../core/vecLike";
import { VertexArray } from "../../core/VertexArray";
import { Shape, ShapeOptions } from "../Shape";

// ============================================================================
// Self-contained shaders for Path (no shared shader files)
// ============================================================================

const PATH_VERT = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aUv;

uniform mat4 uMVP;
uniform vec2 uSize;
uniform vec2 uCenter;

out vec2 vUv;

void main() {
  vUv = aUv;
  gl_Position = uMVP * vec4(aPos * uSize + uCenter, 0.0, 1.0);
}
`;

const PATH_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
uniform sampler2D uTex;
uniform float uOpacity;
uniform int uPremultiply;

out vec4 fragColor;

void main() {
  vec4 tex = texture(uTex, vUv);
  float a = tex.a;
  if (a <= 0.015) discard;
  vec3 rgb = clamp(tex.rgb / a, 0.0, 1.0);
  float alpha = a * uOpacity;
  if (alpha <= 0.005) discard;
  fragColor = vec4(uPremultiply == 1 ? rgb * alpha : rgb, alpha);
}
`;

interface PathGPU {
  program: Program;
  vao: VertexArray;
}

const pathCache = new WeakMap<GLContext, PathGPU>();

function getPathGPU(ctx: GLContext): PathGPU {
  let cached = pathCache.get(ctx);
  if (cached) return cached;
  const vbo = ctx.buffer("vertex", new Float32Array([-0.5, -0.5, 0, 1, 0.5, -0.5, 1, 1, 0.5, 0.5, 1, 0, -0.5, 0.5, 0, 0]), "static");
  const ibo = ctx.buffer("index", new Uint16Array([0, 1, 2, 0, 2, 3]), "static");
  const vao = ctx
    .vertexArray()
    .setAttribute(0, { buffer: vbo, size: 2, stride: 16, offset: 0 })
    .setAttribute(1, { buffer: vbo, size: 2, stride: 16, offset: 8 })
    .setIndexBuffer(ibo);
  vao.unbind();
  cached = { program: ctx.program(PATH_VERT, PATH_FRAG), vao };
  pathCache.set(ctx, cached);
  return cached;
}

// ============================================================================
// Public types — Code-first Pen Tool anchors & Path options
// ============================================================================

export type PathHandleMode = "corner" | "smooth" | "symmetric" | "aligned";

export interface PathAnchor {
  /** Anchor position (supports `[x, y]`, `Vector2`, or `{ x, y }`). */
  at: Vec2Like;
  /** Incoming Bezier handle offset from `at` (or absolute coords if `absoluteHandles: true`). */
  in?: Vec2Like;
  /** Outgoing Bezier handle offset from `at` (or absolute coords if `absoluteHandles: true`). */
  out?: Vec2Like;
  /** Per-vertex corner rounding radius in px (overrides `PathOptions.radius`). */
  radius?: number;
  /** Auto-compute smooth Catmull-Rom-style cubic handles from neighboring points. */
  smooth?: boolean;
  /** Curve tightness for `smooth: true` (`0` = sharp, `0.35..0.5` = natural). @default 0.35 */
  tension?: number;
  /** Optional handle mirroring mode. */
  mode?: PathHandleMode;
}

export type PathPointInput = Vec2Like | PathAnchor;

export interface PathPointSample {
  /** Position as a `Vector2` instance (supports `.multiply()`, `.add()`, `.subtract()`, etc.). */
  position: Vector2;
  /** Normalized tangent vector with angle helpers (`degrees` clockwise to match Beast Canvas). */
  tangent: {
    x: number;
    y: number;
    radians: number;
    degrees: number;
  };
  /** Normalized perpendicular normal as a `Vector2`. */
  normal: Vector2;
}

export interface PathCompileOptions {
  closed?: boolean;
  radius?: number;
  smooth?: boolean;
  tension?: number;
  absoluteHandles?: boolean;
}

export interface PathOptions extends ShapeOptions {
  /** Raw SVG path data string (Motion Canvas style). */
  data?: string;
  /** Alias for `data` (SVG `d` attribute). */
  d?: string;
  /** Mixed plain points, rounded-corner points, and Pen Tool Bezier anchors. */
  points?: PathPointInput[];
  /** Close loop back to first point (`Z`). @default false */
  closed?: boolean;
  /** Default corner rounding radius in px for sharp vertices. @default 0 */
  radius?: number;
  /** Auto-smooth all vertices via Catmull-Rom tangents. @default false */
  smooth?: boolean;
  /** Global smoothing tension (`0..1`). @default 0.35 */
  tension?: number;
  /** Treat `in` / `out` handles as absolute coordinates instead of offsets from `at`. @default false */
  absoluteHandles?: boolean;
  /** Optional explicit viewBox `[minX, minY, width, height]` (auto-computed when omitted). */
  viewBox?: [number, number, number, number];
  /** Center the path geometry around `[0, 0]`. @default false */
  autoCenter?: boolean;
  /** Trim start `[0..1]`. @default 0 */
  start?: SignalProp<number>;
  /** Trim end `[0..1]`. @default 1 */
  end?: SignalProp<number>;
  /** Cyclic trim offset. @default 0 */
  offset?: SignalProp<number>;
  /** Fill opacity `[0..1]` independent from stroke trim. @default 1 */
  fillOpacity?: SignalProp<number>;
  /** Stroke line cap. @default "round" */
  lineCap?: CanvasLineCap;
  /** Stroke line join. @default "round" */
  lineJoin?: CanvasLineJoin;
  /** Optional dashed stroke pattern. */
  lineDash?: number[];
  /** SVG/Canvas fill rule. @default "nonzero" */
  fillRule?: CanvasFillRule;
  /** High-DPI rasterization scale. @default 3 */
  resolution?: number;
}

// ============================================================================
// Pure, DOM-free geometry compiler & SVG command sampler
// ============================================================================

type Pt = [number, number];

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

function isPathAnchor(p: PathPointInput): p is PathAnchor {
  return typeof p === "object" && p !== null && !Array.isArray(p) && "at" in p;
}

interface ResolvedNode {
  x: number;
  y: number;
  inX: number;
  inY: number;
  outX: number;
  outY: number;
  radius: number;
  hasIn: boolean;
  hasOut: boolean;
  smooth: boolean;
  tension: number;
}

/**
 * Pure, DOM-free compiler that converts mixed points, rounded-corner vertices,
 * and Pen Tool Bezier anchors into a clean SVG path `d` string.
 */
export function compilePathAnchors(points: readonly PathPointInput[], options: PathCompileOptions = {}): string {
  if (points.length === 0) return "";
  const closed = Boolean(options.closed) && points.length >= 2;
  const defaultRadius = Math.max(0, options.radius ?? 0);
  const defaultSmooth = Boolean(options.smooth);
  const defaultTension = options.tension ?? 0.35;
  const absHandles = Boolean(options.absoluteHandles);

  const nodes: ResolvedNode[] = points.map((raw) => {
    if (isPathAnchor(raw)) {
      const [x, y] = toVec2(raw.at);
      let hasIn = raw.in !== undefined;
      let hasOut = raw.out !== undefined;
      let inX = x;
      let inY = y;
      let outX = x;
      let outY = y;
      if (raw.in !== undefined) {
        const [ix, iy] = toVec2(raw.in);
        inX = absHandles ? ix : x + ix;
        inY = absHandles ? iy : y + iy;
      }
      if (raw.out !== undefined) {
        const [ox, oy] = toVec2(raw.out);
        outX = absHandles ? ox : x + ox;
        outY = absHandles ? oy : y + oy;
      }
      if (raw.mode === "symmetric") {
        if (hasOut && !hasIn) {
          inX = x - (outX - x);
          inY = y - (outY - y);
          hasIn = true;
        } else if (hasIn && !hasOut) {
          outX = x - (inX - x);
          outY = y - (inY - y);
          hasOut = true;
        }
      }
      return {
        x,
        y,
        inX,
        inY,
        outX,
        outY,
        radius: Math.max(0, raw.radius ?? defaultRadius),
        hasIn,
        hasOut,
        smooth: raw.smooth ?? defaultSmooth,
        tension: raw.tension ?? defaultTension,
      };
    }
    const [x, y] = toVec2(raw);
    return {
      x,
      y,
      inX: x,
      inY: y,
      outX: x,
      outY: y,
      radius: defaultRadius,
      hasIn: false,
      hasOut: false,
      smooth: defaultSmooth,
      tension: defaultTension,
    };
  });

  const n = nodes.length;
  // Auto-compute smooth Catmull-Rom-style cubic handles for vertices requesting `smooth: true`
  for (let i = 0; i < n; i++) {
    const curr = nodes[i];
    if (!curr.smooth || (curr.hasIn && curr.hasOut)) continue;
    const hasPrev = closed || i > 0;
    const hasNext = closed || i < n - 1;
    const prev = hasPrev ? nodes[(i - 1 + n) % n] : curr;
    const next = hasNext ? nodes[(i + 1) % n] : curr;
    const dx = (next.x - prev.x) * curr.tension * 0.5;
    const dy = (next.y - prev.y) * curr.tension * 0.5;
    if (!curr.hasIn && hasPrev) {
      curr.inX = curr.x - dx;
      curr.inY = curr.y - dy;
      curr.hasIn = Math.hypot(dx, dy) > 0.05;
    }
    if (!curr.hasOut && hasNext) {
      curr.outX = curr.x + dx;
      curr.outY = curr.y + dy;
      curr.hasOut = Math.hypot(dx, dy) > 0.05;
    }
  }

  // Compute rounded corner fillets for sharp vertices with `radius > 0`
  const fillets: Array<{ start: Pt; end: Pt; corner: Pt } | null> = nodes.map((curr, i) => {
    const canRound = curr.radius > 0 && !curr.hasIn && !curr.hasOut && (closed ? n >= 3 : i > 0 && i < n - 1);
    if (!canRound) return null;
    const prev = nodes[(i - 1 + n) % n];
    const next = nodes[(i + 1) % n];
    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);
    if (l1 < 1e-4 || l2 < 1e-4) return null;
    const r = Math.min(curr.radius, l1 * 0.48, l2 * 0.48);
    return {
      start: [curr.x + (v1x / l1) * r, curr.y + (v1y / l1) * r],
      end: [curr.x + (v2x / l2) * r, curr.y + (v2y / l2) * r],
      corner: [curr.x, curr.y],
    };
  });

  const parts: string[] = [];
  const f0 = fillets[0];
  if (f0) {
    parts.push(`M ${r2(f0.end[0])} ${r2(f0.end[1])}`);
  } else {
    parts.push(`M ${r2(nodes[0].x)} ${r2(nodes[0].y)}`);
  }

  const segCount = closed ? n : n - 1;
  for (let i = 0; i < segCount; i++) {
    const a = nodes[i];
    const bIdx = (i + 1) % n;
    const b = nodes[bIdx];
    const fb = fillets[bIdx];
    const targetX = fb ? fb.start[0] : b.x;
    const targetY = fb ? fb.start[1] : b.y;

    if (!a.hasOut && !b.hasIn) {
      parts.push(`L ${r2(targetX)} ${r2(targetY)}`);
    } else {
      const c1x = a.hasOut ? a.outX : a.x;
      const c1y = a.hasOut ? a.outY : a.y;
      const c2x = b.hasIn ? b.inX : b.x;
      const c2y = b.hasIn ? b.inY : b.y;
      parts.push(`C ${r2(c1x)} ${r2(c1y)}, ${r2(c2x)} ${r2(c2y)}, ${r2(targetX)} ${r2(targetY)}`);
    }

    if (fb) {
      parts.push(`Q ${r2(fb.corner[0])} ${r2(fb.corner[1])}, ${r2(fb.end[0])} ${r2(fb.end[1])}`);
    }
  }

  if (closed && n > 2) parts.push("Z");
  return parts.join(" ");
}

// Lightweight DOM-free SVG path tokenizer & polyline flattener (used in Node & fast fallback)
const CMD_RE = /([a-zA-Z])|([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/g;

function sampleCubic(p0: Pt, p1: Pt, p2: Pt, p3: Pt, steps = 16): Pt[] {
  const pts: Pt[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    pts.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return pts;
}

function sampleQuad(p0: Pt, p1: Pt, p2: Pt, steps = 12): Pt[] {
  const pts: Pt[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    pts.push([u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]]);
  }
  return pts;
}

function flattenSvgPath(d: string): Pt[] {
  const tokens = d.match(CMD_RE) ?? [];
  const out: Pt[] = [];
  let i = 0;
  let cmd = "";
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let lastCtrl: Pt | null = null;

  const isCmd = (tok: string) => /^[a-zA-Z]$/.test(tok);
  const num = () => Number(tokens[i++] ?? 0);

  while (i < tokens.length) {
    if (isCmd(tokens[i])) cmd = tokens[i++];
    const rel = cmd === cmd.toLowerCase();
    const upper = cmd.toUpperCase();

    if (upper === "M") {
      const x = num() + (rel ? cx : 0);
      const y = num() + (rel ? cy : 0);
      cx = x;
      cy = y;
      sx = x;
      sy = y;
      out.push([cx, cy]);
      lastCtrl = null;
      cmd = rel ? "l" : "L";
    } else if (upper === "L") {
      cx = num() + (rel ? cx : 0);
      cy = num() + (rel ? cy : 0);
      out.push([cx, cy]);
      lastCtrl = null;
    } else if (upper === "H") {
      cx = num() + (rel ? cx : 0);
      out.push([cx, cy]);
      lastCtrl = null;
    } else if (upper === "V") {
      cy = num() + (rel ? cy : 0);
      out.push([cx, cy]);
      lastCtrl = null;
    } else if (upper === "C") {
      const x1 = num() + (rel ? cx : 0);
      const y1 = num() + (rel ? cy : 0);
      const x2 = num() + (rel ? cx : 0);
      const y2 = num() + (rel ? cy : 0);
      const x = num() + (rel ? cx : 0);
      const y = num() + (rel ? cy : 0);
      out.push(...sampleCubic([cx, cy], [x1, y1], [x2, y2], [x, y]));
      lastCtrl = [x2, y2];
      cx = x;
      cy = y;
    } else if (upper === "S") {
      const rx = lastCtrl ? 2 * cx - lastCtrl[0] : cx;
      const ry = lastCtrl ? 2 * cy - lastCtrl[1] : cy;
      const x2 = num() + (rel ? cx : 0);
      const y2 = num() + (rel ? cy : 0);
      const x = num() + (rel ? cx : 0);
      const y = num() + (rel ? cy : 0);
      out.push(...sampleCubic([cx, cy], [rx, ry], [x2, y2], [x, y]));
      lastCtrl = [x2, y2];
      cx = x;
      cy = y;
    } else if (upper === "Q") {
      const x1 = num() + (rel ? cx : 0);
      const y1 = num() + (rel ? cy : 0);
      const x = num() + (rel ? cx : 0);
      const y = num() + (rel ? cy : 0);
      out.push(...sampleQuad([cx, cy], [x1, y1], [x, y]));
      lastCtrl = [x1, y1];
      cx = x;
      cy = y;
    } else if (upper === "T") {
      const rx: number = lastCtrl ? 2 * cx - lastCtrl[0] : cx;
      const ry: number = lastCtrl ? 2 * cy - lastCtrl[1] : cy;
      const x = num() + (rel ? cx : 0);
      const y = num() + (rel ? cy : 0);
      out.push(...sampleQuad([cx, cy], [rx, ry], [x, y]));
      lastCtrl = [rx, ry];
      cx = x;
      cy = y;
    } else if (upper === "A") {
      // Advance rx, ry, rot, largeArc, sweep; linearly approximate endpoint for DOM-free fallback
      num();
      num();
      num();
      num();
      num();
      const x = num() + (rel ? cx : 0);
      const y = num() + (rel ? cy : 0);
      out.push([x, y]);
      cx = x;
      cy = y;
      lastCtrl = null;
    } else if (upper === "Z") {
      out.push([sx, sy]);
      cx = sx;
      cy = sy;
      lastCtrl = null;
    } else {
      i++;
    }
  }
  return out;
}

function toCanvasFillStyle(c2d: CanvasRenderingContext2D, fill: FillInput, vb: [number, number, number, number]): string | CanvasGradient {
  const [vbX, vbY, vbW, vbH] = vb;
  const cx = vbX + vbW * 0.5;
  const cy = vbY + vbH * 0.5;
  if (fill instanceof LinearGradient) {
    const x0 = cx + fill.from[0] * vbW;
    const y0 = cy + fill.from[1] * vbH;
    const x1 = cx + fill.to[0] * vbW;
    const y1 = cy + fill.to[1] * vbH;
    const grad = c2d.createLinearGradient(x0, y0, x1, y1);
    for (const stop of fill.stops) {
      const [r, g, b, a] = Color.toRGBA(stop.color);
      grad.addColorStop(clamp01(stop.offset), `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a})`);
    }
    return grad;
  }
  if (fill instanceof RadialGradient) {
    const x0 = cx + fill.center[0] * vbW;
    const y0 = cy + fill.center[1] * vbH;
    const rad = Math.max(1, fill.radius * Math.max(vbW, vbH));
    const grad = c2d.createRadialGradient(x0, y0, 0, x0, y0, rad);
    for (const stop of fill.stops) {
      const [r, g, b, a] = Color.toRGBA(stop.color);
      grad.addColorStop(clamp01(stop.offset), `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a})`);
    }
    return grad;
  }
  if (typeof fill === "string") return fill;
  const [r, g, b, a] = Color.toRGBA(fill as SolidColorInput);
  return `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a})`;
}

// ============================================================================
// Path Shape Class — Code-first Pen Tool, SVG strings, trim & sampling
// ============================================================================

export class Path extends Shape {
  /** Callable trim start signal `[0..1]`. */
  readonly start: NumberSignal<this>;
  /** Callable trim end signal `[0..1]`. */
  readonly end: NumberSignal<this>;
  /** Callable cyclic trim offset signal. */
  readonly offset: NumberSignal<this>;
  /** Callable fill opacity signal `[0..1]` independent from stroke trim. */
  readonly fillOpacity: NumberSignal<this>;

  lineCap: CanvasLineCap;
  lineJoin: CanvasLineJoin;
  lineDash: number[];
  fillRule: CanvasFillRule;
  resolution: number;
  autoCenter: boolean;

  private _d = "";
  private _explicitViewBox: [number, number, number, number] | null;
  private _computedViewBox: [number, number, number, number] = [-100, -100, 200, 200];
  private _poly: Pt[] = [];
  private _cumLen: number[] = [];
  private _totalLen = 0;
  private _svgPathEl: SVGPathElement | null = null;
  private _canvas2d: HTMLCanvasElement | null = null;
  private _tex: WebGLTexture | null = null;
  private _texOwner: GLContext | null = null;
  private _lastKey = "";
  private _mvp = new Matrix4();
  private _cursor: Pt = [0, 0];

  /**
   * Creates a new `Path`.
   *
   * **Options**
   * - `data?`: Raw SVG path data string (Motion Canvas style).
   * - `d?`: Alias for `data` (SVG `d` attribute).
   * - `points?`: Mixed plain points, rounded-corner points, and Pen Tool Bezier anchors.
   * - `closed?`: Close loop back to first point (`Z`). Default: `false`
   * - `radius?`: Default corner rounding radius in px for sharp vertices. Default: `0`
   * - `smooth?`: Auto-smooth all vertices via Catmull-Rom tangents. Default: `false`
   * - `tension?`: Global smoothing tension (`0..1`). Default: `0.35`
   * - `absoluteHandles?`: Treat `in` / `out` handles as absolute coordinates instead of offsets from `at`. Default: `false`
   * - `viewBox?`: Optional explicit viewBox `[minX, minY, width, height]` (auto-computed when omitted).
   * - `autoCenter?`: Center the path geometry around `[0, 0]`. Default: `false`
   * - `start?`: Trim start `[0..1]`. Default: `0`
   * - `end?`: Trim end `[0..1]`. Default: `1`
   * - `offset?`: Cyclic trim offset. Default: `0`
   * - `fillOpacity?`: Fill opacity `[0..1]` independent from stroke trim. Default: `1`
   * - `lineCap?`: Stroke line cap. Default: `"round"`
   * - `lineJoin?`: Stroke line join. Default: `"round"`
   * - `lineDash?`: Optional dashed stroke pattern.
   * - `fillRule?`: SVG/Canvas fill rule. Default: `"nonzero"`
   * - `resolution?`: High-DPI rasterization scale. Default: `3`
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
  constructor(options: PathOptions = {}) {
    super({
      ...options,
      fill: options.fill ?? "transparent",
      stroke: options.stroke ?? "#f8fafc",
      strokeWidth: options.strokeWidth ?? 3,
    });
    const resolveInit = (p: SignalProp<number> | undefined, fallback: number): number => (typeof p === "function" ? p() : (p ?? fallback));
    this.start = createNumberSignal(resolveInit(options.start, 0), this);
    this.end = createNumberSignal(resolveInit(options.end, 1), this);
    this.offset = createNumberSignal(resolveInit(options.offset, 0), this);
    this.fillOpacity = createNumberSignal(resolveInit(options.fillOpacity, 1), this);

    this.lineCap = options.lineCap ?? "round";
    this.lineJoin = options.lineJoin ?? "round";
    this.lineDash = options.lineDash ? [...options.lineDash] : [];
    this.fillRule = options.fillRule ?? "nonzero";
    this.resolution = options.resolution ?? 3;
    this.autoCenter = options.autoCenter ?? false;
    this._explicitViewBox = options.viewBox ?? null;

    const rawD = options.data ?? options.d;
    if (rawD) {
      this._d = rawD;
    } else if (options.points && options.points.length > 0) {
      this._d = compilePathAnchors(options.points, {
        closed: options.closed,
        radius: options.radius,
        smooth: options.smooth,
        tension: options.tension,
        absoluteHandles: options.absoluteHandles,
      });
    }
    this.rebuildMetrics();
  }

  /** SVG path `d` / `data` string. */
  get data(): string {
    return this._d;
  }
  set data(value: string) {
    if (value !== this._d) {
      this._d = value;
      this.rebuildMetrics();
    }
  }

  /** Alias for `data`. */
  get d(): string {
    return this._d;
  }
  set d(value: string) {
    this.data = value;
  }

  /** Replaces path geometry from mixed points, rounded corners, and Pen Tool anchors. */
  setPoints(points: readonly PathPointInput[], options: PathCompileOptions = {}): this {
    this._d = compilePathAnchors(points, options);
    this.rebuildMetrics();
    return this;
  }

  /** Returns the compiled SVG path `d` string. */
  toSVG(): string {
    return this._d;
  }

  // --- Fluent Pen Tool builder methods ---

  clear(): this {
    this._d = "";
    this._cursor = [0, 0];
    this.rebuildMetrics();
    return this;
  }

  /** Moves the Pen Tool cursor to `(x, y)` (SVG `M` command). Named `startAt` to avoid colliding with `Node.moveTo()`. */
  startAt(x: number, y: number): this {
    this._d = `${this._d ? `${this._d} ` : ""}M ${r2(x)} ${r2(y)}`;
    this._cursor = [x, y];
    this.rebuildMetrics();
    return this;
  }

  /** Alias for `startAt(x, y)`. */
  M(x: number, y: number): this {
    return this.startAt(x, y);
  }

  lineTo(x: number, y: number): this {
    this._d = `${this._d ? `${this._d} ` : "M 0 0 "}L ${r2(x)} ${r2(y)}`;
    this._cursor = [x, y];
    this.rebuildMetrics();
    return this;
  }

  quadTo(cx: number, cy: number, x: number, y: number): this {
    this._d = `${this._d ? `${this._d} ` : "M 0 0 "}Q ${r2(cx)} ${r2(cy)}, ${r2(x)} ${r2(y)}`;
    this._cursor = [x, y];
    this.rebuildMetrics();
    return this;
  }

  cubicTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): this {
    this._d = `${this._d ? `${this._d} ` : "M 0 0 "}C ${r2(c1x)} ${r2(c1y)}, ${r2(c2x)} ${r2(c2y)}, ${r2(x)} ${r2(y)}`;
    this._cursor = [x, y];
    this.rebuildMetrics();
    return this;
  }

  arcTo(rx: number, ry: number, rotationDeg: number, largeArc: boolean | 0 | 1, sweep: boolean | 0 | 1, x: number, y: number): this {
    const la = largeArc ? 1 : 0;
    const sw = sweep ? 1 : 0;
    this._d = `${this._d ? `${this._d} ` : "M 0 0 "}A ${r2(rx)} ${r2(ry)} ${r2(rotationDeg)} ${la} ${sw} ${r2(x)} ${r2(y)}`;
    this._cursor = [x, y];
    this.rebuildMetrics();
    return this;
  }

  /** Smooth curve to `(x, y)` using a midpoint-weighted cubic Bezier from the current cursor. */
  curveTo(x: number, y: number, tension = 0.4): this {
    const [px, py] = this._cursor;
    const dx = x - px;
    const dy = y - py;
    const c1x = px + dx * tension;
    const c1y = py;
    const c2x = x - dx * tension;
    const c2y = y - dy * 0.25;
    return this.cubicTo(c1x, c1y, c2x, c2y, x, y);
  }

  rect(x: number, y: number, width: number, height: number): this {
    return this.startAt(x, y)
      .lineTo(x + width, y)
      .lineTo(x + width, y + height)
      .lineTo(x, y + height)
      .close();
  }

  circle(cx: number, cy: number, radius: number): this {
    const r = Math.max(0, radius);
    return this.startAt(cx - r, cy)
      .arcTo(r, r, 0, 1, 0, cx + r, cy)
      .arcTo(r, r, 0, 1, 0, cx - r, cy)
      .close();
  }

  close(): this {
    if (this._d) {
      this._d = `${this._d} Z`;
      this.rebuildMetrics();
    }
    return this;
  }

  // --- Geometry metrics & sampling ---

  private rebuildMetrics(): void {
    this._lastKey = "";
    this._poly = this._d ? flattenSvgPath(this._d) : [];
    this._cumLen = [0];
    let total = 0;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (let i = 0; i < this._poly.length; i++) {
      const [x, y] = this._poly[i];
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (i > 0) {
        total += Math.hypot(x - this._poly[i - 1][0], y - this._poly[i - 1][1]);
        this._cumLen.push(total);
      }
    }
    this._totalLen = total;

    if (this._poly.length > 0 && Number.isFinite(minX)) {
      this._computedViewBox = [minX, minY, Math.max(1, maxX - minX), Math.max(1, maxY - minY)];
    } else {
      this._computedViewBox = [-100, -100, 200, 200];
    }

    if (typeof document !== "undefined" && this._d) {
      try {
        if (!this._svgPathEl) {
          this._svgPathEl = document.createElementNS("http://www.w3.org/2000/svg", "path");
        }
        this._svgPathEl.setAttribute("d", this._d);
        const len = this._svgPathEl.getTotalLength();
        if (Number.isFinite(len) && len > 0) this._totalLen = len;
      } catch {
        // Keep polyline fallback length
      }
    }
  }

  /** Total arc length of the path. */
  length(): number {
    return this._totalLen;
  }

  private sampleRawPoint(t: number): Pt {
    const u = clamp01(t);
    if (this._svgPathEl && this._totalLen > 0) {
      try {
        const pt = this._svgPathEl.getPointAtLength(u * this._totalLen);
        return [pt.x, pt.y];
      } catch {
        // Fallback to polyline
      }
    }
    if (this._poly.length === 0) return [0, 0];
    if (this._poly.length === 1 || this._totalLen <= 1e-6) return [this._poly[0][0], this._poly[0][1]];

    const target = u * this._totalLen;
    for (let i = 1; i < this._cumLen.length; i++) {
      if (target <= this._cumLen[i]) {
        const span = Math.max(1e-6, this._cumLen[i] - this._cumLen[i - 1]);
        const frac = (target - this._cumLen[i - 1]) / span;
        const a = this._poly[i - 1];
        const b = this._poly[i];
        return [a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac];
      }
    }
    const last = this._poly[this._poly.length - 1];
    return [last[0], last[1]];
  }

  /** Samples `[x, y]` position at normalized progress `t ∈ [0..1]`. */
  getPointAt(t: number): Pt {
    const pt = this.sampleRawPoint(t);
    if (!this.autoCenter) return pt;
    const [vbX, vbY, vbW, vbH] = this._explicitViewBox ?? this._computedViewBox;
    return [pt[0] - (vbX + vbW * 0.5), pt[1] - (vbY + vbH * 0.5)];
  }

  /** Normalized unit tangent `[tx, ty]` at `t ∈ [0..1]`. */
  getTangentAt(t: number): Pt {
    const eps = 0.002;
    const t0 = Math.max(0, t - eps);
    const t1 = Math.min(1, t + eps);
    const a = this.sampleRawPoint(t0);
    const b = this.sampleRawPoint(t1);
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return [1, 0];
    return [dx / len, dy / len];
  }

  /** Normalized perpendicular normal `[nx, ny]` at `t ∈ [0..1]`. */
  getNormalAt(t: number): Pt {
    const [tx, ty] = this.getTangentAt(t);
    return [-ty, tx];
  }

  /**
   * Motion Canvas-compatible path sampler returning `{ position, tangent, normal }`.
   * Note: `tangent.degrees` uses clockwise positive rotation matching Beast Canvas `rotation.z`.
   */
  getPointAtPercentage(t: number): PathPointSample {
    const [px, py] = this.getPointAt(t);
    const [tx, ty] = this.getTangentAt(t);
    const radians = Math.atan2(ty, tx);
    return {
      position: new Vector2(px, py),
      tangent: {
        x: tx,
        y: ty,
        radians,
        // Invert Y sign for clockwise positive screen rotation (matches followPath & Node.lookAt)
        degrees: (-radians * 180) / Math.PI,
      },
      normal: new Vector2(-ty, tx),
    };
  }

  /** Evenly samples the path into `count` `[x, y]` points (ready for `Morph.to()` / `pathOps`). */
  toPoints(count = 64): Pt[] {
    const n = Math.max(2, Math.round(count));
    const pts: Pt[] = [];
    for (let i = 0; i < n; i++) {
      pts.push(this.getPointAt(i / (n - 1)));
    }
    return pts;
  }

  /** Creates a `Path` from mixed points, rounded corners, and Pen Tool anchors. */
  static fromPoints(points: readonly PathPointInput[], options: PathOptions = {}): Path {
    return new Path({ ...options, points: [...points] });
  }

  // --- Built-in animation generators ---

  /** Draws only the stroke outline from `0 → 1`. */
  *drawStroke(duration = 1.0, ease: EasingFn = Easing.easeInOutCubic): ThreadGenerator {
    this.opacity(1);
    this.fillOpacity(0);
    this.start(0);
    this.end(0);
    yield* this.end(1, duration, ease);
  }

  /** Manim-style reveal: stroke draws (`0 → 70%`), then fill fades in (`60 → 100%`). */
  *write(duration = 1.2, ease: EasingFn = Easing.easeInOutCubic): ThreadGenerator {
    this.opacity(1);
    this.fillOpacity(0);
    this.start(0);
    this.end(0);
    let elapsed = 0;
    while (elapsed < duration) {
      const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
      this.end(clamp01(p / 0.7));
      this.fillOpacity(clamp01((p - 0.6) / 0.4));
      elapsed += yield;
    }
    this.end(1);
    this.fillOpacity(1);
  }

  /** Sends a glowing segment of length `windowSize` (`0..1`) traveling along the path. */
  *trace(windowSize = 0.25, duration = 1.6, ease: EasingFn = Easing.linear): ThreadGenerator {
    this.opacity(1);
    this.start(0);
    this.end(clamp01(windowSize));
    yield* this.offset(1, duration, ease);
    this.offset(0);
    this.start(0);
    this.end(1);
  }

  // --- WebGL2 rendering ---

  protected override getHalfSize(): [number, number] {
    const [, , vbW, vbH] = this._explicitViewBox ?? this._computedViewBox;
    return [vbW * 0.5, vbH * 0.5];
  }

  private ensureTexture(ctx: GLContext, worldScale = 1): [number, number, number, number] | null {
    if (typeof document === "undefined" || !this._d) return null;
    const vb = this._explicitViewBox ?? this._computedViewBox;
    const [vbX, vbY, vbW, vbH] = vb;
    const pad = Math.max(6, this.strokeWidth() * 2 + 6);
    const fillVal = this.fill();
    const strokeRgba = Color.toRGBA(this.stroke());
    const strokeCss = `rgba(${Math.round(strokeRgba[0] * 255)}, ${Math.round(strokeRgba[1] * 255)}, ${Math.round(strokeRgba[2] * 255)}, ${strokeRgba[3]})`;
    const fo = this.fillOpacity();
    const s = this.start();
    const e = this.end();
    const off = this.offset();
    const fillKey =
      fillVal instanceof LinearGradient
        ? `lin:${fillVal.from.join(",")}:${fillVal.to.join(",")}:${fillVal.stops.map((st) => `${st.offset}:${Color.toRGBA(st.color).join(",")}`).join(";")}`
        : fillVal instanceof RadialGradient
          ? `rad:${fillVal.center.join(",")}:${fillVal.radius}:${fillVal.stops.map((st) => `${st.offset}:${Color.toRGBA(st.color).join(",")}`).join(";")}`
          : Color.toRGBA(fillVal as SolidColorInput).join(",");

    const targetRes = Math.min(8, Math.max(this.resolution, this.resolution * Math.max(1, worldScale)));
    const bucketRes = Math.ceil(targetRes * 2) / 2;
    const key = `${this._d}|${vb.join(",")}|${fillKey}|${strokeCss}|${this.strokeWidth()}|${this.lineCap}|${this.lineJoin}|${this.fillRule}|${this.lineDash.join(",")}|${fo.toFixed(3)}|${s.toFixed(3)}|${e.toFixed(3)}|${off.toFixed(3)}|${bucketRes}`;

    const drawW = vbW + pad * 2;
    const drawH = vbH + pad * 2;
    const cx = this.autoCenter ? 0 : vbX + vbW * 0.5;
    const cy = this.autoCenter ? 0 : vbY + vbH * 0.5;

    if (key === this._lastKey && this._tex && this._texOwner === ctx) {
      return [drawW, drawH, cx, cy];
    }
    this._lastKey = key;

    const scale = Math.min(bucketRes, 4096 / Math.max(drawW, drawH, 1));
    const pw = Math.max(4, Math.ceil(drawW * scale));
    const ph = Math.max(4, Math.ceil(drawH * scale));
    if (!this._canvas2d) this._canvas2d = document.createElement("canvas");
    this._canvas2d.width = pw;
    this._canvas2d.height = ph;
    const c2d = this._canvas2d.getContext("2d");
    if (!c2d) return null;

    c2d.setTransform(1, 0, 0, 1, 0, 0);
    c2d.clearRect(0, 0, pw, ph);
    c2d.scale(scale, scale);
    // Flip Y so Canvas2D Y-down matches Beast Canvas world Y-up coordinates
    c2d.translate(pad - vbX, pad + vbY + vbH);
    c2d.scale(1, -1);

    const path2d = new Path2D(this._d);
    if (fo > 0.002) {
      const style = toCanvasFillStyle(c2d, fillVal, vb);
      const isTransparent = !(fillVal instanceof Gradient) && Color.toRGBA(fillVal)[3] <= 0.001;
      if (!isTransparent) {
        c2d.save();
        c2d.globalAlpha = fo;
        c2d.fillStyle = style;
        c2d.fill(path2d, this.fillRule);
        c2d.restore();
      }
    }

    const trimStart = Math.min(s, e);
    const trimEnd = Math.max(s, e);
    const trimLen = Math.max(0, trimEnd - trimStart);
    if (this.strokeWidth() > 0 && trimLen > 0.001 && strokeRgba[3] > 0.001) {
      c2d.save();
      c2d.strokeStyle = strokeCss;
      c2d.lineWidth = this.strokeWidth();
      c2d.lineCap = this.lineCap;
      c2d.lineJoin = this.lineJoin;
      if (this.lineDash.length > 0) {
        c2d.setLineDash(this.lineDash);
        c2d.lineDashOffset = -off * this._totalLen;
      } else if (trimLen < 0.999 || Math.abs(off) > 0.0001) {
        const total = Math.max(1, this._totalLen);
        c2d.setLineDash([trimLen * total, total * 2]);
        c2d.lineDashOffset = -(trimStart + off) * total;
      }
      c2d.stroke(path2d);
      c2d.restore();
    }

    const gl = ctx.gl;
    if (!this._tex || this._texOwner !== ctx) {
      this._tex = gl.createTexture();
      this._texOwner = ctx;
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this._tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this._canvas2d);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return [drawW, drawH, cx, cy];
  }

  override draw(ctx: GLContext, model: Matrix4, viewProj: Matrix4, worldOpacity = this.opacity()): void {
    const e = model.elements;
    const worldScale = Math.max(Math.hypot(e[0], e[1]), Math.hypot(e[4], e[5]));
    const metrics = this.ensureTexture(ctx, worldScale);
    if (!metrics || !this._tex) return;
    const [drawW, drawH, cx, cy] = metrics;
    const { program, vao } = getPathGPU(ctx);
    const gl = ctx.gl;
    this._mvp.set(viewProj).multiply(model);

    program.use();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this._tex);
    program.setUniforms({
      uMVP: this._mvp,
      uSize: [drawW, drawH],
      uCenter: [cx, cy],
      uTex: 0,
      uOpacity: worldOpacity,
      uPremultiply: this.blendMode === "difference" ? 1 : 0,
    });
    vao.bind();
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
  }
}
