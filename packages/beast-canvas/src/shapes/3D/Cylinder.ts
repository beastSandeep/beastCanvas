import { createNumberSignal, NumberSignal } from "../../animation/signal";
import { Color, MAX_GRADIENT_STOPS } from "../../core/Color";
import { GLContext } from "../../core/GLContext";
import { Material, MATERIAL_GLSL } from "../../core/Material";
import { Matrix4 } from "../../core/math/Matrix";
import { Program } from "../../core/Program";
import { VertexArray } from "../../core/VertexArray";
import {
  getLightUniforms,
  LIGHTING_GLSL,
  resolveViewMode,
} from "../../renderer/Lighting";
import { Shape, ShapeOptions } from "../Shape";

export interface CylinderOptions extends ShapeOptions {
  /** Top radius (defaults to `radius` or `60`). */
  radiusTop?: number;
  /** Bottom radius (defaults to `radius` or `60`). */
  radiusBottom?: number;
  /** Uniform radius shorthand. */
  radius?: number;
  /** Cylinder height along Y (defaults to `140`). */
  height?: number;
  /** Radial segments (defaults to `32`). */
  segments?: number;
  /** Specular shininess exponent (defaults to `40`). */
  shininess?: number;
}

const CYLINDER_VERT = /* glsl */ `#version 300 es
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

const CYLINDER_FRAG = /* glsl */ `#version 300 es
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

interface CylinderGPU {
  program: Program;
  vao: VertexArray;
  wireVao: VertexArray;
  triCount: number;
  wireCount: number;
  vertCount: number;
}

const cylinderCache = new Map<string, { owner: GLContext; gpu: CylinderGPU }>();

function getCylinderGPU(
  ctx: GLContext,
  rTop: number,
  rBot: number,
  height: number,
  segments: number,
): CylinderGPU {
  const seg = Math.max(6, Math.min(96, Math.round(segments)));
  const key = `${rTop.toFixed(1)}_${rBot.toFixed(1)}_${height.toFixed(1)}_${seg}`;
  const cached = cylinderCache.get(key);
  if (cached && cached.owner === ctx) return cached.gpu;

  const verts: number[] = [];
  const tris: number[] = [];
  const halfH = height * 0.5;
  const slope = (rBot - rTop) / Math.max(height, 1e-4);

  // Side wall
  for (let i = 0; i <= seg; i++) {
    const u = i / seg;
    const th = u * Math.PI * 2;
    const c = Math.cos(th);
    const s = Math.sin(th);
    const nLen = Math.hypot(1, slope);
    const nx = c / nLen;
    const ny = slope / nLen;
    const nz = s / nLen;
    verts.push(c * rTop, halfH, s * rTop, nx, ny, nz, u, 1);
    verts.push(c * rBot, -halfH, s * rBot, nx, ny, nz, u, 0);
  }
  for (let i = 0; i < seg; i++) {
    const a = i * 2;
    // Outward CCW winding: (top_i, top_{i+1}, bot_i) and (bot_i, top_{i+1}, bot_{i+1})
    tris.push(a, a + 2, a + 1);
    tris.push(a + 1, a + 2, a + 3);
  }

  // Top cap
  if (rTop > 0.001) {
    const centerIdx = verts.length / 8;
    verts.push(0, halfH, 0, 0, 1, 0, 0.5, 0.5);
    for (let i = 0; i <= seg; i++) {
      const th = (i / seg) * Math.PI * 2;
      const c = Math.cos(th);
      const s = Math.sin(th);
      verts.push(c * rTop, halfH, s * rTop, 0, 1, 0, c * 0.5 + 0.5, s * 0.5 + 0.5);
    }
    for (let i = 0; i < seg; i++) {
      tris.push(centerIdx, centerIdx + 1 + i + 1, centerIdx + 1 + i);
    }
  }

  // Bottom cap
  if (rBot > 0.001) {
    const centerIdx = verts.length / 8;
    verts.push(0, -halfH, 0, 0, -1, 0, 0.5, 0.5);
    for (let i = 0; i <= seg; i++) {
      const th = (i / seg) * Math.PI * 2;
      const c = Math.cos(th);
      const s = Math.sin(th);
      verts.push(c * rBot, -halfH, s * rBot, 0, -1, 0, c * 0.5 + 0.5, s * 0.5 + 0.5);
    }
    for (let i = 0; i < seg; i++) {
      tris.push(centerIdx, centerIdx + 1 + i, centerIdx + 1 + i + 1);
    }
  }

  const triArr = new Uint16Array(tris);
  // Clean quad-only wireframe (vertical ribs + top/bottom rings, no diagonal slashes)
  const wireList: number[] = [];
  for (let i = 0; i < seg; i++) {
    const a = i * 2;
    wireList.push(a, a + 1); // vertical rib
    wireList.push(a, a + 2); // top ring edge
    wireList.push(a + 1, a + 3); // bottom ring edge
  }
  const wireArr = new Uint16Array(wireList);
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

  const gpu: CylinderGPU = {
    program: ctx.program(CYLINDER_VERT, CYLINDER_FRAG),
    vao,
    wireVao,
    triCount: triArr.length,
    wireCount: wireArr.length,
    vertCount: verts.length / 8,
  };
  cylinderCache.set(key, { owner: ctx, gpu });
  return gpu;
}

/**
 * 3D capped Cylinder (also supports tapered cones via `radiusTop: 0`) with real
 * multi-light Blinn-Phong shading and Solid / Wireframe / Vertex / Normals view modes.
 */
export class Cylinder extends Shape {
  readonly radiusTop: NumberSignal<this>;
  readonly radiusBottom: NumberSignal<this>;
  readonly height: NumberSignal<this>;
  segments: number;
  readonly shininess: NumberSignal<this>;
  private mvp = new Matrix4();
  private normalMatrix = new Matrix4();

  /**
   * Creates a new `Cylinder`.
   *
   * **Options**
   * - `radiusTop?`: Top radius (defaults to `radius` or `60`).
   * - `radiusBottom?`: Bottom radius (defaults to `radius` or `60`).
   * - `radius?`: Uniform radius shorthand.
   * - `height?`: Cylinder height along Y (defaults to `140`).
   * - `segments?`: Radial segments (defaults to `32`).
   * - `shininess?`: Specular shininess exponent (defaults to `40`).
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
  constructor(options: CylinderOptions = {}) {
    super(options);
    const r = options.radius ?? 60;
    this.radiusTop = createNumberSignal<this>(options.radiusTop ?? r, this);
    this.radiusBottom = createNumberSignal<this>(options.radiusBottom ?? r, this);
    this.height = createNumberSignal<this>(options.height ?? 140, this);
    this.segments = options.segments ?? 32;
    this.shininess = createNumberSignal<this>(options.shininess ?? 40, this);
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
    const gpu = getCylinderGPU(
      ctx,
      this.radiusTop(),
      this.radiusBottom(),
      this.height(),
      this.segments,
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
      uShininess: this.shininess(),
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

export interface ConeOptions extends Omit<CylinderOptions, "radiusTop" | "radiusBottom"> {
  /** Base radius of the cone (defaults to `70`). */
  radius?: number;
}

/**
 * 3D Cone primitive built on `Cylinder` (`radiusTop = 0`) with full Blinn-Phong lighting
 * and Solid / Wireframe / Vertex / Normals view modes.
 */
export class Cone extends Cylinder {
  /**
   * Creates a new `Cone`.
   *
   * **Options**
   * - `radius?`: Base radius of the cone (defaults to `70`).
   * - `height?`: Cylinder height along Y (defaults to `140`).
   * - `segments?`: Radial segments (defaults to `32`).
   * - `shininess?`: Specular shininess exponent (defaults to `40`).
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
  constructor(options: ConeOptions = {}) {
    super({
      ...options,
      radiusTop: 0,
      radiusBottom: options.radius ?? 70,
      height: options.height ?? 150,
    });
  }
}
