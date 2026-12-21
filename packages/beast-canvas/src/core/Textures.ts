import { Color, SolidColorInput } from "./Color";
import { Material, MaterialOptions, TextureMapInput } from "./Material";

export interface ProceduralTextureOptions {
  /** Texture width in pixels. @default 512 */
  width?: number;
  /** Texture height in pixels. @default 512 */
  height?: number;
  /** Primary color. */
  colorA?: SolidColorInput;
  /** Secondary color. */
  colorB?: SolidColorInput;
  /** Pattern repetition/scale multiplier. @default 8 */
  scale?: number;
  /** Deterministic PRNG seed. @default 42 */
  seed?: number;
}

export interface TextureMapsBundle {
  /** Base color / albedo map. */
  colorMap?: TextureMapInput;
  /** Tangent-space RGB normal map. */
  normalMap?: TextureMapInput;
  /** Grayscale bump/height canvas — automatically converted to a normal map when `normalMap` is omitted. */
  bumpMap?: HTMLCanvasElement;
  /** Strength for auto-generated normal map from `bumpMap`. @default 2.5 */
  bumpScale?: number;
  /** Grayscale roughness map. */
  roughnessMap?: TextureMapInput;
  /** Grayscale metalness map. */
  metalnessMap?: TextureMapInput;
  /** Grayscale ambient occlusion map. */
  aoMap?: TextureMapInput;
  /** Self-illumination / emissive map. */
  emissiveMap?: TextureMapInput;
  /** Specular tint map. */
  specularMap?: TextureMapInput;
  /** Alpha cutout / transparency map. */
  alphaMap?: TextureMapInput;
  /** Extra `MaterialOptions` (roughness, metalness, uvScale, etc.). */
  material?: Omit<
    MaterialOptions,
    | "albedoMap"
    | "normalMap"
    | "roughnessMap"
    | "metalnessMap"
    | "aoMap"
    | "emissiveMap"
    | "specularMap"
    | "alphaMap"
  >;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(8, Math.round(w));
  canvas.height = Math.max(8, Math.round(h));
  const c2d = canvas.getContext("2d")!;
  return [canvas, c2d];
}

function css(color: SolidColorInput): string {
  if (typeof color === "string") return color;
  const [r, g, b, a] = Color.toRGBA(color);
  return `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a})`;
}

function hash2(x: number, y: number, seed: number): number {
  let n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  n -= Math.floor(n);
  return n;
}

function valueNoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, seed);
  const b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed);
  const d = hash2(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm2(x: number, y: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq, y * freq, seed + i * 17);
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return sum / Math.max(1e-6, norm);
}

/**
 * Built-in zero-dependency procedural texture library & PBR map composer.
 *
 * Every generator returns an `HTMLCanvasElement` that plugs directly into:
 * - 2D shapes & `Txt` (`new Rect({ texture: Textures.marble() })`)
 * - `Img` (`new Img({ src: Textures.plasma() })`)
 * - 3D `Material` (`Textures.fromMaps({ colorMap, bumpMap, roughnessMap })`)
 */
export const Textures = {
  /** Crisp checkerboard pattern. */
  checker(opts: ProceduralTextureOptions = {}): HTMLCanvasElement {
    const w = opts.width ?? 512;
    const h = opts.height ?? 512;
    const cells = Math.max(2, Math.round(opts.scale ?? 8));
    const [canvas, c2d] = makeCanvas(w, h);
    const cw = w / cells;
    const ch = h / cells;
    const colA = css(opts.colorA ?? "#1e293b");
    const colB = css(opts.colorB ?? "#334155");
    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) {
        c2d.fillStyle = (x + y) % 2 === 0 ? colA : colB;
        c2d.fillRect(x * cw, y * ch, Math.ceil(cw), Math.ceil(ch));
      }
    }
    return canvas;
  },

  /** Blueprint-style coordinate grid. */
  grid(opts: ProceduralTextureOptions = {}): HTMLCanvasElement {
    const w = opts.width ?? 512;
    const h = opts.height ?? 512;
    const cells = Math.max(2, Math.round(opts.scale ?? 8));
    const [canvas, c2d] = makeCanvas(w, h);
    c2d.fillStyle = css(opts.colorA ?? "#0b1120");
    c2d.fillRect(0, 0, w, h);
    c2d.strokeStyle = css(opts.colorB ?? "rgba(56, 189, 248, 0.35)");
    c2d.lineWidth = Math.max(1, w / 256);
    const stepX = w / cells;
    const stepY = h / cells;
    c2d.beginPath();
    for (let i = 0; i <= cells; i++) {
      c2d.moveTo(i * stepX, 0);
      c2d.lineTo(i * stepX, h);
      c2d.moveTo(0, i * stepY);
      c2d.lineTo(w, i * stepY);
    }
    c2d.stroke();
    return canvas;
  },

  /** Diagonal stripes. */
  stripes(opts: ProceduralTextureOptions = {}): HTMLCanvasElement {
    const w = opts.width ?? 512;
    const h = opts.height ?? 512;
    const count = Math.max(2, Math.round(opts.scale ?? 10));
    const [canvas, c2d] = makeCanvas(w, h);
    c2d.fillStyle = css(opts.colorA ?? "#0f172a");
    c2d.fillRect(0, 0, w, h);
    c2d.fillStyle = css(opts.colorB ?? "#38bdf8");
    const stripeW = (w * 2) / count;
    c2d.save();
    c2d.translate(w * 0.5, h * 0.5);
    c2d.rotate(-Math.PI / 4);
    for (let x = -w * 1.5; x < w * 1.5; x += stripeW) {
      c2d.fillRect(x, -h * 1.5, stripeW * 0.45, h * 3);
    }
    c2d.restore();
    return canvas;
  },

  /** Smooth radial glow map. */
  radialGlow(opts: ProceduralTextureOptions = {}): HTMLCanvasElement {
    const w = opts.width ?? 512;
    const h = opts.height ?? 512;
    const [canvas, c2d] = makeCanvas(w, h);
    const g = c2d.createRadialGradient(w * 0.5, h * 0.5, 0, w * 0.5, h * 0.5, Math.min(w, h) * 0.5);
    g.addColorStop(0, css(opts.colorA ?? "#38bdf8"));
    g.addColorStop(0.55, css(opts.colorB ?? "#6366f1"));
    g.addColorStop(1, "rgba(0,0,0,0)");
    c2d.fillStyle = g;
    c2d.fillRect(0, 0, w, h);
    return canvas;
  },

  /** Smooth value-noise grayscale or tinted texture. */
  noise(opts: ProceduralTextureOptions = {}): HTMLCanvasElement {
    const w = opts.width ?? 256;
    const h = opts.height ?? 256;
    const scale = opts.scale ?? 8;
    const seed = opts.seed ?? 42;
    const a = Color.toRGBA(opts.colorA ?? "#0f172a");
    const b = Color.toRGBA(opts.colorB ?? "#e2e8f0");
    const [canvas, c2d] = makeCanvas(w, h);
    const img = c2d.createImageData(w, h);
    const d = img.data;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const n = fbm2((x / w) * scale, (y / h) * scale, seed, 4);
        const idx = (y * w + x) * 4;
        d[idx] = Math.round((a[0] + (b[0] - a[0]) * n) * 255);
        d[idx + 1] = Math.round((a[1] + (b[1] - a[1]) * n) * 255);
        d[idx + 2] = Math.round((a[2] + (b[2] - a[2]) * n) * 255);
        d[idx + 3] = 255;
      }
    }
    c2d.putImageData(img, 0, 0);
    return canvas;
  },

  /** Organic wood grain texture. */
  wood(opts: ProceduralTextureOptions = {}): HTMLCanvasElement {
    const w = opts.width ?? 256;
    const h = opts.height ?? 256;
    const scale = opts.scale ?? 6;
    const seed = opts.seed ?? 11;
    const a = Color.toRGBA(opts.colorA ?? "#5c3a21");
    const b = Color.toRGBA(opts.colorB ?? "#b98552");
    const [canvas, c2d] = makeCanvas(w, h);
    const img = c2d.createImageData(w, h);
    const d = img.data;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = (x / w) * scale;
        const v = (y / h) * scale;
        const grain = fbm2(u * 0.6, v * 2.5, seed, 4);
        const ring = 0.5 + 0.5 * Math.sin((u * 4 + grain * 5.2) * Math.PI);
        const idx = (y * w + x) * 4;
        d[idx] = Math.round((a[0] + (b[0] - a[0]) * ring) * 255);
        d[idx + 1] = Math.round((a[1] + (b[1] - a[1]) * ring) * 255);
        d[idx + 2] = Math.round((a[2] + (b[2] - a[2]) * ring) * 255);
        d[idx + 3] = 255;
      }
    }
    c2d.putImageData(img, 0, 0);
    return canvas;
  },

  /** Veined marble texture. */
  marble(opts: ProceduralTextureOptions = {}): HTMLCanvasElement {
    const w = opts.width ?? 256;
    const h = opts.height ?? 256;
    const scale = opts.scale ?? 5;
    const seed = opts.seed ?? 29;
    const a = Color.toRGBA(opts.colorA ?? "#1e293b");
    const b = Color.toRGBA(opts.colorB ?? "#f1f5f9");
    const [canvas, c2d] = makeCanvas(w, h);
    const img = c2d.createImageData(w, h);
    const d = img.data;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = (x / w) * scale;
        const v = (y / h) * scale;
        const turb = fbm2(u, v, seed, 5);
        const vein = Math.pow(Math.abs(Math.sin((u + v + turb * 3.4) * Math.PI)), 0.45);
        const idx = (y * w + x) * 4;
        d[idx] = Math.round((a[0] + (b[0] - a[0]) * vein) * 255);
        d[idx + 1] = Math.round((a[1] + (b[1] - a[1]) * vein) * 255);
        d[idx + 2] = Math.round((a[2] + (b[2] - a[2]) * vein) * 255);
        d[idx + 3] = 255;
      }
    }
    c2d.putImageData(img, 0, 0);
    return canvas;
  },

  /** Brushed anisotropic metal texture. */
  brushedMetal(opts: ProceduralTextureOptions = {}): HTMLCanvasElement {
    const w = opts.width ?? 256;
    const h = opts.height ?? 256;
    const seed = opts.seed ?? 7;
    const a = Color.toRGBA(opts.colorA ?? "#475569");
    const b = Color.toRGBA(opts.colorB ?? "#cbd5e1");
    const [canvas, c2d] = makeCanvas(w, h);
    const img = c2d.createImageData(w, h);
    const d = img.data;
    for (let y = 0; y < h; y++) {
      const streak = hash2(0, y, seed);
      for (let x = 0; x < w; x++) {
        const micro = valueNoise(x * 0.08, y * 0.9, seed + 3);
        const t = Math.max(0, Math.min(1, streak * 0.45 + micro * 0.55));
        const idx = (y * w + x) * 4;
        d[idx] = Math.round((a[0] + (b[0] - a[0]) * t) * 255);
        d[idx + 1] = Math.round((a[1] + (b[1] - a[1]) * t) * 255);
        d[idx + 2] = Math.round((a[2] + (b[2] - a[2]) * t) * 255);
        d[idx + 3] = 255;
      }
    }
    c2d.putImageData(img, 0, 0);
    return canvas;
  },

  /** Woven carbon-fiber pattern. */
  carbonFiber(opts: ProceduralTextureOptions = {}): HTMLCanvasElement {
    const w = opts.width ?? 256;
    const h = opts.height ?? 256;
    const cells = Math.max(4, Math.round(opts.scale ?? 16));
    const [canvas, c2d] = makeCanvas(w, h);
    const cw = w / cells;
    const ch = h / cells;
    const colA = css(opts.colorA ?? "#0f172a");
    const colB = css(opts.colorB ?? "#334155");
    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) {
        const even = (x + y) % 2 === 0;
        const g = even
          ? c2d.createLinearGradient(x * cw, y * ch, x * cw + cw, y * ch)
          : c2d.createLinearGradient(x * cw, y * ch, x * cw, y * ch + ch);
        g.addColorStop(0, colA);
        g.addColorStop(0.5, colB);
        g.addColorStop(1, colA);
        c2d.fillStyle = g;
        c2d.fillRect(x * cw, y * ch, Math.ceil(cw), Math.ceil(ch));
      }
    }
    return canvas;
  },

  /** Colorful procedural plasma gradient texture. */
  plasma(opts: ProceduralTextureOptions = {}): HTMLCanvasElement {
    const w = opts.width ?? 256;
    const h = opts.height ?? 256;
    const scale = opts.scale ?? 5;
    const seed = opts.seed ?? 99;
    const a = Color.toRGBA(opts.colorA ?? "#38bdf8");
    const b = Color.toRGBA(opts.colorB ?? "#f472b6");
    const [canvas, c2d] = makeCanvas(w, h);
    const img = c2d.createImageData(w, h);
    const d = img.data;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = (x / w) * scale;
        const v = (y / h) * scale;
        const n = fbm2(u + Math.sin(v * 2), v + Math.cos(u * 2), seed, 4);
        const idx = (y * w + x) * 4;
        d[idx] = Math.round((a[0] + (b[0] - a[0]) * n) * 255);
        d[idx + 1] = Math.round((a[1] + (b[1] - a[1]) * n) * 255);
        d[idx + 2] = Math.round((a[2] + (b[2] - a[2]) * n) * 255);
        d[idx + 3] = 255;
      }
    }
    c2d.putImageData(img, 0, 0);
    return canvas;
  },

  /** Converts a grayscale height/bump canvas into a tangent-space RGB normal map. */
  heightToNormalMap(bumpCanvas: HTMLCanvasElement, strength = 2.5): HTMLCanvasElement {
    const w = bumpCanvas.width;
    const h = bumpCanvas.height;
    const srcCtx = bumpCanvas.getContext("2d")!;
    const srcData = srcCtx.getImageData(0, 0, w, h).data;
    const [out, outCtx] = makeCanvas(w, h);
    const outImg = outCtx.createImageData(w, h);
    const d = outImg.data;

    const sample = (x: number, y: number): number => {
      const cx = (x + w) % w;
      const cy = (y + h) % h;
      return srcData[(cy * w + cx) * 4] / 255;
    };

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
        const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
        const dz = 1.0;
        const len = Math.hypot(dx, dy, dz) || 1;
        const idx = (y * w + x) * 4;
        d[idx] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
        d[idx + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
        d[idx + 2] = Math.round(((dz / len) * 0.5 + 0.5) * 255);
        d[idx + 3] = 255;
      }
    }
    outCtx.putImageData(outImg, 0, 0);
    return out;
  },

  /**
   * Ready-to-use WebGL2 **animated FBM noise** GLSL ES 3.00 fragment shader.
   * Attach to any shape via:
   * ```ts
   * new Rect({
   *   width: 1920, height: 1080,
   *   shaders: {
   *     fragment: Textures.noiseShader,
   *     uniforms: { uSpeed: 0.5, uScale: 4.5, uColorA: new Color("#070b14"), uColorB: new Color("#38bdf8") },
   *   },
   * });
   * ```
   */
  noiseShader: /* glsl */ `#version 300 es
precision highp float;

uniform float uSpeed;
uniform float uScale;
uniform vec4 uColorA;
uniform vec4 uColorB;

float _hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float _noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(_hash(i), _hash(i + vec2(1.0, 0.0)), u.x),
    mix(_hash(i + vec2(0.0, 1.0)), _hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float _fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * _noise(p);
    p *= 2.04;
    a *= 0.5;
  }
  return v;
}

void main() {
  float s = uScale > 0.01 ? uScale : 4.5;
  float t = time * (uSpeed != 0.0 ? uSpeed : 0.4);
  vec2 p = screenUV * s;
  float n = _fbm(p + vec2(t, -t * 0.6));
  float n2 = _fbm(p * 1.3 - vec2(t * 0.4, n * 1.8));
  vec3 cA = uColorA.a > 0.0 ? uColorA.rgb : vec3(0.03, 0.05, 0.09);
  vec3 cB = uColorB.a > 0.0 ? uColorB.rgb : vec3(0.22, 0.74, 0.97);
  outColor = vec4(mix(cA, cB, n2), 1.0);
}
`,

  /** Builds a ready-to-use PBR `Material` from individual texture maps (auto-converts `bumpMap` → `normalMap`). */
  fromMaps(bundle: TextureMapsBundle): Material {
    const normalMap =
      bundle.normalMap ??
      (bundle.bumpMap ? Textures.heightToNormalMap(bundle.bumpMap, bundle.bumpScale ?? 2.5) : null);

    return new Material({
      ...(bundle.material ?? {}),
      albedoMap: bundle.colorMap ?? null,
      normalMap,
      roughnessMap: bundle.roughnessMap ?? null,
      metalnessMap: bundle.metalnessMap ?? null,
      aoMap: bundle.aoMap ?? null,
      emissiveMap: bundle.emissiveMap ?? null,
      specularMap: bundle.specularMap ?? null,
      alphaMap: bundle.alphaMap ?? null,
    });
  },
};
