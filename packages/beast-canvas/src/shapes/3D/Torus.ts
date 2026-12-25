import { Color, MAX_GRADIENT_STOPS } from "../../core/Color";
import { GLContext } from "../../core/GLContext";
import { Material, MATERIAL_GLSL } from "../../core/Material";
import { Matrix4 } from "../../core/math/Matrix";
import { Program } from "../../core/Program";
import { VertexArray } from "../../core/VertexArray";
import {
  buildWireframeIndices,
  getLightUniforms,
  LIGHTING_GLSL,
  resolveViewMode,
} from "../../renderer/Lighting";
import { Shape, ShapeOptions } from "../Shape";

export interface TorusOptions extends ShapeOptions {
  /** Major ring radius (defaults to `85`). */
  radius?: number;
  /** Minor tube radius (defaults to `30`). */
  tube?: number;
  /** Segments around the tube cross-section (defaults to `20`). */
  radialSegments?: number;
  /** Segments around the main ring (defaults to `40`). */
  tubularSegments?: number;
  /** Specular shininess exponent (defaults to `56`). */
  shininess?: number;
}

const TORUS_VERT = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUV;

uniform mat4 uMVP;
uniform mat4 uModel;
uniform mat4 uNormalMatrix;

out vec3 vNormal;
out vec3 vWorldPos;
out vec2 vUV;

void main() {
  vec4 localPos = vec4(aPosition, 1.0);
  vWorldPos = (uModel * localPos).xyz;
  vNormal = normalize(mat3(uNormalMatrix) * aNormal);
  vUV = aUV;
  gl_Position = uMVP * localPos;
  gl_PointSize = 5.0;
}
`;

const TORUS_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec3 vNormal;
in vec3 vWorldPos;
in vec2 vUV;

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
  float finalAlpha = shaded.a * uOpacity;
  if (finalAlpha <= 0.001) discard;
  fragColor = vec4(shaded.rgb, finalAlpha);
}
`;

interface TorusGPU {
  program: Program;
  vao: VertexArray;
  wireVao: VertexArray;
  triCount: number;
  wireCount: number;
  vertCount: number;
}

const torusCache = new Map<string, { owner: GLContext; gpu: TorusGPU }>();

function getTorusGPU(
  ctx: GLContext,
  radius: number,
  tube: number,
  radialSegments: number,
  tubularSegments: number,
): TorusGPU {
  const rs = Math.max(6, Math.min(48, Math.round(radialSegments)));
  const ts = Math.max(8, Math.min(96, Math.round(tubularSegments)));
  const key = `${radius.toFixed(1)}_${tube.toFixed(1)}_${rs}x${ts}`;
  const cached = torusCache.get(key);
  if (cached && cached.owner === ctx) return cached.gpu;

  const verts: number[] = [];
  const tris: number[] = [];

  for (let j = 0; j <= rs; j++) {
    const v = j / rs;
    const phi = v * Math.PI * 2;
    const cosP = Math.cos(phi);
    const sinP = Math.sin(phi);
    for (let i = 0; i <= ts; i++) {
      const u = i / ts;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const x = (radius + tube * cosP) * cosT;
      const y = (radius + tube * cosP) * sinT;
      const z = tube * sinP;

      const nx = cosP * cosT;
      const ny = cosP * sinT;
      const nz = sinP;
      verts.push(x, y, z, nx, ny, nz, u, v);
    }
  }

  const row = ts + 1;
  for (let j = 0; j < rs; j++) {
    for (let i = 0; i < ts; i++) {
      const a = j * row + i;
      const b = a + row;
      // Outward CCW winding
      tris.push(a, a + 1, b);
      tris.push(b, a + 1, b + 1);
    }
  }

  const triArr = new Uint16Array(tris);
  const wireArr = buildWireframeIndices(triArr);
  const vbo = ctx.buffer("vertex", new Float32Array(verts), "static");
  const ibo = ctx.buffer("index", triArr, "static");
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

  const gpu: TorusGPU = {
    program: ctx.program(TORUS_VERT, TORUS_FRAG),
    vao,
    wireVao,
    triCount: triArr.length,
    wireCount: wireArr.length,
    vertCount: verts.length / 8,
  };
  torusCache.set(key, { owner: ctx, gpu });
  return gpu;
}

/**
 * 3D Parametric Torus with real multi-light Blinn-Phong shading, gradients,
 * and Solid / Wireframe / Vertex / Normals view modes.
 */
export class Torus extends Shape {
  radius: number;
  tube: number;
  radialSegments: number;
  tubularSegments: number;
  shininess: number;
  private mvp = new Matrix4();
  private normalMatrix = new Matrix4();

  constructor(options: TorusOptions = {}) {
    super(options);
    this.radius = options.radius ?? 85;
    this.tube = options.tube ?? 30;
    this.radialSegments = options.radialSegments ?? 20;
    this.tubularSegments = options.tubularSegments ?? 40;
    this.shininess = options.shininess ?? 56;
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
    const gpu = getTorusGPU(
      ctx,
      this.radius,
      this.tube,
      this.radialSegments,
      this.tubularSegments,
    );
    const mode = resolveViewMode(ctx, this.viewMode);
    this.mvp.set(viewProj).multiply(model);
    this.normalMatrix.setInverseOf(model).transpose();

    gpu.program.use();
    gpu.program.setUniforms({
      uMVP: this.mvp,
      uModel: model,
      uNormalMatrix: this.normalMatrix,
      uOpacity: worldOpacity,
      uShininess: this.shininess,
      ...Color.toFillUniforms(this.fill()),
      ...getLightUniforms(ctx, this.viewMode),
      ...(this.material ? this.material.bind(ctx, gpu.program) : Material.emptyUniforms()),
    });

    const gl = ctx.gl;
    if (mode === "wireframe") {
      gpu.wireVao.bind();
      gl.drawElements(gl.LINES, gpu.wireCount, gl.UNSIGNED_SHORT, 0);
    } else if (mode === "vertex") {
      gpu.vao.bind();
      gl.drawArrays(gl.POINTS, 0, gpu.vertCount);
    } else if (mode === "solid-wire") {
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1, 1);
      gpu.vao.bind();
      gl.drawElements(gl.TRIANGLES, gpu.triCount, gl.UNSIGNED_SHORT, 0);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gpu.program.setUniform("uViewMode", 1);
      gpu.wireVao.bind();
      gl.drawElements(gl.LINES, gpu.wireCount, gl.UNSIGNED_SHORT, 0);
    } else {
      gpu.vao.bind();
      gl.drawElements(gl.TRIANGLES, gpu.triCount, gl.UNSIGNED_SHORT, 0);
    }
  }
}
