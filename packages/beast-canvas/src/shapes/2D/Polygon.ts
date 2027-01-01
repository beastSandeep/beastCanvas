import { GLBuffer } from "../../buffer/GLBuffer";
import { createNumberSignal, NumberSignal } from "../../animation/signal";
import { Color, LinearGradient, RadialGradient, SolidColorInput, Vec2 } from "../../core/Color";
import { toVec2, Vec2Like } from "../../core/vecLike";
import { GLContext } from "../../core/GLContext";
import { Matrix4 } from "../../core/math/Matrix";
import { Program } from "../../core/Program";
import { VertexArray } from "../../core/VertexArray";
import { Shape, ShapeOptions } from "../Shape";

const POLY_VERT = /* glsl */ `#version 300 es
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

const POLY_FRAG = /* glsl */ `#version 300 es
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

const VEC_VERT = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;
uniform mat4 uMVP;
uniform vec2 uBBoxCenter;
uniform vec2 uBBoxSize;

out vec2 vNormPos;

void main() {
  vNormPos = (aPos - uBBoxCenter) / max(uBBoxSize, vec2(1.0));
  gl_Position = uMVP * vec4(aPos, 0.0, 1.0);
}
`;

const VEC_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 vNormPos;
uniform int uFillType;
uniform vec4 uColor;
uniform vec2 uGradA;
uniform vec2 uGradB;
uniform float uGradRadius;
uniform int uStopCount;
uniform vec4 uStopOffsets;
uniform vec4 uStopCol0;
uniform vec4 uStopCol1;
uniform vec4 uStopCol2;
uniform vec4 uStopCol3;
uniform float uOpacity;

out vec4 fragColor;

vec4 sampleGrad(float t) {
  float tc = clamp(t, 0.0, 1.0);
  if (uStopCount <= 1) return uStopCol0;
  if (tc <= uStopOffsets.x) return uStopCol0;
  if (tc <= uStopOffsets.y) {
    float f = (tc - uStopOffsets.x) / max(1e-5, uStopOffsets.y - uStopOffsets.x);
    return mix(uStopCol0, uStopCol1, f);
  }
  if (uStopCount >= 3 && tc <= uStopOffsets.z) {
    float f = (tc - uStopOffsets.y) / max(1e-5, uStopOffsets.z - uStopOffsets.y);
    return mix(uStopCol1, uStopCol2, f);
  }
  if (uStopCount >= 4 && tc <= uStopOffsets.w) {
    float f = (tc - uStopOffsets.z) / max(1e-5, uStopOffsets.w - uStopOffsets.z);
    return mix(uStopCol2, uStopCol3, f);
  }
  if (uStopCount == 2) return uStopCol1;
  if (uStopCount == 3) return uStopCol2;
  return uStopCol3;
}

void main() {
  vec4 col = uColor;
  if (uFillType == 1) {
    vec2 dir = uGradB - uGradA;
    float len2 = max(dot(dir, dir), 1e-6);
    float t = dot(vNormPos - uGradA, dir) / len2;
    col = sampleGrad(t);
  } else if (uFillType == 2) {
    float t = length(vNormPos - uGradA) / max(uGradRadius, 1e-5);
    col = sampleGrad(t);
  }
  // 1-LSB Interleaved Gradient Noise (IGN) dither eliminates visible 8-bit banding on smooth gradients
  if (uFillType != 0) {
    float dither = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
    col.rgb = clamp(col.rgb + dither, 0.0, 1.0);
  }
  float alpha = col.a * uOpacity;
  if (alpha <= 0.001) discard;
  fragColor = vec4(col.rgb, alpha);
}
`;

interface PolyGPU {
  program: Program;
  vao: VertexArray;
  vecProgram: Program;
}

const polyCache = new WeakMap<GLContext, PolyGPU>();

function getPolyGPU(ctx: GLContext): PolyGPU {
  let cached = polyCache.get(ctx);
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
  cached = {
    program: ctx.program(POLY_VERT, POLY_FRAG),
    vao,
    vecProgram: ctx.program(VEC_VERT, VEC_FRAG),
  };
  polyCache.set(ctx, cached);
  return cached;
}

/** Ear-clipping triangulation for any simple 2D polygon (convex or concave). */
function triangulatePolygon(pts: Vec2[]): Float32Array<ArrayBuffer> {
  const n = pts.length;
  if (n < 3) return new Float32Array(0);
  if (n === 3) {
    return new Float32Array([
      pts[0][0], pts[0][1],
      pts[1][0], pts[1][1],
      pts[2][0], pts[2][1],
    ]);
  }
  // Signed area to detect winding (CCW > 0)
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const indices = Array.from({ length: n }, (_, i) => i);
  if (area < 0) indices.reverse();

  const cross = (a: Vec2, b: Vec2, c: Vec2) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const ptInTri = (p: Vec2, a: Vec2, b: Vec2, c: Vec2) => {
    const c1 = cross(a, b, p);
    const c2 = cross(b, c, p);
    const c3 = cross(c, a, p);
    return c1 >= 0 && c2 >= 0 && c3 >= 0;
  };

  const out: number[] = [];
  let guard = n * n;
  while (indices.length > 2 && guard-- > 0) {
    let clipped = false;
    for (let i = 0; i < indices.length; i++) {
      const iPrev = indices[(i - 1 + indices.length) % indices.length];
      const iCurr = indices[i];
      const iNext = indices[(i + 1) % indices.length];
      const a = pts[iPrev];
      const b = pts[iCurr];
      const c = pts[iNext];
      if (cross(a, b, c) <= 1e-6) continue;
      let hasInside = false;
      for (let j = 0; j < indices.length; j++) {
        const k = indices[j];
        if (k === iPrev || k === iCurr || k === iNext) continue;
        if (ptInTri(pts[k], a, b, c)) {
          hasInside = true;
          break;
        }
      }
      if (!hasInside) {
        out.push(a[0], a[1], b[0], b[1], c[0], c[1]);
        indices.splice(i, 1);
        clipped = true;
        break;
      }
    }
    if (!clipped) break;
  }
  return new Float32Array(out);
}

export interface PolygonOptions extends ShapeOptions {
  /** Vertices in local space (+Y is up), accepting `[x, y]`, `{ x, y }`, `Vector2`, or scalars. */
  points: Vec2Like[];
  /** Optional corner rounding radius in local units (alias for `cornerRadius`). @default 0 */
  radius?: number;
  /** Optional corner rounding radius in local units. @default 0 */
  cornerRadius?: number;
  /** Canvas raster resolution multiplier for crisp AA edges. @default 1.5 */
  resolution?: number;
  /** Extra padding around polygon bounds. @default 12 */
  padding?: number;
}

/**
 * Arbitrary filled & stroked 2D **Polygon** with optional rounded corners
 * (`cornerRadius`) — ideal for wedges, beams, sliced shapes, and custom arrows.
 */
export class Polygon extends Shape {
  points: Vec2[];
  /** Animatable corner radius signal (`poly.radius()`, `poly.radius(14)`, `yield* poly.radius(14, 0.5)`). */
  readonly radius: NumberSignal<this>;
  resolution: number;
  padding: number;

  private tex: WebGLTexture | null = null;
  private texOwner: GLContext | null = null;
  private vecVao: VertexArray | null = null;
  private vecVbo: GLBuffer | null = null;
  private vecOwner: GLContext | null = null;
  private vecVertexCount = 0;
  private vecDirty = true;
  private canvas: HTMLCanvasElement;
  private c2d: CanvasRenderingContext2D | null;
  private dirty = true;
  private lastFillKey = "";
  private lastStrokeKey = "";
  private lastLineWidth = -1;
  private lastRadius = -1;
  private cachedW = 1;
  private cachedH = 1;
  private cachedCx = 0;
  private cachedCy = 0;
  private mvp = new Matrix4();

  /**
   * Creates a new `Polygon`.
   *
   * **Options**
   * - `points`: Vertices in local space (+Y is up), accepting `[x, y]`, `{ x, y }`, `Vector2`, or scalars.
   * - `radius?`: Optional corner rounding radius in local units (alias for `cornerRadius`). Default: `0`
   * - `cornerRadius?`: Optional corner rounding radius in local units. Default: `0`
   * - `resolution?`: Canvas raster resolution multiplier for crisp AA edges. Default: `1.5`
   * - `padding?`: Extra padding around polygon bounds. Default: `12`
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
  constructor(options: PolygonOptions) {
    super({
      name: options.name ?? "Polygon",
      ...options,
    });
    this.points = options.points.map((p) => toVec2(p));
    this.radius = createNumberSignal<this>(
      Math.max(0, options.radius ?? options.cornerRadius ?? 0),
      this,
    );
    this.resolution = Math.max(0.5, Math.min(4, options.resolution ?? 2.5));
    this.padding = Math.max(4, options.padding ?? 12);
    this.canvas = document.createElement("canvas");
    this.c2d = this.canvas.getContext("2d");
  }

  get cornerRadius(): number {
    return this.radius();
  }

  set cornerRadius(value: number) {
    this.radius(Math.max(0, value));
    this.dirty = true;
  }

  setPoints(points: Vec2[]): this {
    this.points = points.map((p) => [p[0], p[1]]);
    this.dirty = true;
    this.vecDirty = true;
    return this;
  }

  private rasterize(): void {
    const pts = this.points;
    if (!this.c2d || pts.length < 3) return;

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of pts) {
      if (p[0] < minX) minX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] > maxY) maxY = p[1];
    }

    const pad = this.padding + this.strokeWidth();
    const w = Math.max(8, Math.ceil(maxX - minX + pad * 2));
    const h = Math.max(8, Math.ceil(maxY - minY + pad * 2));
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;

    this.cachedW = w;
    this.cachedH = h;
    this.cachedCx = cx;
    this.cachedCy = cy;

    this.canvas.width = Math.max(4, Math.round(w * this.resolution));
    this.canvas.height = Math.max(4, Math.round(h * this.resolution));

    const c2d = this.c2d;
    c2d.setTransform(this.resolution, 0, 0, this.resolution, 0, 0);
    c2d.clearRect(0, 0, w, h);
    c2d.lineJoin = "round";
    c2d.lineCap = "round";

    const toC = (p: Vec2): Vec2 => [p[0] - cx + w * 0.5, h * 0.5 - (p[1] - cy)];
    const cPts = pts.map(toC);

    c2d.beginPath();
    if (this.cornerRadius > 0.1) {
      const n = cPts.length;
      for (let i = 0; i < n; i++) {
        const prev = cPts[(i - 1 + n) % n];
        const curr = cPts[i];
        const next = cPts[(i + 1) % n];
        const d1x = prev[0] - curr[0];
        const d1y = prev[1] - curr[1];
        const d2x = next[0] - curr[0];
        const d2y = next[1] - curr[1];
        const l1 = Math.hypot(d1x, d1y) || 1;
        const l2 = Math.hypot(d2x, d2y) || 1;
        const r = Math.min(this.cornerRadius, l1 * 0.45, l2 * 0.45);
        const startX = curr[0] + (d1x / l1) * r;
        const startY = curr[1] + (d1y / l1) * r;
        const endX = curr[0] + (d2x / l2) * r;
        const endY = curr[1] + (d2y / l2) * r;
        if (i === 0) c2d.moveTo(startX, startY);
        else c2d.lineTo(startX, startY);
        c2d.quadraticCurveTo(curr[0], curr[1], endX, endY);
      }
    } else {
      for (let i = 0; i < cPts.length; i++) {
        if (i === 0) c2d.moveTo(cPts[i][0], cPts[i][1]);
        else c2d.lineTo(cPts[i][0], cPts[i][1]);
      }
    }
    c2d.closePath();

    const fillVal = this.fill();
    if (fillVal) {
      if (fillVal instanceof LinearGradient) {
        const x0 = w * (0.5 + fillVal.from[0]);
        const y0 = h * (0.5 - fillVal.from[1]);
        const x1 = w * (0.5 + fillVal.to[0]);
        const y1 = h * (0.5 - fillVal.to[1]);
        const grad = c2d.createLinearGradient(x0, y0, x1, y1);
        for (const s of fillVal.stops) {
          const rgba = Color.toRGBA(s.color);
          grad.addColorStop(
            s.offset,
            `rgba(${Math.round(rgba[0] * 255)},${Math.round(rgba[1] * 255)},${Math.round(rgba[2] * 255)},${rgba[3]})`,
          );
        }
        c2d.fillStyle = grad;
        c2d.fill();
      } else if (fillVal instanceof RadialGradient) {
        const cx = w * (0.5 + fillVal.center[0]);
        const cy = h * (0.5 - fillVal.center[1]);
        const r = Math.max(w, h) * Math.max(0.001, fillVal.radius);
        const grad = c2d.createRadialGradient(cx, cy, 0, cx, cy, r);
        for (const s of fillVal.stops) {
          const rgba = Color.toRGBA(s.color);
          grad.addColorStop(
            s.offset,
            `rgba(${Math.round(rgba[0] * 255)},${Math.round(rgba[1] * 255)},${Math.round(rgba[2] * 255)},${rgba[3]})`,
          );
        }
        c2d.fillStyle = grad;
        c2d.fill();
      } else {
        const rgba = Color.toRGBA(fillVal as SolidColorInput);
        if (rgba[3] > 0.001) {
          c2d.fillStyle = `rgba(${Math.round(rgba[0] * 255)},${Math.round(rgba[1] * 255)},${Math.round(rgba[2] * 255)},${rgba[3]})`;
          c2d.fill();
        }
      }
    }
    if (this.stroke() && this.strokeWidth() > 0) {
      const rgba = Color.toRGBA(this.stroke() as SolidColorInput);
      if (rgba[3] > 0.001) {
        c2d.strokeStyle = `rgba(${Math.round(rgba[0] * 255)},${Math.round(rgba[1] * 255)},${Math.round(rgba[2] * 255)},${rgba[3]})`;
        c2d.lineWidth = this.strokeWidth();
        c2d.stroke();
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
    const curRadius = Math.max(0, this.radius());
    const hasStroke = this.strokeWidth() > 0 && Color.toRGBA(this.stroke())[3] > 0.001;

    const fillVal = this.fill();
    const isLinearGrad = fillVal instanceof LinearGradient;
    const isRadialGrad = fillVal instanceof RadialGradient;
    const supportsGpuGrad =
      !isLinearGrad && !isRadialGrad
        ? true
        : (fillVal as LinearGradient | RadialGradient).stops.length <= 4;

    // Zero-seam, 100% GPU-accelerated direct WebGL rendering for straight-edge polygons
    // (solid colors AND linear/radial gradients with up to 4 stops — zero CPU canvas rebuild!).
    if (curRadius <= 0.1 && !hasStroke && supportsGpuGrad && this.points.length >= 3) {
      if (this.vecDirty || !this.vecVao || !this.vecVbo || this.vecOwner !== ctx) {
        const verts = triangulatePolygon(this.points);
        this.vecVertexCount = verts.length / 2;
        if (this.vecVertexCount >= 3) {
          if (this.vecVbo && this.vecVao && this.vecOwner === ctx) {
            this.vecVbo.setData(verts, "dynamic");
          } else {
            this.vecVbo = ctx.buffer("vertex", verts, "dynamic");
            this.vecVao = ctx.vertexArray().setAttribute(0, { buffer: this.vecVbo, size: 2 });
            this.vecOwner = ctx;
          }
        }
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const p of this.points) {
          if (p[0] < minX) minX = p[0];
          if (p[1] < minY) minY = p[1];
          if (p[0] > maxX) maxX = p[0];
          if (p[1] > maxY) maxY = p[1];
        }
        this.cachedW = Math.max(1, maxX - minX);
        this.cachedH = Math.max(1, maxY - minY);
        this.cachedCx = (minX + maxX) * 0.5;
        this.cachedCy = (minY + maxY) * 0.5;
        this.vecDirty = false;
      }
      if (this.vecVao && this.vecVertexCount >= 3) {
        const { vecProgram } = getPolyGPU(ctx);
        this.mvp.set(viewProj).multiply(model);
        if (this.blendMode === "normal") {
          gl.enable(gl.BLEND);
          gl.blendFuncSeparate(
            gl.SRC_ALPHA,
            gl.ONE_MINUS_SRC_ALPHA,
            gl.ONE,
            gl.ONE_MINUS_SRC_ALPHA,
          );
        }
        const uniforms: Record<string, unknown> = {
          uMVP: this.mvp,
          uBBoxCenter: [this.cachedCx, this.cachedCy],
          uBBoxSize: [this.cachedW, this.cachedH],
          uOpacity: worldOpacity,
        };
        if (isLinearGrad || isRadialGrad) {
          const grad = fillVal as LinearGradient | RadialGradient;
          const sorted = [...grad.stops].sort((a, b) => a.offset - b.offset);
          const count = Math.max(1, Math.min(4, sorted.length));
          const offsets: [number, number, number, number] = [
            sorted[0]?.offset ?? 0,
            sorted[1]?.offset ?? 1,
            sorted[2]?.offset ?? 1,
            sorted[3]?.offset ?? 1,
          ];
          const cols = [0, 1, 2, 3].map((i) =>
            Color.toRGBA(sorted[Math.min(i, sorted.length - 1)]?.color ?? "#000000"),
          );
          uniforms.uFillType = isLinearGrad ? 1 : 2;
          uniforms.uColor = cols[0];
          uniforms.uGradA = fillVal instanceof LinearGradient ? fillVal.from : (fillVal as RadialGradient).center;
          uniforms.uGradB = fillVal instanceof LinearGradient ? fillVal.to : [0, 0];
          uniforms.uGradRadius = fillVal instanceof RadialGradient ? fillVal.radius : 0.5;
          uniforms.uStopCount = count;
          uniforms.uStopOffsets = offsets;
          uniforms.uStopCol0 = cols[0];
          uniforms.uStopCol1 = cols[1];
          uniforms.uStopCol2 = cols[2];
          uniforms.uStopCol3 = cols[3];
        } else {
          uniforms.uFillType = 0;
          uniforms.uColor = Color.toRGBA(fillVal as SolidColorInput);
          uniforms.uGradA = [0, 0];
          uniforms.uGradB = [0, 0];
          uniforms.uGradRadius = 0.5;
          uniforms.uStopCount = 1;
          uniforms.uStopOffsets = [0, 1, 1, 1];
          uniforms.uStopCol0 = [0, 0, 0, 0];
          uniforms.uStopCol1 = [0, 0, 0, 0];
          uniforms.uStopCol2 = [0, 0, 0, 0];
          uniforms.uStopCol3 = [0, 0, 0, 0];
        }
        vecProgram.use();
        vecProgram.setUniforms(uniforms as never);
        this.vecVao.bind();
        gl.drawArrays(gl.TRIANGLES, 0, this.vecVertexCount);
        return;
      }
    }

    const fillKey = JSON.stringify(this.fill());
    const strokeKey = JSON.stringify(this.stroke());
    if (
      fillKey !== this.lastFillKey ||
      strokeKey !== this.lastStrokeKey ||
      this.strokeWidth() !== this.lastLineWidth ||
      curRadius !== this.lastRadius
    ) {
      this.lastFillKey = fillKey;
      this.lastStrokeKey = strokeKey;
      this.lastLineWidth = this.strokeWidth();
      this.lastRadius = curRadius;
      this.dirty = true;
    }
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
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.canvas);
    }

    const { program, vao } = getPolyGPU(ctx);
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
