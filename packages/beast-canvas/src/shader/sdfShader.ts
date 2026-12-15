import { GLContext } from "../core/GLContext";
import { Matrix4 } from "../core/math/Matrix";
import { RGBA } from "../types";
import { Program } from "./Program";

/** SDF primitive discriminator (`0` = Rect, `1` = Circle, `2` = Triangle). */
export type SdfShapeType = 0 | 1 | 2;

/**
 * Uniform payload expected by {@link getSdfProgram}.
 * Covers Rect, Circle, and Triangle using one shared SDF shader program.
 */
export type SdfUniforms = {
  /** Combined viewProj * model matrix. */
  uMVP: Matrix4;
  /** Shape type: 0 = Rect, 1 = Circle, 2 = Triangle. */
  uShapeType: SdfShapeType;
  /** Expanded quad bounds `[width + pad, height + pad]` so outer stroke & AA never clip. */
  uQuadSize: [number, number];
  /** True shape bounds `[width, height]` in world/CSS units. */
  uSize: [number, number];
  /** Corner radius (Rect) or circle radius (Circle) in world/CSS units. */
  uRadius: number;
  /** Border thickness centered on the shape edge (`0` disables stroke). */
  uLineWidth: number;
  /** Fill color as normalized `[r, g, b, a]` in `0..1`. */
  uFill: RGBA;
  /** Stroke color as normalized `[r, g, b, a]` in `0..1`. */
  uStroke: RGBA;
  /** Master opacity multiplier in `0..1`. */
  uOpacity: number;
};

/**
 * Shared vertex shader for 2D SDF shapes (`Rect`, `Circle`, `Triangle`).
 * Scales the `[-0.5, +0.5]` unit quad by `uQuadSize` and passes `vLocalPos`
 * in world/CSS units to the fragment shader.
 */
export const SDF_VERTEX_SHADER = /* glsl */ `#version 300 es
precision highp float;

// Step 1: Unit quad corner in [-0.5, +0.5] at attribute slot 0.
layout(location = 0) in vec2 aPosition;

uniform mat4 uMVP;
uniform vec2 uQuadSize;

// Step 2: Unprojected local coordinate in shape-local units.
out vec2 vLocalPos;

void main() {
  vec2 localPos = aPosition * uQuadSize;
  vLocalPos = localPos;
  gl_Position = uMVP * vec4(localPos, 0.0, 1.0);
}
`;

/**
 * Shared fragment shader for 2D SDF shapes (`Rect`, `Circle`, `Triangle`)
 * with screen-space anti-aliasing and Porter-Duff `stroke OVER fill` compositing.
 *
 * Debugging tips (temporarily assign to `fragColor` at the end of `main()`):
 * - Quad bounds / UVs: `fragColor = vec4((vLocalPos / uQuadSize) + 0.5, 0.0, 1.0);`
 * - Signed distance:  `fragColor = vec4(d < 0.0 ? 0.0 : 1.0, d < 0.0 ? 1.0 : 0.0, 0.0, 1.0);`
 * - Fill vs stroke:   `fragColor = vec4(fillMask, strokeMask, 0.0, 1.0);`
 */
export const SDF_FRAGMENT_SHADER = /* glsl */ `#version 300 es
precision highp float;

in vec2 vLocalPos;

uniform int uShapeType;
uniform vec2 uSize;
uniform float uRadius;
uniform float uLineWidth;
uniform vec4 uFill;
uniform vec4 uStroke;
uniform float uOpacity;

out vec4 fragColor;

// Rounded box SDF centered at (0, 0).
float sdRoundedBox(vec2 p, vec2 halfSize, float radius) {
  vec2 q = abs(p) - (halfSize - vec2(radius));
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
}

// Circle SDF centered at (0, 0).
float sdCircle(vec2 p, float radius) {
  return length(p) - radius;
}

// Isosceles triangle SDF with apex at (0, 0) and base at y = +q.y, half-width q.x.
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
  // Step 1: Evaluate signed distance 'd' for the active shape type (< 0 inside, > 0 outside).
  float d = 0.0;
  if (uShapeType == 0) {
    vec2 halfSize = uSize * 0.5;
    float r = clamp(uRadius, 0.0, min(halfSize.x, halfSize.y));
    d = sdRoundedBox(vLocalPos, halfSize, r);
  } else if (uShapeType == 1) {
    d = sdCircle(vLocalPos, max(uRadius, 0.0));
  } else {
    // Shift Y so the triangle is vertically centered in [-uSize.y/2 .. +uSize.y/2] with apex at top.
    vec2 q = vec2(max(uSize.x * 0.5, 0.0001), max(uSize.y, 0.0001));
    vec2 triP = vec2(vLocalPos.x, q.y * 0.5 - vLocalPos.y);
    d = sdTriangleIsosceles(triP, q);
  }

  // Step 2: Screen-space anti-aliasing width (~1px regardless of zoom or 3D tilt).
  // Clamp away from 0 to avoid undefined smoothstep(edge, edge, x) behavior.
  float aa = max(0.5 * length(vec2(dFdx(d), dFdy(d))), 0.0001);

  // Step 3: Fill coverage (1 inside, smooth 1px falloff across d = 0, 0 outside).
  float fillMask = 1.0 - smoothstep(-aa, aa, d);

  // Step 4: Stroke coverage centered on d = 0 (disabled cleanly when uLineWidth <= 0).
  float strokeMask = uLineWidth > 0.0
    ? 1.0 - smoothstep(-aa, aa, abs(d) - uLineWidth * 0.5)
    : 0.0;

  // Step 5: Composite stroke OVER fill (Porter-Duff) so semi-transparent strokes
  // blend over the fill and outer AA edges keep pure stroke color without fill bleed.
  vec4 fillCol = vec4(uFill.rgb, uFill.a * fillMask);
  vec4 strokeCol = vec4(uStroke.rgb, uStroke.a * strokeMask);

  float outA = strokeCol.a + fillCol.a * (1.0 - strokeCol.a);
  vec3 outRGB = outA > 0.0
    ? (strokeCol.rgb * strokeCol.a + fillCol.rgb * fillCol.a * (1.0 - strokeCol.a)) / outA
    : vec3(0.0);

  // Step 6: Apply shape opacity and discard transparent padding corners outside the AA fringe.
  outA *= uOpacity;
  if (outA <= 0.001) {
    discard;
  }

  fragColor = vec4(outRGB, outA);
}
`;

const sdfProgramCache = new WeakMap<GLContext, Program>();

/**
 * Returns the shared WebGL2 SDF shader program cached per GLContext.
 */
export function getSdfProgram(ctx: GLContext): Program {
  let program = sdfProgramCache.get(ctx);
  if (!program) {
    program = ctx.program(SDF_VERTEX_SHADER, SDF_FRAGMENT_SHADER);
    sdfProgramCache.set(ctx, program);
  }
  return program;
}
