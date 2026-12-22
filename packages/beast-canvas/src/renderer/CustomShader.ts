import { Color } from "../core/Color";
import { GLContext } from "../core/GLContext";
import { Vector2, Vector3 } from "../core/math/Vector";
import { Program } from "../core/Program";
import { VertexArray } from "../core/VertexArray";
import { UniformValue } from "../types";

export type CustomUniformValue =
  | number
  | boolean
  | [number, number]
  | [number, number, number]
  | [number, number, number, number]
  | Vector2
  | Vector3
  | Color
  | (() => number | boolean | number[] | Vector2 | Vector3 | Color);

export interface ShaderConfig {
  /** GLSL ES 3.0 fragment shader source. */
  fragment: string;
  /** Optional custom uniforms (numbers, vectors, `Color`, or reactive getters `() => ...`). */
  uniforms?: Record<string, CustomUniformValue>;
}

export type ShaderInput = string | ShaderConfig | null;

const DEFAULT_VERT = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;
out vec2 screenUV;
out vec2 sourceUV;
out vec2 destinationUV;

void main() {
  vec2 uv = aPos * 0.5 + 0.5;
  screenUV = uv;
  sourceUV = uv;
  destinationUV = uv;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const STANDARD_HEADER = /* glsl */ `
in vec2 screenUV;
in vec2 sourceUV;
in vec2 destinationUV;

out vec4 outColor;

uniform float time;
uniform float deltaTime;
uniform float framerate;
uniform int frame;
uniform vec2 resolution;
uniform sampler2D sourceTexture;
uniform sampler2D destinationTexture;
uniform mat4 sourceMatrix;
uniform mat4 destinationMatrix;
`;

/**
 * Strips `#include` directives and injects standard Motion Canvas / Beast Canvas
 * shader uniforms & varyings when not already declared by the user shader.
 */
function preprocessFragment(rawSource: string): string {
  let src = rawSource.replace(/^\s*#include\s+["'][^"']+["']\s*$/gm, "");
  const hasHeader = /\bin\s+vec2\s+sourceUV\b/.test(src) || /\bout\s+vec4\s+outColor\b/.test(src);

  if (!/^\s*#version\b/m.test(src)) {
    src = `#version 300 es\nprecision highp float;\n${src}`;
  }

  if (!hasHeader) {
    // Insert STANDARD_HEADER right after `#version ...` / `precision ...;`
    src = src.replace(
      /(#version[^\n]*\n(?:\s*precision[^\n]*\n)?)/,
      `$1${STANDARD_HEADER}\n`,
    );
  }
  return src;
}

function resolveUniform(val: CustomUniformValue): UniformValue {
  const raw = typeof val === "function" ? val() : val;
  if (typeof raw === "boolean") return raw ? 1 : 0;
  if (typeof raw === "number") return raw;
  if (raw instanceof Color) return [raw.r, raw.g, raw.b, raw.a];
  if (raw instanceof Vector2) return [raw.x(), raw.y()];
  if (raw instanceof Vector3) return [raw.x(), raw.y(), raw.z()];
  return raw as UniformValue;
}

interface CustomShaderCache {
  vao: VertexArray;
  programs: Map<string, Program>;
}

const shaderCache = new WeakMap<GLContext, CustomShaderCache>();

function getCache(ctx: GLContext): CustomShaderCache {
  let entry = shaderCache.get(ctx);
  if (!entry) {
    const vbo = ctx.buffer(
      "vertex",
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      "static",
    );
    const vao = ctx.vertexArray().setAttribute(0, { buffer: vbo, size: 2 });
    entry = { vao, programs: new Map() };
    shaderCache.set(ctx, entry);
  }
  return entry;
}

const IDENTITY_MAT4 = new Float32Array([
  1, 0, 0, 0,
  0, 1, 0, 0,
  0, 0, 1, 0,
  0, 0, 0, 1,
]);

/**
 * Executes a custom per-shape fragment shader reading `sourceTex` and compositing
 * onto the currently bound draw framebuffer.
 */
export function runCustomShader(
  ctx: GLContext,
  input: string | ShaderConfig,
  sourceTex: WebGLTexture,
  width: number,
  height: number,
  timeSeconds: number,
  deltaTime = 1 / 60,
  framerate = 60,
  destinationTex: WebGLTexture | null = null,
): void {
  const gl = ctx.gl;
  const config: ShaderConfig = typeof input === "string" ? { fragment: input } : input;
  const cache = getCache(ctx);

  let program = cache.programs.get(config.fragment);
  if (!program) {
    program = ctx.program(DEFAULT_VERT, preprocessFragment(config.fragment));
    cache.programs.set(config.fragment, program);
  }

  gl.viewport(0, 0, width, height);
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.CULL_FACE);

  program.use();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, sourceTex);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, destinationTex ?? sourceTex);
  gl.activeTexture(gl.TEXTURE0);

  const uniforms: Record<string, UniformValue> = {
    time: timeSeconds,
    deltaTime,
    framerate,
    frame: Math.round(timeSeconds * framerate),
    resolution: [width, height],
    sourceTexture: 0,
    destinationTexture: 1,
    sourceMatrix: IDENTITY_MAT4,
    destinationMatrix: IDENTITY_MAT4,
  };

  if (config.uniforms) {
    for (const [k, v] of Object.entries(config.uniforms)) {
      uniforms[k] = resolveUniform(v);
    }
  }

  program.setUniforms(uniforms);
  cache.vao.bind();
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}
