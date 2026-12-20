import { Color, MAX_GRADIENT_STOPS } from "../../core/Color";
import { GLContext } from "../../core/GLContext";
import { Matrix4 } from "../../core/math/Matrix";
import { Program } from "../../core/Program";
import { VertexArray } from "../../core/VertexArray";
import { Shape, ShapeOptions } from "../Shape";

export interface TriangleOptions extends ShapeOptions {
  /** Base width in world/CSS units (defaults to `100`). */
  width?: number;
  /** Height in world/CSS units (defaults to `100`). */
  height?: number;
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
  vec2 q = vec2(max(uSize.x * 0.5, 0.001), -max(uSize.y, 0.001));
  vec2 triP = vec2(vLocalPos.x, vLocalPos.y - uSize.y * 0.5);
  float d = sdTriangleIsosceles(triP, q);

  float aa = max(0.5 * length(vec2(dFdx(d), dFdy(d))), 0.0001);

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
  width: number;
  height: number;
  private mvp = new Matrix4();

  constructor(options: TriangleOptions = {}) {
    super(options);
    this.width = options.width ?? 100;
    this.height = options.height ?? 100;
  }

  protected override getHalfSize(): [number, number] {
    return [this.width * 0.5, this.height * 0.5];
  }

  draw(
    ctx: GLContext,
    model: Matrix4,
    viewProj: Matrix4,
    worldOpacity = this.opacity,
  ): void {
    const { program, vao } = getTriangleGPU(ctx);
    // Extra padding prevents acute apex stroke corners from clipping
    const pad = Math.max(this.lineWidth, 0) * 2 + 8;
    this.mvp.set(viewProj).multiply(model);

    program.use();
    program.setUniforms({
      uMVP: this.mvp,
      uQuadSize: [this.width + pad, this.height + pad],
      uSize: [this.width, this.height],
      uLineWidth: this.lineWidth,
      uStroke: Color.toRGBA(this.stroke),
      uOpacity: worldOpacity,
      ...Color.toFillUniforms(this.fill),
    });

    vao.bind();
    ctx.gl.drawElements(ctx.gl.TRIANGLES, 6, ctx.gl.UNSIGNED_SHORT, 0);
  }
}
