export type ReactionDiffusionPreset = "coral" | "mitosis" | "mazes" | "spots";

const RD_PRESETS: Record<ReactionDiffusionPreset, { f: number; k: number }> = {
  coral: { f: 0.0545, k: 0.062 },
  mitosis: { f: 0.0367, k: 0.0649 },
  mazes: { f: 0.029, k: 0.057 },
  spots: { f: 0.03, k: 0.062 },
};

export interface ReactionDiffusionOptions {
  /** Grid width. @default 64 */
  width?: number;
  /** Grid height. @default 64 */
  height?: number;
  /** Pattern preset (`"coral" | "mitosis" | "mazes" | "spots"`). @default "coral" */
  preset?: ReactionDiffusionPreset;
  /** Diffusion rate A. @default 1.0 */
  dA?: number;
  /** Diffusion rate B. @default 0.5 */
  dB?: number;
  /** Custom feed rate override. */
  feed?: number;
  /** Custom kill rate override. */
  kill?: number;
}

/** Deterministic Gray-Scott 2D **Reaction-Diffusion** solver outputting float fields or canvas textures. */
export class ReactionDiffusion {
  readonly width: number;
  readonly height: number;
  dA: number;
  dB: number;
  feed: number;
  kill: number;
  private a: Float32Array;
  private b: Float32Array;
  private nextA: Float32Array;
  private nextB: Float32Array;

  /**
   * Creates a new `ReactionDiffusion`.
   *
   * **Options**
   * - `width?`: Grid width. Default: `64`
   * - `height?`: Grid height. Default: `64`
   * - `preset?`: Pattern preset (`"coral" | "mitosis" | "mazes" | "spots"`). Default: `"coral"`
   * - `dA?`: Diffusion rate A. Default: `1.0`
   * - `dB?`: Diffusion rate B. Default: `0.5`
   * - `feed?`: Custom feed rate override.
   * - `kill?`: Custom kill rate override.
   */
  constructor(options: ReactionDiffusionOptions = {}) {
    this.width = Math.max(8, Math.round(options.width ?? 64));
    this.height = Math.max(8, Math.round(options.height ?? 64));
    const p = RD_PRESETS[options.preset ?? "coral"];
    this.dA = options.dA ?? 1.0;
    this.dB = options.dB ?? 0.5;
    this.feed = options.feed ?? p.f;
    this.kill = options.kill ?? p.k;
    const len = this.width * this.height;
    this.a = new Float32Array(len);
    this.b = new Float32Array(len);
    this.nextA = new Float32Array(len);
    this.nextB = new Float32Array(len);
    this.reset();
  }

  reset(): this {
    this.a.fill(1);
    this.b.fill(0);
    const cx = Math.floor(this.width / 2);
    const cy = Math.floor(this.height / 2);
    const r = Math.max(3, Math.floor(Math.min(this.width, this.height) * 0.1));
    for (let y = cy - r; y <= cy + r; y++) {
      for (let x = cx - r; x <= cx + r; x++) {
        if (x >= 0 && x < this.width && y >= 0 && y < this.height) {
          this.b[y * this.width + x] = 1;
        }
      }
    }
    return this;
  }

  step(iterations = 1, dt = 1.0): this {
    const w = this.width;
    const h = this.height;
    for (let it = 0; it < iterations; it++) {
      for (let y = 0; y < h; y++) {
        const yU = ((y - 1 + h) % h) * w;
        const yC = y * w;
        const yD = ((y + 1) % h) * w;
        for (let x = 0; x < w; x++) {
          const xL = (x - 1 + w) % w;
          const xR = (x + 1) % w;
          const i = yC + x;
          const a = this.a[i];
          const b = this.b[i];
          const lapA =
            this.a[yC + xL] * 0.2 + this.a[yC + xR] * 0.2 +
            this.a[yU + x] * 0.2 + this.a[yD + x] * 0.2 +
            this.a[yU + xL] * 0.05 + this.a[yU + xR] * 0.05 +
            this.a[yD + xL] * 0.05 + this.a[yD + xR] * 0.05 - a;
          const lapB =
            this.b[yC + xL] * 0.2 + this.b[yC + xR] * 0.2 +
            this.b[yU + x] * 0.2 + this.b[yD + x] * 0.2 +
            this.b[yU + xL] * 0.05 + this.b[yU + xR] * 0.05 +
            this.b[yD + xL] * 0.05 + this.b[yD + xR] * 0.05 - b;
          const abb = a * b * b;
          const na = a + (this.dA * lapA - abb + this.feed * (1 - a)) * dt;
          const nb = b + (this.dB * lapB + abb - (this.kill + this.feed) * b) * dt;
          this.nextA[i] = na < 0 ? 0 : na > 1 ? 1 : na;
          this.nextB[i] = nb < 0 ? 0 : nb > 1 ? 1 : nb;
        }
      }
      const ta = this.a; this.a = this.nextA; this.nextA = ta;
      const tb = this.b; this.b = this.nextB; this.nextB = tb;
    }
    return this;
  }

  /** Samples the normalized chemical concentration `(A - B)` at pixel `(x, y)`. */
  sample(x: number, y: number): number {
    const xi = Math.max(0, Math.min(this.width - 1, Math.floor(x)));
    const yi = Math.max(0, Math.min(this.height - 1, Math.floor(y)));
    const i = yi * this.width + xi;
    return Math.max(0, Math.min(1, this.a[i] - this.b[i]));
  }

  /** Returns grayscale RGBA pixel bytes suitable for `ImageData` or WebGL2 texture upload. */
  toRGBA(): Uint8ClampedArray {
    const out = new Uint8ClampedArray(this.width * this.height * 4);
    for (let i = 0; i < this.width * this.height; i++) {
      const c = Math.max(0, Math.min(255, Math.round((this.a[i] - this.b[i]) * 255)));
      const o = i * 4;
      out[o + 0] = c;
      out[o + 1] = c;
      out[o + 2] = c;
      out[o + 3] = 255;
    }
    return out;
  }
}
