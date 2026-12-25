import "./latex-env";
import { mathjax } from "mathjax-full/js/mathjax.js";
import { TeX } from "mathjax-full/js/input/tex.js";
import { SVG } from "mathjax-full/js/output/svg.js";
import { liteAdaptor, LiteAdaptor } from "mathjax-full/js/adaptors/liteAdaptor.js";
import { RegisterHTMLHandler } from "mathjax-full/js/handlers/html.js";
import { AllPackages } from "mathjax-full/js/input/tex/AllPackages.js";
import type { LiteElement, LiteNode } from "mathjax-full/js/adaptors/lite/Element.js";
import type { MathDocument } from "mathjax-full/js/core/MathDocument.js";
import { clamp01 } from "../../animation/easing";
import { SignalProp } from "../../animation/signal";
import { ThreadGenerator } from "../../animation/Thread";
import { Color, SolidColorInput } from "../../core/Color";
import { GLContext } from "../../core/GLContext";
import { Matrix4 } from "../../core/math/Matrix";
import { Program } from "../../core/Program";
import { VertexArray } from "../../core/VertexArray";
import { Shape, ShapeOptions } from "../Shape";

const LATEX_VERT = `#version 300 es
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

const LATEX_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform float uOpacity;
out vec4 fragColor;
void main() {
  vec4 tex = texture(uTex, vUv);
  float alpha = tex.a * uOpacity;
  if (alpha <= 0.001) discard;
  fragColor = vec4(tex.rgb, alpha);
}
`;

export interface LatexOptions extends ShapeOptions {
  /** LaTeX expression string or reactive getter (`() => ...`). */
  tex?: SignalProp<string>;
  /** Font size in pixels (`1em = 1000` MathJax SVG units). @default 48 */
  fontSize?: number;
  /** Solid math color or reactive getter. @default "#cdd6f4" */
  fill?: SignalProp<SolidColorInput>;
  /** Padding around rendered math in pixels. @default 16 */
  padding?: number;
  /** Render in TeX display mode (`true`) or inline mode (`false`). @default true */
  display?: boolean;
}

interface LatexGPU {
  program: Program;
  vao: VertexArray;
}

const latexCache = new WeakMap<GLContext, LatexGPU>();

function getLatexGPU(ctx: GLContext): LatexGPU {
  let cached = latexCache.get(ctx);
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
  cached = { program: ctx.program(LATEX_VERT, LATEX_FRAG), vao };
  latexCache.set(ctx, cached);
  return cached;
}

// --- Lazy synchronous MathJax TeX -> SVG singleton ---

interface MathJaxEngine {
  adaptor: LiteAdaptor;
  doc: MathDocument<LiteElement, string, string>;
}

let mathJaxEngine: MathJaxEngine | null = null;

function getMathJax(): MathJaxEngine {
  if (mathJaxEngine) return mathJaxEngine;
  const adaptor = liteAdaptor();
  RegisterHTMLHandler(adaptor);
  const doc = mathjax.document("", {
    InputJax: new TeX({ packages: AllPackages }),
    // `fontCache: "none"` outputs pure self-contained `<path>` / `<rect>` geometry
    OutputJax: new SVG({ fontCache: "none" }),
  }) as unknown as MathDocument<LiteElement, string, string>;
  mathJaxEngine = { adaptor, doc };
  return mathJaxEngine;
}

// --- Direct SVG LiteElement -> Canvas2D Path2D rasterizer (100% synchronous, zero foreignObject) ---

interface PaintState {
  fill: string;
  stroke: string;
  strokeWidth: number;
}

function resolveColor(value: string | undefined, inherited: string, currentColor: string): string {
  if (!value) return inherited;
  if (value === "currentColor") return currentColor;
  return value;
}

function applySvgTransform(c2d: CanvasRenderingContext2D, raw: string | undefined): void {
  if (!raw) return;
  const re = /([a-zA-Z]+)\(([^)]*)\)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(raw)) !== null) {
    const fn = match[1];
    const args = match[2]
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    if (fn === "translate") {
      c2d.translate(args[0] ?? 0, args[1] ?? 0);
    } else if (fn === "scale") {
      const sx = args[0] ?? 1;
      c2d.scale(sx, args[1] ?? sx);
    } else if (fn === "rotate") {
      const rad = ((args[0] ?? 0) * Math.PI) / 180;
      if (args.length >= 3) {
        c2d.translate(args[1], args[2]);
        c2d.rotate(rad);
        c2d.translate(-args[1], -args[2]);
      } else {
        c2d.rotate(rad);
      }
    } else if (fn === "matrix" && args.length >= 6) {
      c2d.transform(args[0], args[1], args[2], args[3], args[4], args[5]);
    }
  }
}

function isLiteElement(node: LiteNode): node is LiteElement {
  return typeof (node as LiteElement).kind === "string" && (node as LiteElement).kind !== "#text";
}

function drawSvgElement(
  c2d: CanvasRenderingContext2D,
  el: LiteElement,
  inherited: PaintState,
  currentColor: string,
): void {
  const attrs = el.attributes ?? {};
  const paint: PaintState = {
    fill: resolveColor(attrs.fill, inherited.fill, currentColor),
    stroke: resolveColor(attrs.stroke, inherited.stroke, currentColor),
    strokeWidth:
      attrs["stroke-width"] !== undefined ? parseFloat(attrs["stroke-width"]) || 0 : inherited.strokeWidth,
  };

  c2d.save();
  applySvgTransform(c2d, attrs.transform);

  const tag = el.kind;
  if (tag === "path" && attrs.d) {
    const path = new Path2D(attrs.d);
    if (paint.fill && paint.fill !== "none") {
      c2d.fillStyle = paint.fill;
      c2d.fill(path);
    }
    if (paint.stroke && paint.stroke !== "none" && paint.strokeWidth > 0) {
      c2d.strokeStyle = paint.stroke;
      c2d.lineWidth = paint.strokeWidth;
      c2d.stroke(path);
    }
  } else if (tag === "rect") {
    const x = parseFloat(attrs.x ?? "0") || 0;
    const y = parseFloat(attrs.y ?? "0") || 0;
    const w = parseFloat(attrs.width ?? "0") || 0;
    const h = parseFloat(attrs.height ?? "0") || 0;
    if (w > 0 && h > 0) {
      if (paint.fill && paint.fill !== "none") {
        c2d.fillStyle = paint.fill;
        c2d.fillRect(x, y, w, h);
      }
      if (paint.stroke && paint.stroke !== "none" && paint.strokeWidth > 0) {
        c2d.strokeStyle = paint.stroke;
        c2d.lineWidth = paint.strokeWidth;
        c2d.strokeRect(x, y, w, h);
      }
    }
  } else if (tag === "line") {
    const x1 = parseFloat(attrs.x1 ?? "0") || 0;
    const y1 = parseFloat(attrs.y1 ?? "0") || 0;
    const x2 = parseFloat(attrs.x2 ?? "0") || 0;
    const y2 = parseFloat(attrs.y2 ?? "0") || 0;
    if (paint.stroke && paint.stroke !== "none" && paint.strokeWidth > 0) {
      c2d.beginPath();
      c2d.moveTo(x1, y1);
      c2d.lineTo(x2, y2);
      c2d.strokeStyle = paint.stroke;
      c2d.lineWidth = paint.strokeWidth;
      c2d.stroke();
    }
  } else if (tag === "g" || tag === "svg" || tag === "a") {
    for (const child of el.children) {
      if (isLiteElement(child)) {
        drawSvgElement(c2d, child, paint, currentColor);
      }
    }
  }

  c2d.restore();
}

function findSvgRoot(node: LiteNode): LiteElement | null {
  if (!isLiteElement(node)) return null;
  if (node.kind === "svg") return node;
  for (const child of node.children) {
    const found = findSvgRoot(child);
    if (found) return found;
  }
  return null;
}

function colorToCSS(color: SolidColorInput): string {
  if (typeof color === "string") return color;
  const [r, g, b, a] = Color.toRGBA(color);
  return `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a})`;
}

/**
 * 2D WebGL2 LaTeX equation shape powered by **MathJax** (`mathjax-full`).
 *
 * Converts TeX synchronously into pure MathJax SVG vector paths (`fontCache: "none"`)
 * and rasterizes them directly onto a high-DPI Canvas2D texture via `Path2D` —
 * zero webfonts, zero `foreignObject`, zero async flicker, and frame-exact export.
 *
 * Supports full TeX/LaTeX (`AllPackages`): fractions, roots, aligned matrices,
 * integrals, summations with exact centered limits, `\color`, `\mathbb`, `\mathcal`,
 * `\vec`, `\hat`, `\text`, and more.
 */
export class Latex extends Shape {
  private _tex: SignalProp<string>;
  fontSize: number;
  padding: number;
  display: boolean;

  private canvas2d: HTMLCanvasElement | null = null;
  private texture: WebGLTexture | null = null;
  private texOwner: GLContext | null = null;
  private lastKey = "";
  private logicalW = 0;
  private logicalH = 0;
  private mvp = new Matrix4();

  constructor(options: LatexOptions = {}) {
    super({
      ...options,
      fill: options.fill ?? "#cdd6f4",
    });
    this._tex = options.tex ?? "E = mc^2";
    this.fontSize = options.fontSize ?? 48;
    this.padding = options.padding ?? 16;
    this.display = options.display ?? true;
  }

  get tex(): string {
    return typeof this._tex === "function" ? this._tex() : this._tex;
  }

  set tex(value: SignalProp<string>) {
    this._tex = value;
  }

  /** Smoothly transitions the equation text to `nextTex`. */
  *edit(nextTex: string, duration = 0.8): ThreadGenerator {
    const startOpacity = this.opacity();
    let elapsed = 0;
    let swapped = false;
    while (elapsed < duration) {
      const p = clamp01(elapsed / Math.max(1e-6, duration));
      if (p < 0.5) {
        this.opacity(startOpacity * (1 - p * 2));
      } else {
        if (!swapped) {
          this._tex = nextTex;
          swapped = true;
        }
        this.opacity(startOpacity * ((p - 0.5) * 2));
      }
      elapsed += yield;
    }
    this._tex = nextTex;
    this.opacity(startOpacity);
  }

  /** Smoothly replaces `from` with `to` inside the current LaTeX string. */
  *replace(from: string, to: string, duration = 0.7): ThreadGenerator {
    yield* this.edit(this.tex.split(from).join(to), duration);
  }

  protected override getHalfSize(): [number, number] {
    return [this.logicalW * 0.5, this.logicalH * 0.5];
  }

  private ensureTexture(ctx: GLContext): void {
    const rawTex = this.tex;
    const cssFill = colorToCSS(this.fill() as SolidColorInput);
    const key = `${rawTex}|${this.fontSize}|${cssFill}|${this.padding}|${this.display ? 1 : 0}`;
    if (key === this.lastKey && this.texture && this.texOwner === ctx) return;
    this.lastKey = key;

    if (!this.canvas2d) this.canvas2d = document.createElement("canvas");
    const c2d = this.canvas2d.getContext("2d");
    if (!c2d) return;

    const { doc } = getMathJax();
    const mjxNode = doc.convert(rawTex, { display: this.display }) as LiteElement;
    const svgRoot = findSvgRoot(mjxNode);
    if (!svgRoot) return;

    const vbParts = (svgRoot.attributes.viewBox ?? "0 -750 1000 1000")
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    const vbX = vbParts[0] || 0;
    const vbY = vbParts[1] || 0;
    const vbW = Math.max(1, vbParts[2] || 1000);
    const vbH = Math.max(1, vbParts[3] || 1000);

    // MathJax SVG uses 1000 units per 1em
    const unitScale = this.fontSize / 1000;
    this.logicalW = Math.max(12, Math.ceil(vbW * unitScale + this.padding * 2));
    this.logicalH = Math.max(12, Math.ceil(vbH * unitScale + this.padding * 2));

    // High-DPI supersampling capped safely at 4096px max texture dimension
    const dpr = Math.min(3, 4096 / Math.max(this.logicalW, this.logicalH, 1));
    this.canvas2d.width = Math.max(1, Math.ceil(this.logicalW * dpr));
    this.canvas2d.height = Math.max(1, Math.ceil(this.logicalH * dpr));

    c2d.setTransform(1, 0, 0, 1, 0, 0);
    c2d.clearRect(0, 0, this.canvas2d.width, this.canvas2d.height);
    c2d.scale(dpr, dpr);
    c2d.translate(this.padding, this.padding);
    c2d.scale(unitScale, unitScale);
    c2d.translate(-vbX, -vbY);

    drawSvgElement(
      c2d,
      svgRoot,
      { fill: cssFill, stroke: "none", strokeWidth: 0 },
      cssFill,
    );

    const gl = ctx.gl;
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
  }

  override draw(
    ctx: GLContext,
    model: Matrix4,
    viewProj: Matrix4,
    worldOpacity = this.opacity(),
  ): void {
    this.ensureTexture(ctx);
    if (!this.texture) return;
    const { program, vao } = getLatexGPU(ctx);
    const gl = ctx.gl;
    this.mvp.set(viewProj).multiply(model);
    program.use();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    program.setUniforms({
      uMVP: this.mvp,
      uSize: [this.logicalW, this.logicalH],
      uTex: 0,
      uOpacity: worldOpacity,
    });
    vao.bind();
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
  }
}
