import { clamp01, Easing, EasingFn, lerp } from "../animation/easing";
import { SignalProp } from "../animation/signal";
import { ThreadGenerator } from "../animation/Thread";
import { Color, SolidColorInput } from "../core/Color";
import { GLContext } from "../core/GLContext";
import { Matrix4 } from "../core/math/Matrix";
import { Program } from "../core/Program";
import { VertexArray } from "../core/VertexArray";
import { Shape, ShapeOptions } from "./Shape";

export type LightKind = "point" | "spot" | "directional";

export interface LightOptions extends ShapeOptions {
  /** Light type: `"point"`, `"spot"`, or `"directional"` (defaults to `"point"`). */
  kind?: LightKind;
  /** Light falloff radius in local units (defaults to `260`). */
  radius?: number;
  /** Light brightness multiplier (defaults to `1.0`). */
  intensity?: number;
  /** Light color (solid hex, `rgb()`, `Color`, or reactive getter). Defaults to `"#ffe8a3"`. */
  color?: SignalProp<SolidColorInput>;
  /** Attenuation curve exponent (`1` = soft, `2` = natural, `4` = tight). Defaults to `2.0`. */
  falloff?: number;
  /** Cone half-angle in degrees when `kind === "spot"` (defaults to `32`). */
  coneAngle?: number;
  /** Smooth penumbra edge softness for `"spot"` lights (`0..1`, defaults to `0.25`). */
  coneSoftness?: number;
  /** World-space direction vector for `"directional"` or `"spot"` lights. */
  direction?: [number, number, number];
  /** Cast real-time PCF shadows onto 3D meshes (`directional` / `spot`, defaults to `false`). */
  castShadow?: boolean;
  /** Depth bias preventing shadow acne (defaults to `0.0025`). */
  shadowBias?: number;
  /** Render a subtle bright center emitter core (defaults to `true`). */
  showBulb?: boolean;
  /**
   * Draw the visible 2D additive glow halo sprite (defaults to `true`).
   * Set to `false` to hide the light visual while keeping its real 3D Blinn-Phong
   * shading effect on meshes.
   */
  showGlow?: boolean;
}

const LIGHT_VERT = /* glsl */ `#version 300 es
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

const LIGHT_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 vLocalPos;

uniform vec4 uColor;
uniform float uRadius;
uniform float uIntensity;
uniform float uFalloff;
uniform float uKind; // 0 = point, 1 = spot
uniform float uConeCos;
uniform float uShowBulb;
uniform float uOpacity;

out vec4 fragColor;

void main() {
  float dist = length(vLocalPos);
  float r = max(uRadius, 1.0);
  float normDist = clamp(dist / r, 0.0, 1.0);

  // Smooth radial attenuation (zero cleanly at edge so no hard quad border appears)
  float atten = pow(max(0.0, 1.0 - normDist), uFalloff);
  atten *= smoothstep(1.0, 0.72, normDist);

  // Spot cone mask pointing along local +Y (rotate via rotation.z)
  if (uKind > 0.5) {
    vec2 dir = dist > 1e-4 ? vLocalPos / dist : vec2(0.0, 1.0);
    float align = dot(dir, vec2(0.0, -1.0));
    float cone = smoothstep(uConeCos - 0.14, uConeCos + 0.06, align);
    atten *= cone;
  }

  // Optional bright emitter bulb core
  float bulb = 0.0;
  if (uShowBulb > 0.5) {
    bulb = smoothstep(14.0, 2.0, dist) * 0.9;
  }

  float energy = (atten + bulb) * uIntensity * uOpacity * uColor.a;
  if (energy <= 0.001) discard;

  // Slightly hot-white center for realistic emissive feel
  vec3 rgb = mix(uColor.rgb, vec3(1.0), clamp(bulb * 0.75, 0.0, 1.0));
  fragColor = vec4(rgb * energy, energy);
}
`;

interface LightGPU {
  program: Program;
  vao: VertexArray;
}

const lightCache = new WeakMap<GLContext, LightGPU>();

function getLightGPU(ctx: GLContext): LightGPU {
  let gpu = lightCache.get(ctx);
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

  gpu = { program: ctx.program(LIGHT_VERT, LIGHT_FRAG), vao };
  lightCache.set(ctx, gpu);
  return gpu;
}

/**
 * Self-contained additive WebGL2 `Light` object (`"point"` or `"spot"`).
 *
 * Illuminates shapes beneath it using real additive blending (`SRC_ALPHA, ONE`),
 * and extends `Shape` so you can animate `position`, `rotation`, `color`,
 * `intensityTo()`, and `radiusTo()` directly in `makeScene`.
 */
export class Light extends Shape {
  kind: LightKind;
  radius: number;
  intensity: number;
  falloff: number;
  coneAngle: number;
  coneSoftness: number;
  direction: [number, number, number];
  castShadow: boolean;
  shadowBias: number;
  showBulb: boolean;
  showGlow: boolean;
  private mvp = new Matrix4();

  constructor(options: LightOptions = {}) {
    super({
      renderOrder: options.renderOrder ?? 10,
      ...options,
      fill: options.color ?? options.fill ?? "#ffe8a3",
    });
    this.kind = options.kind ?? "point";
    this.radius = options.radius ?? 260;
    this.intensity = options.intensity ?? 1.0;
    this.falloff = options.falloff ?? 2.0;
    this.coneAngle = options.coneAngle ?? 32;
    this.coneSoftness = options.coneSoftness ?? 0.25;
    this.direction = options.direction ?? [0, -0.7, -0.7];
    this.castShadow = options.castShadow ?? false;
    this.shadowBias = options.shadowBias ?? 0.0025;
    this.showBulb = options.showBulb ?? true;
    this.showGlow = options.showGlow ?? true;
  }

  /** Smoothly tweens `intensity` to `target` over `duration` seconds. */
  *intensityTo(
    target: number,
    duration = 0.6,
    ease: EasingFn = Easing.easeInOutCubic,
  ): ThreadGenerator {
    const from = this.intensity;
    let elapsed = 0;
    while (elapsed < duration) {
      this.intensity = lerp(from, target, ease(clamp01(elapsed / Math.max(1e-6, duration))));
      elapsed += yield;
    }
    this.intensity = target;
  }

  /** Smoothly tweens `radius` to `target` over `duration` seconds. */
  *radiusTo(
    target: number,
    duration = 0.6,
    ease: EasingFn = Easing.easeInOutCubic,
  ): ThreadGenerator {
    const from = this.radius;
    let elapsed = 0;
    while (elapsed < duration) {
      this.radius = lerp(from, target, ease(clamp01(elapsed / Math.max(1e-6, duration))));
      elapsed += yield;
    }
    this.radius = target;
  }

  protected override getHalfSize(): [number, number] {
    const r = Math.max(24, this.radius * 0.25);
    return [r, r];
  }

  override draw(
    ctx: GLContext,
    model: Matrix4,
    viewProj: Matrix4,
    worldOpacity = this.opacity(),
  ): void {
    // Hidden glow mode: still illuminates 3D meshes via Renderer's Blinn-Phong lighting
    if (!this.showGlow) return;

    const gl = ctx.gl;
    const { program, vao } = getLightGPU(ctx);
    this.mvp.set(viewProj).multiply(model);

    // Additive blending so lights illuminate underlying geometry
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

    program.use();
    program.setUniforms({
      uMVP: this.mvp,
      uQuadSize: this.radius * 2,
      uColor: Color.toRGBA(this.fill() as SolidColorInput),
      uRadius: this.radius,
      uIntensity: this.intensity,
      uFalloff: Math.max(0.2, this.falloff),
      uKind: this.kind === "spot" ? 1 : 0,
      uConeCos: Math.cos((Math.max(4, Math.min(89, this.coneAngle)) * Math.PI) / 180),
      uShowBulb: this.showBulb ? 1 : 0,
      uOpacity: worldOpacity,
    });

    vao.bind();
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);

    // Restore standard alpha blending for subsequent shapes
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }
}

export type PointLightOptions = Omit<LightOptions, "kind">;
export type SpotLightOptions = Omit<LightOptions, "kind">;
export type DirectionalLightOptions = Omit<LightOptions, "kind">;

export interface AreaLightOptions extends Omit<LightOptions, "kind"> {
  /** Soft rectangular emitter panel width in world units. @default 260 */
  width?: number;
  /** Soft rectangular emitter panel height in world units. @default 160 */
  height?: number;
}

/**
 * Omnidirectional point light emitting equally in all directions.
 * Shorthand for `new Light({ kind: "point", ... })`.
 */
export class PointLight extends Light {
  constructor(options: PointLightOptions = {}) {
    super({ ...options, kind: "point" });
  }
}

/**
 * Focused cone spotlight with soft penumbra and optional PCF shadow casting.
 * Shorthand for `new Light({ kind: "spot", ... })`.
 */
export class SpotLight extends Light {
  constructor(options: SpotLightOptions = {}) {
    super({
      coneAngle: 32,
      coneSoftness: 0.35,
      ...options,
      kind: "spot",
    });
  }
}

/**
 * Parallel sun/key light illuminating the entire scene along `direction`.
 * Shorthand for `new Light({ kind: "directional", ... })`.
 */
export class DirectionalLight extends Light {
  constructor(options: DirectionalLightOptions = {}) {
    super({
      direction: [-0.4, -0.7, -0.6],
      showGlow: false,
      ...options,
      kind: "directional",
    });
  }
}

/**
 * Soft studio rectangular panel light (`width` × `height`) casting broad, flattering illumination.
 * Uses a wide soft-penumbra spotlight internally with gentle falloff.
 */
export class AreaLight extends Light {
  width: number;
  height: number;

  constructor(options: AreaLightOptions = {}) {
    const width = options.width ?? 260;
    const height = options.height ?? 160;
    const effectiveRadius = options.radius ?? Math.max(420, Math.hypot(width, height) * 2.1);
    super({
      coneAngle: 72,
      coneSoftness: 0.85,
      falloff: 1.35,
      direction: [0, -0.35, -1],
      showGlow: false,
      ...options,
      radius: effectiveRadius,
      kind: "spot",
    });
    this.width = width;
    this.height = height;
  }
}
