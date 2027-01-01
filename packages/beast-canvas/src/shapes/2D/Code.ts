import { clamp01, Easing, EasingFn } from "../../animation/easing";
import { createNumberSignal, NumberSignal } from "../../animation/signal";
import { ThreadGenerator } from "../../animation/Thread";
import { GLContext } from "../../core/GLContext";
import { Matrix4 } from "../../core/math/Matrix";
import { Program } from "../../core/Program";
import { VertexArray } from "../../core/VertexArray";
import { Shape, ShapeOptions } from "../Shape";

const CODE_VERT = `#version 300 es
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

const CODE_FRAG = `#version 300 es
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

export interface CodeOptions extends ShapeOptions {
  code?: string;
  fontSize?: number;
  lineHeight?: number;
  fontFamily?: string;
  padding?: number;
}

export interface LineBBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface CodeGPU {
  program: Program;
  vao: VertexArray;
}

const codeGpuCache = new WeakMap<GLContext, CodeGPU>();

function getCodeGPU(ctx: GLContext): CodeGPU {
  let cached = codeGpuCache.get(ctx);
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
  cached = { program: ctx.program(CODE_VERT, CODE_FRAG), vao };
  codeGpuCache.set(ctx, cached);
  return cached;
}

const KEYWORDS = new Set([
  "const", "let", "var", "function", "return", "if", "else", "for", "while",
  "import", "export", "from", "default", "class", "new", "yield", "true", "false", "null",
]);

function tokenizeLine(line: string): { text: string; color: string }[] {
  const trimmed = line.trimStart();
  if (trimmed.startsWith("//")) {
    return [{ text: line, color: "#6c7086" }];
  }
  const tokens: { text: string; color: string }[] = [];
  const regex = /('[^']*'|"[^"]*"|`[^`]*`|\b\d+(\.\d+)?\b|\b[A-Za-z_]\w*\b|\s+|[^\s\w]+)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(line)) !== null) {
    const t = match[0];
    if (t.startsWith("'") || t.startsWith('"') || t.startsWith("`")) {
      tokens.push({ text: t, color: "#a6e3a1" });
    } else if (/^\d/.test(t)) {
      tokens.push({ text: t, color: "#fab387" });
    } else if (KEYWORDS.has(t)) {
      tokens.push({ text: t, color: "#cba6f7" });
    } else if (/^[A-Za-z_]/.test(t)) {
      tokens.push({ text: t, color: "#89b4fa" });
    } else {
      tokens.push({ text: t, color: "#cdd6f4" });
    }
  }
  return tokens;
}

/**
 * Self-contained syntax-highlighted monospace code block rendered onto a cached 2× texture.
 *
 * Includes Motion Canvas-style helpers:
 * - `getLineBBox(lineIndex)` for live highlighter boxes
 * - `append(text, duration)` / `replace(from, to, duration)` / `edit(nextCode, duration)`
 */
export class Code extends Shape {
  code: string;
  readonly fontSize: NumberSignal<this>;
  readonly lineHeight: NumberSignal<this>;
  fontFamily: string;
  readonly padding: NumberSignal<this>;

  private canvas2d: HTMLCanvasElement | null = null;
  private tex: WebGLTexture | null = null;
  private texOwner: GLContext | null = null;
  private lastKey = "";
  private logicalW = 0;
  private logicalH = 0;
  private lineWidths: number[] = [];
  private mvp = new Matrix4();

  /**
   * Creates a new `Code`.
   *
   * **Options**
   * - `code?`
   * - `fontSize?`
   * - `lineHeight?`
   * - `fontFamily?`
   * - `padding?`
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
  constructor(options: CodeOptions = {}) {
    super(options);
    this.code = options.code ?? "";
    this.fontSize = createNumberSignal<this>(options.fontSize ?? 28, this);
    this.lineHeight = createNumberSignal<this>(options.lineHeight ?? 1.45, this);
    this.fontFamily = options.fontFamily ?? "'JetBrains Mono', Consolas, monospace";
    this.padding = createNumberSignal<this>(options.padding ?? 20, this);
  }

  /** Returns local bounding box `{ x, y, width, height }` for line `lineIndex` (center-origin Y-up). */
  getLineBBox(lineIndex: number): LineBBox {
    const lines = this.code.split("\n");
    const step = this.fontSize() * this.lineHeight();
    const totalH = lines.length * step + this.padding() * 2;
    const topY = totalH * 0.5 - this.padding();
    const idx = Math.max(0, Math.min(lines.length - 1, lineIndex));
    const y = topY - (idx + 0.5) * step;
    const w = this.lineWidths[idx] ?? Math.max(40, this.logicalW - this.padding() * 2);
    return {
      x: -this.logicalW * 0.5 + this.padding(),
      y: y - step * 0.5,
      width: w,
      height: step,
    };
  }

  /** Smoothly types `addition` onto the end of `code`. */
  *append(addition: string, duration = 0.8): ThreadGenerator {
    const base = this.code;
    let elapsed = 0;
    while (elapsed < duration) {
      const count = Math.floor(clamp01(elapsed / Math.max(1e-6, duration)) * addition.length);
      this.code = base + addition.slice(0, count);
      elapsed += yield;
    }
    this.code = base + addition;
  }

  /** Smoothly replaces occurrences of `from` with `to` over `duration` seconds. */
  *replace(
    from: string,
    to: string,
    duration = 0.7,
    ease: EasingFn = Easing.easeInOutCubic,
  ): ThreadGenerator {
    const orig = this.code;
    let elapsed = 0;
    while (elapsed < duration) {
      const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
      const partial = p < 0.5 ? from.slice(0, Math.ceil(from.length * (1 - p * 2))) : to.slice(0, Math.ceil(to.length * ((p - 0.5) * 2)));
      this.code = orig.split(from).join(partial);
      elapsed += yield;
    }
    this.code = orig.split(from).join(to);
  }

  /** Transitions directly from current code to `nextCode`. */
  *edit(nextCode: string, duration = 0.8): ThreadGenerator {
    let elapsed = 0;
    while (elapsed < duration) {
      const p = clamp01(elapsed / Math.max(1e-6, duration));
      if (p >= 0.5) this.code = nextCode;
      elapsed += yield;
    }
    this.code = nextCode;
  }

  protected override getHalfSize(): [number, number] {
    return [this.logicalW * 0.5, this.logicalH * 0.5];
  }

  private ensureTexture(ctx: GLContext): void {
    const key = `${this.code}|${this.fontSize()}|${this.lineHeight()}|${this.fontFamily}|${this.padding()}`;
    if (key === this.lastKey && this.tex && this.texOwner === ctx) return;
    this.lastKey = key;

    if (!this.canvas2d) this.canvas2d = document.createElement("canvas");
    const c2d = this.canvas2d.getContext("2d");
    if (!c2d) return;

    const scale = 2;
    const font = `500 ${this.fontSize()}px ${this.fontFamily}`;
    c2d.font = font;

    const lines = (this.code || " ").split("\n");
    const step = this.fontSize() * this.lineHeight();
    this.lineWidths = lines.map((l) => c2d.measureText(l || " ").width);
    const maxW = Math.max(60, ...this.lineWidths);

    this.logicalW = Math.ceil(maxW + this.padding() * 2);
    this.logicalH = Math.ceil(lines.length * step + this.padding() * 2);
    this.canvas2d.width = this.logicalW * scale;
    this.canvas2d.height = this.logicalH * scale;

    c2d.scale(scale, scale);
    c2d.clearRect(0, 0, this.logicalW, this.logicalH);
    c2d.font = font;
    c2d.textBaseline = "middle";
    c2d.textAlign = "left";

    lines.forEach((line, i) => {
      let x = this.padding();
      const y = this.padding() + (i + 0.5) * step;
      for (const tok of tokenizeLine(line)) {
        c2d.fillStyle = tok.color;
        c2d.fillText(tok.text, x, y);
        x += c2d.measureText(tok.text).width;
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
    const { program, vao } = getCodeGPU(ctx);
    const gl = ctx.gl;
    this.mvp.set(viewProj).multiply(model);
    program.use();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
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
