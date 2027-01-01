import { createNumberSignal, NumberSignal } from "../../animation/signal";
import { Color, SolidColorInput } from "../../core/Color";
import { GLContext } from "../../core/GLContext";
import { Matrix4 } from "../../core/math/Matrix";
import { Program } from "../../core/Program";
import { VertexArray } from "../../core/VertexArray";
import { Shape, ShapeOptions } from "../Shape";

export interface GridFloorOptions extends ShapeOptions {
  /** Total span of the XZ grid plane (defaults to `2400`). */
  size?: number;
  /** Minor cell spacing (defaults to `50`). */
  cellSize?: number;
  /** Draw a major grid line every N minor cells (defaults to `4`). */
  majorEvery?: number;
  /** Distance from local origin where the grid fades out completely. */
  fadeRadius?: number;
  minorColor?: SolidColorInput;
  majorColor?: SolidColorInput;
  axisXColor?: SolidColorInput;
  axisZColor?: SolidColorInput;
}

// ============================================================================
// Self-contained shaders for GridFloor (no shared shader files)
// ============================================================================

const GRID_VERTEX_SHADER = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPosition;

uniform mat4 uMVP;
uniform float uGridSize;

out vec2 vWorldXZ;

void main() {
  vWorldXZ = aPosition * uGridSize;
  gl_Position = uMVP * vec4(vWorldXZ.x, 0.0, vWorldXZ.y, 1.0);
}
`;

const GRID_FRAGMENT_SHADER = /* glsl */ `#version 300 es
precision highp float;

in vec2 vWorldXZ;

uniform float uCellSize;
uniform float uMajorEvery;
uniform float uFadeRadius;
uniform vec4 uMinorColor;
uniform vec4 uMajorColor;
uniform vec4 uAxisXColor;
uniform vec4 uAxisZColor;
uniform float uOpacity;

out vec4 fragColor;

float gridFactor(vec2 coord, float spacing, float thickness) {
  vec2 p = coord / spacing;
  vec2 fw = max(fwidth(p), vec2(0.0001));
  vec2 distToLine = abs(fract(p - 0.5) - 0.5);
  vec2 halfWidth = 0.5 * thickness * fw;
  vec2 lines = 1.0 - smoothstep(halfWidth - 0.5 * fw, halfWidth + 0.5 * fw, distToLine);
  // Smooth anti-moire fade before sub-pixel cells alias
  float antiMoire = 1.0 - smoothstep(0.2, 0.5, max(fw.x, fw.y));
  return max(lines.x, lines.y) * antiMoire;
}

void main() {
  float minor = gridFactor(vWorldXZ, uCellSize, 1.0);
  float major = gridFactor(vWorldXZ, uCellSize * uMajorEvery, 1.4);

  vec4 col = vec4(uMinorColor.rgb, uMinorColor.a * minor);
  if (major > 0.0) {
    float ma = uMajorColor.a * major;
    col = vec4(mix(col.rgb, uMajorColor.rgb, ma), max(col.a, ma));
  }

  vec2 axisFW = max(fwidth(vWorldXZ), vec2(0.0001));
  float zAxis = (1.0 - smoothstep(0.8, 2.0, abs(vWorldXZ.x) / axisFW.x)) * (1.0 - smoothstep(10.0, 40.0, axisFW.x));
  float xAxis = (1.0 - smoothstep(0.8, 2.0, abs(vWorldXZ.y) / axisFW.y)) * (1.0 - smoothstep(10.0, 40.0, axisFW.y));

  if (zAxis > 0.0) {
    float za = uAxisZColor.a * zAxis;
    col = vec4(mix(col.rgb, uAxisZColor.rgb, za), max(col.a, za));
  }
  if (xAxis > 0.0) {
    float xa = uAxisXColor.a * xAxis;
    col = vec4(mix(col.rgb, uAxisXColor.rgb, xa), max(col.a, xa));
  }

  float dist = length(vWorldXZ);
  float fade = 1.0 - smoothstep(uFadeRadius * 0.45, uFadeRadius, dist);
  float alpha = col.a * fade * uOpacity;
  if (alpha <= 0.001) discard;

  fragColor = vec4(col.rgb, alpha);
}
`;

interface GridGPU {
  program: Program;
  vao: VertexArray;
}

const gridCache = new WeakMap<GLContext, GridGPU>();

function getGridGPU(ctx: GLContext): GridGPU {
  let gpu = gridCache.get(ctx);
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
    program: ctx.program(GRID_VERTEX_SHADER, GRID_FRAGMENT_SHADER),
    vao,
  };
  gridCache.set(ctx, gpu);
  return gpu;
}

/**
 * Procedural anti-aliased 3D XZ grid floor with minor/major lines, X/Z axes, and distance fade.
 */
export class GridFloor extends Shape {
  readonly size: NumberSignal<this>;
  readonly cellSize: NumberSignal<this>;
  majorEvery: number;
  readonly fadeRadius: NumberSignal<this>;
  minorColor: SolidColorInput;
  majorColor: SolidColorInput;
  axisXColor: SolidColorInput;
  axisZColor: SolidColorInput;
  private mvp = new Matrix4();

  /**
   * Creates a new `GridFloor`.
   *
   * **Options**
   * - `size?`: Total span of the XZ grid plane (defaults to `2400`).
   * - `cellSize?`: Minor cell spacing (defaults to `50`).
   * - `majorEvery?`: Draw a major grid line every N minor cells (defaults to `4`).
   * - `fadeRadius?`: Distance from local origin where the grid fades out completely.
   * - `minorColor?`
   * - `majorColor?`
   * - `axisXColor?`
   * - `axisZColor?`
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
  constructor(options: GridFloorOptions = {}) {
    super({ renderOrder: -1, ...options });
    const size = options.size ?? 2400;
    this.size = createNumberSignal<this>(size, this);
    this.cellSize = createNumberSignal<this>(options.cellSize ?? 50, this);
    this.majorEvery = options.majorEvery ?? 4;
    this.fadeRadius = createNumberSignal<this>(options.fadeRadius ?? size * 0.48, this);
    this.minorColor = options.minorColor ?? [148, 163, 184, 55];
    this.majorColor = options.majorColor ?? [148, 163, 184, 120];
    this.axisXColor = options.axisXColor ?? "#ef4444";
    this.axisZColor = options.axisZColor ?? "#3b82f6";
  }

  draw(
    ctx: GLContext,
    model: Matrix4,
    viewProj: Matrix4,
    worldOpacity = this.opacity(),
  ): void {
    const { program, vao } = getGridGPU(ctx);
    this.mvp.set(viewProj).multiply(model);

    program.use();
    program.setUniforms({
      uMVP: this.mvp,
      uGridSize: this.size(),
      uCellSize: this.cellSize(),
      uMajorEvery: this.majorEvery,
      uFadeRadius: this.fadeRadius(),
      uMinorColor: Color.toRGBA(this.minorColor),
      uMajorColor: Color.toRGBA(this.majorColor),
      uAxisXColor: Color.toRGBA(this.axisXColor),
      uAxisZColor: Color.toRGBA(this.axisZColor),
      uOpacity: worldOpacity,
    });

    vao.bind();
    ctx.gl.drawElements(ctx.gl.TRIANGLES, 6, ctx.gl.UNSIGNED_SHORT, 0);
  }
}
