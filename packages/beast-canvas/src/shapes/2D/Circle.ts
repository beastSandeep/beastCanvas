import { createNumberSignal, NumberSignal, SignalProp } from "../../animation/signal";
import { Color, MAX_GRADIENT_STOPS } from "../../core/Color";
import { GLContext } from "../../core/GLContext";
import { Matrix4 } from "../../core/math/Matrix";
import { Program } from "../../core/Program";
import { VertexArray } from "../../core/VertexArray";
import { Shape, ShapeOptions } from "../Shape";

export interface CircleOptions extends ShapeOptions {
  /** Circle radius in world/CSS units (or reactive getter `() => r() * 100`). Defaults to `50`. */
  radius?: SignalProp<number>;
}

// ============================================================================
// Self-contained shaders for Circle (no shared shader files)
// ============================================================================

const CIRCLE_VERTEX_SHADER = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPosition;

uniform mat4 uMVP;
uniform float uQuadSize;

out vec2 vLocalPos;

void main() {
  vLocalPos = aPosition * uQuadSize;
  gl_Position = uMVP * vec4(vLocalPos, 0.0, 1.0);
}
`;

const CIRCLE_FRAGMENT_SHADER = /* glsl */ `#version 300 es
precision highp float;

in vec2 vLocalPos;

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
uniform sampler2D uSurfaceTex;
uniform int uHasSurfaceTex;
uniform vec2 uTexRepeat;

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

void main() {
  float d = length(vLocalPos) - uRadius;
  // Full-pixel isotropic SDF anti-aliasing
  float aa = max(0.85 * length(vec2(dFdx(d), dFdy(d))), 0.3);

  float diameter = max(uRadius * 2.0, 0.0001);
  vec2 normUv = vLocalPos / diameter;
  vec4 fillSample = uHasSurfaceTex == 1
    ? texture(uSurfaceTex, (normUv + 0.5) * uTexRepeat)
    : evalFill(normUv);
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

interface CircleGPU {
  program: Program;
  vao: VertexArray;
}

const circleCache = new WeakMap<GLContext, CircleGPU>();

function getCircleGPU(ctx: GLContext): CircleGPU {
  let gpu = circleCache.get(ctx);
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
    program: ctx.program(CIRCLE_VERTEX_SHADER, CIRCLE_FRAGMENT_SHADER),
    vao,
  };
  circleCache.set(ctx, gpu);
  return gpu;
}

/**
 * 2D SDF circle supporting solid colors, gradients (`Color.linear`/`radial`),
 * border strokes, opacity, crisp AA, and full 3D transforms with pivot points.
 */
export class Circle extends Shape {
  /** Animatable radius signal (`circle.radius()`, `circle.radius(80)`, `yield* circle.radius(80, 0.5)`). */
  readonly radius: NumberSignal<this>;
  private reactiveRadius: (() => number) | null = null;
  private mvp = new Matrix4();

  constructor(options: CircleOptions = {}) {
    super(options);
    this.reactiveRadius = typeof options.radius === "function" ? options.radius : null;
    this.radius = createNumberSignal<this>(
      this.reactiveRadius ? this.reactiveRadius() : typeof options.radius === "number" ? options.radius : 50,
      this,
    );
  }

  override syncReactiveProps(): void {
    super.syncReactiveProps();
    if (this.reactiveRadius) this.radius(this.reactiveRadius());
  }

  protected override getHalfSize(): [number, number] {
    const r = Math.max(0, this.radius());
    return [r, r];
  }

  draw(
    ctx: GLContext,
    model: Matrix4,
    viewProj: Matrix4,
    worldOpacity = this.opacity(),
  ): void {
    const r = this.radius();
    if (r <= 0) return;
    const { program, vao } = getCircleGPU(ctx);
    const quadSize = r * 2 + Math.max(this.strokeWidth, 0) + 4;
    this.mvp.set(viewProj).multiply(model);

    const hasSurfaceTex = this.bindSurfaceTexture(ctx, 1);
    program.use();
    program.setUniforms({
      uMVP: this.mvp,
      uQuadSize: quadSize,
      uRadius: r,
      uLineWidth: this.strokeWidth,
      uStroke: Color.toRGBA(this.stroke()),
      uOpacity: worldOpacity,
      uSurfaceTex: 1,
      uHasSurfaceTex: hasSurfaceTex ? 1 : 0,
      uTexRepeat: this.fillTextureRepeat,
      ...Color.toFillUniforms(this.fill()),
    });

    vao.bind();
    ctx.gl.drawElements(ctx.gl.TRIANGLES, 6, ctx.gl.UNSIGNED_SHORT, 0);
  }
}
