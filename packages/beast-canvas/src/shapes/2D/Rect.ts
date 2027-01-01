import { createNumberSignal, NumberSignal, SignalProp } from "../../animation/signal";
import { Color, MAX_GRADIENT_STOPS } from "../../core/Color";
import { GLContext } from "../../core/GLContext";
import { Matrix4 } from "../../core/math/Matrix";
import { Program } from "../../core/Program";
import { VertexArray } from "../../core/VertexArray";
import { Shape, ShapeOptions } from "../Shape";

export interface RectOptions extends ShapeOptions {
  /** Rectangle width in world/CSS units or reactive getter `() => ...` (defaults to `100`). */
  width?: SignalProp<number>;
  /** Rectangle height in world/CSS units or reactive getter `() => ...` (defaults to `100`). */
  height?: SignalProp<number>;
  /** Corner radius in world/CSS units or reactive getter `() => ...` (`0` = sharp corners, defaults to `0`). */
  radius?: SignalProp<number>;
}

// ============================================================================
// Self-contained shaders for Rect (no shared shader files)
// ============================================================================

const RECT_VERTEX_SHADER = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPosition;

uniform mat4 uMVP;
uniform vec2 uQuadSize;

out vec2 vLocalPos;

void main() {
  vLocalPos = aPosition * uQuadSize;
  gl_Position = uMVP * vec4(vLocalPos, 0.0, 1.0);
}
`;

const RECT_FRAGMENT_SHADER = /* glsl */ `#version 300 es
precision highp float;

in vec2 vLocalPos;

uniform vec2 uSize;
uniform float uRadius;
uniform float uLineWidth;
uniform vec4 uStroke;
uniform float uOpacity;

// Solid (0) or Linear (1) / Radial (2) gradient uniforms
uniform int uGradType;
uniform int uGradStopCount;
uniform vec2 uGradFrom;
uniform vec2 uGradTo;
uniform float uGradRadius;
uniform vec4 uGradColors[${MAX_GRADIENT_STOPS}];
uniform float uGradOffsets[${MAX_GRADIENT_STOPS}];
uniform vec4 uFill;
uniform sampler2D uSurfaceTex;
uniform int uHasSurfaceTex;
uniform vec2 uTexRepeat;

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
  // 1-LSB Interleaved Gradient Noise (IGN) dither eliminates visible 8-bit banding on smooth gradients
  float dither = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  col.rgb = clamp(col.rgb + dither, 0.0, 1.0);
  return col;
}

float sdRoundedBox(vec2 p, vec2 halfSize, float radius) {
  vec2 q = abs(p) - (halfSize - vec2(radius));
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
}

void main() {
  vec2 halfSize = uSize * 0.5;
  float r = clamp(uRadius, 0.0, min(halfSize.x, halfSize.y));
  float d = sdRoundedBox(vLocalPos, halfSize, r);

  // Rotation-invariant ~1px anti-aliasing half-width
  // Full-pixel isotropic SDF anti-aliasing
  float aa = max(0.85 * length(vec2(dFdx(d), dFdy(d))), 0.3);

  vec2 normUv = vLocalPos / max(uSize, vec2(0.0001));
  vec4 fillSample = uHasSurfaceTex == 1
    ? texture(uSurfaceTex, (normUv + 0.5) * uTexRepeat)
    : evalFill(normUv);
  float fillMask = 1.0 - smoothstep(-aa, aa, d);
  float fillA = fillSample.a * fillMask;
  vec3 outRGB = fillSample.rgb;
  float outA = fillA;

  // Porter-Duff stroke OVER fill
  if (uLineWidth > 0.0 && uStroke.a > 0.0) {
    float strokeMask = 1.0 - smoothstep(-aa, aa, abs(d) - uLineWidth * 0.5);
    float strokeA = uStroke.a * strokeMask;
    outA = strokeA + fillA * (1.0 - strokeA);
    outRGB = outA > 0.0001
      ? (uStroke.rgb * strokeA + fillSample.rgb * fillA * (1.0 - strokeA)) / outA
      : vec3(0.0);
  }

  float finalAlpha = outA * uOpacity;
  if (finalAlpha <= 0.001) discard;
  fragColor = vec4(outRGB, finalAlpha);
}
`;

interface RectGPU {
  program: Program;
  vao: VertexArray;
}

const rectCache = new WeakMap<GLContext, RectGPU>();

function getRectGPU(ctx: GLContext): RectGPU {
  let gpu = rectCache.get(ctx);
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
    program: ctx.program(RECT_VERTEX_SHADER, RECT_FRAGMENT_SHADER),
    vao,
  };
  rectCache.set(ctx, gpu);
  return gpu;
}

/**
 * 2D rounded/sharp rectangle supporting solid colors, gradients (`Color.linear`/`radial`),
 * border strokes, opacity, crisp AA, and full 3D transforms with pivot points.
 */
export class Rect extends Shape {
  /** Animatable width signal (`rect.width()`, `rect.width(300)`, `yield* rect.width(300, 0.5)`). */
  readonly width: NumberSignal<this>;
  /** Animatable height signal (`rect.height()`, `rect.height(200)`, `yield* rect.height(200, 0.5)`). */
  readonly height: NumberSignal<this>;
  /** Animatable corner radius signal (`rect.radius()`, `rect.radius(24)`, `yield* rect.radius(24, 0.5)`). */
  readonly radius: NumberSignal<this>;
  private reactiveWidth: (() => number) | null = null;
  private reactiveHeight: (() => number) | null = null;
  private reactiveRadius: (() => number) | null = null;
  private mvp = new Matrix4();

  /**
   * Creates a new `Rect`.
   *
   * **Options**
   * - `width?`: Rectangle width in world/CSS units or reactive getter `() => ...` (defaults to `100`).
   * - `height?`: Rectangle height in world/CSS units or reactive getter `() => ...` (defaults to `100`).
   * - `radius?`: Corner radius in world/CSS units or reactive getter `() => ...` (`0` = sharp corners, defaults to `0`).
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
  constructor(options: RectOptions = {}) {
    super(options);
    this.reactiveWidth = typeof options.width === "function" ? options.width : null;
    this.reactiveHeight = typeof options.height === "function" ? options.height : null;
    this.reactiveRadius = typeof options.radius === "function" ? options.radius : null;
    this.width = createNumberSignal<this>(
      this.reactiveWidth ? this.reactiveWidth() : typeof options.width === "number" ? options.width : 100,
      this,
    );
    this.height = createNumberSignal<this>(
      this.reactiveHeight ? this.reactiveHeight() : typeof options.height === "number" ? options.height : 100,
      this,
    );
    this.radius = createNumberSignal<this>(
      this.reactiveRadius ? this.reactiveRadius() : typeof options.radius === "number" ? options.radius : 0,
      this,
    );
  }

  override syncReactiveProps(): void {
    super.syncReactiveProps();
    if (this.reactiveWidth) this.width(this.reactiveWidth());
    if (this.reactiveHeight) this.height(this.reactiveHeight());
    if (this.reactiveRadius) this.radius(this.reactiveRadius());
  }

  protected override getHalfSize(): [number, number] {
    return [this.width() * 0.5, this.height() * 0.5];
  }

  draw(
    ctx: GLContext,
    model: Matrix4,
    viewProj: Matrix4,
    worldOpacity = this.opacity(),
  ): void {
    const w = this.width();
    const h = this.height();
    if (w <= 0 || h <= 0) return;
    const { program, vao } = getRectGPU(ctx);
    const pad = Math.max(this.strokeWidth(), 0) + 4;
    this.mvp.set(viewProj).multiply(model);

    const hasSurfaceTex = this.bindSurfaceTexture(ctx, 1);
    program.use();
    program.setUniforms({
      uMVP: this.mvp,
      uQuadSize: [w + pad, h + pad],
      uSize: [w, h],
      uRadius: this.radius(),
      uLineWidth: this.strokeWidth(),
      uStroke: Color.toRGBA(this.stroke()),
      uOpacity: worldOpacity,
      uSurfaceTex: 1,
      uHasSurfaceTex: hasSurfaceTex ? 1 : 0,
      uTexRepeat: this.fillTextureRepeat,
      ...Color.toFillUniforms(this.fill()),
    });

    vao.bind();
    ctx.gl.drawElements(ctx.gl.TRIANGLES, 6, ctx.gl.UNSIGNED_SHORT, 0);
  }
}
