import { clamp01, Easing, EasingFn, lerp } from "../../animation/easing";
import { SignalProp } from "../../animation/signal";
import { ThreadGenerator } from "../../animation/Thread";
import { Color, SolidColorInput } from "../../core/Color";
import { GLContext } from "../../core/GLContext";
import { Matrix4 } from "../../core/math/Matrix";
import { Program } from "../../core/Program";
import { VertexArray } from "../../core/VertexArray";
import { Shape, ShapeOptions } from "../Shape";

const TXT_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aUv;

uniform mat4 uMVP;
uniform vec2 uSize;
uniform vec2 uAnchor;

out vec2 vUv;

void main() {
  vUv = aUv;
  // Offset by anchor so anchorY = -1 puts top edge at local y = 0 (Motion Canvas convention)
  vec2 pos = (aPos + uAnchor) * uSize;
  gl_Position = uMVP * vec4(pos, 0.0, 1.0);
}
`;

const TXT_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
uniform sampler2D uTex;
uniform sampler2D uSurfaceTex;
uniform int uHasSurfaceTex;
uniform vec2 uTexRepeat;
uniform float uOpacity;

out vec4 fragColor;

void main() {
  vec4 tex = texture(uTex, vUv);
  float alpha = tex.a * uOpacity;
  if (alpha <= 0.001) discard;
  vec3 rgb = uHasSurfaceTex == 1
    ? texture(uSurfaceTex, vUv * uTexRepeat).rgb
    : tex.rgb;
  fragColor = vec4(rgb, alpha);
}
`;

export interface TxtOptions extends ShapeOptions {
  /** Text string or reactive getter (`() => \`r = ${radius().toFixed(2)}\``). */
  text?: SignalProp<string>;
  /** Font size in CSS pixels (defaults to `48`). */
  fontSize?: number;
  /** Font weight (defaults to `700`). */
  fontWeight?: number | string;
  /** Font family (defaults to `"Inter, Roboto, system-ui, sans-serif"`). */
  fontFamily?: string;
  /** Optional custom font URL (`.woff2`, `.woff`, `.ttf`, `.otf`) auto-loaded via `FontFace`. */
  fontUrl?: string;
  /** Line-height multiplier for multi-line `\n` text (defaults to `1.25`). */
  lineHeight?: number;
  /** Horizontal text alignment for multi-line text (defaults to `"center"`). */
  textAlign?: CanvasTextAlign;
  /** Solid text color or reactive getter (`() => ...`). Defaults to `"#ffffff"`. */
  fill?: SignalProp<SolidColorInput>;
  /** Padding around text in pixels (defaults to `12`). */
  padding?: number;
  /** Vertical anchor (`0` = center, `-1` = bottom edge at `y = 0`, `1` = top edge at `y = 0`). */
  anchorY?: number;
  /** Horizontal anchor (`0` = center, `-1` = left edge at `x = 0`, `1` = right edge at `x = 0`). */
  anchorX?: number;
  /** Independent fill opacity (`0..1`, defaults to `1`). Useful for stroke-then-fill reveals. */
  fillOpacity?: SignalProp<number>;
  /** Progressive stroke reveal (`0..1`, defaults to `1`). Draws text outline left-to-right. */
  strokeProgress?: SignalProp<number>;
  /**
   * Staggered per-letter Manim `Write()` progress (`0..1`, defaults to `1`).
   * Each letter draws its stroke (0%→70%), then fades the stroke out while bringing
   * the fill in (70%→100%) with a slight left-to-right start offset.
   */
  writeProgress?: SignalProp<number>;
}

interface TxtSharedGPU {
  program: Program;
  vao: VertexArray;
}

const txtSharedCache = new WeakMap<GLContext, TxtSharedGPU>();
const loadedFonts = new Map<string, Promise<FontFace>>();
let fontRevision = 0;

function getTxtSharedGPU(ctx: GLContext): TxtSharedGPU {
  let cached = txtSharedCache.get(ctx);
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

  cached = { program: ctx.program(TXT_VERT, TXT_FRAG), vao };
  txtSharedCache.set(ctx, cached);
  return cached;
}

function colorToCSS(color: SolidColorInput): string {
  if (typeof color === "string") return color;
  const [r, g, b, a] = Color.toRGBA(color);
  return `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a})`;
}

/**
 * 2D WebGL2 text shape rendered onto a cached 2× offscreen canvas texture.
 *
 * Features:
 * - Custom webfont loading via `Txt.loadFont(family, url)` or `fontUrl` option
 * - Multi-line text (`\n`), `lineHeight`, `textAlign`
 * - Optional text outline via `stroke` + `lineWidth`
 * - Reactive `text: () => ...` and `fill: () => ...` getters
 * - Motion Canvas-style `anchorX` / `anchorY`
 */
export class Txt extends Shape {
  private _text: SignalProp<string>;
  fontSize: number;
  fontWeight: number | string;
  fontFamily: string;
  lineHeight: number;
  textAlign: CanvasTextAlign;
  padding: number;
  anchorX: number;
  anchorY: number;
  private _fillOpacity: SignalProp<number>;
  private _strokeProgress: SignalProp<number>;
  private _writeProgress: SignalProp<number>;

  private canvas2d: HTMLCanvasElement | null = null;
  private tex: WebGLTexture | null = null;
  private texOwner: GLContext | null = null;
  private lastKey = "";
  private logicalW = 0;
  private logicalH = 0;
  private mvp = new Matrix4();

  constructor(options: TxtOptions = {}) {
    super(options);
    this._text = options.text ?? "Text";
    this.fontSize = options.fontSize ?? 48;
    this.fontWeight = options.fontWeight ?? 700;
    this.fontFamily = options.fontFamily ?? "Inter, Roboto, system-ui, sans-serif";
    this.lineHeight = options.lineHeight ?? 1.25;
    this.textAlign = options.textAlign ?? "center";
    this.padding = options.padding ?? 12;
    this.anchorX = options.anchorX ?? 0;
    this.anchorY = options.anchorY ?? 0;
    this._fillOpacity = options.fillOpacity ?? 1;
    this._strokeProgress = options.strokeProgress ?? 1;
    this._writeProgress = options.writeProgress ?? 1;

    if (options.fontUrl) {
      Txt.loadFont(this.fontFamily, options.fontUrl).catch(() => {
        // Ignore font load errors silently so fallback font still renders
      });
    }
  }

  /**
   * Loads a custom font (`.woff2`, `.woff`, `.ttf`, `.otf`) via the browser `FontFace` API.
   * Safe to call multiple times — caches loaded fonts by `family|url`.
   */
  static loadFont(
    family: string,
    url: string,
    descriptors?: FontFaceDescriptors,
  ): Promise<FontFace> {
    const key = `${family}|${url}`;
    const existing = loadedFonts.get(key);
    if (existing) return existing;

    const promise = (async () => {
      const face = new FontFace(family, `url(${url})`, descriptors);
      await face.load();
      document.fonts.add(face);
      // Bump revision so every mounted Txt re-rasterizes with the custom font
      fontRevision++;
      return face;
    })();
    loadedFonts.set(key, promise);
    return promise;
  }

  /**
   * Lists unique installed system font family names via the Chromium Local Font Access API
   * (`window.queryLocalFonts()`). Returns a safe cross-platform fallback list if unsupported
   * or if permission is declined.
   */
  static async listSystemFonts(): Promise<string[]> {
    const win = window as Window & {
      queryLocalFonts?: () => Promise<{ family: string }[]>;
    };
    if (typeof win.queryLocalFonts !== "function") {
      return [
        "Inter",
        "Roboto",
        "Arial",
        "Georgia",
        "Times New Roman",
        "Verdana",
        "Trebuchet MS",
        "Consolas",
        "Courier New",
        "Segoe UI",
      ];
    }
    const fonts = await win.queryLocalFonts();
    const families = new Set<string>();
    for (const f of fonts) {
      if (f.family) families.add(f.family);
    }
    return Array.from(families).sort((a, b) => a.localeCompare(b));
  }

  get text(): string {
    return typeof this._text === "function" ? this._text() : this._text;
  }

  set text(value: SignalProp<string>) {
    this._text = value;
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

  get writeProgress(): number {
    return typeof this._writeProgress === "function" ? this._writeProgress() : this._writeProgress;
  }

  set writeProgress(value: SignalProp<number>) {
    this._writeProgress = value;
  }

  protected override getHalfSize(): [number, number] {
    return [this.logicalW * 0.5, this.logicalH * 0.5];
  }

  /**
   * Splits this `Txt` into individual per-character / grapheme `Txt` shapes
   * positioned cleanly side-by-side so you can stagger them with `sequence(...)`.
   */
  split(): Txt[] {
    const str = this.text;
    const chars = Array.from(str);

    const measureCanvas = this.canvas2d ?? document.createElement("canvas");
    const c2d = measureCanvas.getContext("2d");
    const font = `${this.fontWeight} ${this.fontSize}px ${this.fontFamily}`;
    if (c2d) c2d.font = font;

    const widths = chars.map((ch) => (c2d ? c2d.measureText(ch).width : this.fontSize * 0.6));
    const totalW = widths.reduce((sum, w) => sum + w, 0);
    let cursor = -totalW * 0.5;

    return chars.map((ch, idx) => {
      const w = widths[idx];
      const cx = cursor + w * 0.5;
      cursor += w;
      return new Txt({
        name: `${this.name}_${idx}`,
        text: ch,
        x: this.position.x() + cx,
        y: this.position.y(),
        z: this.position.z(),
        fontSize: this.fontSize,
        fontWeight: this.fontWeight,
        fontFamily: this.fontFamily,
        fill: this.fill() as SolidColorInput,
        stroke: this.stroke(),
        lineWidth: this.lineWidth,
        padding: 4,
      });
    });
  }

  private ensureTexture(ctx: GLContext): void {
    const str = this.text;
    const cssFill = colorToCSS(this.fill() as SolidColorInput);
    const cssStroke = this.lineWidth > 0 ? colorToCSS(this.stroke()) : "";
    const fillOp = Math.max(0, Math.min(1, this.fillOpacity));
    const strokeProg = Math.max(0, Math.min(1, this.strokeProgress));
    const writeProg = Math.max(0, Math.min(1, this.writeProgress));
    const key = `${fontRevision}|${str}|${this.fontSize}|${this.fontWeight}|${this.fontFamily}|${this.lineHeight}|${this.textAlign}|${cssFill}|${cssStroke}|${this.lineWidth}|${this.padding}|${fillOp.toFixed(3)}|${strokeProg.toFixed(3)}|${writeProg.toFixed(3)}`;
    if (key === this.lastKey && this.tex && this.texOwner === ctx) return;
    this.lastKey = key;

    if (!this.canvas2d) this.canvas2d = document.createElement("canvas");
    const c2d = this.canvas2d.getContext("2d");
    if (!c2d) return;

    const scale = 2;
    const font = `${this.fontWeight} ${this.fontSize}px ${this.fontFamily}`;
    c2d.font = font;

    const lines = (str || " ").split("\n");
    let maxW = 4;
    for (const line of lines) {
      maxW = Math.max(maxW, c2d.measureText(line || " ").width);
    }

    const lineStep = this.fontSize * this.lineHeight;
    const strokePad = this.lineWidth > 0 ? this.lineWidth : 0;
    const pad = this.padding + strokePad;
    this.logicalW = Math.max(4, Math.ceil(maxW + pad * 2));
    this.logicalH = Math.max(4, Math.ceil(lines.length * lineStep + pad * 2));

    this.canvas2d.width = this.logicalW * scale;
    this.canvas2d.height = this.logicalH * scale;

    c2d.scale(scale, scale);
    c2d.clearRect(0, 0, this.logicalW, this.logicalH);
    c2d.font = font;
    c2d.textAlign = this.textAlign;
    c2d.textBaseline = "middle";

    const anchorXPos =
      this.textAlign === "left" || this.textAlign === "start"
        ? pad
        : this.textAlign === "right" || this.textAlign === "end"
          ? this.logicalW - pad
          : this.logicalW * 0.5;

    const startY = pad + lineStep * 0.5;
    lines.forEach((line, i) => {
      const y = startY + i * lineStep;

      // Per-letter staggered Manim Write(): each glyph draws stroke (0->70%),
      // then removes stroke and fades fill in (70->100%) independently!
      if (writeProg < 0.999) {
        const chars = Array.from(line);
        const totalChars = chars.length;
        const lineW = c2d.measureText(line).width;
        const leftStart =
          this.textAlign === "left" || this.textAlign === "start"
            ? anchorXPos
            : this.textAlign === "right" || this.textAlign === "end"
              ? anchorXPos - lineW
              : anchorXPos - lineW * 0.5;

        const lagSpan = totalChars <= 1 ? 0 : 0.55;
        const charSpan = 1 - lagSpan;
        const perimeter = this.fontSize * 6.5;
        const activeStrokeColor = cssStroke || cssFill;
        const activeStrokeWidth = this.lineWidth > 0 ? this.lineWidth : Math.max(0.9, Math.min(2.2, this.fontSize * 0.016));

        c2d.save();
        c2d.textAlign = "left";
        let prefix = "";
        for (let ci = 0; ci < totalChars; ci++) {
          const ch = chars[ci];
          const gx = leftStart + c2d.measureText(prefix).width;
          prefix += ch;
          if (!ch.trim()) continue;

          const cStart = totalChars <= 1 ? 0 : (ci / (totalChars - 1)) * lagSpan;
          const p = Math.max(0, Math.min(1, (writeProg - cStart) / charSpan));
          if (p <= 0.001) continue;

          // At 70% stroke completion, begin fading stroke out & fading fill in
          const strokeP = Math.min(1, p / 0.7);
          const fillP = p <= 0.7 ? 0 : (p - 0.7) / 0.3;
          const strokeAlpha = 1 - fillP;

          if (strokeAlpha > 0.005) {
            c2d.save();
            c2d.globalAlpha = strokeAlpha;
            c2d.lineWidth = activeStrokeWidth * 2;
            c2d.lineJoin = "round";
            c2d.lineCap = "round";
            c2d.strokeStyle = activeStrokeColor;
            if (strokeP < 0.999) {
              c2d.setLineDash([perimeter * strokeP, perimeter]);
              c2d.lineDashOffset = 0;
            }
            c2d.strokeText(ch, gx, y);
            c2d.restore();
          }
          if (fillP > 0.005) {
            c2d.save();
            c2d.globalAlpha = fillP;
            c2d.fillStyle = cssFill;
            c2d.fillText(ch, gx, y);
            c2d.restore();
          }
        }
        c2d.restore();
        return;
      }

      if (this.lineWidth > 0 && strokeProg > 0.001) {
        c2d.save();
        c2d.globalAlpha = 1;
        c2d.lineWidth = this.lineWidth * 2;
        c2d.lineJoin = "round";
        c2d.lineCap = "round";
        c2d.strokeStyle = cssStroke;
        if (strokeProg < 0.999) {
          // Trace each glyph's outline progressively like a pen (Manim-style stroke draw)
          const perimeter = this.fontSize * 6.5;
          c2d.setLineDash([perimeter * strokeProg, perimeter]);
          c2d.lineDashOffset = 0;
        }
        c2d.strokeText(line, anchorXPos, y);
        c2d.restore();
      }
      if (fillOp > 0.001) {
        c2d.save();
        c2d.globalAlpha = fillOp;
        c2d.fillStyle = cssFill;
        c2d.fillText(line, anchorXPos, y);
        c2d.restore();
      }
    });

    const gl = ctx.gl;
    if (!this.tex || this.texOwner !== ctx) {
      this.tex = gl.createTexture();
      this.texOwner = ctx;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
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
    if (!this.tex) return;

    const { program, vao } = getTxtSharedGPU(ctx);
    const gl = ctx.gl;
    this.mvp.set(viewProj).multiply(model);

    const hasSurfaceTex = this.bindSurfaceTexture(ctx, 1);
    program.use();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    program.setUniforms({
      uMVP: this.mvp,
      uSize: [this.logicalW, this.logicalH],
      uAnchor: [-this.anchorX * 0.5, -this.anchorY * 0.5],
      uTex: 0,
      uSurfaceTex: 1,
      uHasSurfaceTex: hasSurfaceTex ? 1 : 0,
      uTexRepeat: this.fillTextureRepeat,
      uOpacity: worldOpacity,
    });

    vao.bind();
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
  }

  /**
   * Fluent Manim-style write animation right on the `Txt` instance:
   * `yield* title.write();` or `yield* title.write("Updated!", 1.2);`
   */
  *write(
    nextText?: string,
    duration = 1.1,
    ease: EasingFn = Easing.easeInOutCubic,
  ): ThreadGenerator {
    if (nextText !== undefined) this.text = nextText;
    if (this.lineWidth <= 0) {
      this.lineWidth = Math.max(0.9, Math.min(2.2, this.fontSize * 0.016));
    }
    const prevOpacity = this.opacity();
    this.opacity(prevOpacity || 1);
    this.writeProgress = 0;
    let elapsed = 0;
    while (elapsed < duration) {
      this.writeProgress = ease(clamp01(elapsed / Math.max(1e-6, duration)));
      elapsed += yield;
    }
    this.writeProgress = 1;
    this.fillOpacity = 1;
    this.strokeProgress = 1;
    this.opacity(prevOpacity || 1);
  }

  /** Fluent reverse Manim-style erase animation right on the `Txt` instance. */
  *unwrite(duration = 0.9, ease: EasingFn = Easing.easeInOutCubic): ThreadGenerator {
    if (this.lineWidth <= 0) {
      this.lineWidth = Math.max(0.9, Math.min(2.2, this.fontSize * 0.016));
    }
    let elapsed = 0;
    while (elapsed < duration) {
      this.writeProgress = 1 - ease(clamp01(elapsed / Math.max(1e-6, duration)));
      elapsed += yield;
    }
    this.writeProgress = 0;
    this.opacity(0);
  }

  /** Fluent character-by-character typewriter reveal directly on `Txt`. */
  *typewriter(nextText?: string, duration = 1.0): ThreadGenerator {
    const full = nextText ?? this.text;
    let elapsed = 0;
    while (elapsed < duration) {
      const p = clamp01(elapsed / Math.max(1e-6, duration));
      const count = Math.floor(full.length * p);
      this.text = full.slice(0, count);
      elapsed += yield;
    }
    this.text = full;
  }

  /** Fluent animated numeric counter directly on `Txt`. */
  *countTo(
    from: number,
    to: number,
    duration = 1.2,
    format: (value: number) => string = (v) => Math.round(v).toString(),
    ease: EasingFn = Easing.easeOutCubic,
  ): ThreadGenerator {
    let elapsed = 0;
    while (elapsed < duration) {
      const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
      this.text = format(lerp(from, to, p));
      elapsed += yield;
    }
    this.text = format(to);
  }
}
