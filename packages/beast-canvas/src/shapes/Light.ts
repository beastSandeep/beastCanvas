import { createNumberSignal, NumberSignal, SignalProp } from "../animation/signal";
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
  readonly radius: NumberSignal<this>;
  readonly intensity: NumberSignal<this>;
  readonly falloff: NumberSignal<this>;
  readonly coneAngle: NumberSignal<this>;
  readonly coneSoftness: NumberSignal<this>;
  direction: [number, number, number];
  castShadow: boolean;
  readonly shadowBias: NumberSignal<this>;
  showBulb: boolean;
  showGlow: boolean;
  private mvp = new Matrix4();

  /**
   * Creates a new `Light`.
   *
   * **Options**
   * - `kind?`: Light type: `"point"`, `"spot"`, or `"directional"` (defaults to `"point"`).
   * - `radius?`: Light falloff radius in local units (defaults to `260`).
   * - `intensity?`: Light brightness multiplier (defaults to `1.0`).
   * - `color?`: Light color (solid hex, `rgb()`, `Color`, or reactive getter). Defaults to `"#ffe8a3"`.
   * - `falloff?`: Attenuation curve exponent (`1` = soft, `2` = natural, `4` = tight). Defaults to `2.0`.
   * - `coneAngle?`: Cone half-angle in degrees when `kind === "spot"` (defaults to `32`).
   * - `coneSoftness?`: Smooth penumbra edge softness for `"spot"` lights (`0..1`, defaults to `0.25`).
   * - `direction?`: World-space direction vector for `"directional"` or `"spot"` lights.
   * - `castShadow?`: Cast real-time PCF shadows onto 3D meshes (`directional` / `spot`, defaults to `false`).
   * - `shadowBias?`: Depth bias preventing shadow acne (defaults to `0.0025`).
   * - `showBulb?`: Render a subtle bright center emitter core (defaults to `true`).
   * - `showGlow?`: Draw the visible 2D additive glow halo sprite (defaults to `true`). Set to `false` to hide the light visual while keeping its real 3D Blinn-Phong shading effect on meshes.
   *
   * **Inherited from `ShapeOptions`**
   * - `blendMode?`: Composite blend mode used when drawing this shape. Default: `"normal"`
   * - `composite?`: Alias for `blendMode` matching Canvas2D `globalCompositeOperation` terminology.
   * - `fillTexture?`: Optional 2D surface texture (`Textures.marble()`, canvas, or image) applied to `Rect`, `Circle`, or `Txt`.
   * - `fillTextureRepeat?`: Optional UV repeat tiling `[rx, ry]` for `fillTexture`. Default: `[1, 1]`
   * - `mask?`: Optional mask texture or shape whose alpha/luminance clips this shape via WebGL2 FBO masking.
   * - `maskChannel?`: Which channel to sample from `mask` (defaults to `"alpha"` for `Shape` and `"luma"` for textures).
   * - `invertMask?`: When `true`, cuts a hole using the mask instead of clipping inside it. Default: `false`
   * - `shaders?`: Custom GLSL fragment shader string or `{ fragment, uniforms }` applied to this shape.
   * - `viewMode?`: Per-object 3D view mode override (`null` inherits global `renderer.viewMode`). - `"solid"` — Blinn-Phong lit shading - `"solid-wire"` — shaded solid + crisp wireframe overlay - `"wireframe"` — edge mesh only (quad-only on `Cube` & `Cylinder`) - `"vertex"` — vertex point cloud - `"normals"` — RGB surface normal debug view
   * - `material?`: Optional 3D `Material` holding PBR/Phong texture maps (`albedoMap`, `normalMap`, `roughnessMap`, `metalnessMap`, `aoMap`, `emissiveMap`, `specularMap`, `alphaMap`).
   * - `fill?`: Solid color (`"#38bdf8"`, `"rgb(56,189,248)"`), `Color.linear(...)`, `Color.radial(...)`, a `ProceduralTexture` / `Texture2D`, or reactive getter `() => Color.lerp(...)`.
   * - `stroke?`: Border / outline color or reactive getter `() => ...`.
   * - `strokeWidth?`: Outline stroke width in pixels. Default: `0`
   *
   * **Inherited from `NodeOptions`**
   * - `name?`: Human-readable label shown in Scene Graph, `BBox` overlay, and `Debug` logs.
   * - `position?`: Optional position shorthand (`[x, y?, z?]`, `{ x, y?, z? }`, `Vector2`/`Vector3`) or reactive getter `() => ...`.
   * - `polar?`: Optional polar/spherical coordinate initializer (`{ r, tX/theta/t, tY/phi, center }`), backed by `position`.
   * - `x?`: World/local X coordinate (px) or reactive getter `() => ...`. Default: `0`
   * - `y?`: World/local Y coordinate (px, +Y is up) or reactive getter `() => ...`. Default: `0`
   * - `z?`: World/local Z coordinate (+Z is toward camera) or reactive getter `() => ...`. Default: `0`
   * - `rotationX?`: Rotation around the X axis in degrees. Default: `0`
   * - `rotationY?`: Rotation around the Y axis in degrees. Default: `0`
   * - `rotationZ?`: Rotation around the Z axis in degrees (CW positive) or reactive getter `() => ...`. Default: `0`
   * - `rotation?`: Shorthand alias for `rotationZ` in degrees or reactive getter `() => ...`. Default: `0`
   * - `scale?`: Uniform scale multiplier, `[sx, sy?, sz?]`, `{ x, y?, z? }`, or 3D `Vector3`. Default: `1`
   * - `pivot?`: Local pivot (`[px, py?, pz?]`, uniform `number`, `{ x, y?, z? }`, or `Vector3`) around which rotation and scaling occur. Default: `(0, 0, 0)`
   * - `opacity?`: Opacity in `[0, 1]` or reactive getter `() => ...`. Multiplies down to all child nodes. Default: `1`
   * - `visible?`: Toggle visibility without removing from the scene graph (supports reactive `() => boolean`). Default: `true`
   * - `renderOrder?`: Draw order bias in the transparent pass (lower draws earlier, e.g. `-1`). Default: `0`
   * - `grow?`: CSS `flex-grow` weight when placed inside a `Layout` or `Group({ layout: true })`. Default: `0`
   * - `margin?`: CSS margin shorthand (`all`, `[v, h]`, or `[top, right, bottom, left]`) inside a flex layout. Default: `0`
   */
  constructor(options: LightOptions = {}) {
    super({
      renderOrder: options.renderOrder ?? 10,
      ...options,
      fill: options.color ?? options.fill ?? "#ffe8a3",
    });
    this.kind = options.kind ?? "point";
    this.radius = createNumberSignal<this>(options.radius ?? 260, this);
    this.intensity = createNumberSignal<this>(options.intensity ?? 1.0, this);
    this.falloff = createNumberSignal<this>(options.falloff ?? 2.0, this);
    this.coneAngle = createNumberSignal<this>(options.coneAngle ?? 32, this);
    this.coneSoftness = createNumberSignal<this>(options.coneSoftness ?? 0.25, this);
    this.direction = options.direction ?? [0, -0.7, -0.7];
    this.castShadow = options.castShadow ?? false;
    this.shadowBias = createNumberSignal<this>(options.shadowBias ?? 0.0025, this);
    this.showBulb = options.showBulb ?? true;
    this.showGlow = options.showGlow ?? true;
  }

  protected override getHalfSize(): [number, number] {
    const r = Math.max(24, this.radius() * 0.25);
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
      uQuadSize: this.radius() * 2,
      uColor: Color.toRGBA(this.fill() as SolidColorInput),
      uRadius: this.radius(),
      uIntensity: this.intensity(),
      uFalloff: Math.max(0.2, this.falloff()),
      uKind: this.kind === "spot" ? 1 : 0,
      uConeCos: Math.cos((Math.max(4, Math.min(89, this.coneAngle())) * Math.PI) / 180),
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
  /**
   * Creates a new `PointLight`.
   *
   * **Options**
   * - `radius?`: Light falloff radius in local units (defaults to `260`).
   * - `intensity?`: Light brightness multiplier (defaults to `1.0`).
   * - `color?`: Light color (solid hex, `rgb()`, `Color`, or reactive getter). Defaults to `"#ffe8a3"`.
   * - `falloff?`: Attenuation curve exponent (`1` = soft, `2` = natural, `4` = tight). Defaults to `2.0`.
   * - `coneAngle?`: Cone half-angle in degrees when `kind === "spot"` (defaults to `32`).
   * - `coneSoftness?`: Smooth penumbra edge softness for `"spot"` lights (`0..1`, defaults to `0.25`).
   * - `direction?`: World-space direction vector for `"directional"` or `"spot"` lights.
   * - `castShadow?`: Cast real-time PCF shadows onto 3D meshes (`directional` / `spot`, defaults to `false`).
   * - `shadowBias?`: Depth bias preventing shadow acne (defaults to `0.0025`).
   * - `showBulb?`: Render a subtle bright center emitter core (defaults to `true`).
   * - `showGlow?`: Draw the visible 2D additive glow halo sprite (defaults to `true`). Set to `false` to hide the light visual while keeping its real 3D Blinn-Phong shading effect on meshes.
   *
   * **Inherited from `NodeOptions`**
   * - `name?`: Human-readable label shown in Scene Graph, `BBox` overlay, and `Debug` logs.
   * - `x?`: World/local X coordinate (px) or reactive getter `() => ...`. Default: `0`
   * - `y?`: World/local Y coordinate (px, +Y is up) or reactive getter `() => ...`. Default: `0`
   * - `z?`: World/local Z coordinate (+Z is toward camera) or reactive getter `() => ...`. Default: `0`
   * - `rotationX?`: Rotation around the X axis in degrees. Default: `0`
   * - `rotationY?`: Rotation around the Y axis in degrees. Default: `0`
   * - `rotationZ?`: Rotation around the Z axis in degrees (CW positive) or reactive getter `() => ...`. Default: `0`
   * - `rotation?`: Shorthand alias for `rotationZ` in degrees or reactive getter `() => ...`. Default: `0`
   * - `scale?`: Uniform scale multiplier, `[sx, sy?, sz?]`, `{ x, y?, z? }`, or 3D `Vector3`. Default: `1`
   * - `pivot?`: Local pivot (`[px, py?, pz?]`, uniform `number`, `{ x, y?, z? }`, or `Vector3`) around which rotation and scaling occur. Default: `(0, 0, 0)`
   * - `opacity?`: Opacity in `[0, 1]` or reactive getter `() => ...`. Multiplies down to all child nodes. Default: `1`
   * - `visible?`: Toggle visibility without removing from the scene graph (supports reactive `() => boolean`). Default: `true`
   * - `renderOrder?`: Draw order bias in the transparent pass (lower draws earlier, e.g. `-1`). Default: `0`
   * - `grow?`: CSS `flex-grow` weight when placed inside a `Layout` or `Group({ layout: true })`. Default: `0`
   * - `margin?`: CSS margin shorthand (`all`, `[v, h]`, or `[top, right, bottom, left]`) inside a flex layout. Default: `0`
   * - `position?`: Optional position shorthand (`[x, y?, z?]`, `{ x, y?, z? }`, `Vector2`/`Vector3`) or reactive getter `() => ...`.
   * - `polar?`: Optional polar/spherical coordinate initializer (`{ r, tX/theta/t, tY/phi, center }`), backed by `position`.
   *
   * **Inherited from `ShapeOptions`**
   * - `mask?`: Optional mask texture or shape whose alpha/luminance clips this shape via WebGL2 FBO masking.
   * - `invertMask?`: When `true`, cuts a hole using the mask instead of clipping inside it. Default: `false`
   * - `blendMode?`: Composite blend mode used when drawing this shape. Default: `"normal"`
   * - `composite?`: Alias for `blendMode` matching Canvas2D `globalCompositeOperation` terminology.
   * - `fillTexture?`: Optional 2D surface texture (`Textures.marble()`, canvas, or image) applied to `Rect`, `Circle`, or `Txt`.
   * - `fillTextureRepeat?`: Optional UV repeat tiling `[rx, ry]` for `fillTexture`. Default: `[1, 1]`
   * - `maskChannel?`: Which channel to sample from `mask` (defaults to `"alpha"` for `Shape` and `"luma"` for textures).
   * - `shaders?`: Custom GLSL fragment shader string or `{ fragment, uniforms }` applied to this shape.
   * - `viewMode?`: Per-object 3D view mode override (`null` inherits global `renderer.viewMode`). - `"solid"` — Blinn-Phong lit shading - `"solid-wire"` — shaded solid + crisp wireframe overlay - `"wireframe"` — edge mesh only (quad-only on `Cube` & `Cylinder`) - `"vertex"` — vertex point cloud - `"normals"` — RGB surface normal debug view
   * - `material?`: Optional 3D `Material` holding PBR/Phong texture maps (`albedoMap`, `normalMap`, `roughnessMap`, `metalnessMap`, `aoMap`, `emissiveMap`, `specularMap`, `alphaMap`).
   * - `fill?`: Solid color (`"#38bdf8"`, `"rgb(56,189,248)"`), `Color.linear(...)`, `Color.radial(...)`, a `ProceduralTexture` / `Texture2D`, or reactive getter `() => Color.lerp(...)`.
   * - `stroke?`: Border / outline color or reactive getter `() => ...`.
   * - `strokeWidth?`: Outline stroke width in pixels. Default: `0`
   */
  constructor(options: PointLightOptions = {}) {
    super({ ...options, kind: "point" });
  }
}

/**
 * Focused cone spotlight with soft penumbra and optional PCF shadow casting.
 * Shorthand for `new Light({ kind: "spot", ... })`.
 */
export class SpotLight extends Light {
  /**
   * Creates a new `SpotLight`.
   *
   * **Options**
   * - `radius?`: Light falloff radius in local units (defaults to `260`).
   * - `intensity?`: Light brightness multiplier (defaults to `1.0`).
   * - `color?`: Light color (solid hex, `rgb()`, `Color`, or reactive getter). Defaults to `"#ffe8a3"`.
   * - `falloff?`: Attenuation curve exponent (`1` = soft, `2` = natural, `4` = tight). Defaults to `2.0`.
   * - `coneAngle?`: Cone half-angle in degrees when `kind === "spot"` (defaults to `32`).
   * - `coneSoftness?`: Smooth penumbra edge softness for `"spot"` lights (`0..1`, defaults to `0.25`).
   * - `direction?`: World-space direction vector for `"directional"` or `"spot"` lights.
   * - `castShadow?`: Cast real-time PCF shadows onto 3D meshes (`directional` / `spot`, defaults to `false`).
   * - `shadowBias?`: Depth bias preventing shadow acne (defaults to `0.0025`).
   * - `showBulb?`: Render a subtle bright center emitter core (defaults to `true`).
   * - `showGlow?`: Draw the visible 2D additive glow halo sprite (defaults to `true`). Set to `false` to hide the light visual while keeping its real 3D Blinn-Phong shading effect on meshes.
   *
   * **Inherited from `NodeOptions`**
   * - `name?`: Human-readable label shown in Scene Graph, `BBox` overlay, and `Debug` logs.
   * - `x?`: World/local X coordinate (px) or reactive getter `() => ...`. Default: `0`
   * - `y?`: World/local Y coordinate (px, +Y is up) or reactive getter `() => ...`. Default: `0`
   * - `z?`: World/local Z coordinate (+Z is toward camera) or reactive getter `() => ...`. Default: `0`
   * - `rotationX?`: Rotation around the X axis in degrees. Default: `0`
   * - `rotationY?`: Rotation around the Y axis in degrees. Default: `0`
   * - `rotationZ?`: Rotation around the Z axis in degrees (CW positive) or reactive getter `() => ...`. Default: `0`
   * - `rotation?`: Shorthand alias for `rotationZ` in degrees or reactive getter `() => ...`. Default: `0`
   * - `scale?`: Uniform scale multiplier, `[sx, sy?, sz?]`, `{ x, y?, z? }`, or 3D `Vector3`. Default: `1`
   * - `pivot?`: Local pivot (`[px, py?, pz?]`, uniform `number`, `{ x, y?, z? }`, or `Vector3`) around which rotation and scaling occur. Default: `(0, 0, 0)`
   * - `opacity?`: Opacity in `[0, 1]` or reactive getter `() => ...`. Multiplies down to all child nodes. Default: `1`
   * - `visible?`: Toggle visibility without removing from the scene graph (supports reactive `() => boolean`). Default: `true`
   * - `renderOrder?`: Draw order bias in the transparent pass (lower draws earlier, e.g. `-1`). Default: `0`
   * - `grow?`: CSS `flex-grow` weight when placed inside a `Layout` or `Group({ layout: true })`. Default: `0`
   * - `margin?`: CSS margin shorthand (`all`, `[v, h]`, or `[top, right, bottom, left]`) inside a flex layout. Default: `0`
   * - `position?`: Optional position shorthand (`[x, y?, z?]`, `{ x, y?, z? }`, `Vector2`/`Vector3`) or reactive getter `() => ...`.
   * - `polar?`: Optional polar/spherical coordinate initializer (`{ r, tX/theta/t, tY/phi, center }`), backed by `position`.
   *
   * **Inherited from `ShapeOptions`**
   * - `mask?`: Optional mask texture or shape whose alpha/luminance clips this shape via WebGL2 FBO masking.
   * - `invertMask?`: When `true`, cuts a hole using the mask instead of clipping inside it. Default: `false`
   * - `blendMode?`: Composite blend mode used when drawing this shape. Default: `"normal"`
   * - `composite?`: Alias for `blendMode` matching Canvas2D `globalCompositeOperation` terminology.
   * - `fillTexture?`: Optional 2D surface texture (`Textures.marble()`, canvas, or image) applied to `Rect`, `Circle`, or `Txt`.
   * - `fillTextureRepeat?`: Optional UV repeat tiling `[rx, ry]` for `fillTexture`. Default: `[1, 1]`
   * - `maskChannel?`: Which channel to sample from `mask` (defaults to `"alpha"` for `Shape` and `"luma"` for textures).
   * - `shaders?`: Custom GLSL fragment shader string or `{ fragment, uniforms }` applied to this shape.
   * - `viewMode?`: Per-object 3D view mode override (`null` inherits global `renderer.viewMode`). - `"solid"` — Blinn-Phong lit shading - `"solid-wire"` — shaded solid + crisp wireframe overlay - `"wireframe"` — edge mesh only (quad-only on `Cube` & `Cylinder`) - `"vertex"` — vertex point cloud - `"normals"` — RGB surface normal debug view
   * - `material?`: Optional 3D `Material` holding PBR/Phong texture maps (`albedoMap`, `normalMap`, `roughnessMap`, `metalnessMap`, `aoMap`, `emissiveMap`, `specularMap`, `alphaMap`).
   * - `fill?`: Solid color (`"#38bdf8"`, `"rgb(56,189,248)"`), `Color.linear(...)`, `Color.radial(...)`, a `ProceduralTexture` / `Texture2D`, or reactive getter `() => Color.lerp(...)`.
   * - `stroke?`: Border / outline color or reactive getter `() => ...`.
   * - `strokeWidth?`: Outline stroke width in pixels. Default: `0`
   */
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
  /**
   * Creates a new `DirectionalLight`.
   *
   * **Options**
   * - `radius?`: Light falloff radius in local units (defaults to `260`).
   * - `intensity?`: Light brightness multiplier (defaults to `1.0`).
   * - `color?`: Light color (solid hex, `rgb()`, `Color`, or reactive getter). Defaults to `"#ffe8a3"`.
   * - `falloff?`: Attenuation curve exponent (`1` = soft, `2` = natural, `4` = tight). Defaults to `2.0`.
   * - `coneAngle?`: Cone half-angle in degrees when `kind === "spot"` (defaults to `32`).
   * - `coneSoftness?`: Smooth penumbra edge softness for `"spot"` lights (`0..1`, defaults to `0.25`).
   * - `direction?`: World-space direction vector for `"directional"` or `"spot"` lights.
   * - `castShadow?`: Cast real-time PCF shadows onto 3D meshes (`directional` / `spot`, defaults to `false`).
   * - `shadowBias?`: Depth bias preventing shadow acne (defaults to `0.0025`).
   * - `showBulb?`: Render a subtle bright center emitter core (defaults to `true`).
   * - `showGlow?`: Draw the visible 2D additive glow halo sprite (defaults to `true`). Set to `false` to hide the light visual while keeping its real 3D Blinn-Phong shading effect on meshes.
   *
   * **Inherited from `NodeOptions`**
   * - `name?`: Human-readable label shown in Scene Graph, `BBox` overlay, and `Debug` logs.
   * - `x?`: World/local X coordinate (px) or reactive getter `() => ...`. Default: `0`
   * - `y?`: World/local Y coordinate (px, +Y is up) or reactive getter `() => ...`. Default: `0`
   * - `z?`: World/local Z coordinate (+Z is toward camera) or reactive getter `() => ...`. Default: `0`
   * - `rotationX?`: Rotation around the X axis in degrees. Default: `0`
   * - `rotationY?`: Rotation around the Y axis in degrees. Default: `0`
   * - `rotationZ?`: Rotation around the Z axis in degrees (CW positive) or reactive getter `() => ...`. Default: `0`
   * - `rotation?`: Shorthand alias for `rotationZ` in degrees or reactive getter `() => ...`. Default: `0`
   * - `scale?`: Uniform scale multiplier, `[sx, sy?, sz?]`, `{ x, y?, z? }`, or 3D `Vector3`. Default: `1`
   * - `pivot?`: Local pivot (`[px, py?, pz?]`, uniform `number`, `{ x, y?, z? }`, or `Vector3`) around which rotation and scaling occur. Default: `(0, 0, 0)`
   * - `opacity?`: Opacity in `[0, 1]` or reactive getter `() => ...`. Multiplies down to all child nodes. Default: `1`
   * - `visible?`: Toggle visibility without removing from the scene graph (supports reactive `() => boolean`). Default: `true`
   * - `renderOrder?`: Draw order bias in the transparent pass (lower draws earlier, e.g. `-1`). Default: `0`
   * - `grow?`: CSS `flex-grow` weight when placed inside a `Layout` or `Group({ layout: true })`. Default: `0`
   * - `margin?`: CSS margin shorthand (`all`, `[v, h]`, or `[top, right, bottom, left]`) inside a flex layout. Default: `0`
   * - `position?`: Optional position shorthand (`[x, y?, z?]`, `{ x, y?, z? }`, `Vector2`/`Vector3`) or reactive getter `() => ...`.
   * - `polar?`: Optional polar/spherical coordinate initializer (`{ r, tX/theta/t, tY/phi, center }`), backed by `position`.
   *
   * **Inherited from `ShapeOptions`**
   * - `mask?`: Optional mask texture or shape whose alpha/luminance clips this shape via WebGL2 FBO masking.
   * - `invertMask?`: When `true`, cuts a hole using the mask instead of clipping inside it. Default: `false`
   * - `blendMode?`: Composite blend mode used when drawing this shape. Default: `"normal"`
   * - `composite?`: Alias for `blendMode` matching Canvas2D `globalCompositeOperation` terminology.
   * - `fillTexture?`: Optional 2D surface texture (`Textures.marble()`, canvas, or image) applied to `Rect`, `Circle`, or `Txt`.
   * - `fillTextureRepeat?`: Optional UV repeat tiling `[rx, ry]` for `fillTexture`. Default: `[1, 1]`
   * - `maskChannel?`: Which channel to sample from `mask` (defaults to `"alpha"` for `Shape` and `"luma"` for textures).
   * - `shaders?`: Custom GLSL fragment shader string or `{ fragment, uniforms }` applied to this shape.
   * - `viewMode?`: Per-object 3D view mode override (`null` inherits global `renderer.viewMode`). - `"solid"` — Blinn-Phong lit shading - `"solid-wire"` — shaded solid + crisp wireframe overlay - `"wireframe"` — edge mesh only (quad-only on `Cube` & `Cylinder`) - `"vertex"` — vertex point cloud - `"normals"` — RGB surface normal debug view
   * - `material?`: Optional 3D `Material` holding PBR/Phong texture maps (`albedoMap`, `normalMap`, `roughnessMap`, `metalnessMap`, `aoMap`, `emissiveMap`, `specularMap`, `alphaMap`).
   * - `fill?`: Solid color (`"#38bdf8"`, `"rgb(56,189,248)"`), `Color.linear(...)`, `Color.radial(...)`, a `ProceduralTexture` / `Texture2D`, or reactive getter `() => Color.lerp(...)`.
   * - `stroke?`: Border / outline color or reactive getter `() => ...`.
   * - `strokeWidth?`: Outline stroke width in pixels. Default: `0`
   */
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
  readonly width: NumberSignal<this>;
  readonly height: NumberSignal<this>;

  /**
   * Creates a new `AreaLight`.
   *
   * **Options**
   * - `width?`: Soft rectangular emitter panel width in world units. Default: `260`
   * - `height?`: Soft rectangular emitter panel height in world units. Default: `160`
   * - `radius?`: Light falloff radius in local units (defaults to `260`).
   * - `intensity?`: Light brightness multiplier (defaults to `1.0`).
   * - `color?`: Light color (solid hex, `rgb()`, `Color`, or reactive getter). Defaults to `"#ffe8a3"`.
   * - `falloff?`: Attenuation curve exponent (`1` = soft, `2` = natural, `4` = tight). Defaults to `2.0`.
   * - `coneAngle?`: Cone half-angle in degrees when `kind === "spot"` (defaults to `32`).
   * - `coneSoftness?`: Smooth penumbra edge softness for `"spot"` lights (`0..1`, defaults to `0.25`).
   * - `direction?`: World-space direction vector for `"directional"` or `"spot"` lights.
   * - `castShadow?`: Cast real-time PCF shadows onto 3D meshes (`directional` / `spot`, defaults to `false`).
   * - `shadowBias?`: Depth bias preventing shadow acne (defaults to `0.0025`).
   * - `showBulb?`: Render a subtle bright center emitter core (defaults to `true`).
   * - `showGlow?`: Draw the visible 2D additive glow halo sprite (defaults to `true`). Set to `false` to hide the light visual while keeping its real 3D Blinn-Phong shading effect on meshes.
   *
   * **Inherited from `NodeOptions`**
   * - `name?`: Human-readable label shown in Scene Graph, `BBox` overlay, and `Debug` logs.
   * - `x?`: World/local X coordinate (px) or reactive getter `() => ...`. Default: `0`
   * - `y?`: World/local Y coordinate (px, +Y is up) or reactive getter `() => ...`. Default: `0`
   * - `z?`: World/local Z coordinate (+Z is toward camera) or reactive getter `() => ...`. Default: `0`
   * - `rotationX?`: Rotation around the X axis in degrees. Default: `0`
   * - `rotationY?`: Rotation around the Y axis in degrees. Default: `0`
   * - `rotationZ?`: Rotation around the Z axis in degrees (CW positive) or reactive getter `() => ...`. Default: `0`
   * - `rotation?`: Shorthand alias for `rotationZ` in degrees or reactive getter `() => ...`. Default: `0`
   * - `scale?`: Uniform scale multiplier, `[sx, sy?, sz?]`, `{ x, y?, z? }`, or 3D `Vector3`. Default: `1`
   * - `pivot?`: Local pivot (`[px, py?, pz?]`, uniform `number`, `{ x, y?, z? }`, or `Vector3`) around which rotation and scaling occur. Default: `(0, 0, 0)`
   * - `opacity?`: Opacity in `[0, 1]` or reactive getter `() => ...`. Multiplies down to all child nodes. Default: `1`
   * - `visible?`: Toggle visibility without removing from the scene graph (supports reactive `() => boolean`). Default: `true`
   * - `renderOrder?`: Draw order bias in the transparent pass (lower draws earlier, e.g. `-1`). Default: `0`
   * - `grow?`: CSS `flex-grow` weight when placed inside a `Layout` or `Group({ layout: true })`. Default: `0`
   * - `margin?`: CSS margin shorthand (`all`, `[v, h]`, or `[top, right, bottom, left]`) inside a flex layout. Default: `0`
   * - `position?`: Optional position shorthand (`[x, y?, z?]`, `{ x, y?, z? }`, `Vector2`/`Vector3`) or reactive getter `() => ...`.
   * - `polar?`: Optional polar/spherical coordinate initializer (`{ r, tX/theta/t, tY/phi, center }`), backed by `position`.
   *
   * **Inherited from `ShapeOptions`**
   * - `mask?`: Optional mask texture or shape whose alpha/luminance clips this shape via WebGL2 FBO masking.
   * - `invertMask?`: When `true`, cuts a hole using the mask instead of clipping inside it. Default: `false`
   * - `blendMode?`: Composite blend mode used when drawing this shape. Default: `"normal"`
   * - `composite?`: Alias for `blendMode` matching Canvas2D `globalCompositeOperation` terminology.
   * - `fillTexture?`: Optional 2D surface texture (`Textures.marble()`, canvas, or image) applied to `Rect`, `Circle`, or `Txt`.
   * - `fillTextureRepeat?`: Optional UV repeat tiling `[rx, ry]` for `fillTexture`. Default: `[1, 1]`
   * - `maskChannel?`: Which channel to sample from `mask` (defaults to `"alpha"` for `Shape` and `"luma"` for textures).
   * - `shaders?`: Custom GLSL fragment shader string or `{ fragment, uniforms }` applied to this shape.
   * - `viewMode?`: Per-object 3D view mode override (`null` inherits global `renderer.viewMode`). - `"solid"` — Blinn-Phong lit shading - `"solid-wire"` — shaded solid + crisp wireframe overlay - `"wireframe"` — edge mesh only (quad-only on `Cube` & `Cylinder`) - `"vertex"` — vertex point cloud - `"normals"` — RGB surface normal debug view
   * - `material?`: Optional 3D `Material` holding PBR/Phong texture maps (`albedoMap`, `normalMap`, `roughnessMap`, `metalnessMap`, `aoMap`, `emissiveMap`, `specularMap`, `alphaMap`).
   * - `fill?`: Solid color (`"#38bdf8"`, `"rgb(56,189,248)"`), `Color.linear(...)`, `Color.radial(...)`, a `ProceduralTexture` / `Texture2D`, or reactive getter `() => Color.lerp(...)`.
   * - `stroke?`: Border / outline color or reactive getter `() => ...`.
   * - `strokeWidth?`: Outline stroke width in pixels. Default: `0`
   */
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
    this.width = createNumberSignal<this>(width, this);
    this.height = createNumberSignal<this>(height, this);
  }
}
