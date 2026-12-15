import { GLContext } from "../core/GLContext";
import { Matrix4 } from "../core/math/Matrix";
import { RGBA } from "../types";
import { Program } from "./Program";

/**
 * Uniform payload expected by {@link getGridProgram}.
 */
export type GridUniforms = {
  /** Combined viewProj * model matrix. */
  uMVP: Matrix4;
  /** Total floor width/depth in world/CSS units. */
  uGridSize: number;
  /** Spacing between minor grid lines in world/CSS units. */
  uCellSize: number;
  /** Number of minor cells per major grid line. */
  uMajorEvery: number;
  /** Minor grid line thickness in screen pixels. */
  uLineWidth: number;
  /** Major grid line thickness in screen pixels. */
  uMajorLineWidth: number;
  /** X/Z axis line thickness in screen pixels. */
  uAxisLineWidth: number;
  /** Distance from floor center where radial fade begins. */
  uFadeStart: number;
  /** Distance from floor center where radial fade reaches zero. */
  uFadeEnd: number;
  /** Camera-depth distance where far horizon fade begins (perspective mode). */
  uFarFadeStart: number;
  /** Camera-depth distance where far horizon fade reaches zero (`<= uFarFadeStart` disables). */
  uFarFadeEnd: number;
  /** Fade curve exponent (`> 1` softens tail, `< 1` keeps grid bright longer). */
  uFadePower: number;
  /** Whether to draw the colored X and Z origin axes. */
  uShowAxes: boolean;
  /** Optional base floor tint color `[r, g, b, a]` in `0..1`. */
  uFloorColor: RGBA;
  /** Minor grid line color `[r, g, b, a]` in `0..1`. */
  uMinorColor: RGBA;
  /** Major grid line color `[r, g, b, a]` in `0..1`. */
  uMajorColor: RGBA;
  /** X-axis line color (`z = 0`) `[r, g, b, a]` in `0..1`. */
  uAxisXColor: RGBA;
  /** Z-axis line color (`x = 0`) `[r, g, b, a]` in `0..1`. */
  uAxisZColor: RGBA;
  /** Master opacity multiplier in `0..1`. */
  uOpacity: number;
};

/**
 * Vertex shader for {@link GridFloor}.
 * Places the `[-0.5, +0.5]` unit quad flat on the local XZ plane (`y = 0`),
 * scales it by `uGridSize`, and forwards clip-space depth (`gl_Position.w`)
 * for camera-distance far fading.
 */
export const GRID_VERTEX_SHADER = /* glsl */ `#version 300 es
precision highp float;

// Step 1: Unit quad corner in [-0.5, +0.5] at attribute slot 0.
layout(location = 0) in vec2 aPosition;

uniform mat4 uMVP;
uniform float uGridSize;

// Step 2: Pass local XZ floor coordinates and camera depth to the fragment shader.
out vec2 vFloorXZ;
out float vCamDepth;

void main() {
  vec2 xz = aPosition * uGridSize;
  vFloorXZ = xz;

  // Map 2D quad (x, y) onto the horizontal XZ floor plane (x, 0, z).
  vec4 clipPos = uMVP * vec4(xz.x, 0.0, xz.y, 1.0);
  // In perspective projection, clipPos.w equals positive view-space depth (-viewZ).
  vCamDepth = clipPos.w;
  gl_Position = clipPos;
}
`;

/**
 * Fragment shader for {@link GridFloor} using energy-conserving screen-space
 * pristine-grid filtering, anti-moiré Nyquist suppression, X/Z axis lines,
 * configurable radial fade, and camera-depth far fade.
 *
 * Debugging tips (temporarily assign to `fragColor` at the end of `main()`):
 * - Floor XZ cells:  `fragColor = vec4(fract(vFloorXZ / uCellSize), 0.0, 1.0);`
 * - Radial fade:     `fragColor = vec4(vec3(radialFade), 1.0);`
 * - Camera far fade: `fragColor = vec4(vec3(farFade), 1.0);`
 * - Combined fade:   `fragColor = vec4(vec3(totalFade), 1.0);`
 */
export const GRID_FRAGMENT_SHADER = /* glsl */ `#version 300 es
precision highp float;

in vec2 vFloorXZ;
in float vCamDepth;

uniform float uCellSize;
uniform float uMajorEvery;
uniform float uLineWidth;
uniform float uMajorLineWidth;
uniform float uAxisLineWidth;
uniform float uFadeStart;
uniform float uFadeEnd;
uniform float uFarFadeStart;
uniform float uFarFadeEnd;
uniform float uFadePower;
uniform bool uShowAxes;
uniform vec4 uFloorColor;
uniform vec4 uMinorColor;
uniform vec4 uMajorColor;
uniform vec4 uAxisXColor;
uniform vec4 uAxisZColor;
uniform float uOpacity;

out vec4 fragColor;

// Screen-space derivative length per axis using Euclidean gradient for rotation invariance.
vec2 gridDeriv(vec2 uv) {
  vec2 dx = dFdx(uv);
  vec2 dy = dFdy(uv);
  return max(vec2(length(vec2(dx.x, dy.x)), length(vec2(dx.y, dy.y))), vec2(0.0001));
}

// Energy-conserving pristine grid coverage for a given world-unit spacing and pixel width.
float pristineGrid(vec2 coord, float spacing, float lineWidthPx) {
  if (lineWidthPx <= 0.0) return 0.0;

  vec2 uv = coord / spacing;
  vec2 uvDeriv = gridDeriv(uv);

  // Distance in cell units from pixel to nearest integer grid line (0 on line, 0.5 at cell center).
  vec2 distToLine = abs(fract(uv - 0.5) - 0.5);

  // Desired half-width in cell units, clamped to >= 0.5px so sub-pixel lines attenuate smoothly.
  vec2 halfWidth = 0.5 * lineWidthPx * uvDeriv;
  vec2 drawHalfWidth = clamp(halfWidth, 0.5 * uvDeriv, vec2(0.5));
  vec2 aa = uvDeriv * 0.75;

  vec2 line = 1.0 - smoothstep(drawHalfWidth - aa, drawHalfWidth + aa, distToLine);
  // Conserve coverage for thin lines and fade cleanly before reaching Nyquist limit (0.5 cells/px).
  vec2 energy = clamp(halfWidth / drawHalfWidth, 0.0, 1.0);
  vec2 nyquist = 1.0 - smoothstep(vec2(0.18), vec2(0.48), uvDeriv);
  line *= energy * nyquist;

  return max(line.x, line.y);
}

// Single axis line mask along 'coord' (0 = on axis) with configurable screen-pixel thickness.
float axisLine(float coord, float lineWidthPx) {
  if (lineWidthPx <= 0.0) return 0.0;

  float deriv = max(length(vec2(dFdx(coord), dFdy(coord))), 0.0001);
  float halfWidth = 0.5 * lineWidthPx * deriv;
  float drawHalfWidth = max(halfWidth, 0.5 * deriv);
  float aa = deriv * 0.75;

  float mask = 1.0 - smoothstep(drawHalfWidth - aa, drawHalfWidth + aa, abs(coord));
  return mask * clamp(halfWidth / drawHalfWidth, 0.0, 1.0);
}

// Porter-Duff src OVER dst compositing in straight alpha.
vec4 blendOver(vec4 dst, vec4 src) {
  float outA = src.a + dst.a * (1.0 - src.a);
  vec3 outRGB = outA > 0.0
    ? (src.rgb * src.a + dst.rgb * dst.a * (1.0 - src.a)) / outA
    : vec3(0.0);
  return vec4(outRGB, outA);
}

void main() {
  // Step 1: Evaluate minor and major grid line masks with pristine-grid AA.
  float cell = max(uCellSize, 0.001);
  float minorMask = pristineGrid(vFloorXZ, cell, uLineWidth);
  float majorMask = uMajorEvery > 1.0
    ? pristineGrid(vFloorXZ, cell * uMajorEvery, uMajorLineWidth)
    : 0.0;

  // Step 2: Evaluate optional X-axis (z = 0) and Z-axis (x = 0) highlight lines.
  float axisXMask = uShowAxes ? axisLine(vFloorXZ.y, uAxisLineWidth) : 0.0;
  float axisZMask = uShowAxes ? axisLine(vFloorXZ.x, uAxisLineWidth) : 0.0;

  // Step 3: Composite layers: Floor tint -> Minor -> Major -> X axis -> Z axis.
  vec4 col = uFloorColor;
  col = blendOver(col, vec4(uMinorColor.rgb, uMinorColor.a * minorMask));
  col = blendOver(col, vec4(uMajorColor.rgb, uMajorColor.a * majorMask));
  col = blendOver(col, vec4(uAxisXColor.rgb, uAxisXColor.a * axisXMask));
  col = blendOver(col, vec4(uAxisZColor.rgb, uAxisZColor.a * axisZMask));

  // Step 4: Compute radial fade around the floor center.
  float power = max(uFadePower, 0.01);
  float dist = length(vFloorXZ);
  float radialT = uFadeEnd > uFadeStart
    ? smoothstep(uFadeStart, uFadeEnd, dist)
    : step(uFadeEnd, dist);
  float radialFade = pow(1.0 - radialT, power);

  // Step 5: Compute camera-distance far fade in perspective mode (vCamDepth == 1 in ortho).
  float farFade = uFarFadeEnd > uFarFadeStart
    ? pow(1.0 - smoothstep(uFarFadeStart, uFarFadeEnd, vCamDepth), power)
    : 1.0;

  // Step 6: Combine fades and master opacity; discard fully transparent pixels.
  float totalFade = radialFade * farFade;
  col.a *= totalFade * uOpacity;
  if (col.a <= 0.001) {
    discard;
  }

  fragColor = col;
}
`;

const gridProgramCache = new WeakMap<GLContext, Program>();

/**
 * Returns the shared WebGL2 grid-floor shader program cached per GLContext.
 */
export function getGridProgram(ctx: GLContext): Program {
  let program = gridProgramCache.get(ctx);
  if (!program) {
    program = ctx.program(GRID_VERTEX_SHADER, GRID_FRAGMENT_SHADER);
    gridProgramCache.set(ctx, program);
  }
  return program;
}
