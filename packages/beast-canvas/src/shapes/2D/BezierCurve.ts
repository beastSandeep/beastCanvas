import { GLBuffer } from "../../buffer/GLBuffer";
import { Color } from "../../core/Color";
import { GLContext } from "../../core/GLContext";
import { Matrix4 } from "../../core/math/Matrix";
import { Program } from "../../core/Program";
import { VertexArray } from "../../core/VertexArray";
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
  /** Start point `[x, y]` in local space (defaults to `[-120, -40]`). */
  p0?: [number, number];
  /** First control handle `[x, y]` in local space (defaults to `[-50, 90]`). */
  p1?: [number, number];
  /** Second control handle `[x, y]` in local space (defaults to `[50, -90]`). */
  p2?: [number, number];
  /** End point `[x, y]` in local space (defaults to `[120, 40]`). */
  p3?: [number, number];
  /** Stroke thickness in pixels (defaults to `5`). */
  lineWidth?: number;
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
  lineWidth: number;
  segments: number;

  private mvp = new Matrix4();

  constructor(options: BezierCurveOptions = {}) {
    super({
      ...options,
      stroke: options.stroke ?? "#33a6ff",
    });
    this.p0 = options.p0 ? [options.p0[0], options.p0[1]] : [-120, -40];
    this.p1 = options.p1 ? [options.p1[0], options.p1[1]] : [-50, 90];
    this.p2 = options.p2 ? [options.p2[0], options.p2[1]] : [50, -90];
    this.p3 = options.p3 ? [options.p3[0], options.p3[1]] : [120, 40];
    this.lineWidth = options.lineWidth ?? 5;
    this.segments = Math.max(4, Math.floor(options.segments ?? 64));
  }

  override draw(
    ctx: GLContext,
    model: Matrix4,
    viewProj: Matrix4,
    worldOpacity = this.opacity(),
  ): void {
    const segs = Math.max(4, Math.floor(this.segments));
    const vertCount = (segs + 1) * 2;
    const data = new Float32Array(vertCount * 3);
    const halfW = Math.max(0.5, this.lineWidth * 0.5);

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
