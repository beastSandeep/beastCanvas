import { clamp01, Easing, EasingFn, lerp } from "../../animation/easing";
import { CallableSignal, createNumberSignal, NumberSignal, Signal, SignalProp } from "../../animation/signal";
import { ThreadGenerator } from "../../animation/Thread";
import {
  Color,
  FillInput,
  Gradient,
  LinearGradient,
  RadialGradient,
  SolidColorInput,
} from "../../core/Color";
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
uniform int uPremultiply;

out vec4 fragColor;

void main() {
  vec4 tex = texture(uTex, vUv);
  float alpha = tex.a * uOpacity;
  if (alpha <= 0.001) discard;
  vec3 rgb = uHasSurfaceTex == 1
    ? texture(uSurfaceTex, vUv * uTexRepeat).rgb
    : tex.rgb;
  fragColor = vec4(uPremultiply == 1 ? rgb * alpha : rgb, alpha);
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
  /** Solid color, `Color.linear(...)` / `Color.radial(...)` gradient, or reactive getter (`() => ...`). Defaults to `"#ffffff"`. */
  fill?: SignalProp<FillInput>;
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

function rgbaToCSS(rgba: [number, number, number, number]): string {
  const [r, g, b, a] = rgba;
  return `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a})`;
}

function colorToCSS(color: SolidColorInput): string {
  return rgbaToCSS(Color.toRGBA(color));
}

function fillCacheKey(fill: FillInput): string {
  if (fill instanceof LinearGradient) {
    const stops = fill.stops
      .map((s) => `${s.offset.toFixed(3)}:${rgbaToCSS(s.color)}`)
      .join(",");
    return `lin:${fill.from[0].toFixed(3)},${fill.from[1].toFixed(3)}->${fill.to[0].toFixed(3)},${fill.to[1].toFixed(3)}|${stops}`;
  }
  if (fill instanceof RadialGradient) {
    const stops = fill.stops
      .map((s) => `${s.offset.toFixed(3)}:${rgbaToCSS(s.color)}`)
      .join(",");
    return `rad:${fill.center[0].toFixed(3)},${fill.center[1].toFixed(3)}:${fill.radius.toFixed(3)}|${stops}`;
  }
  return colorToCSS(fill as SolidColorInput);
}

function fillToCanvasStyle(
  c2d: CanvasRenderingContext2D,
  fill: FillInput,
  w: number,
  h: number,
): string | CanvasGradient {
  if (fill instanceof LinearGradient) {
    // Convert normalized [-0.5..0.5] (+Y up) to Canvas2D pixel coords (+Y down)
    const x0 = (0.5 + fill.from[0]) * w;
    const y0 = (0.5 - fill.from[1]) * h;
    const x1 = (0.5 + fill.to[0]) * w;
    const y1 = (0.5 - fill.to[1]) * h;
    const g = c2d.createLinearGradient(x0, y0, x1, y1);
    for (const s of fill.stops) g.addColorStop(s.offset, rgbaToCSS(s.color));
    return g;
  }
  if (fill instanceof RadialGradient) {
    const cx = (0.5 + fill.center[0]) * w;
    const cy = (0.5 - fill.center[1]) * h;
    const r = Math.max(1, fill.radius * Math.max(w, h));
    const g = c2d.createRadialGradient(cx, cy, 0, cx, cy, r);
    for (const s of fill.stops) g.addColorStop(s.offset, rgbaToCSS(s.color));
    return g;
  }
  return colorToCSS(fill as SolidColorInput);
}

/**
 * 2D WebGL2 text shape rendered onto a cached 2× offscreen canvas texture.
 *
 * Features:
 * - Custom webfont loading via `Txt.loadFont(family, url)` or `fontUrl` option
 * - Multi-line text (`\n`), `lineHeight`, `textAlign`
 * - Optional text outline via `stroke` + `strokeWidth`
 * - Reactive `text: () => ...` and `fill: () => ...` getters
 * - Motion Canvas-style `anchorX` / `anchorY`
 */
export class Txt extends Shape {
  /**
   * Animatable text signal:
   * - `txt.text()` reads current string
   * - `txt.text("Hello!")` sets immediately
   * - `yield* txt.text("Hello!", 0.6)` smoothly reveals/typewrites to the new string
   */
  readonly text: CallableSignal<string, this>;
  private reactiveText: (() => string) | null = null;
  readonly fontSize: NumberSignal<this>;
  fontWeight: number | string;
  fontFamily: string;
  readonly lineHeight: NumberSignal<this>;
  textAlign: CanvasTextAlign;
  readonly padding: NumberSignal<this>;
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

  /**
   * Creates a new `Txt`.
   *
   * **Options**
   * - `text?`: Text string or reactive getter (`() => \`r = ${radius().toFixed(2)}\``).
   * - `fontSize?`: Font size in CSS pixels (defaults to `48`).
   * - `fontWeight?`: Font weight (defaults to `700`).
   * - `fontFamily?`: Font family (defaults to `"Inter, Roboto, system-ui, sans-serif"`).
   * - `fontUrl?`: Optional custom font URL (`.woff2`, `.woff`, `.ttf`, `.otf`) auto-loaded via `FontFace`.
   * - `lineHeight?`: Line-height multiplier for multi-line `\n` text (defaults to `1.25`).
   * - `textAlign?`: Horizontal text alignment for multi-line text (defaults to `"center"`).
   * - `fill?`: Solid color, `Color.linear(...)` / `Color.radial(...)` gradient, or reactive getter (`() => ...`). Defaults to `"#ffffff"`.
   * - `padding?`: Padding around text in pixels (defaults to `12`).
   * - `anchorY?`: Vertical anchor (`0` = center, `-1` = bottom edge at `y = 0`, `1` = top edge at `y = 0`).
   * - `anchorX?`: Horizontal anchor (`0` = center, `-1` = left edge at `x = 0`, `1` = right edge at `x = 0`).
   * - `fillOpacity?`: Independent fill opacity (`0..1`, defaults to `1`). Useful for stroke-then-fill reveals.
   * - `strokeProgress?`: Progressive stroke reveal (`0..1`, defaults to `1`). Draws text outline left-to-right.
   * - `writeProgress?`: Staggered per-letter Manim `Write()` progress (`0..1`, defaults to `1`). Each letter draws its stroke (0%→70%), then fades the stroke out while bringing the fill in (70%→100%) with a slight left-to-right start offset.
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
  constructor(options: TxtOptions = {}) {
    super(options);
    const optText = options.text ?? "Text";
    let initialText: string;
    if (typeof optText === "function") {
      this.reactiveText = optText;
      initialText = optText();
    } else {
      initialText = optText;
    }
    this.text = new Signal<string>(initialText, (_a, b, t) =>
      t >= 1 ? b : b.slice(0, Math.floor(clamp01(t) * b.length)),
    ).accessor(this);
    this.fontSize = createNumberSignal<this>(options.fontSize ?? 48, this);
    this.fontWeight = options.fontWeight ?? 700;
    this.fontFamily = options.fontFamily ?? "Inter, Roboto, system-ui, sans-serif";
    this.lineHeight = createNumberSignal<this>(options.lineHeight ?? 1.25, this);
    this.textAlign = options.textAlign ?? "center";
    this.padding = createNumberSignal<this>(options.padding ?? 12, this);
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

  override syncReactiveProps(): void {
    super.syncReactiveProps();
    if (this.reactiveText) {
      this.text(this.reactiveText());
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
    const str = this.text();
    const chars = Array.from(str);

    const measureCanvas = this.canvas2d ?? document.createElement("canvas");
    const c2d = measureCanvas.getContext("2d");
    const font = `${this.fontWeight} ${this.fontSize()}px ${this.fontFamily}`;
    if (c2d) c2d.font = font;

    const widths = chars.map((ch) => (c2d ? c2d.measureText(ch).width : this.fontSize() * 0.6));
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
        fontSize: this.fontSize(),
        fontWeight: this.fontWeight,
        fontFamily: this.fontFamily,
        fill: this.fill() as SolidColorInput,
        stroke: this.stroke(),
        strokeWidth: this.strokeWidth(),
        padding: 4,
      });
    });
  }

  private ensureTexture(ctx: GLContext): void {
    const str = this.text();
    const rawFill = this.fill();
    const fillKey = fillCacheKey(rawFill);
    const strokeFallbackCSS =
      rawFill instanceof Gradient ? rgbaToCSS(rawFill.stops[0].color) : colorToCSS(rawFill);
    const cssStroke = this.strokeWidth() > 0 ? colorToCSS(this.stroke()) : "";
    const fillOp = Math.max(0, Math.min(1, this.fillOpacity));
    const strokeProg = Math.max(0, Math.min(1, this.strokeProgress));
    const writeProg = Math.max(0, Math.min(1, this.writeProgress));
    const key = `${fontRevision}|${str}|${this.fontSize()}|${this.fontWeight}|${this.fontFamily}|${this.lineHeight()}|${this.textAlign}|${fillKey}|${cssStroke}|${this.strokeWidth()}|${this.padding()}|${fillOp.toFixed(3)}|${strokeProg.toFixed(3)}|${writeProg.toFixed(3)}`;
    if (key === this.lastKey && this.tex && this.texOwner === ctx) return;
    this.lastKey = key;

    if (!this.canvas2d) this.canvas2d = document.createElement("canvas");
    const c2d = this.canvas2d.getContext("2d");
    if (!c2d) return;

    const scale = 2;
    const font = `${this.fontWeight} ${this.fontSize()}px ${this.fontFamily}`;
    c2d.font = font;

    const lines = (str || " ").split("\n");
    let maxW = 4;
    for (const line of lines) {
      maxW = Math.max(maxW, c2d.measureText(line || " ").width);
    }

    const lineStep = this.fontSize() * this.lineHeight();
    const strokePad = this.strokeWidth() > 0 ? this.strokeWidth() : 0;
    const pad = this.padding() + strokePad;
    this.logicalW = Math.max(4, Math.ceil(maxW + pad * 2));
    this.logicalH = Math.max(4, Math.ceil(lines.length * lineStep + pad * 2));

    this.canvas2d.width = this.logicalW * scale;
    this.canvas2d.height = this.logicalH * scale;

    c2d.scale(scale, scale);
    c2d.clearRect(0, 0, this.logicalW, this.logicalH);
    c2d.font = font;
    c2d.textAlign = this.textAlign;
    c2d.textBaseline = "middle";

    const fillStyle = fillToCanvasStyle(c2d, rawFill, this.logicalW, this.logicalH);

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
        const perimeter = this.fontSize() * 6.5;
        const activeStrokeColor = cssStroke || strokeFallbackCSS;
        const activeStrokeWidth = this.strokeWidth() > 0 ? this.strokeWidth() : Math.max(0.9, Math.min(2.2, this.fontSize() * 0.016));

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
            c2d.fillStyle = fillStyle;
            c2d.fillText(ch, gx, y);
            c2d.restore();
          }
        }
        c2d.restore();
        return;
      }

      if (this.strokeWidth() > 0 && strokeProg > 0.001) {
        c2d.save();
        c2d.globalAlpha = 1;
        c2d.lineWidth = this.strokeWidth() * 2;
        c2d.lineJoin = "round";
        c2d.lineCap = "round";
        c2d.strokeStyle = cssStroke;
        if (strokeProg < 0.999) {
          // Trace each glyph's outline progressively like a pen (Manim-style stroke draw)
          const perimeter = this.fontSize() * 6.5;
          c2d.setLineDash([perimeter * strokeProg, perimeter]);
          c2d.lineDashOffset = 0;
        }
        c2d.strokeText(line, anchorXPos, y);
        c2d.restore();
      }
      if (fillOp > 0.001) {
        c2d.save();
        c2d.globalAlpha = fillOp;
        c2d.fillStyle = fillStyle;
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
      uPremultiply: this.blendMode === "difference" ? 1 : 0,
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
    if (nextText !== undefined) this.text(nextText);
    if (this.strokeWidth() <= 0) {
      this.strokeWidth(Math.max(0.9, Math.min(2.2, this.fontSize() * 0.016)));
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
    if (this.strokeWidth() <= 0) {
      this.strokeWidth(Math.max(0.9, Math.min(2.2, this.fontSize() * 0.016)));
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
    const full = nextText ?? this.text();
    let elapsed = 0;
    while (elapsed < duration) {
      const p = clamp01(elapsed / Math.max(1e-6, duration));
      const count = Math.floor(full.length * p);
      this.text(full.slice(0, count));
      elapsed += yield;
    }
    this.text(full);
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
      this.text(format(lerp(from, to, p)));
      elapsed += yield;
    }
    this.text(format(to));
  }
}
