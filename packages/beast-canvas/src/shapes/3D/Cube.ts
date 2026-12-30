import { Color, MAX_GRADIENT_STOPS } from "../../core/Color";
import { GLContext } from "../../core/GLContext";
import { Material, MATERIAL_GLSL } from "../../core/Material";
import { Matrix4 } from "../../core/math/Matrix";
import { Program } from "../../core/Program";
import { VertexArray } from "../../core/VertexArray";
import {
  getLightUniforms,
  LIGHTING_GLSL,
  resolveViewMode,
} from "../../renderer/Lighting";
import { Shape, ShapeOptions } from "../Shape";

export interface CubeOptions extends ShapeOptions {
  /** Box width along X (defaults to `size` or `120`). */
  width?: number;
  /** Box height along Y (defaults to `size` or `120`). */
  height?: number;
  /** Box depth along Z (defaults to `size` or `120`). */
  depth?: number;
  /** Convenience shorthand setting width, height, and depth at once. */
  size?: number;
  /** Specular shininess exponent (defaults to `40`). */
  shininess?: number;
}

// ============================================================================
// Self-contained shaders for Cube (no shared shader files)
// ============================================================================

const CUBE_VERTEX_SHADER = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUV;

uniform mat4 uMVP;
uniform mat4 uModel;
uniform mat4 uNormalMatrix;
uniform vec3 uDimensions;

out vec3 vNormal;
out vec3 vWorldPos;
out vec2 vUV;

void main() {
  vec4 localPos = vec4(aPosition * uDimensions, 1.0);
  vWorldPos = (uModel * localPos).xyz;
  vNormal = normalize(mat3(uNormalMatrix) * aNormal);
  vUV = aUV;
  gl_Position = uMVP * localPos;
  gl_PointSize = 6.0;
}
`;

const CUBE_FRAGMENT_SHADER = /* glsl */ `#version 300 es
precision highp float;

in vec3 vNormal;
in vec3 vWorldPos;
in vec2 vUV;

uniform vec4 uStroke;
uniform float uEdgeWidth;
uniform float uOpacity;
uniform float uShininess;

uniform int uGradType;
uniform int uGradStopCount;
uniform vec2 uGradFrom;
uniform vec2 uGradTo;
uniform float uGradRadius;
uniform vec4 uGradColors[${MAX_GRADIENT_STOPS}];
uniform float uGradOffsets[${MAX_GRADIENT_STOPS}];
uniform vec4 uFill;

${LIGHTING_GLSL}
${MATERIAL_GLSL}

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

void main() {
  if (uViewMode == 1 || uViewMode == 2) {
    vec4 f = evalFill(vUV - 0.5);
    fragColor = vec4(uViewMode == 2 ? vec3(0.35, 0.92, 1.0) : mix(f.rgb, vec3(1.0), 0.35), uOpacity);
    return;
  }

  vec4 fillSample = evalFill(vUV - 0.5);
  vec4 shaded = shadeWithMaterial(fillSample, vWorldPos, vNormal, vUV, uShininess);
  vec3 baseColor = shaded.rgb;
  float alpha = shaded.a;

  // Rotation-invariant Euclidean pixel-space edge highlight
  if (uEdgeWidth > 0.0 && uStroke.a > 0.0) {
    vec2 fw = vec2(
      max(length(vec2(dFdx(vUV.x), dFdy(vUV.x))), 0.0001),
      max(length(vec2(dFdx(vUV.y), dFdy(vUV.y))), 0.0001)
    );
    vec2 edgePx = min(vUV, 1.0 - vUV) / fw;
    float d = min(edgePx.x, edgePx.y);
    float edgeMask = 1.0 - smoothstep(uEdgeWidth - 0.5, uEdgeWidth + 0.5, d);
    float edgeA = uStroke.a * edgeMask;
    baseColor = mix(baseColor, uStroke.rgb, edgeA);
    alpha = max(alpha, edgeA);
  }

  float finalAlpha = alpha * uOpacity;
  if (finalAlpha <= 0.001) discard;
  fragColor = vec4(baseColor, finalAlpha);
}
`;

interface CubeGPU {
  program: Program;
  vao: VertexArray;
  wireVao: VertexArray;
  wireCount: number;
}

const cubeCache = new WeakMap<GLContext, CubeGPU>();

function getCubeGPU(ctx: GLContext): CubeGPU {
  let gpu = cubeCache.get(ctx);
  if (gpu) return gpu;

  // 24 vertices (4 per face so normals remain sharp and UVs span [0..1] per face)
  const vertices = new Float32Array([
    // Front (+Z)
    -0.5, -0.5,  0.5,  0,  0,  1,  0, 0,
     0.5, -0.5,  0.5,  0,  0,  1,  1, 0,
     0.5,  0.5,  0.5,  0,  0,  1,  1, 1,
    -0.5,  0.5,  0.5,  0,  0,  1,  0, 1,
    // Back (-Z)
     0.5, -0.5, -0.5,  0,  0, -1,  0, 0,
    -0.5, -0.5, -0.5,  0,  0, -1,  1, 0,
    -0.5,  0.5, -0.5,  0,  0, -1,  1, 1,
     0.5,  0.5, -0.5,  0,  0, -1,  0, 1,
    // Top (+Y)
    -0.5,  0.5,  0.5,  0,  1,  0,  0, 0,
     0.5,  0.5,  0.5,  0,  1,  0,  1, 0,
     0.5,  0.5, -0.5,  0,  1,  0,  1, 1,
    -0.5,  0.5, -0.5,  0,  1,  0,  0, 1,
    // Bottom (-Y)
    -0.5, -0.5, -0.5,  0, -1,  0,  0, 0,
     0.5, -0.5, -0.5,  0, -1,  0,  1, 0,
     0.5, -0.5,  0.5,  0, -1,  0,  1, 1,
    -0.5, -0.5,  0.5,  0, -1,  0,  0, 1,
    // Right (+X)
     0.5, -0.5,  0.5,  1,  0,  0,  0, 0,
     0.5, -0.5, -0.5,  1,  0,  0,  1, 0,
     0.5,  0.5, -0.5,  1,  0,  0,  1, 1,
     0.5,  0.5,  0.5,  1,  0,  0,  0, 1,
    // Left (-X)
    -0.5, -0.5, -0.5, -1,  0,  0,  0, 0,
    -0.5, -0.5,  0.5, -1,  0,  0,  1, 0,
    -0.5,  0.5,  0.5, -1,  0,  0,  1, 1,
    -0.5,  0.5, -0.5, -1,  0,  0,  0, 1,
  ]);

  const indices = new Uint16Array([
     0,  1,  2,  0,  2,  3,
     4,  5,  6,  4,  6,  7,
     8,  9, 10,  8, 10, 11,
    12, 13, 14, 12, 14, 15,
    16, 17, 18, 16, 18, 19,
    20, 21, 22, 20, 22, 23,
  ]);

  const vbo = ctx.buffer("vertex", vertices, "static");
  const ibo = ctx.buffer("index", indices, "static");
  // Clean quad-only edges (no diagonal triangulation slashes on Cube faces)
  const quadEdges: number[] = [];
  for (let f = 0; f < 6; f++) {
    const b = f * 4;
    quadEdges.push(b, b + 1, b + 1, b + 2, b + 2, b + 3, b + 3, b);
  }
  const wireArr = new Uint16Array(quadEdges);
  const wireIbo = ctx.buffer("index", wireArr, "static");
  const stride = 8 * 4;

  const vao = ctx
    .vertexArray()
    .setAttribute(0, { buffer: vbo, size: 3, stride, offset: 0 })
    .setAttribute(1, { buffer: vbo, size: 3, stride, offset: 3 * 4 })
    .setAttribute(2, { buffer: vbo, size: 2, stride, offset: 6 * 4 })
    .setIndexBuffer(ibo);
  vao.unbind();

  const wireVao = ctx
    .vertexArray()
    .setAttribute(0, { buffer: vbo, size: 3, stride, offset: 0 })
    .setAttribute(1, { buffer: vbo, size: 3, stride, offset: 3 * 4 })
    .setAttribute(2, { buffer: vbo, size: 2, stride, offset: 6 * 4 })
    .setIndexBuffer(wireIbo);
  wireVao.unbind();

  gpu = {
    program: ctx.program(CUBE_VERTEX_SHADER, CUBE_FRAGMENT_SHADER),
    vao,
    wireVao,
    wireCount: wireArr.length,
  };
  cubeCache.set(ctx, gpu);
  return gpu;
}

/**
 * 3D Cube / Box with directional lighting, gradient/solid fills, and Euclidean edge outlines.
 */
export class Cube extends Shape {
  width: number;
  height: number;
  depth: number;
  shininess: number;
  private mvp = new Matrix4();
  private normalMatrix = new Matrix4();

  constructor(options: CubeOptions = {}) {
    super({
      ...options,
      stroke: options.stroke ?? "#ffffff",
      strokeWidth: options.strokeWidth ?? 1.5,
    });
    this.width = options.width ?? options.size ?? 120;
    this.height = options.height ?? options.size ?? 120;
    this.depth = options.depth ?? options.size ?? 120;
    this.shininess = options.shininess ?? 40;
  }

  override isOpaque(worldOpacity = this.opacity()): boolean {
    if (worldOpacity < 1) return false;
    return !Color.hasAlpha(this.fill());
  }

  draw(
    ctx: GLContext,
    model: Matrix4,
    viewProj: Matrix4,
    worldOpacity = this.opacity(),
  ): void {
    const { program, vao, wireVao, wireCount } = getCubeGPU(ctx);
    const mode = resolveViewMode(ctx, this.viewMode);
    this.mvp.set(viewProj).multiply(model);
    this.normalMatrix.setInverseOf(model).transpose();

    program.use();
    program.setUniforms({
      uMVP: this.mvp,
      uModel: model,
      uNormalMatrix: this.normalMatrix,
      uDimensions: [this.width, this.height, this.depth],
      uStroke: Color.toRGBA(this.stroke()),
      uEdgeWidth: this.strokeWidth,
      uOpacity: worldOpacity,
      uShininess: this.shininess,
      ...Color.toFillUniforms(this.fill()),
      ...getLightUniforms(ctx, this.viewMode),
      ...(this.material ? this.material.bind(ctx, program) : Material.emptyUniforms()),
    });

    const gl = ctx.gl;
    if (mode === "wireframe") {
      wireVao.bind();
      gl.drawElements(gl.LINES, wireCount, gl.UNSIGNED_SHORT, 0);
    } else if (mode === "vertex") {
      vao.bind();
      gl.drawArrays(gl.POINTS, 0, 24);
    } else if (mode === "solid-wire") {
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1, 1);
      vao.bind();
      gl.drawElements(gl.TRIANGLES, 36, gl.UNSIGNED_SHORT, 0);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      program.setUniform("uViewMode", 1);
      wireVao.bind();
      gl.drawElements(gl.LINES, wireCount, gl.UNSIGNED_SHORT, 0);
    } else {
      vao.bind();
      gl.drawElements(gl.TRIANGLES, 36, gl.UNSIGNED_SHORT, 0);
    }
  }
}
