import { GLContext } from "../core/GLContext";
import { Matrix4 } from "../core/math/Matrix";
import { RGBA } from "../types";
import { Program } from "./Program";

/**
 * Uniform payload expected by {@link getCubeProgram}.
 */
export type CubeUniforms = {
  /** Combined viewProj * model matrix. */
  uMVP: Matrix4;
  /** Inverse-transpose of model matrix for transforming normals into world space. */
  uNormalMatrix: Matrix4;
  /** Cube dimensions `[width, height, depth]` in world/CSS units. */
  uSize: [number, number, number];
  /** Face fill color as normalized `[r, g, b, a]` in `0..1`. */
  uFill: RGBA;
  /** Edge border color as normalized `[r, g, b, a]` in `0..1`. */
  uStroke: RGBA;
  /** Edge outline width in screen pixels (`0` disables edge outline). */
  uLineWidth: number;
  /** Master opacity multiplier in `0..1`. */
  uOpacity: number;
};

/**
 * Vertex shader for 3D unit-cube meshes scaled by `uSize`.
 * Reads interleaved attributes: `aPosition` (loc 0), `aNormal` (loc 1), `aUV` (loc 2).
 */
export const CUBE_VERTEX_SHADER = /* glsl */ `#version 300 es
precision highp float;

// Step 1: Read interleaved cube attributes (stride = 32 bytes).
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUV;

uniform mat4 uMVP;
uniform mat4 uNormalMatrix;
uniform vec3 uSize;

// Step 2: Forward world-space normal and face UVs [0..1] to the fragment shader.
out vec3 vNormal;
out vec2 vUV;

void main() {
  // Scale the [-0.5..+0.5] unit cube to [width, height, depth].
  vec3 pos = aPosition * uSize;

  // Transform face normal into world space (handles non-uniform Transform.scale).
  vNormal = normalize(mat3(uNormalMatrix) * aNormal);
  vUV = aUV;

  gl_Position = uMVP * vec4(pos, 1.0);
}
`;

/**
 * Fragment shader for 3D cubes with directional face shading and screen-space
 * anti-aliased UV edge outlines.
 *
 * Debugging tips (temporarily assign to `fragColor` at the end of `main()`):
 * - World normals:  `fragColor = vec4(normalize(vNormal) * 0.5 + 0.5, 1.0);`
 * - Face UVs:       `fragColor = vec4(vUV, 0.0, 1.0);`
 * - Edge outline:   `fragColor = vec4(vec3(borderMask), 1.0);`
 * - Diffuse light:  `fragColor = vec4(vec3(light), 1.0);`
 */
export const CUBE_FRAGMENT_SHADER = /* glsl */ `#version 300 es
precision highp float;

in vec3 vNormal;
in vec2 vUV;

uniform vec4 uFill;
uniform vec4 uStroke;
uniform float uLineWidth;
uniform float uOpacity;

out vec4 fragColor;

void main() {
  // Step 1: Simple directional + ambient lighting so every face reads clearly in 3D.
  vec3 n = normalize(vNormal);
  vec3 lightDir = normalize(vec3(0.45, 0.75, 0.85));
  float diff = max(dot(n, lightDir), 0.0);
  float light = 0.45 + 0.55 * diff;

  vec3 litFill = uFill.rgb * light;

  // Step 2: Screen-space UV edge outline in approximate pixels via fwidth(vUV).
  float borderMask = 0.0;
  if (uLineWidth > 0.0) {
    vec2 edgeDistUV = min(vUV, 1.0 - vUV);
    vec2 fw = max(fwidth(vUV), vec2(0.0001));
    vec2 edgePx = edgeDistUV / fw;
    float pxDist = min(edgePx.x, edgePx.y);
    borderMask = 1.0 - smoothstep(uLineWidth - 0.75, uLineWidth + 0.75, pxDist);
  }

  // Step 3: Composite edge stroke OVER lit face fill.
  vec4 fillCol = vec4(litFill, uFill.a);
  vec4 strokeCol = vec4(uStroke.rgb, uStroke.a * borderMask);

  float outA = strokeCol.a + fillCol.a * (1.0 - strokeCol.a);
  vec3 outRGB = outA > 0.0
    ? (strokeCol.rgb * strokeCol.a + fillCol.rgb * fillCol.a * (1.0 - strokeCol.a)) / outA
    : vec3(0.0);

  // Step 4: Apply shape opacity.
  outA *= uOpacity;
  if (outA <= 0.001) {
    discard;
  }

  fragColor = vec4(outRGB, outA);
}
`;

const cubeProgramCache = new WeakMap<GLContext, Program>();

/**
 * Returns the shared WebGL2 cube shader program cached per GLContext.
 */
export function getCubeProgram(ctx: GLContext): Program {
  let program = cubeProgramCache.get(ctx);
  if (!program) {
    program = ctx.program(CUBE_VERTEX_SHADER, CUBE_FRAGMENT_SHADER);
    cubeProgramCache.set(ctx, program);
  }
  return program;
}
