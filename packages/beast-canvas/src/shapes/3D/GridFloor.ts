import { Color, SolidColorInput } from "../../core/Color";
import { GLContext } from "../../core/GLContext";
import { Matrix4 } from "../../core/math/Matrix";
import { Program } from "../../core/Program";
import { VertexArray } from "../../core/VertexArray";
import { Shape, ShapeOptions } from "../Shape";

export interface GridFloorOptions extends ShapeOptions {
  /** Total span of the XZ grid plane (defaults to `2400`). */
  size?: number;
  /** Minor cell spacing (defaults to `50`). */
  cellSize?: number;
  /** Draw a major grid line every N minor cells (defaults to `4`). */
  majorEvery?: number;
  /** Distance from local origin where the grid fades out completely. */
  fadeRadius?: number;
  minorColor?: SolidColorInput;
  majorColor?: SolidColorInput;
  axisXColor?: SolidColorInput;
  axisZColor?: SolidColorInput;
}

// ============================================================================
// Self-contained shaders for GridFloor (no shared shader files)
// ============================================================================

const GRID_VERTEX_SHADER = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPosition;

uniform mat4 uMVP;
uniform float uGridSize;

out vec2 vWorldXZ;

void main() {
  vWorldXZ = aPosition * uGridSize;
  gl_Position = uMVP * vec4(vWorldXZ.x, 0.0, vWorldXZ.y, 1.0);
}
`;

const GRID_FRAGMENT_SHADER = /* glsl */ `#version 300 es
precision highp float;

in vec2 vWorldXZ;

uniform float uCellSize;
uniform float uMajorEvery;
uniform float uFadeRadius;
uniform vec4 uMinorColor;
uniform vec4 uMajorColor;
uniform vec4 uAxisXColor;
uniform vec4 uAxisZColor;
uniform float uOpacity;

out vec4 fragColor;

float gridFactor(vec2 coord, float spacing, float thickness) {
  vec2 p = coord / spacing;
  vec2 fw = max(fwidth(p), vec2(0.0001));
  vec2 distToLine = abs(fract(p - 0.5) - 0.5);
  vec2 halfWidth = 0.5 * thickness * fw;
  vec2 lines = 1.0 - smoothstep(halfWidth - 0.5 * fw, halfWidth + 0.5 * fw, distToLine);
  // Smooth anti-moire fade before sub-pixel cells alias
  float antiMoire = 1.0 - smoothstep(0.2, 0.5, max(fw.x, fw.y));
  return max(lines.x, lines.y) * antiMoire;
}

void main() {
  float minor = gridFactor(vWorldXZ, uCellSize, 1.0);
  float major = gridFactor(vWorldXZ, uCellSize * uMajorEvery, 1.4);

  vec4 col = vec4(uMinorColor.rgb, uMinorColor.a * minor);
  if (major > 0.0) {
    float ma = uMajorColor.a * major;
    col = vec4(mix(col.rgb, uMajorColor.rgb, ma), max(col.a, ma));
  }

  vec2 axisFW = max(fwidth(vWorldXZ), vec2(0.0001));
  float zAxis = (1.0 - smoothstep(0.8, 2.0, abs(vWorldXZ.x) / axisFW.x)) * (1.0 - smoothstep(10.0, 40.0, axisFW.x));
  float xAxis = (1.0 - smoothstep(0.8, 2.0, abs(vWorldXZ.y) / axisFW.y)) * (1.0 - smoothstep(10.0, 40.0, axisFW.y));

  if (zAxis > 0.0) {
    float za = uAxisZColor.a * zAxis;
    col = vec4(mix(col.rgb, uAxisZColor.rgb, za), max(col.a, za));
  }
  if (xAxis > 0.0) {
    float xa = uAxisXColor.a * xAxis;
    col = vec4(mix(col.rgb, uAxisXColor.rgb, xa), max(col.a, xa));
  }

  float dist = length(vWorldXZ);
  float fade = 1.0 - smoothstep(uFadeRadius * 0.45, uFadeRadius, dist);
  float alpha = col.a * fade * uOpacity;
  if (alpha <= 0.001) discard;

  fragColor = vec4(col.rgb, alpha);
}
`;

interface GridGPU {
  program: Program;
  vao: VertexArray;
}

const gridCache = new WeakMap<GLContext, GridGPU>();

function getGridGPU(ctx: GLContext): GridGPU {
  let gpu = gridCache.get(ctx);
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
    program: ctx.program(GRID_VERTEX_SHADER, GRID_FRAGMENT_SHADER),
    vao,
  };
  gridCache.set(ctx, gpu);
  return gpu;
}

/**
 * Procedural anti-aliased 3D XZ grid floor with minor/major lines, X/Z axes, and distance fade.
 */
export class GridFloor extends Shape {
  size: number;
  cellSize: number;
  majorEvery: number;
  fadeRadius: number;
  minorColor: SolidColorInput;
  majorColor: SolidColorInput;
  axisXColor: SolidColorInput;
  axisZColor: SolidColorInput;
  private mvp = new Matrix4();

  constructor(options: GridFloorOptions = {}) {
    super({ renderOrder: -1, ...options });
    this.size = options.size ?? 2400;
    this.cellSize = options.cellSize ?? 50;
    this.majorEvery = options.majorEvery ?? 4;
    this.fadeRadius = options.fadeRadius ?? this.size * 0.48;
    this.minorColor = options.minorColor ?? [148, 163, 184, 55];
    this.majorColor = options.majorColor ?? [148, 163, 184, 120];
    this.axisXColor = options.axisXColor ?? "#ef4444";
    this.axisZColor = options.axisZColor ?? "#3b82f6";
  }

  draw(
    ctx: GLContext,
    model: Matrix4,
    viewProj: Matrix4,
    worldOpacity = this.opacity(),
  ): void {
    const { program, vao } = getGridGPU(ctx);
    this.mvp.set(viewProj).multiply(model);

    program.use();
    program.setUniforms({
      uMVP: this.mvp,
      uGridSize: this.size,
      uCellSize: this.cellSize,
      uMajorEvery: this.majorEvery,
      uFadeRadius: this.fadeRadius,
      uMinorColor: Color.toRGBA(this.minorColor),
      uMajorColor: Color.toRGBA(this.majorColor),
      uAxisXColor: Color.toRGBA(this.axisXColor),
      uAxisZColor: Color.toRGBA(this.axisZColor),
      uOpacity: worldOpacity,
    });

    vao.bind();
    ctx.gl.drawElements(ctx.gl.TRIANGLES, 6, ctx.gl.UNSIGNED_SHORT, 0);
  }
}
