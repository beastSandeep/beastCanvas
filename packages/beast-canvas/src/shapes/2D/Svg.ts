import { clamp01, Easing, EasingFn, lerp } from "../../animation/easing";
import { SignalProp } from "../../animation/signal";
import { ThreadGenerator } from "../../animation/Thread";
import { Color, SolidColorInput } from "../../core/Color";
import { GLContext } from "../../core/GLContext";
import { Matrix4 } from "../../core/math/Matrix";
import { Program } from "../../core/Program";
import { VertexArray } from "../../core/VertexArray";
import { Shape, ShapeOptions } from "../Shape";
import type { MediaFit } from "./Img";

export interface SvgOptions extends ShapeOptions {
  /** Raw inline `<svg>...</svg>` markup string (or URL / data URI). */
  svg?: SignalProp<string>;
  /** Alias for `svg`: URL, data URI, or inline `<svg>...</svg>` markup. */
  src?: SignalProp<string>;
  /** Rendered width in pixels (auto-preserves `viewBox` aspect ratio). */
  width?: SignalProp<number>;
  /** Rendered height in pixels (auto-preserves `viewBox` aspect ratio). */
  height?: SignalProp<number>;
  /** Optional tint color applied via `currentColor` replacement (preserves multi-color SVGs when unset). */
  tint?: SignalProp<SolidColorInput | null>;
  /** Corner radius in pixels for SDF rounded clipping. @default 0 */
  radius?: SignalProp<number>;
  /** Scaling mode inside `[width, height]`. @default "contain" */
  fit?: MediaFit;
  /** Supersampling resolution scale for crisp rasterization (clamped to max 4096px). @default 2 */
  resolution?: number;
  /** Progressive reveal progress (`0..1`) from left-to-right for `.draw()` animations. @default 1 */
  drawProgress?: SignalProp<number>;
}

const SVG_VERT = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPosition;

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

const SVG_FRAG = /* glsl */ `#version 300 es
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
uniform int uUseTint;
uniform vec4 uTint;
uniform float uDrawProgress;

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
  // Progressive left-to-right reveal driven by svg.draw()
  if (uDrawProgress < 0.999) {
    float reveal = smoothstep(uDrawProgress + 0.04, uDrawProgress - 0.04, vUv.x);
    fillMask *= reveal;
  }
  vec4 sampleCol = vec4(0.0);
  if (uHasTex == 1) {
    vec2 uv = (vUv - 0.5) * uUVScale + 0.5;
    if (uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0) {
      sampleCol = texture(uTex, uv);
      if (uUseTint == 1) {
        sampleCol.rgb = uTint.rgb;
        sampleCol.a *= uTint.a;
      }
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

interface SvgGPU {
  program: Program;
  vao: VertexArray;
}

const svgCache = new WeakMap<GLContext, SvgGPU>();

function getSvgGPU(ctx: GLContext): SvgGPU {
  let gpu = svgCache.get(ctx);
  if (gpu) return gpu;
  const vbo = ctx.buffer(
    "vertex",
    new Float32Array([-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5]),
    "static",
  );
  const ibo = ctx.buffer("index", new Uint16Array([0, 1, 2, 0, 2, 3]), "static");
  const vao = ctx.vertexArray().setAttribute(0, { buffer: vbo, size: 2 }).setIndexBuffer(ibo);
  gpu = { program: ctx.program(SVG_VERT, SVG_FRAG), vao };
  svgCache.set(ctx, gpu);
  return gpu;
}

function parseSvgIntrinsicSize(markup: string): [number, number] {
  const wMatch = markup.match(/\bwidth\s*=\s*["']([\d.]+)/i);
  const hMatch = markup.match(/\bheight\s*=\s*["']([\d.]+)/i);
  if (wMatch && hMatch) {
    const w = parseFloat(wMatch[1]);
    const h = parseFloat(hMatch[1]);
    if (w > 0 && h > 0) return [w, h];
  }
  const vbMatch = markup.match(/\bviewBox\s*=\s*["']([^"']+)["']/i);
  if (vbMatch) {
    const parts = vbMatch[1]
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (parts.length >= 4 && parts[2] > 0 && parts[3] > 0) return [parts[2], parts[3]];
  }
  return [200, 200];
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
  return mediaAspect > boxAspect ? [1, mediaAspect / boxAspect] : [boxAspect / mediaAspect, 1];
}

function isInlineSvg(input: string): boolean {
  return input.trimStart().startsWith("<");
}

function colorToCSS(color: SolidColorInput): string {
  if (typeof color === "string") return color;
  const [r, g, b, a] = Color.toRGBA(color);
  return `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a})`;
}

/**
 * 2D WebGL2 SVG shape (`Svg`) supporting inline `<svg>...</svg>` markup,
 * SVG URLs, and data URIs. Rasterizes at high DPI onto a WebGL2 texture with
 * optional color tinting, SDF rounded corners, border strokes, and `contain`/`cover`/`fill`.
 */
export class Svg extends Shape {
  private _source: SignalProp<string>;
  private _width: SignalProp<number> | null;
  private _height: SignalProp<number> | null;
  private _tint: SignalProp<SolidColorInput | null>;
  private _radius: SignalProp<number>;
  private _drawProgress: SignalProp<number>;
  fit: MediaFit;
  resolution: number;

  private lastKey = "";
  private _loaded = false;
  private _naturalW = 200;
  private _naturalH = 200;
  private loadPromise: Promise<void> = Promise.resolve();
  private canvas2d: HTMLCanvasElement | null = null;
  private texture: WebGLTexture | null = null;
  private texOwner: GLContext | null = null;
  private texDirty = true;
  private mvp = new Matrix4();

  /**
   * Creates a new `Svg`.
   *
   * **Options**
   * - `svg?`: Raw inline `<svg>...</svg>` markup string (or URL / data URI).
   * - `src?`: Alias for `svg`: URL, data URI, or inline `<svg>...</svg>` markup.
   * - `width?`: Rendered width in pixels (auto-preserves `viewBox` aspect ratio).
   * - `height?`: Rendered height in pixels (auto-preserves `viewBox` aspect ratio).
   * - `tint?`: Optional tint color applied via `currentColor` replacement (preserves multi-color SVGs when unset).
   * - `radius?`: Corner radius in pixels for SDF rounded clipping. Default: `0`
   * - `fit?`: Scaling mode inside `[width, height]`. Default: `"contain"`
   * - `resolution?`: Supersampling resolution scale for crisp rasterization (clamped to max 4096px). Default: `2`
   * - `drawProgress?`: Progressive reveal progress (`0..1`) from left-to-right for `.draw()` animations. Default: `1`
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
  constructor(options: SvgOptions = {}) {
    super(options);
    this._source = options.svg ?? options.src ?? "";
    this._width = options.width ?? null;
    this._height = options.height ?? null;
    this._tint = options.tint ?? null;
    this._radius = options.radius ?? 0;
    this._drawProgress = options.drawProgress ?? 1;
    this.fit = options.fit ?? "contain";
    this.resolution = options.resolution ?? 2;
    this.syncSource();
  }

  get svg(): string {
    return typeof this._source === "function" ? this._source() : this._source;
  }

  set svg(value: SignalProp<string>) {
    this._source = value;
    this.syncSource();
  }

  get src(): string {
    return this.svg;
  }

  set src(value: SignalProp<string>) {
    this.svg = value;
  }

  get tint(): SolidColorInput | null {
    return typeof this._tint === "function" ? this._tint() : this._tint;
  }

  set tint(value: SignalProp<SolidColorInput | null>) {
    this._tint = value;
  }

  get width(): number {
    if (this._width !== null) {
      return typeof this._width === "function" ? this._width() : this._width;
    }
    if (this._height !== null && this._naturalH > 0) {
      const h = typeof this._height === "function" ? this._height() : this._height;
      return h * (this._naturalW / this._naturalH);
    }
    return this._naturalW;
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
    return this._naturalH;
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

  get drawProgress(): number {
    return typeof this._drawProgress === "function" ? this._drawProgress() : this._drawProgress;
  }

  set drawProgress(value: SignalProp<number>) {
    this._drawProgress = value;
  }

  /** Smoothly reveals the SVG left-to-right (`0 → 1`). */
  *drawReveal(duration = 1.0, ease: EasingFn = Easing.easeInOutCubic): ThreadGenerator {
    const prevOpacity = this.opacity();
    this.opacity(prevOpacity || 1);
    this.drawProgress = 0;
    let elapsed = 0;
    while (elapsed < duration) {
      this.drawProgress = ease(clamp01(elapsed / Math.max(1e-6, duration)));
      elapsed += yield;
    }
    this.drawProgress = 1;
    this.opacity(prevOpacity || 1);
  }

  /** Smoothly transitions the SVG `tint` color via `Color.lerp()`. */
  *tintTo(
    target: SolidColorInput,
    duration = 0.6,
    ease: EasingFn = Easing.easeInOutCubic,
  ): ThreadGenerator {
    const from = this.tint ?? "#ffffff";
    let elapsed = 0;
    while (elapsed < duration) {
      this.tint = Color.lerp(from, target, ease(clamp01(elapsed / Math.max(1e-6, duration))));
      elapsed += yield;
    }
    this.tint = target;
  }

  /** Subtle uniform attention pulse on this SVG. */
  *pulse(peakScale = 1.25, duration = 0.45): ThreadGenerator {
    const sx = this.scale.x();
    const sy = this.scale.y();
    let elapsed = 0;
    while (elapsed < duration) {
      const p = clamp01(elapsed / Math.max(1e-6, duration));
      const f = 1 + (peakScale - 1) * Math.sin(p * Math.PI);
      this.scale.set(sx * f, sy * f, this.scale.z());
      elapsed += yield;
    }
    this.scale.set(sx, sy, this.scale.z());
  }

  /** Spins the SVG cleanly around the Z axis. */
  *spin(turns = 1, duration = 1.0, ease: EasingFn = Easing.easeInOutCubic): ThreadGenerator {
    const rz = this.rotation.z();
    const target = rz + turns * 360;
    let elapsed = 0;
    while (elapsed < duration) {
      this.rotation.z(lerp(rz, target, ease(clamp01(elapsed / Math.max(1e-6, duration)))));
      elapsed += yield;
    }
    this.rotation.z(target);
  }

  /** Resolves once the SVG markup/URL finishes rasterizing. */
  whenLoaded(): Promise<void> {
    this.syncSource();
    return this.loadPromise;
  }

  protected override getHalfSize(): [number, number] {
    return [this.width * 0.5, this.height * 0.5];
  }

  private rasterizeFromImage(img: HTMLImageElement, targetW: number, targetH: number): void {
    const scale = Math.min(Math.max(1, this.resolution), 4096 / Math.max(targetW, targetH, 1));
    const pw = Math.max(1, Math.ceil(targetW * scale));
    const ph = Math.max(1, Math.ceil(targetH * scale));
    if (!this.canvas2d) this.canvas2d = document.createElement("canvas");
    this.canvas2d.width = pw;
    this.canvas2d.height = ph;
    const c2d = this.canvas2d.getContext("2d");
    if (!c2d) return;
    c2d.clearRect(0, 0, pw, ph);
    c2d.drawImage(img, 0, 0, pw, ph);
    this._loaded = true;
    this.texDirty = true;
  }

  private syncSource(): void {
    const raw = this.svg;
    const tint = this.tint;
    const tintCss = tint ? colorToCSS(tint) : "";
    const key = `${raw}|${tintCss}|${this.resolution}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    this._loaded = false;
    this.texDirty = true;

    if (!raw || typeof Image === "undefined" || typeof document === "undefined") {
      this.loadPromise = Promise.resolve();
      return;
    }

    let url = raw;
    let revokeUrl = false;
    if (isInlineSvg(raw)) {
      let markup = raw;
      if (tintCss) {
        markup = markup.replace(/currentColor/g, tintCss);
      }
      if (!/\bxmlns\s*=/.test(markup)) {
        markup = markup.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
      }
      const [iw, ih] = parseSvgIntrinsicSize(markup);
      this._naturalW = iw;
      this._naturalH = ih;
      const blob = new Blob([markup], { type: "image/svg+xml;charset=utf-8" });
      url = URL.createObjectURL(blob);
      revokeUrl = true;
    }

    const img = new Image();
    img.crossOrigin = "anonymous";
    this.loadPromise = new Promise<void>((resolve) => {
      img.onload = () => {
        if (this.lastKey !== key) {
          if (revokeUrl) URL.revokeObjectURL(url);
          return resolve();
        }
        if (!isInlineSvg(raw) && img.naturalWidth > 0 && img.naturalHeight > 0) {
          this._naturalW = img.naturalWidth;
          this._naturalH = img.naturalHeight;
        }
        const rw = Math.max(this.width, this._naturalW, 1);
        const rh = Math.max(this.height, this._naturalH, 1);
        this.rasterizeFromImage(img, rw, rh);
        if (revokeUrl) URL.revokeObjectURL(url);
        resolve();
      };
      img.onerror = () => {
        if (revokeUrl) URL.revokeObjectURL(url);
        resolve();
      };
    });
    img.src = url;
  }

  private ensureTexture(ctx: GLContext): boolean {
    this.syncSource();
    if (!this._loaded || !this.canvas2d) return false;
    const gl = ctx.gl;
    if (this.texDirty || !this.texture || this.texOwner !== ctx) {
      if (!this.texture || this.texOwner !== ctx) {
        this.texture = gl.createTexture();
        this.texOwner = ctx;
      }
      gl.bindTexture(gl.TEXTURE_2D, this.texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.canvas2d);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.texDirty = false;
    }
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
    const { program, vao } = getSvgGPU(ctx);
    const gl = ctx.gl;
    const pad = Math.max(this.strokeWidth(), 0) + 4;
    const tint = this.tint;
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
      uUseTint: tint ? 1 : 0,
      uTint: tint ? Color.toRGBA(tint) : [1, 1, 1, 1],
      uDrawProgress: this.drawProgress,
    });
    vao.bind();
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
  }
}
