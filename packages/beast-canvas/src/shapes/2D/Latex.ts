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
  /** Font size in pixels (defaults to `48`). */
  fontSize?: number;
  /** Solid math color or reactive getter (defaults to `"#cdd6f4"`). */
  fill?: SignalProp<SolidColorInput>;
  /** Padding around rendered math (defaults to `16`). */
  padding?: number;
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

const LATEX_SYMBOLS: Record<string, string> = {
  // Ellipses & dots
  cdots: "⋯", ldots: "…", dots: "…", vdots: "⋮", ddots: "⋱",
  // Arithmetic & relations
  times: "×", cdot: "·", div: "÷", pm: "±", mp: "∓",
  neq: "≠", ne: "≠", leq: "≤", le: "≤", geq: "≥", ge: "≥",
  approx: "≈", equiv: "≡", sim: "∼", propto: "∝",
  // Calculus & big ops
  infty: "∞", partial: "∂", nabla: "∇",
  sum: "∑", prod: "∏", int: "∫", iint: "∬", oint: "∮",
  // Logic & sets
  forall: "∀", exists: "∃", in: "∈", notin: "∉",
  subset: "⊂", subseteq: "⊆", supset: "⊃", cup: "∪", cap: "∩",
  emptyset: "∅", varnothing: "∅", land: "∧", lor: "∨", neg: "¬",
  // Arrows
  to: "→", rightarrow: "→", leftarrow: "←", leftrightarrow: "↔",
  Rightarrow: "⇒", Leftarrow: "⇐", Leftrightarrow: "⇔", implies: "⇒",
  // Lowercase Greek
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε",
  zeta: "ζ", eta: "η", theta: "θ", iota: "ι", kappa: "κ", lambda: "λ",
  mu: "μ", nu: "ν", xi: "ξ", pi: "π", rho: "ρ", sigma: "σ",
  tau: "τ", upsilon: "υ", phi: "φ", varphi: "φ", chi: "χ", psi: "ψ", omega: "ω",
  // Uppercase Greek
  Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ",
  Pi: "Π", Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
  // Standard functions (upright text)
  sin: "sin", cos: "cos", tan: "tan", cot: "cot", sec: "sec", csc: "csc",
  log: "log", ln: "ln", exp: "exp", lim: "lim", max: "max", min: "min",
  // Spacing & misc
  quad: "  ", qquad: "    ", left: "", right: "",
  langle: "⟨", rangle: "⟩", degree: "°", angle: "∠", perp: "⊥",
};

// --- Mini recursive LaTeX AST & box layout engine ---

type MathNode =
  | { kind: "text"; value: string }
  | { kind: "row"; children: MathNode[] }
  | { kind: "frac"; num: MathNode; den: MathNode }
  | { kind: "sqrt"; body: MathNode }
  | { kind: "sup"; base: MathNode; exp: MathNode }
  | { kind: "sub"; base: MathNode; sub: MathNode }
  | { kind: "subsup"; base: MathNode; sub: MathNode; exp: MathNode };

const STACKED_LIMIT_OPS = new Set(["∑", "∏", "lim"]);
const TALL_OPS = new Set(["∑", "∏", "∫", "∬", "∮"]);

function isStackedLimitOp(node: MathNode): boolean {
  return node.kind === "text" && STACKED_LIMIT_OPS.has(node.value);
}

function isTallOp(node: MathNode): boolean {
  return node.kind === "text" && TALL_OPS.has(node.value);
}

interface BoxMetrics {
  width: number;
  ascent: number;
  descent: number;
}

class TexParser {
  private i = 0;
  constructor(private src: string) {}

  parse(): MathNode {
    const nodes = this.parseSequence(false);
    return nodes.length === 1 ? nodes[0] : { kind: "row", children: nodes };
  }

  private parseSequence(stopAtBrace: boolean): MathNode[] {
    const out: MathNode[] = [];
    while (this.i < this.src.length) {
      const ch = this.src[this.i];
      if (stopAtBrace && ch === "}") {
        this.i++;
        break;
      }
      if (ch === "^" || ch === "_") {
        this.i++;
        const script = this.parseAtom();
        const prev = out.pop() ?? { kind: "text", value: "" };
        if (ch === "^" && prev.kind === "sub") {
          out.push({ kind: "subsup", base: prev.base, sub: prev.sub, exp: script });
        } else if (ch === "_" && prev.kind === "sup") {
          out.push({ kind: "subsup", base: prev.base, sub: script, exp: prev.exp });
        } else {
          out.push(
            ch === "^"
              ? { kind: "sup", base: prev, exp: script }
              : { kind: "sub", base: prev, sub: script },
          );
        }
        continue;
      }
      out.push(this.parseAtom());
    }
    return out;
  }

  private parseAtom(): MathNode {
    while (this.i < this.src.length && this.src[this.i] === " ") {
      this.i++;
      return { kind: "text", value: " " };
    }
    if (this.i >= this.src.length) return { kind: "text", value: "" };

    const ch = this.src[this.i];
    if (ch === "{") {
      this.i++;
      const children = this.parseSequence(true);
      return children.length === 1 ? children[0] : { kind: "row", children };
    }
    if (ch === "\\") {
      this.i++;
      let cmd = "";
      while (this.i < this.src.length && /[A-Za-z]/.test(this.src[this.i])) {
        cmd += this.src[this.i++];
      }
      if (!cmd && this.i < this.src.length) {
        const sym = this.src[this.i++];
        return { kind: "text", value: sym === "," || sym === ";" ? " " : sym };
      }
      if (cmd === "frac") {
        const num = this.parseGroupOrAtom();
        const den = this.parseGroupOrAtom();
        return { kind: "frac", num, den };
      }
      if (cmd === "sqrt") {
        const body = this.parseGroupOrAtom();
        return { kind: "sqrt", body };
      }
      return { kind: "text", value: LATEX_SYMBOLS[cmd] ?? cmd };
    }

    this.i++;
    return { kind: "text", value: ch };
  }

  private parseGroupOrAtom(): MathNode {
    while (this.i < this.src.length && this.src[this.i] === " ") this.i++;
    return this.parseAtom();
  }
}

const MATH_FONT = `'Cambria Math', 'STIX Two Math', Georgia, serif`;

function measureNode(c2d: CanvasRenderingContext2D, node: MathNode, size: number): BoxMetrics {
  switch (node.kind) {
    case "text": {
      const renderSize = isTallOp(node) ? size * 1.28 : size;
      const weight = isStackedLimitOp(node) && node.value === "lim" ? "normal" : "italic";
      c2d.font = `${weight} 500 ${renderSize}px ${MATH_FONT}`;
      const w = c2d.measureText(node.value).width;
      const ascFactor = isTallOp(node) ? 0.78 : 0.72;
      const descFactor = isTallOp(node) ? 0.28 : 0.24;
      return { width: w, ascent: renderSize * ascFactor, descent: renderSize * descFactor };
    }
    case "row": {
      let w = 0;
      let asc = size * 0.5;
      let desc = size * 0.15;
      for (const ch of node.children) {
        const m = measureNode(c2d, ch, size);
        w += m.width;
        asc = Math.max(asc, m.ascent);
        desc = Math.max(desc, m.descent);
      }
      return { width: w, ascent: asc, descent: desc };
    }
    case "frac": {
      const subSize = size * 0.74;
      const nm = measureNode(c2d, node.num, subSize);
      const dm = measureNode(c2d, node.den, subSize);
      const padX = size * 0.16;
      const gap = size * 0.14;
      return {
        width: Math.max(nm.width, dm.width) + padX * 2,
        ascent: size * 0.28 + gap + nm.ascent + nm.descent,
        descent: gap + dm.ascent + dm.descent - size * 0.12,
      };
    }
    case "sqrt": {
      const bm = measureNode(c2d, node.body, size);
      const hookW = size * 0.5;
      return {
        width: hookW + bm.width + size * 0.14,
        ascent: bm.ascent + size * 0.2,
        descent: bm.descent,
      };
    }
    case "sup": {
      const bm = measureNode(c2d, node.base, size);
      const scriptSize = size * 0.62;
      const em = measureNode(c2d, node.exp, scriptSize);
      if (isStackedLimitOp(node.base)) {
        const gap = size * 0.08;
        return {
          width: Math.max(bm.width, em.width) + size * 0.08,
          ascent: bm.ascent + gap + em.ascent + em.descent,
          descent: bm.descent,
        };
      }
      return {
        width: bm.width + em.width + size * 0.03,
        ascent: Math.max(bm.ascent, size * 0.36 + em.ascent + em.descent),
        descent: bm.descent,
      };
    }
    case "sub": {
      const bm = measureNode(c2d, node.base, size);
      const scriptSize = size * 0.62;
      const sm = measureNode(c2d, node.sub, scriptSize);
      if (isStackedLimitOp(node.base)) {
        const gap = size * 0.08;
        return {
          width: Math.max(bm.width, sm.width) + size * 0.08,
          ascent: bm.ascent,
          descent: bm.descent + gap + sm.ascent + sm.descent,
        };
      }
      return {
        width: bm.width + sm.width + size * 0.03,
        ascent: bm.ascent,
        descent: Math.max(bm.descent, size * 0.14 + sm.descent + sm.ascent * 0.45),
      };
    }
    case "subsup": {
      const bm = measureNode(c2d, node.base, size);
      const scriptSize = size * 0.62;
      const sm = measureNode(c2d, node.sub, scriptSize);
      const em = measureNode(c2d, node.exp, scriptSize);
      if (isStackedLimitOp(node.base)) {
        const gap = size * 0.08;
        return {
          width: Math.max(bm.width, sm.width, em.width) + size * 0.08,
          ascent: bm.ascent + gap + em.ascent + em.descent,
          descent: bm.descent + gap + sm.ascent + sm.descent,
        };
      }
      return {
        width: bm.width + Math.max(sm.width, em.width) + size * 0.04,
        ascent: Math.max(bm.ascent, (isTallOp(node.base) ? size * 0.62 : size * 0.36) + em.ascent + em.descent),
        descent: Math.max(bm.descent, (isTallOp(node.base) ? size * 0.28 : size * 0.14) + sm.descent + sm.ascent * 0.45),
      };
    }
  }
}

function drawNode(
  c2d: CanvasRenderingContext2D,
  node: MathNode,
  x: number,
  baselineY: number,
  size: number,
  color: string,
): void {
  switch (node.kind) {
    case "text": {
      const renderSize = isTallOp(node) ? size * 1.28 : size;
      const weight = isStackedLimitOp(node) && node.value === "lim" ? "normal" : "italic";
      c2d.font = `${weight} 500 ${renderSize}px ${MATH_FONT}`;
      c2d.fillStyle = color;
      c2d.textAlign = "left";
      c2d.textBaseline = "alphabetic";
      c2d.fillText(node.value, x, baselineY);
      return;
    }
    case "row": {
      let cx = x;
      for (const ch of node.children) {
        const m = measureNode(c2d, ch, size);
        drawNode(c2d, ch, cx, baselineY, size, color);
        cx += m.width;
      }
      return;
    }
    case "frac": {
      const subSize = size * 0.74;
      const nm = measureNode(c2d, node.num, subSize);
      const dm = measureNode(c2d, node.den, subSize);
      const padX = size * 0.16;
      const gap = size * 0.12;
      const barW = Math.max(nm.width, dm.width) + padX * 2;
      const barY = baselineY - size * 0.28;

      // Fraction bar
      c2d.strokeStyle = color;
      c2d.lineWidth = Math.max(1.5, size * 0.052);
      c2d.beginPath();
      c2d.moveTo(x + size * 0.04, barY);
      c2d.lineTo(x + barW - size * 0.04, barY);
      c2d.stroke();

      // Numerator & denominator centered
      drawNode(c2d, node.num, x + (barW - nm.width) * 0.5, barY - gap - nm.descent, subSize, color);
      drawNode(c2d, node.den, x + (barW - dm.width) * 0.5, barY + gap + dm.ascent, subSize, color);
      return;
    }
    case "sqrt": {
      const bm = measureNode(c2d, node.body, size);
      const hookW = size * 0.5;
      const topY = baselineY - bm.ascent - size * 0.14;
      const botY = baselineY + bm.descent * 0.55;
      const endX = x + hookW + bm.width + size * 0.12;

      c2d.strokeStyle = color;
      c2d.lineWidth = Math.max(1.6, size * 0.05);
      c2d.lineJoin = "round";
      c2d.beginPath();
      c2d.moveTo(x + size * 0.06, baselineY - bm.ascent * 0.35);
      c2d.lineTo(x + hookW * 0.42, botY);
      c2d.lineTo(x + hookW * 0.88, topY);
      c2d.lineTo(endX, topY);
      c2d.stroke();

      drawNode(c2d, node.body, x + hookW + size * 0.04, baselineY, size, color);
      return;
    }
    case "sup": {
      const bm = measureNode(c2d, node.base, size);
      const scriptSize = size * 0.62;
      const em = measureNode(c2d, node.exp, scriptSize);
      if (isStackedLimitOp(node.base)) {
        const boxW = Math.max(bm.width, em.width) + size * 0.08;
        const gap = size * 0.08;
        drawNode(c2d, node.base, x + (boxW - bm.width) * 0.5, baselineY, size, color);
        drawNode(
          c2d,
          node.exp,
          x + (boxW - em.width) * 0.5,
          baselineY - bm.ascent - gap - em.descent,
          scriptSize,
          color,
        );
        return;
      }
      drawNode(c2d, node.base, x, baselineY, size, color);
      drawNode(c2d, node.exp, x + bm.width + size * 0.03, baselineY - size * 0.42, scriptSize, color);
      return;
    }
    case "sub": {
      const bm = measureNode(c2d, node.base, size);
      const scriptSize = size * 0.62;
      const sm = measureNode(c2d, node.sub, scriptSize);
      if (isStackedLimitOp(node.base)) {
        const boxW = Math.max(bm.width, sm.width) + size * 0.08;
        const gap = size * 0.08;
        drawNode(c2d, node.base, x + (boxW - bm.width) * 0.5, baselineY, size, color);
        drawNode(
          c2d,
          node.sub,
          x + (boxW - sm.width) * 0.5,
          baselineY + bm.descent + gap + sm.ascent,
          scriptSize,
          color,
        );
        return;
      }
      drawNode(c2d, node.base, x, baselineY, size, color);
      drawNode(c2d, node.sub, x + bm.width + size * 0.03, baselineY + size * 0.22, scriptSize, color);
      return;
    }
    case "subsup": {
      const bm = measureNode(c2d, node.base, size);
      const scriptSize = size * 0.62;
      const sm = measureNode(c2d, node.sub, scriptSize);
      const em = measureNode(c2d, node.exp, scriptSize);
      if (isStackedLimitOp(node.base)) {
        const boxW = Math.max(bm.width, sm.width, em.width) + size * 0.08;
        const gap = size * 0.08;
        drawNode(c2d, node.base, x + (boxW - bm.width) * 0.5, baselineY, size, color);
        drawNode(
          c2d,
          node.exp,
          x + (boxW - em.width) * 0.5,
          baselineY - bm.ascent - gap - em.descent,
          scriptSize,
          color,
        );
        drawNode(
          c2d,
          node.sub,
          x + (boxW - sm.width) * 0.5,
          baselineY + bm.descent + gap + sm.ascent,
          scriptSize,
          color,
        );
        return;
      }
      const scriptX = x + bm.width + size * 0.03;
      const supShift = isTallOp(node.base) ? size * 0.66 : size * 0.42;
      const subShift = isTallOp(node.base) ? size * 0.36 : size * 0.22;
      drawNode(c2d, node.base, x, baselineY, size, color);
      drawNode(c2d, node.exp, scriptX, baselineY - supShift, scriptSize, color);
      drawNode(c2d, node.sub, scriptX, baselineY + subShift, scriptSize, color);
      return;
    }
  }
}

function colorToCSS(color: SolidColorInput): string {
  if (typeof color === "string") return color;
  const [r, g, b, a] = Color.toRGBA(color);
  return `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a})`;
}

/**
 * Self-contained 2D WebGL2 math equation shape (`Latex`).
 *
 * Works **offline with zero external dependencies** using a built-in recursive
 * math layout engine supporting:
 * - Real **stacked fractions** (`\frac{a}{b}`) with horizontal bar
 * - Real **square roots** (`\sqrt{x}`) with radical overbar
 * - Proper **superscripts & subscripts** (`x^{2}`, `a_{i}`)
 * - Full Greek alphabet, calculus, logic, set theory, arrows, and functions
 */
export class Latex extends Shape {
  private _tex: SignalProp<string>;
  fontSize: number;
  padding: number;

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
  }

  get tex(): string {
    return typeof this._tex === "function" ? this._tex() : this._tex;
  }

  set tex(value: SignalProp<string>) {
    this._tex = value;
  }

  /** Smoothly transitions the equation text to `nextTex`. */
  *edit(nextTex: string, duration = 0.8): ThreadGenerator {
    const startOpacity = this.opacity;
    let elapsed = 0;
    let swapped = false;
    while (elapsed < duration) {
      const p = clamp01(elapsed / Math.max(1e-6, duration));
      if (p < 0.5) {
        this.opacity = startOpacity * (1 - p * 2);
      } else {
        if (!swapped) {
          this._tex = nextTex;
          swapped = true;
        }
        this.opacity = startOpacity * ((p - 0.5) * 2);
      }
      elapsed += yield;
    }
    this._tex = nextTex;
    this.opacity = startOpacity;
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
    const cssFill = colorToCSS(this.fill as SolidColorInput);
    const key = `${rawTex}|${this.fontSize}|${cssFill}|${this.padding}`;
    if (key === this.lastKey && this.texture && this.texOwner === ctx) return;
    this.lastKey = key;

    if (!this.canvas2d) this.canvas2d = document.createElement("canvas");
    const c2d = this.canvas2d.getContext("2d");
    if (!c2d) return;

    const scale = 2;
    const ast = new TexParser(rawTex).parse();
    const metrics = measureNode(c2d, ast, this.fontSize);

    this.logicalW = Math.max(12, Math.ceil(metrics.width + this.padding * 2));
    this.logicalH = Math.max(12, Math.ceil(metrics.ascent + metrics.descent + this.padding * 2));
    this.canvas2d.width = this.logicalW * scale;
    this.canvas2d.height = this.logicalH * scale;

    c2d.scale(scale, scale);
    c2d.clearRect(0, 0, this.logicalW, this.logicalH);
    drawNode(c2d, ast, this.padding, this.padding + metrics.ascent, this.fontSize, cssFill);

    const gl = ctx.gl;
    if (!this.texture || this.texOwner !== ctx) {
      this.texture = gl.createTexture();
      this.texOwner = ctx;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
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
    worldOpacity = this.opacity,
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
