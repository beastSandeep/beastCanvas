import { SignalProp } from "../../animation/signal";
import { Color } from "../../core/Color";
import { GLContext } from "../../core/GLContext";
import { Matrix4 } from "../../core/math/Matrix";
import { Program } from "../../core/Program";
import { VertexArray } from "../../core/VertexArray";
import { Shape, ShapeOptions } from "../Shape";

export type MediaFit = "contain" | "cover" | "fill";
export type ImageSource = string | HTMLImageElement | HTMLCanvasElement | ImageBitmap | null;

export interface ImgOptions extends ShapeOptions {
  /** Image URL, data URI, `HTMLImageElement`, `HTMLCanvasElement`, `ImageBitmap`, or reactive getter. */
  src?: SignalProp<ImageSource>;
  /** Rendered width in pixels (auto-computed from aspect ratio if omitted). */
  width?: SignalProp<number>;
  /** Rendered height in pixels (auto-computed from aspect ratio if omitted). */
  height?: SignalProp<number>;
  /** Corner radius in pixels for SDF rounded clipping. @default 0 */
  radius?: SignalProp<number>;
  /** Scaling mode inside `[width, height]`. @default "contain" */
  fit?: MediaFit;
  /** CORS mode used when loading string URLs. @default "anonymous" */
  crossOrigin?: string | null;
  /** Linear (`true`) or pixelated nearest-neighbor (`false`) sampling. @default true */
  smoothing?: boolean;
}

const IMG_VERT = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPosition;
layout(location = 1) in vec2 aUv;

uniform mat4 uMVP;
uniform vec2 uQuadSize;
uniform vec2 uSize;

out vec2 vLocalPos;
out vec2 vUv;

void main() {
  vLocalPos = aPosition * uQuadSize;
  vUv = vLocalPos / max(uSize, vec2(0.0001)) + 0.5;
  vUv.y = 1.0 - vUv.y;
  gl_Position = uMVP * vec4(vLocalPos, 0.0, 1.0);
}
`;

const IMG_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 vLocalPos;
in vec2 vUv;

uniform sampler2D uTex;
uniform vec2 uSize;
uniform vec2 uUVScale;
uniform float uRadius;
uniform float uLineWidth;
uniform vec4 uStroke;
uniform float uOpacity;
uniform int uHasTex;

out vec4 fragColor;

float sdRoundedBox(vec2 p, vec2 halfSize, float radius) {
  vec2 q = abs(p) - (halfSize - vec2(radius));
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
}

void main() {
  vec2 halfSize = uSize * 0.5;
  float r = clamp(uRadius, 0.0, min(halfSize.x, halfSize.y));
  float d = sdRoundedBox(vLocalPos, halfSize, r);
  float aa = max(0.5 * length(vec2(dFdx(d), dFdy(d))), 0.0001);

  float fillMask = 1.0 - smoothstep(-aa, aa, d);
  vec4 sampleCol = vec4(0.0);
  if (uHasTex == 1) {
    vec2 uv = (vUv - 0.5) * uUVScale + 0.5;
    if (uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0) {
      sampleCol = texture(uTex, uv);
    }
  }

  float fillA = sampleCol.a * fillMask;
  vec3 outRGB = sampleCol.rgb;
  float outA = fillA;

  if (uLineWidth > 0.0 && uStroke.a > 0.0) {
    float strokeMask = 1.0 - smoothstep(-aa, aa, abs(d) - uLineWidth * 0.5);
    float strokeA = uStroke.a * strokeMask;
    outA = strokeA + fillA * (1.0 - strokeA);
    outRGB = outA > 0.0001
      ? (uStroke.rgb * strokeA + sampleCol.rgb * fillA * (1.0 - strokeA)) / outA
      : vec3(0.0);
  }

  float finalAlpha = outA * uOpacity;
  if (finalAlpha <= 0.001) discard;
  fragColor = vec4(outRGB, finalAlpha);
}
`;

interface ImgGPU {
  program: Program;
  vao: VertexArray;
}

const imgCache = new WeakMap<GLContext, ImgGPU>();

function getImgGPU(ctx: GLContext): ImgGPU {
  let gpu = imgCache.get(ctx);
  if (gpu) return gpu;
  const vbo = ctx.buffer(
    "vertex",
    new Float32Array([
      -0.5, -0.5, 0, 1,
      0.5, -0.5, 1, 1,
      0.5, 0.5, 1, 0,
      -0.5, 0.5, 0, 0,
    ]),
    "static",
  );
  const ibo = ctx.buffer("index", new Uint16Array([0, 1, 2, 0, 2, 3]), "static");
  const vao = ctx
    .vertexArray()
    .setAttribute(0, { buffer: vbo, size: 2, stride: 16, offset: 0 })
    .setAttribute(1, { buffer: vbo, size: 2, stride: 16, offset: 8 })
    .setIndexBuffer(ibo);
  vao.unbind();
  gpu = { program: ctx.program(IMG_VERT, IMG_FRAG), vao };
  imgCache.set(ctx, gpu);
  return gpu;
}

function computeUVScale(
  boxW: number,
  boxH: number,
  mediaW: number,
  mediaH: number,
  fit: MediaFit,
): [number, number] {
  if (fit === "fill" || mediaW <= 0 || mediaH <= 0 || boxW <= 0 || boxH <= 0) {
    return [1, 1];
  }
  const boxAspect = boxW / boxH;
  const mediaAspect = mediaW / mediaH;
  if (fit === "cover") {
    return mediaAspect > boxAspect ? [boxAspect / mediaAspect, 1] : [1, mediaAspect / boxAspect];
  }
  // contain
  return mediaAspect > boxAspect ? [1, mediaAspect / boxAspect] : [boxAspect / mediaAspect, 1];
}

function getSourceDims(
  src: Exclude<ImageSource, string | null>,
): [number, number] {
  if (typeof HTMLImageElement !== "undefined" && src instanceof HTMLImageElement) {
    return [src.naturalWidth || src.width, src.naturalHeight || src.height];
  }
  return [src.width, src.height];
}

/**
 * 2D WebGL2 raster image shape (`Img`) supporting URLs, `HTMLImageElement`,
 * `HTMLCanvasElement`, and `ImageBitmap` with SDF rounded corners, border strokes,
 * `contain` / `cover` / `fill` scaling, and reactive `src`.
 */
export class Img extends Shape {
  private _src: SignalProp<ImageSource>;
  private _width: SignalProp<number> | null;
  private _height: SignalProp<number> | null;
  private _radius: SignalProp<number>;
  fit: MediaFit;
  crossOrigin: string | null;
  smoothing: boolean;

  private activeSrc: ImageSource = null;
  private imgEl: HTMLImageElement | null = null;
  private _loaded = false;
  private _naturalW = 0;
  private _naturalH = 0;
  private loadPromise: Promise<void> = Promise.resolve();
  private texture: WebGLTexture | null = null;
  private texOwner: GLContext | null = null;
  private texDirty = true;
  private lastSmoothing = true;
  private mvp = new Matrix4();

  /**
   * Creates a new `Img`.
   *
   * **Options**
   * - `src?`: Image URL, data URI, `HTMLImageElement`, `HTMLCanvasElement`, `ImageBitmap`, or reactive getter.
   * - `width?`: Rendered width in pixels (auto-computed from aspect ratio if omitted).
   * - `height?`: Rendered height in pixels (auto-computed from aspect ratio if omitted).
   * - `radius?`: Corner radius in pixels for SDF rounded clipping. Default: `0`
   * - `fit?`: Scaling mode inside `[width, height]`. Default: `"contain"`
   * - `crossOrigin?`: CORS mode used when loading string URLs. Default: `"anonymous"`
   * - `smoothing?`: Linear (`true`) or pixelated nearest-neighbor (`false`) sampling. Default: `true`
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
  constructor(options: ImgOptions = {}) {
    super(options);
    this._src = options.src ?? null;
    this._width = options.width ?? null;
    this._height = options.height ?? null;
    this._radius = options.radius ?? 0;
    this.fit = options.fit ?? "contain";
    this.crossOrigin = options.crossOrigin === undefined ? "anonymous" : options.crossOrigin;
    this.smoothing = options.smoothing ?? true;
    this.syncSource();
  }

  get src(): ImageSource {
    return typeof this._src === "function" ? this._src() : this._src;
  }

  set src(value: SignalProp<ImageSource>) {
    this._src = value;
    this.syncSource();
  }

  get width(): number {
    if (this._width !== null) {
      return typeof this._width === "function" ? this._width() : this._width;
    }
    if (this._height !== null && this._naturalH > 0) {
      const h = typeof this._height === "function" ? this._height() : this._height;
      return h * (this._naturalW / this._naturalH);
    }
    return this._naturalW || 200;
  }

  set width(value: SignalProp<number>) {
    this._width = value;
  }

  get height(): number {
    if (this._height !== null) {
      return typeof this._height === "function" ? this._height() : this._height;
    }
    if (this._width !== null && this._naturalW > 0) {
      const w = typeof this._width === "function" ? this._width() : this._width;
      return w * (this._naturalH / this._naturalW);
    }
    return this._naturalH || 200;
  }

  set height(value: SignalProp<number>) {
    this._height = value;
  }

  get radius(): number {
    return typeof this._radius === "function" ? this._radius() : this._radius;
  }

  set radius(value: SignalProp<number>) {
    this._radius = value;
  }

  get loaded(): boolean {
    return this._loaded;
  }

  get naturalWidth(): number {
    return this._naturalW;
  }

  get naturalHeight(): number {
    return this._naturalH;
  }

  /** Resolves once the current image source finishes loading. */
  whenLoaded(): Promise<void> {
    this.syncSource();
    return this.loadPromise;
  }

  /** Marks the backing texture for re-upload on the next draw (useful for mutated canvas sources). */
  markTextureDirty(): this {
    this.texDirty = true;
    return this;
  }

  protected override getHalfSize(): [number, number] {
    return [this.width * 0.5, this.height * 0.5];
  }

  private syncSource(): void {
    const next = this.src;
    if (next === this.activeSrc) return;
    this.activeSrc = next;
    this._loaded = false;
    this.texDirty = true;

    if (!next) {
      this.imgEl = null;
      this._naturalW = 0;
      this._naturalH = 0;
      this.loadPromise = Promise.resolve();
      return;
    }

    if (typeof next === "string") {
      if (typeof Image === "undefined") {
        this.loadPromise = Promise.resolve();
        return;
      }
      const img = new Image();
      if (this.crossOrigin) img.crossOrigin = this.crossOrigin;
      this.imgEl = img;
      this.loadPromise = new Promise<void>((resolve) => {
        img.onload = () => {
          if (this.imgEl !== img) return resolve();
          this._naturalW = img.naturalWidth || img.width;
          this._naturalH = img.naturalHeight || img.height;
          this._loaded = true;
          this.texDirty = true;
          resolve();
        };
        img.onerror = () => resolve();
      });
      img.src = next;
      if (img.complete && img.naturalWidth > 0) {
        this._naturalW = img.naturalWidth;
        this._naturalH = img.naturalHeight;
        this._loaded = true;
        this.texDirty = true;
        this.loadPromise = Promise.resolve();
      }
      return;
    }

    this.imgEl = null;
    const [w, h] = getSourceDims(next);
    this._naturalW = w;
    this._naturalH = h;
    this._loaded = w > 0 && h > 0;
    this.loadPromise = Promise.resolve();
  }

  private ensureTexture(ctx: GLContext): boolean {
    this.syncSource();
    const uploadSource =
      typeof this.activeSrc === "string" ? this.imgEl : this.activeSrc;
    if (!uploadSource || !this._loaded) return false;

    const gl = ctx.gl;
    const needsUpload =
      this.texDirty ||
      !this.texture ||
      this.texOwner !== ctx ||
      this.lastSmoothing !== this.smoothing;

    if (!needsUpload) return true;

    if (!this.texture || this.texOwner !== ctx) {
      this.texture = gl.createTexture();
      this.texOwner = ctx;
    }
    const filter = this.smoothing ? gl.LINEAR : gl.NEAREST;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, uploadSource);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.texDirty = false;
    this.lastSmoothing = this.smoothing;
    return true;
  }

  override draw(
    ctx: GLContext,
    model: Matrix4,
    viewProj: Matrix4,
    worldOpacity = this.opacity(),
  ): void {
    const hasTex = this.ensureTexture(ctx);
    if (!hasTex && this.strokeWidth() <= 0) return;
    const w = this.width;
    const h = this.height;
    const { program, vao } = getImgGPU(ctx);
    const gl = ctx.gl;
    const pad = Math.max(this.strokeWidth(), 0) + 4;
    this.mvp.set(viewProj).multiply(model);

    program.use();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, hasTex && this.texture ? this.texture : null);
    program.setUniforms({
      uMVP: this.mvp,
      uQuadSize: [w + pad, h + pad],
      uSize: [w, h],
      uUVScale: computeUVScale(w, h, this._naturalW, this._naturalH, this.fit),
      uRadius: this.radius,
      uLineWidth: this.strokeWidth(),
      uStroke: Color.toRGBA(this.stroke()),
      uOpacity: worldOpacity,
      uTex: 0,
      uHasTex: hasTex ? 1 : 0,
    });
    vao.bind();
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
  }
}
