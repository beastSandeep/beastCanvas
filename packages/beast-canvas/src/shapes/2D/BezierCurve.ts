import { createNumberSignal, NumberSignal } from "../../animation/signal";
import { GLBuffer } from "../../buffer/GLBuffer";
import { Color } from "../../core/Color";
import { GLContext } from "../../core/GLContext";
import { Matrix4 } from "../../core/math/Matrix";
import { Program } from "../../core/Program";
import { VertexArray } from "../../core/VertexArray";
import { toVec2, Vec2Like } from "../../core/vecLike";
import { Shape, ShapeOptions } from "../Shape";

const BEZIER_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;
layout(location = 1) in float aSide; // -1.0 or +1.0 for stroke AA

uniform mat4 uMVP;
out float vSide;

void main() {
  vSide = aSide;
  gl_Position = uMVP * vec4(aPos, 0.0, 1.0);
}
`;

const BEZIER_FRAG = `#version 300 es
precision highp float;

in float vSide;
uniform vec4 uStroke;
uniform float uOpacity;
out vec4 fragColor;

void main() {
  float aa = max(fwidth(vSide), 0.02);
  float edge = 1.0 - smoothstep(1.0 - aa, 1.0, abs(vSide));
  float alpha = uStroke.a * uOpacity * edge;
  if (alpha <= 0.001) discard;
  fragColor = vec4(uStroke.rgb * alpha, alpha);
}
`;

export interface BezierCurveOptions extends ShapeOptions {
  /** Start point (`[x, y]`, `{ x, y }`, `Vector2`, or scalar). Defaults to `[-120, -40]`. */
  p0?: Vec2Like;
  /** First control handle. Defaults to `[-50, 90]`. */
  p1?: Vec2Like;
  /** Second control handle. Defaults to `[50, -90]`. */
  p2?: Vec2Like;
  /** End point. Defaults to `[120, 40]`. */
  p3?: Vec2Like;
  /** Stroke thickness in pixels (defaults to `5`). */
  strokeWidth?: number;
  /** Number of tessellated curve segments (defaults to `64`). */
  segments?: number;
}

interface BezierGPU {
  program: Program;
  vbo: GLBuffer;
  vao: VertexArray;
}

const bezierGpuCache = new WeakMap<GLContext, BezierGPU>();

function getBezierGPU(ctx: GLContext): BezierGPU {
  let cached = bezierGpuCache.get(ctx);
  if (!cached) {
    const program = ctx.program(BEZIER_VERT, BEZIER_FRAG);
    const vbo = ctx.buffer("vertex", new Float32Array(0), "dynamic");
    const vao = ctx
      .vertexArray()
      .setAttribute(0, { buffer: vbo, size: 2, stride: 12, offset: 0 })
      .setAttribute(1, { buffer: vbo, size: 1, stride: 12, offset: 8 });
    ctx.bindVAO(null);

    cached = { program, vbo, vao };
    bezierGpuCache.set(ctx, cached);
  }
  return cached;
}

function evalCubic(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  t: number,
): [number, number] {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return [
    uuu * p0[0] + 3 * uu * t * p1[0] + 3 * u * tt * p2[0] + ttt * p3[0],
    uuu * p0[1] + 3 * uu * t * p1[1] + 3 * u * tt * p2[1] + ttt * p3[1],
  ];
}

/**
 * Self-contained 2D Cubic Bezier curve rendered as an anti-aliased WebGL2
 * triangle-strip ribbon.
 */
export class BezierCurve extends Shape {
  p0: [number, number];
  p1: [number, number];
  p2: [number, number];
  p3: [number, number];
  readonly segments: NumberSignal<this>;

  private mvp = new Matrix4();

  /**
   * Creates a new `BezierCurve`.
   *
   * **Options**
   * - `p0?`: Start point (`[x, y]`, `{ x, y }`, `Vector2`, or scalar). Defaults to `[-120, -40]`.
   * - `p1?`: First control handle. Defaults to `[-50, 90]`.
   * - `p2?`: Second control handle. Defaults to `[50, -90]`.
   * - `p3?`: End point. Defaults to `[120, 40]`.
   * - `strokeWidth?`: Stroke thickness in pixels (defaults to `5`). Default: `0`
   * - `segments?`: Number of tessellated curve segments (defaults to `64`).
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
  constructor(options: BezierCurveOptions = {}) {
    super({
      ...options,
      stroke: options.stroke ?? "#33a6ff",
    });
    this.p0 = options.p0 !== undefined ? toVec2(options.p0) : [-120, -40];
    this.p1 = options.p1 !== undefined ? toVec2(options.p1) : [-50, 90];
    this.p2 = options.p2 !== undefined ? toVec2(options.p2) : [50, -90];
    this.p3 = options.p3 !== undefined ? toVec2(options.p3) : [120, 40];
    this.strokeWidth(options.strokeWidth ?? 5);
    this.segments = createNumberSignal<this>(Math.max(4, Math.floor(options.segments ?? 64)), this);
  }

  override draw(
    ctx: GLContext,
    model: Matrix4,
    viewProj: Matrix4,
    worldOpacity = this.opacity(),
  ): void {
    const segs = Math.max(4, Math.floor(this.segments()));
    const vertCount = (segs + 1) * 2;
    const data = new Float32Array(vertCount * 3);
    const halfW = Math.max(0.5, this.strokeWidth() * 0.5);

    const pts: [number, number][] = [];
    for (let i = 0; i <= segs; i++) {
      pts.push(evalCubic(this.p0, this.p1, this.p2, this.p3, i / segs));
    }

    for (let i = 0; i <= segs; i++) {
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(segs, i + 1)];
      let tx = next[0] - prev[0];
      let ty = next[1] - prev[1];
      const len = Math.hypot(tx, ty) || 1;
      tx /= len;
      ty /= len;
      // Normal perpendicular to tangent
      const nx = -ty * halfW;
      const ny = tx * halfW;
      const p = pts[i];
      const base = i * 6;
      data[base] = p[0] + nx;
      data[base + 1] = p[1] + ny;
      data[base + 2] = 1.0;
      data[base + 3] = p[0] - nx;
      data[base + 4] = p[1] - ny;
      data[base + 5] = -1.0;
    }

    const { program, vbo, vao } = getBezierGPU(ctx);
    vbo.setData(data);

    this.mvp.set(viewProj).multiply(model);
    program.use();
    program.setUniforms({
      uMVP: this.mvp,
      uStroke: Color.toRGBA(this.stroke()),
      uOpacity: worldOpacity,
    });

    vao.bind();
    ctx.gl.drawArrays(ctx.gl.TRIANGLE_STRIP, 0, vertCount);
  }
}
