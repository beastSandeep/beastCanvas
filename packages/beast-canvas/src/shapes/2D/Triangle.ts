import { createNumberSignal, NumberSignal, SignalProp } from "../../animation/signal";
import { Color, MAX_GRADIENT_STOPS } from "../../core/Color";
import { GLContext } from "../../core/GLContext";
import { Matrix4 } from "../../core/math/Matrix";
import { Program } from "../../core/Program";
import { VertexArray } from "../../core/VertexArray";
import { Shape, ShapeOptions } from "../Shape";

export interface TriangleOptions extends ShapeOptions {
  /** Base width in world/CSS units (defaults to `100`). */
  width?: SignalProp<number>;
  /** Height in world/CSS units (defaults to `100`). */
  height?: SignalProp<number>;
  /** Corner rounding radius in world/CSS units (defaults to `0`). */
  radius?: SignalProp<number>;
}

// ============================================================================
// Self-contained shaders for Triangle (no shared shader files)
// ============================================================================

const TRIANGLE_VERTEX_SHADER = /* glsl */ `#version 300 es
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

const TRIANGLE_FRAGMENT_SHADER = /* glsl */ `#version 300 es
precision highp float;

in vec2 vLocalPos;

uniform vec2 uSize;
uniform float uRadius;
uniform float uLineWidth;
uniform vec4 uStroke;
uniform float uOpacity;

uniform int uGradType;
uniform int uGradStopCount;
uniform vec2 uGradFrom;
uniform vec2 uGradTo;
uniform float uGradRadius;
uniform vec4 uGradColors[${MAX_GRADIENT_STOPS}];
uniform float uGradOffsets[${MAX_GRADIENT_STOPS}];
uniform vec4 uFill;

out vec4 fragColor;

vec4 evalFill(vec2 uv) {
  if (uGradType == 0 || uGradStopCount <= 0) return uFill;

  float t = 0.0;
  if (uGradType == 1) {
    vec2 dir = uGradTo - uGradFrom;
    float lenSq = dot(dir, dir);
    t = lenSq > 1e-6 ? clamp(dot(uv - uGradFrom, dir) / lenSq, 0.0, 1.0) : 0.0;
  } else {
    t = clamp(length(uv - uGradFrom) / max(uGradRadius, 1e-6), 0.0, 1.0);
  }

  vec4 col = uGradColors[0];
  for (int i = 1; i < ${MAX_GRADIENT_STOPS}; i++) {
    if (i >= uGradStopCount) break;
    float prevOff = uGradOffsets[i - 1];
    float currOff = uGradOffsets[i];
    if (t >= prevOff) {
      float span = max(currOff - prevOff, 1e-5);
      col = mix(uGradColors[i - 1], uGradColors[i], clamp((t - prevOff) / span, 0.0, 1.0));
    }
  }
  // 1-LSB Interleaved Gradient Noise (IGN) dither eliminates visible 8-bit banding on smooth gradients
  float dither = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  col.rgb = clamp(col.rgb + dither, 0.0, 1.0);
  return col;
}

// Inigo Quilez's signed distance to an upright isosceles triangle (apex at top)
float sdTriangleIsosceles(vec2 p, vec2 q) {
  p.x = abs(p.x);
  vec2 a = p - q * clamp(dot(p, q) / dot(q, q), 0.0, 1.0);
  vec2 b = p - q * vec2(clamp(p.x / q.x, 0.0, 1.0), 1.0);
  float s = -sign(q.y);
  vec2 d = min(
    vec2(dot(a, a), s * (p.x * q.y - p.y * q.x)),
    vec2(dot(b, b), s * (p.y - q.y))
  );
  return -sqrt(d.x) * sign(d.y);
}

void main() {
  // Shift so apex sits at (0, +height/2) and base sits at y = -height/2
  float maxR = min(uSize.x, uSize.y) * 0.25;
  float r = clamp(uRadius, 0.0, maxR);
  vec2 inner = max(uSize - vec2(r * 2.0), vec2(0.002));
  vec2 q = vec2(max(inner.x * 0.5, 0.001), -max(inner.y, 0.001));
  vec2 triP = vec2(vLocalPos.x, vLocalPos.y - inner.y * 0.5);
  float d = sdTriangleIsosceles(triP, q) - r;

  // Full-pixel isotropic SDF anti-aliasing
  float aa = max(0.85 * length(vec2(dFdx(d), dFdy(d))), 0.3);

  vec4 fillSample = evalFill(vLocalPos / max(uSize, vec2(0.0001)));
  float fillMask = 1.0 - smoothstep(-aa, aa, d);
  float fillA = fillSample.a * fillMask;
  vec3 outRGB = fillSample.rgb;
  float outA = fillA;

  if (uLineWidth > 0.0 && uStroke.a > 0.0) {
    float strokeMask = 1.0 - smoothstep(-aa, aa, abs(d) - uLineWidth * 0.5);
    float strokeA = uStroke.a * strokeMask;
    outA = strokeA + fillA * (1.0 - strokeA);
    outRGB = outA > 0.0001
      ? (uStroke.rgb * strokeA + fillSample.rgb * fillA * (1.0 - strokeA)) / outA
      : vec3(0.0);
  }

  float finalAlpha = outA * uOpacity;
  if (finalAlpha <= 0.001) discard;
  fragColor = vec4(outRGB, finalAlpha);
}
`;

interface TriangleGPU {
  program: Program;
  vao: VertexArray;
}

const triangleCache = new WeakMap<GLContext, TriangleGPU>();

function getTriangleGPU(ctx: GLContext): TriangleGPU {
  let gpu = triangleCache.get(ctx);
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
    program: ctx.program(TRIANGLE_VERTEX_SHADER, TRIANGLE_FRAGMENT_SHADER),
    vao,
  };
  triangleCache.set(ctx, gpu);
  return gpu;
}

/**
 * 2D SDF isosceles triangle supporting solid colors, gradients (`Color.linear`/`radial`),
 * border strokes, opacity, crisp AA, and full 3D transforms with pivot points.
 */
export class Triangle extends Shape {
  /** Animatable base width signal (`tri.width()`, `tri.width(160)`, `yield* tri.width(160, 0.5)`). */
  readonly width: NumberSignal<this>;
  /** Animatable height signal (`tri.height()`, `tri.height(140)`, `yield* tri.height(140, 0.5)`). */
  readonly height: NumberSignal<this>;
  /** Animatable corner radius signal (`tri.radius()`, `tri.radius(12)`, `yield* tri.radius(12, 0.5)`). */
  readonly radius: NumberSignal<this>;
  private reactiveWidth: (() => number) | null = null;
  private reactiveHeight: (() => number) | null = null;
  private reactiveRadius: (() => number) | null = null;
  private mvp = new Matrix4();

  constructor(options: TriangleOptions = {}) {
    super(options);
    this.reactiveWidth = typeof options.width === "function" ? options.width : null;
    this.reactiveHeight = typeof options.height === "function" ? options.height : null;
    this.reactiveRadius = typeof options.radius === "function" ? options.radius : null;
    this.width = createNumberSignal<this>(
      this.reactiveWidth ? this.reactiveWidth() : typeof options.width === "number" ? options.width : 100,
      this,
    );
    this.height = createNumberSignal<this>(
      this.reactiveHeight ? this.reactiveHeight() : typeof options.height === "number" ? options.height : 100,
      this,
    );
    this.radius = createNumberSignal<this>(
      this.reactiveRadius ? this.reactiveRadius() : typeof options.radius === "number" ? options.radius : 0,
      this,
    );
  }

  override syncReactiveProps(): void {
    super.syncReactiveProps();
    if (this.reactiveWidth) this.width(this.reactiveWidth());
    if (this.reactiveHeight) this.height(this.reactiveHeight());
    if (this.reactiveRadius) this.radius(this.reactiveRadius());
  }

  protected override getHalfSize(): [number, number] {
    return [this.width() * 0.5, this.height() * 0.5];
  }

  draw(
    ctx: GLContext,
    model: Matrix4,
    viewProj: Matrix4,
    worldOpacity = this.opacity(),
  ): void {
    const w = this.width();
    const h = this.height();
    if (w <= 0 || h <= 0) return;
    const { program, vao } = getTriangleGPU(ctx);
    // Extra padding prevents acute apex stroke corners from clipping
    const pad = Math.max(this.strokeWidth, 0) * 2 + 8;
    this.mvp.set(viewProj).multiply(model);

    program.use();
    program.setUniforms({
      uMVP: this.mvp,
      uQuadSize: [w + pad, h + pad],
      uSize: [w, h],
      uRadius: this.radius(),
      uLineWidth: this.strokeWidth,
      uStroke: Color.toRGBA(this.stroke()),
      uOpacity: worldOpacity,
      ...Color.toFillUniforms(this.fill()),
    });

    vao.bind();
    ctx.gl.drawElements(ctx.gl.TRIANGLES, 6, ctx.gl.UNSIGNED_SHORT, 0);
  }
}
