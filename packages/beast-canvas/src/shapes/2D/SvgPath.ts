/* eslint-disable-next-line @typescript-eslint/triple-slash-reference */
/// <reference path="../../svg-parser.d.ts" />
import { parse as parseSvgAst, type ElementNode, type Node as SvgAstNode } from "svg-parser";
import { clamp01, Easing, EasingFn } from "../../animation/easing";
import { SignalProp } from "../../animation/signal";
import { ThreadGenerator } from "../../animation/Thread";
import { Color, SolidColorInput } from "../../core/Color";
import { GLContext } from "../../core/GLContext";
import { Matrix4 } from "../../core/math/Matrix";
import { Program } from "../../core/Program";
import { VertexArray } from "../../core/VertexArray";
import { Group } from "../Group";
import { Shape, ShapeOptions } from "../Shape";

const SVG_PATH_VERT = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aUv;

uniform mat4 uMVP;
uniform vec2 uSize;

out vec2 vUv;

void main() {
  vUv = aUv;
  gl_Position = uMVP * vec4(aPos * uSize, 0.0, 1.0);
}
`;

const SVG_PATH_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
uniform sampler2D uTex;
uniform float uOpacity;

out vec4 fragColor;

void main() {
  vec4 tex = texture(uTex, vUv);
  float a = tex.a;
  if (a <= 0.015) discard;
  vec3 rgb = clamp(tex.rgb / a, 0.0, 1.0);
  float alpha = a * uOpacity;
  if (alpha <= 0.005) discard;
  fragColor = vec4(rgb, alpha);
}
`;

interface SvgPathGPU {
  program: Program;
  vao: VertexArray;
}

const svgPathCache = new WeakMap<GLContext, SvgPathGPU>();

function getSvgPathGPU(ctx: GLContext): SvgPathGPU {
  let cached = svgPathCache.get(ctx);
  if (cached) return cached;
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
  cached = { program: ctx.program(SVG_PATH_VERT, SVG_PATH_FRAG), vao };
  svgPathCache.set(ctx, cached);
  return cached;
}

export interface SvgPathOptions extends ShapeOptions {
  /** SVG path `d` attribute string (e.g. `"M10 10 L90 90"`). */
  d: string;
  /** Source SVG viewBox `[minX, minY, width, height]`. @default [0, 0, 100, 100] */
  viewBox?: [number, number, number, number];
  /** Rendered width in pixels. @default 160 */
  width?: number;
  /** Rendered height in pixels. @default 160 */
  height?: number;
  /** Fill opacity (`0..1`) independent from stroke reveal. @default 1 */
  fillOpacity?: SignalProp<number>;
  /** Progressive stroke draw (`0..1`). @default 1 */
  strokeProgress?: SignalProp<number>;
  /** High-DPI rasterization scale. @default 3 */
  resolution?: number;
}

function toCSS(color: SolidColorInput): string {
  if (typeof color === "string") return color;
  const [r, g, b, a] = Color.toRGBA(color);
  return `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a})`;
}

/**
 * Self-contained WebGL2 shape rendering a single SVG `<path d="...">` with crisp
 * `Path2D` rasterization, progressive **stroke-draw** animation (`drawStroke()`),
 * and Manim-style **`write()`** (stroke draws first, fill fades in).
 */
export class SvgPath extends Shape {
  d: string;
  viewBox: [number, number, number, number];
  width: number;
  height: number;
  resolution: number;
  private _fillOpacity: SignalProp<number>;
  private _strokeProgress: SignalProp<number>;

  private canvas2d: HTMLCanvasElement | null = null;
  private tex: WebGLTexture | null = null;
  private texOwner: GLContext | null = null;
  private lastKey = "";
  private pathLength = 1000;
  private mvp = new Matrix4();

  /**
   * Creates a new `SvgPath`.
   *
   * **Options**
   * - `d`: SVG path `d` attribute string (e.g. `"M10 10 L90 90"`).
   * - `viewBox?`: Source SVG viewBox `[minX, minY, width, height]`. Default: `[0, 0, 100, 100]`
   * - `width?`: Rendered width in pixels. Default: `160`
   * - `height?`: Rendered height in pixels. Default: `160`
   * - `fillOpacity?`: Fill opacity (`0..1`) independent from stroke reveal. Default: `1`
   * - `strokeProgress?`: Progressive stroke draw (`0..1`). Default: `1`
   * - `resolution?`: High-DPI rasterization scale. Default: `3`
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
  constructor(options: SvgPathOptions) {
    super({
      ...options,
      fill: options.fill ?? "#38bdf8",
      stroke: options.stroke ?? "#f8fafc",
      strokeWidth: options.strokeWidth ?? 2,
    });
    this.d = options.d;
    this.viewBox = options.viewBox ?? [0, 0, 100, 100];
    this.width = options.width ?? 160;
    this.height = options.height ?? 160;
    this.resolution = options.resolution ?? 3;
    this._fillOpacity = options.fillOpacity ?? 1;
    this._strokeProgress = options.strokeProgress ?? 1;
    this.measureLength();
  }

  private measureLength(): void {
    if (typeof document === "undefined") return;
    try {
      const svgEl = document.createElementNS("http://www.w3.org/2000/svg", "path");
      svgEl.setAttribute("d", this.d);
      const len = svgEl.getTotalLength();
      if (Number.isFinite(len) && len > 0) this.pathLength = len;
    } catch {
      this.pathLength = 1000;
    }
  }

  get fillOpacity(): number {
    return typeof this._fillOpacity === "function" ? this._fillOpacity() : this._fillOpacity;
  }

  set fillOpacity(value: SignalProp<number>) {
    this._fillOpacity = value;
  }

  get strokeProgress(): number {
    return typeof this._strokeProgress === "function"
      ? this._strokeProgress()
      : this._strokeProgress;
  }

  set strokeProgress(value: SignalProp<number>) {
    this._strokeProgress = value;
  }

  /** Animates only the path outline drawing from `0 → 1`. */
  *drawStroke(duration = 1.0, ease: EasingFn = Easing.easeInOutCubic): ThreadGenerator {
    this.opacity(1);
    this.fillOpacity = 0;
    this.strokeProgress = 0;
    let elapsed = 0;
    while (elapsed < duration) {
      this.strokeProgress = ease(clamp01(elapsed / Math.max(1e-6, duration)));
      elapsed += yield;
    }
    this.strokeProgress = 1;
  }

  /** Manim-style path reveal: draws stroke (`0→70%`), then fades fill in (`70→100%`). */
  *write(duration = 1.2, ease: EasingFn = Easing.easeInOutCubic): ThreadGenerator {
    this.opacity(1);
    this.fillOpacity = 0;
    this.strokeProgress = 0;
    let elapsed = 0;
    while (elapsed < duration) {
      const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
      this.strokeProgress = clamp01(p / 0.7);
      this.fillOpacity = clamp01((p - 0.6) / 0.4);
      elapsed += yield;
    }
    this.strokeProgress = 1;
    this.fillOpacity = 1;
  }

  protected override getHalfSize(): [number, number] {
    return [this.width * 0.5, this.height * 0.5];
  }

  private ensureTexture(ctx: GLContext, worldScale = 1): boolean {
    if (typeof document === "undefined" || !this.d) return false;
    const fillCss = toCSS(this.fill() as SolidColorInput);
    const strokeCss = toCSS(this.stroke());
    const fo = this.fillOpacity;
    const sp = this.strokeProgress;
    // Scale-aware oversampling (bucketed by 25% steps so small animations don't thrash)
    const targetRes = Math.min(8, Math.max(this.resolution, this.resolution * Math.max(1, worldScale)));
    const bucketRes = Math.ceil(targetRes * 2) / 2;
    const key = `${this.d}|${this.viewBox.join(",")}|${this.width}x${this.height}|${fillCss}|${strokeCss}|${this.strokeWidth()}|${fo.toFixed(3)}|${sp.toFixed(3)}|${bucketRes}`;
    if (key === this.lastKey && this.tex && this.texOwner === ctx) return true;
    this.lastKey = key;

    const pad = Math.max(4, this.strokeWidth() * 2 + 4);
    const scale = Math.min(bucketRes, 4096 / Math.max(this.width + pad * 2, this.height + pad * 2, 1));
    const pw = Math.max(4, Math.ceil((this.width + pad * 2) * scale));
    const ph = Math.max(4, Math.ceil((this.height + pad * 2) * scale));
    if (!this.canvas2d) this.canvas2d = document.createElement("canvas");
    this.canvas2d.width = pw;
    this.canvas2d.height = ph;
    const c2d = this.canvas2d.getContext("2d");
    if (!c2d) return false;

    const [vbX, vbY, vbW, vbH] = this.viewBox;
    c2d.setTransform(1, 0, 0, 1, 0, 0);
    c2d.clearRect(0, 0, pw, ph);
    c2d.scale(scale, scale);
    c2d.translate(pad, pad);
    const sx = this.width / Math.max(1e-4, vbW);
    const sy = this.height / Math.max(1e-4, vbH);
    c2d.scale(sx, sy);
    c2d.translate(-vbX, -vbY);

    const path = new Path2D(this.d);
    if (fo > 0.002) {
      c2d.save();
      c2d.globalAlpha = fo;
      c2d.fillStyle = fillCss;
      c2d.fill(path);
      c2d.restore();
    }
    const strokeRgba = Color.toRGBA(this.stroke());
    if (this.strokeWidth() > 0 && sp > 0.002 && strokeRgba[3] > 0.001) {
      c2d.save();
      c2d.strokeStyle = strokeCss;
      c2d.lineWidth = this.strokeWidth() / Math.max(1e-4, Math.min(sx, sy));
      c2d.lineCap = "round";
      c2d.lineJoin = "round";
      if (sp < 0.999) {
        c2d.setLineDash([this.pathLength * sp, this.pathLength * 2]);
      }
      c2d.stroke(path);
      c2d.restore();
    }

    const gl = ctx.gl;
    if (!this.tex || this.texOwner !== ctx) {
      this.tex = gl.createTexture();
      this.texOwner = ctx;
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.canvas2d);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return true;
  }

  override draw(
    ctx: GLContext,
    model: Matrix4,
    viewProj: Matrix4,
    worldOpacity = this.opacity(),
  ): void {
    const e = model.elements;
    const worldScale = Math.max(Math.hypot(e[0], e[1]), Math.hypot(e[4], e[5]));
    if (!this.ensureTexture(ctx, worldScale) || !this.tex) return;
    const { program, vao } = getSvgPathGPU(ctx);
    const gl = ctx.gl;
    const pad = Math.max(4, this.strokeWidth() * 2 + 4);
    this.mvp.set(viewProj).multiply(model);

    program.use();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    program.setUniforms({
      uMVP: this.mvp,
      uSize: [this.width + pad * 2, this.height + pad * 2],
      uTex: 0,
      uOpacity: worldOpacity,
    });
    vao.bind();
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
  }
}

export interface ParseSvgOptions {
  /** Target rendered width in pixels. @default 260 */
  width?: number;
  /** Target rendered height in pixels (auto-preserves aspect ratio if omitted). */
  height?: number;
  /** Default stroke width for extracted paths. @default 2.5 */
  strokeWidth?: number;
  /** Override fill color for all extracted paths. */
  fill?: SolidColorInput;
  /** Override stroke color for all extracted paths. */
  stroke?: SolidColorInput;
  /** Group name. @default "svg-group" */
  name?: string;
}

function parseInlineStyle(styleStr: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of styleStr.split(";")) {
    const idx = part.indexOf(":");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim().toLowerCase();
    const v = part.slice(idx + 1).trim();
    if (k && v) out[k] = v;
  }
  return out;
}

function getAttr(
  node: ElementNode,
  name: string,
  inherited: Record<string, string>,
): string | undefined {
  const styleRaw = typeof node.properties?.style === "string" ? node.properties.style : "";
  const styleMap = styleRaw ? parseInlineStyle(styleRaw) : {};
  if (styleMap[name] !== undefined) return styleMap[name];
  const raw = node.properties?.[name];
  if (raw !== undefined) return String(raw);
  return inherited[name];
}

function astElementToPathD(node: ElementNode): string | null {
  const tag = (node.tagName ?? "").toLowerCase();
  const p = node.properties ?? {};
  const num = (k: string, def = 0) => (p[k] !== undefined ? parseFloat(String(p[k])) || def : def);

  if (tag === "path") return p.d !== undefined ? String(p.d) : null;
  if (tag === "line") {
    return `M${num("x1")},${num("y1")} L${num("x2")},${num("y2")}`;
  }
  if (tag === "rect") {
    const x = num("x");
    const y = num("y");
    const w = num("width");
    const h = num("height");
    return `M${x},${y} h${w} v${h} h${-w} Z`;
  }
  if (tag === "circle") {
    const cx = num("cx");
    const cy = num("cy");
    const r = num("r");
    return `M${cx - r},${cy} a${r},${r} 0 1,0 ${r * 2},0 a${r},${r} 0 1,0 ${-r * 2},0`;
  }
  if (tag === "ellipse") {
    const cx = num("cx");
    const cy = num("cy");
    const rx = num("rx");
    const ry = num("ry");
    return `M${cx - rx},${cy} a${rx},${ry} 0 1,0 ${rx * 2},0 a${rx},${ry} 0 1,0 ${-rx * 2},0`;
  }
  if (tag === "polygon" || tag === "polyline") {
    const pts = String(p.points ?? "")
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (pts.length < 4) return null;
    let d = `M${pts[0]},${pts[1]}`;
    for (let i = 2; i + 1 < pts.length; i += 2) {
      d += ` L${pts[i]},${pts[i + 1]}`;
    }
    return tag === "polygon" ? `${d} Z` : d;
  }
  return null;
}

/**
 * Parses an inline `<svg>...</svg>` string into a real `Group` of individual
 * `SvgPath` nodes using **`svg-parser`** (works in both browser and Node!).
 *
 * Supports nested `<g>` inheritance (`fill`, `stroke`, `stroke-width`, inline `style`),
 * `<path>`, `<circle>`, `<rect>`, `<line>`, `<ellipse>`, `<polygon>`, and `<polyline>`.
 */
export function parseSvgToGroup(markup: string, options: ParseSvgOptions = {}): Group {
  const group = new Group({ name: options.name ?? "svg-group" });
  if (!markup || !markup.trim()) return group;

  let ast;
  try {
    ast = parseSvgAst(markup);
  } catch {
    return group;
  }

  const findSvg = (nodes: Array<SvgAstNode | string>): ElementNode | null => {
    for (const n of nodes) {
      if (typeof n === "string" || n.type !== "element") continue;
      if ((n.tagName ?? "").toLowerCase() === "svg") return n;
      const nested = findSvg(n.children);
      if (nested) return nested;
    }
    return null;
  };

  const svg = findSvg(ast.children);
  if (!svg) return group;

  const vbRaw = svg.properties?.viewBox !== undefined ? String(svg.properties.viewBox) : "";
  let viewBox: [number, number, number, number] = [0, 0, 100, 100];
  if (vbRaw) {
    const parts = vbRaw.trim().split(/[\s,]+/).map(Number);
    if (parts.length >= 4 && parts[2] > 0 && parts[3] > 0) {
      viewBox = [parts[0], parts[1], parts[2], parts[3]];
    }
  } else {
    const w = parseFloat(String(svg.properties?.width ?? "100")) || 100;
    const h = parseFloat(String(svg.properties?.height ?? "100")) || 100;
    viewBox = [0, 0, w, h];
  }

  const targetW = options.width ?? 260;
  const targetH = options.height ?? targetW * (viewBox[3] / Math.max(1e-4, viewBox[2]));
  let idx = 0;

  const walk = (node: ElementNode, inherited: Record<string, string>) => {
    const nextInherited: Record<string, string> = { ...inherited };
    for (const key of ["fill", "stroke", "stroke-width"]) {
      const val = getAttr(node, key, inherited);
      if (val !== undefined) nextInherited[key] = val;
    }

    const d = astElementToPathD(node);
    if (d) {
      const rawFill = nextInherited.fill;
      const rawStroke = nextInherited.stroke;
      const rawSw = parseFloat(nextInherited["stroke-width"] ?? "");
      const fill =
        options.fill ??
        (rawFill && rawFill !== "none" && rawFill !== "currentColor" ? rawFill : "#38bdf8");
      const stroke =
        options.stroke ??
        (rawStroke && rawStroke !== "none" && rawStroke !== "currentColor" ? rawStroke : "#f8fafc");
      const strokeWidth =
        options.strokeWidth ?? (Number.isFinite(rawSw) && rawSw > 0 ? rawSw : 2.5);

      const id = node.properties?.id !== undefined ? String(node.properties.id) : `svg-path-${idx++}`;
      group.add(
        new SvgPath({
          name: id,
          d,
          viewBox,
          width: targetW,
          height: targetH,
          fill,
          stroke,
          strokeWidth,
        }),
      );
      return;
    }

    for (const child of node.children) {
      if (typeof child !== "string" && child.type === "element") {
        walk(child, nextInherited);
      }
    }
  };

  walk(svg, {});
  return group;
}
