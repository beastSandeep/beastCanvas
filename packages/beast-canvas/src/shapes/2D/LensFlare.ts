import { createNumberSignal, NumberSignal } from "../../animation/signal";
import { Color, SolidColorInput } from "../../core/Color";
import { GLContext } from "../../core/GLContext";
import { Matrix4 } from "../../core/math/Matrix";
import { Program } from "../../core/Program";
import { VertexArray } from "../../core/VertexArray";
import { Shape, ShapeOptions } from "../Shape";

const FLARE_VERT = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;
uniform mat4 uMVP;
uniform float uSize;

out vec2 vLocal;

void main() {
  vLocal = aPos * uSize;
  gl_Position = uMVP * vec4(vLocal, 0.0, 1.0);
}
`;

const FLARE_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 vLocal;
uniform vec4 uColor;
uniform vec4 uCoreColor;
uniform float uRadius;
uniform float uIntensity;
uniform float uHStreak;
uniform float uVStreak;
uniform float uStreakSharpness;
uniform float uOpacity;

out vec4 fragColor;

void main() {
  float r = max(uRadius, 1.0);
  vec2 p = vLocal / r;
  float dist = length(p);
  if (dist > 1.2) discard;

  // Soft exponential optical halo
  float halo = exp(-dist * 4.5) * 0.95;
  // Needle-tapered anamorphic cross streaks (thick bright core -> razor-sharp tips)
  float hSpike = exp(-abs(p.y) * uStreakSharpness) * exp(-abs(p.x) * 2.2) * uHStreak;
  float vSpike = exp(-abs(p.x) * uStreakSharpness) * exp(-abs(p.y) * 2.8) * uVStreak;
  // Hot glowing center core
  float core = exp(-dist * 18.0) * 1.6;

  float edgeFade = smoothstep(1.2, 0.72, dist);
  float energy = (halo + hSpike + vSpike + core) * uIntensity * uOpacity * edgeFade;
  if (energy <= 0.001) discard;

  vec3 col = mix(uColor.rgb, uCoreColor.rgb, clamp(core * 0.72 + (hSpike + vSpike) * 0.25, 0.0, 1.0));
  fragColor = vec4(col * energy, energy);
}
`;

interface FlareGPU {
  program: Program;
  vao: VertexArray;
}

const flareCache = new WeakMap<GLContext, FlareGPU>();

function getFlareGPU(ctx: GLContext): FlareGPU {
  let cached = flareCache.get(ctx);
  if (cached) return cached;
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
  cached = { program: ctx.program(FLARE_VERT, FLARE_FRAG), vao };
  flareCache.set(ctx, cached);
  return cached;
}

export interface LensFlareOptions extends ShapeOptions {
  /** Outer radius of the flare halo and streaks in world units. @default 380 */
  radius?: number;
  /** Primary glow/streak tint color. @default "#ff2a85" */
  color?: SolidColorInput;
  /** Hot center core color. @default "#ffffff" */
  coreColor?: SolidColorInput;
  /** Overall brightness multiplier. @default 1.5 */
  intensity?: number;
  /** Horizontal anamorphic streak multiplier. @default 1.25 */
  horizontalStreak?: number;
  /** Vertical cross streak multiplier. @default 1.0 */
  verticalStreak?: number;
  /** Streak sharpness (higher = thinner needle-like tips). @default 58 */
  streakSharpness?: number;
}

/**
 * First-class additive **LensFlare** shape with needle-tapered anamorphic cross streaks,
 * exponential radial glow halo, and hot center core — zero custom shaders required in scenes.
 */
export class LensFlare extends Shape {
  /** Animatable outer radius signal (`flare.radius()`, `flare.radius(420, 0.5)`). */
  readonly radius: NumberSignal<this>;
  color: SolidColorInput;
  coreColor: SolidColorInput;
  /** Animatable brightness multiplier signal (`flare.intensity()`, `flare.intensity(1.8, 0.25)`). */
  readonly intensity: NumberSignal<this>;
  readonly horizontalStreak: NumberSignal<this>;
  readonly verticalStreak: NumberSignal<this>;
  readonly streakSharpness: NumberSignal<this>;
  private mvp = new Matrix4();

  /**
   * Creates a new `LensFlare`.
   *
   * **Options**
   * - `radius?`: Outer radius of the flare halo and streaks in world units. Default: `380`
   * - `color?`: Primary glow/streak tint color. Default: `"#ff2a85"`
   * - `coreColor?`: Hot center core color. Default: `"#ffffff"`
   * - `intensity?`: Overall brightness multiplier. Default: `1.5`
   * - `horizontalStreak?`: Horizontal anamorphic streak multiplier. Default: `1.25`
   * - `verticalStreak?`: Vertical cross streak multiplier. Default: `1.0`
   * - `streakSharpness?`: Streak sharpness (higher = thinner needle-like tips). Default: `58`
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
  constructor(options: LensFlareOptions = {}) {
    super({
      name: options.name ?? "LensFlare",
      renderOrder: options.renderOrder ?? 20,
      ...options,
    });
    this.radius = createNumberSignal<this>(options.radius ?? 380, this);
    this.color = options.color ?? "#ff2a85";
    this.coreColor = options.coreColor ?? "#ffffff";
    this.intensity = createNumberSignal<this>(options.intensity ?? 1.5, this);
    this.horizontalStreak = createNumberSignal<this>(options.horizontalStreak ?? 1.25, this);
    this.verticalStreak = createNumberSignal<this>(options.verticalStreak ?? 1.0, this);
    this.streakSharpness = createNumberSignal<this>(options.streakSharpness ?? 58, this);
  }

  protected override getHalfSize(): [number, number] {
    const s = this.radius() * 0.5;
    return [s, s];
  }

  override draw(
    ctx: GLContext,
    model: Matrix4,
    viewProj: Matrix4,
    worldOpacity = this.opacity(),
  ): void {
    const gl = ctx.gl;
    const { program, vao } = getFlareGPU(ctx);
    this.mvp.set(viewProj).multiply(model);

    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    program.use();
    program.setUniforms({
      uMVP: this.mvp,
      uSize: this.radius() * 2.4,
      uColor: Color.toRGBA(this.color),
      uCoreColor: Color.toRGBA(this.coreColor),
      uRadius: this.radius(),
      uIntensity: this.intensity(),
      uHStreak: this.horizontalStreak(),
      uVStreak: this.verticalStreak(),
      uStreakSharpness: this.streakSharpness(),
      uOpacity: worldOpacity,
    });

    vao.bind();
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);

    gl.blendFuncSeparate(
      gl.SRC_ALPHA,
      gl.ONE_MINUS_SRC_ALPHA,
      gl.ONE,
      gl.ONE_MINUS_SRC_ALPHA,
    );
  }
}
