import { clamp01, Easing, EasingFn, lerp } from "../../animation/easing";
import { createNumberSignal, NumberSignal, SignalProp } from "../../animation/signal";
import { ThreadGenerator } from "../../animation/Thread";
import { Color, Vec2 } from "../../core/Color";
import { toVec2, Vec2Like } from "../../core/vecLike";
import { GLContext } from "../../core/GLContext";
import { Matrix4 } from "../../core/math/Matrix";
import { Program } from "../../core/Program";
import { VertexArray } from "../../core/VertexArray";
import { Shape, ShapeOptions } from "../Shape";

export interface LineOptions extends ShapeOptions {
  /** Start point (`[x, y]`, `{ x, y }`, `Vector2`, scalar, or reactive getter). */
  from?: SignalProp<Vec2Like>;
  /** End point (`[x, y]`, `{ x, y }`, `Vector2`, scalar, or reactive getter). */
  to?: SignalProp<Vec2Like>;
  /** Optional multi-point polyline accepting any `Vec2Like` entries. */
  points?: Vec2Like[];
  /** Normalized start trim along path in `[0..1]` or reactive getter `() => ...` (defaults to `0`). */
  start?: SignalProp<number>;
  /** Normalized end progress along path in `[0..1]` or reactive getter `() => ...` (defaults to `1`). */
  end?: SignalProp<number>;
  /** Dash pattern `[dashLength, gapLength]` (e.g. `[20, 20]`). */
  lineDash?: [number, number];
  /** Draw an arrowhead at the start of the line. */
  startArrow?: boolean;
  /** Draw an arrowhead at the end of the line. */
  endArrow?: boolean;
  /** Arrowhead length/width scale in local units (defaults to `strokeWidth * 2.5`). */
  arrowSize?: number;
  /** Trim distance from the start point. */
  startOffset?: number;
  /** Trim distance from the end point. */
  endOffset?: number;
}

// ============================================================================
// Self-contained shaders for Line (no shared shader files)
// ============================================================================

const LINE_VERTEX_SHADER = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPosition;

uniform mat4 uMVP;
uniform vec2 uQuadSize;

out vec2 vLocalPos;

void main() {
  vLocalPos = aPosition * uQuadSize;
  gl_Position = uMVP * vec4(vLocalPos, 0.0, 1.0);
}
`;

const LINE_FRAGMENT_SHADER = /* glsl */ `#version 300 es
precision highp float;

in vec2 vLocalPos;

uniform vec2 uLineA;
uniform vec2 uLineB;
uniform float uLineWidth;
uniform vec2 uDash; // [dashLen, gapLen]; dashLen <= 0 means solid
uniform float uStartArrow;
uniform float uEndArrow;
uniform float uArrowSize;
uniform vec4 uStroke;
uniform float uOpacity;

out vec4 fragColor;

float sdSegment(vec2 p, vec2 a, vec2 b, float thickness) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * h) - thickness * 0.5;
}

float sdTriangle(vec2 p, vec2 p0, vec2 p1, vec2 p2) {
  vec2 e0 = p1 - p0, e1 = p2 - p1, e2 = p0 - p2;
  vec2 v0 = p - p0, v1 = p - p1, v2 = p - p2;
  vec2 pq0 = v0 - e0 * clamp(dot(v0, e0) / max(dot(e0, e0), 1e-6), 0.0, 1.0);
  vec2 pq1 = v1 - e1 * clamp(dot(v1, e1) / max(dot(e1, e1), 1e-6), 0.0, 1.0);
  vec2 pq2 = v2 - e2 * clamp(dot(v2, e2) / max(dot(e2, e2), 1e-6), 0.0, 1.0);
  float s = sign(e0.x * e2.y - e0.y * e2.x);
  vec2 d = min(
    min(vec2(dot(pq0, pq0), s * (v0.x * e0.y - v0.y * e0.x)),
        vec2(dot(pq1, pq1), s * (v1.x * e1.y - v1.y * e1.x))),
        vec2(dot(pq2, pq2), s * (v2.x * e2.y - v2.y * e2.x))
  );
  return -sqrt(d.x) * sign(d.y);
}

void main() {
  vec2 ab = uLineB - uLineA;
  float len = length(ab);
  vec2 dir = len > 1e-4 ? ab / len : vec2(1.0, 0.0);
  vec2 nrm = vec2(-dir.y, dir.x);

  // Trim shaft slightly so arrowheads stay sharp
  vec2 shaftA = uLineA + dir * (uStartArrow > 0.5 ? uArrowSize * 0.75 : 0.0);
  vec2 shaftB = uLineB - dir * (uEndArrow > 0.5 ? uArrowSize * 0.75 : 0.0);

  float d = sdSegment(vLocalPos, shaftA, shaftB, uLineWidth);

  // Apply dash pattern along shaft
  if (uDash.x > 0.0 && uDash.y > 0.0) {
    float along = dot(vLocalPos - uLineA, dir);
    float period = uDash.x + uDash.y;
    float inDash = mod(along, period);
    // SDF distance to nearest dash segment center
    float distGap = abs(inDash - uDash.x * 0.5) - uDash.x * 0.5;
    d = max(d, distGap);
  }

  // Union arrowheads
  if (uStartArrow > 0.5 && len > 1e-3) {
    vec2 tip = uLineA;
    vec2 base = uLineA + dir * uArrowSize;
    float da = sdTriangle(vLocalPos, tip, base + nrm * uArrowSize * 0.55, base - nrm * uArrowSize * 0.55);
    d = min(d, da);
  }
  if (uEndArrow > 0.5 && len > 1e-3) {
    vec2 tip = uLineB;
    vec2 base = uLineB - dir * uArrowSize;
    float da = sdTriangle(vLocalPos, tip, base + nrm * uArrowSize * 0.55, base - nrm * uArrowSize * 0.55);
    d = min(d, da);
  }

  // Full-pixel isotropic SDF anti-aliasing (matches Skia / After Effects / Motion Canvas line smoothing)
  float aa = max(0.9 * length(vec2(dFdx(d), dFdy(d))), 0.35);
  float mask = 1.0 - smoothstep(-aa, aa, d);
  float alpha = uStroke.a * mask * uOpacity;
  if (alpha <= 0.001) discard;
  fragColor = vec4(uStroke.rgb, alpha);
}
`;

interface LineGPU {
  program: Program;
  vao: VertexArray;
}

const lineCache = new WeakMap<GLContext, LineGPU>();

function getLineGPU(ctx: GLContext): LineGPU {
  let gpu = lineCache.get(ctx);
  if (gpu) return gpu;

  const vbo = ctx.buffer(
    "vertex",
    new Float32Array([-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5]),
    "static",
  );
  const ibo = ctx.buffer("index", new Uint16Array([0, 1, 2, 0, 2, 3]), "static");
  const vao = ctx
    .vertexArray()
    .setAttribute(0, { buffer: vbo, size: 2 })
    .setIndexBuffer(ibo);

  gpu = {
    program: ctx.program(LINE_VERTEX_SHADER, LINE_FRAGMENT_SHADER),
    vao,
  };
  lineCache.set(ctx, gpu);
  return gpu;
}

/**
 * 2D SDF capsule line segment between `from` and `to` with rounded caps and crisp AA.
 */
export class Line extends Shape {
  private _from: SignalProp<Vec2>;
  private _to: SignalProp<Vec2>;
  points: Vec2[] | null;
  private _start: SignalProp<number>;
  private _end: SignalProp<number>;
  lineDash: [number, number] | null;
  startArrow: boolean;
  endArrow: boolean;
  arrowSize: number | null;
  readonly startOffset: NumberSignal<this>;
  readonly endOffset: NumberSignal<this>;
  private mvp = new Matrix4();

  /**
   * Creates a new `Line`.
   *
   * **Options**
   * - `from?`: Start point (`[x, y]`, `{ x, y }`, `Vector2`, scalar, or reactive getter).
   * - `to?`: End point (`[x, y]`, `{ x, y }`, `Vector2`, scalar, or reactive getter).
   * - `points?`: Optional multi-point polyline accepting any `Vec2Like` entries.
   * - `start?`: Normalized start trim along path in `[0..1]` or reactive getter `() => ...` (defaults to `0`).
   * - `end?`: Normalized end progress along path in `[0..1]` or reactive getter `() => ...` (defaults to `1`).
   * - `lineDash?`: Dash pattern `[dashLength, gapLength]` (e.g. `[20, 20]`).
   * - `startArrow?`: Draw an arrowhead at the start of the line.
   * - `endArrow?`: Draw an arrowhead at the end of the line.
   * - `arrowSize?`: Arrowhead length/width scale in local units (defaults to `strokeWidth  2.5`).
   * - `startOffset?`: Trim distance from the start point.
   * - `endOffset?`: Trim distance from the end point.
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
  constructor(options: LineOptions = {}) {
    super({
      ...options,
      stroke: options.stroke ?? "#ffffff",
      strokeWidth: options.strokeWidth ?? 4,
    });
    this._from =
      typeof options.from === "function"
        ? () => toVec2((options.from as () => Vec2Like)())
        : options.from !== undefined
          ? toVec2(options.from)
          : [-50, 0];
    this._to =
      typeof options.to === "function"
        ? () => toVec2((options.to as () => Vec2Like)())
        : options.to !== undefined
          ? toVec2(options.to)
          : [50, 0];
    this.points = options.points ? options.points.map((p) => toVec2(p)) : null;
    this._start = options.start ?? 0;
    this._end = options.end ?? 1;
    this.lineDash = options.lineDash ?? null;
    this.startArrow = options.startArrow ?? false;
    this.endArrow = options.endArrow ?? false;
    this.arrowSize = options.arrowSize ?? null;
    this.startOffset = createNumberSignal<this>(options.startOffset ?? 0, this);
    this.endOffset = createNumberSignal<this>(options.endOffset ?? 0, this);
  }

  /** Smoothly tweens `end` draw progress (`0..1`) to `target`. */
  *endTo(
    target: number,
    duration = 0.8,
    ease: EasingFn = Easing.easeInOutCubic,
  ): ThreadGenerator {
    const from = this.end;
    let elapsed = 0;
    while (elapsed < duration) {
      this.end = lerp(from, target, ease(clamp01(elapsed / Math.max(1e-6, duration))));
      elapsed += yield;
    }
    this.end = target;
  }

  /** Smoothly tweens `start` trim progress (`0..1`) to `target`. */
  *startTo(
    target: number,
    duration = 0.8,
    ease: EasingFn = Easing.easeInOutCubic,
  ): ThreadGenerator {
    const from = this.start;
    let elapsed = 0;
    while (elapsed < duration) {
      this.start = lerp(from, target, ease(clamp01(elapsed / Math.max(1e-6, duration))));
      elapsed += yield;
    }
    this.start = target;
  }

  get start(): number {
    return typeof this._start === "function" ? this._start() : this._start;
  }

  set start(value: SignalProp<number>) {
    this._start = value;
  }

  get end(): number {
    return typeof this._end === "function" ? this._end() : this._end;
  }

  set end(value: SignalProp<number>) {
    this._end = value;
  }

  get from(): Vec2 {
    return typeof this._from === "function" ? this._from() : this._from;
  }

  set from(value: SignalProp<Vec2>) {
    this._from = value;
  }

  get to(): Vec2 {
    return typeof this._to === "function" ? this._to() : this._to;
  }

  set to(value: SignalProp<Vec2>) {
    this._to = value;
  }

  draw(
    ctx: GLContext,
    model: Matrix4,
    viewProj: Matrix4,
    worldOpacity = this.opacity(),
  ): void {
    const s = Math.max(0, Math.min(1, this.start));
    const e = Math.max(0, Math.min(1, this.end));
    if (e <= s + 1e-4) return;

    const { program, vao } = getLineGPU(ctx);
    const arrowSz = this.arrowSize ?? Math.max(8, this.strokeWidth() * 2.5);
    const poly: Vec2[] = this.points && this.points.length >= 2 ? this.points : [this.from, this.to];

    // Compute cumulative segment lengths for start/end trimming
    const segLens: number[] = [];
    let totalLen = 0;
    for (let i = 0; i < poly.length - 1; i++) {
      const l = Math.hypot(poly[i + 1][0] - poly[i][0], poly[i + 1][1] - poly[i][1]);
      segLens.push(l);
      totalLen += l;
    }
    if (totalLen <= 1e-4) return;

    const distStart = s * totalLen;
    const distEnd = e * totalLen;
    let walked = 0;

    for (let i = 0; i < poly.length - 1; i++) {
      const segLen = segLens[i];
      const segStart = walked;
      const segEnd = walked + segLen;
      walked = segEnd;
      if (segLen <= 1e-4 || segEnd <= distStart || segStart >= distEnd) continue;

      const t0 = Math.max(0, (distStart - segStart) / segLen);
      const t1 = Math.min(1, (distEnd - segStart) / segLen);
      const p0 = poly[i];
      const p1 = poly[i + 1];
      const rawA: Vec2 = [p0[0] + (p1[0] - p0[0]) * t0, p0[1] + (p1[1] - p0[1]) * t0];
      const rawB: Vec2 = [p0[0] + (p1[0] - p0[0]) * t1, p0[1] + (p1[1] - p0[1]) * t1];

      const isFirst = segStart <= distStart + 1e-3;
      const isLast = segEnd >= distEnd - 1e-3;
      const dx = rawB[0] - rawA[0];
      const dy = rawB[1] - rawA[1];
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;

      const a: Vec2 = [
        rawA[0] + ux * (isFirst ? this.startOffset() : 0),
        rawA[1] + uy * (isFirst ? this.startOffset() : 0),
      ];
      const b: Vec2 = [
        rawB[0] - ux * (isLast ? this.endOffset() : 0),
        rawB[1] - uy * (isLast ? this.endOffset() : 0),
      ];

      const minX = Math.min(a[0], b[0]);
      const maxX = Math.max(a[0], b[0]);
      const minY = Math.min(a[1], b[1]);
      const maxY = Math.max(a[1], b[1]);
      const cx = (minX + maxX) * 0.5;
      const cy = (minY + maxY) * 0.5;
      const drawStartArrow = isFirst && this.startArrow;
      const drawEndArrow = isLast && this.endArrow;
      const arrowPad = drawStartArrow || drawEndArrow ? arrowSz * 2 : 0;
      const pad = Math.max(this.strokeWidth(), 0) + arrowPad + 6;

      this.mvp.set(viewProj).multiply(model).translate(cx, cy, 0);
      program.use();
      program.setUniforms({
        uMVP: this.mvp,
        uQuadSize: [maxX - minX + pad, maxY - minY + pad],
        uLineA: [a[0] - cx, a[1] - cy],
        uLineB: [b[0] - cx, b[1] - cy],
        uLineWidth: this.strokeWidth(),
        uDash: this.lineDash ?? [0, 0],
        uStartArrow: drawStartArrow ? 1 : 0,
        uEndArrow: drawEndArrow ? 1 : 0,
        uArrowSize: arrowSz,
        uStroke: Color.toRGBA(this.stroke()),
        uOpacity: worldOpacity,
      });

      vao.bind();
      ctx.gl.drawElements(ctx.gl.TRIANGLES, 6, ctx.gl.UNSIGNED_SHORT, 0);
    }
  }
}
