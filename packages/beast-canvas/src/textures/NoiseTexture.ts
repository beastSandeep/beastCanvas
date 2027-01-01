import { createNumberSignal, NumberSignal } from "../animation/signal";
import { Color, SolidColorInput } from "../core/Color";
import { UniformValue } from "../types";
import { BaseProceduralTextureOptions, ProceduralTexture } from "./ProceduralTexture";

export type NoiseTextureType =
  "value" | "perlin" | "fbm" | "ridged" | "multifractal" | "hybrid-multifractal" | "hetero-terrain";

export interface NoiseTextureOptions extends BaseProceduralTextureOptions {
  /**
   * Blender 4.x noise algorithm.
   * @default "fbm"
   */
  type?: NoiseTextureType;
  /** Blender's `W` evolution coordinate (morphs noise in place). @default 0 */
  w?: number;
  /**
   * Fractional fractal detail count (`0..15`, matching Blender's Detail slider).
   * `0` = base octave only, `1` = base + 1 octave, `5.2` = base + 5 full + 0.2 of the 6th.
   * @default 2
   */
  detail?: number;
  /** Alias for `detail`. */
  octaves?: number;
  /** Frequency multiplier per octave. @default 2.0 */
  lacunarity?: number;
  /** Amplitude multiplier per octave (`0..1`, Blender's Roughness). @default 0.5 */
  roughness?: number;
  /** Alias for `roughness`. */
  gain?: number;
  /** 3D domain-warp distortion strength (matches Blender's Distortion slider). @default 0 */
  distortion?: number;
  /** Normalize fractal output into `[0..1]` (matches Blender 4.x's Normalize checkbox). @default true */
  normalize?: boolean;
  /** Optional RGB 3-channel noise output (like Blender's `Color` socket). @default false */
  colorOutput?: boolean;
  /** Optional tint for low values (`0`). */
  colorA?: SolidColorInput;
  /** Optional tint for high values (`1`). */
  colorB?: SolidColorInput;
}

const NOISE_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform float uTime;
uniform float uScale;
uniform float uSeed;
uniform vec2 uOffset;
uniform float uSpeed;
uniform float uContrast;
uniform float uBrightness;
uniform float uThreshold;
uniform float uSoftness;
uniform float uInvert;

uniform int uNoiseType;
uniform float uW;
uniform float uDetail;
uniform float uLacunarity;
uniform float uRoughness;
uniform float uDistortion;
uniform int uNormalize;
uniform int uColorOutput;
uniform int uUseTint;
uniform vec4 uColorA;
uniform vec4 uColorB;

float hash31(vec3 p) {
  p = fract(p * 0.1031 + uSeed * 0.071);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

// Unit-length 3D gradient vectors (avoids cube-corner length bias in standard Perlin noise).
vec3 grad3(vec3 cell) {
  vec3 p = fract(cell * vec3(0.1031, 0.1030, 0.0973) + uSeed * 0.091);
  p += dot(p, p.yxz + 33.33);
  vec3 r = fract((p.xxy + p.yxx) * p.zyx);
  float z = r.x * 2.0 - 1.0;
  float phi = r.y * 6.28318530718;
  float sinTheta = sqrt(max(0.0, 1.0 - z * z));
  return vec3(sinTheta * cos(phi), sinTheta * sin(phi), z);
}

// 3D smooth value noise returning [0..1].
float valueNoise3D(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);

  float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, u.x);
  float nx10 = mix(n010, n110, u.x);
  float nx01 = mix(n001, n101, u.x);
  float nx11 = mix(n011, n111, u.x);

  return mix(mix(nx00, nx10, u.y), mix(nx01, nx11, u.y), u.z);
}

// Signed 3D Perlin gradient noise (Blender's snoise) in approximately [-1..1].
float snoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);

  float n000 = dot(grad3(i + vec3(0.0, 0.0, 0.0)), f - vec3(0.0, 0.0, 0.0));
  float n100 = dot(grad3(i + vec3(1.0, 0.0, 0.0)), f - vec3(1.0, 0.0, 0.0));
  float n010 = dot(grad3(i + vec3(0.0, 1.0, 0.0)), f - vec3(0.0, 1.0, 0.0));
  float n110 = dot(grad3(i + vec3(1.0, 1.0, 0.0)), f - vec3(1.0, 1.0, 0.0));
  float n001 = dot(grad3(i + vec3(0.0, 0.0, 1.0)), f - vec3(0.0, 0.0, 1.0));
  float n101 = dot(grad3(i + vec3(1.0, 0.0, 1.0)), f - vec3(1.0, 0.0, 1.0));
  float n011 = dot(grad3(i + vec3(0.0, 1.0, 1.0)), f - vec3(0.0, 1.0, 1.0));
  float n111 = dot(grad3(i + vec3(1.0, 1.0, 1.0)), f - vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, u.x);
  float nx10 = mix(n010, n110, u.x);
  float nx01 = mix(n001, n101, u.x);
  float nx11 = mix(n011, n111, u.x);

  return mix(mix(nx00, nx10, u.y), mix(nx01, nx11, u.y), u.z) * 1.15;
}

// Blender Cycles fractal_noise.h implementation (Detail = 0..15, base octave always included).
float sampleFractal(vec3 p, int mode) {
  float detail = clamp(uDetail, 0.0, 15.0);
  float lac = max(0.0, uLacunarity);
  float rough = clamp(uRoughness, 0.0, 1.0);
  int n = int(floor(detail));
  float rmd = detail - float(n);

  // mode == 2: Blender noise_fbm
  if (mode == 2) {
    float fscale = 1.0;
    float amp = 1.0;
    float maxamp = 0.0;
    float sum = 0.0;
    for (int i = 0; i <= 15; i++) {
      if (i > n) break;
      float t = snoise(fscale * p);
      sum += t * amp;
      maxamp += amp;
      amp *= rough;
      fscale *= lac;
    }
    if (rmd > 0.001 && n < 15) {
      float t = snoise(fscale * p);
      sum += t * amp * rmd;
      maxamp += amp * rmd;
    }
    float outVal = uNormalize == 1 && maxamp > 0.0 ? sum / maxamp : sum;
    return clamp(outVal * 0.5 + 0.5, 0.0, 1.0);
  }

  // mode == 3: Blender noise_ridged_multi_fractal (Musgrave weighted ridges)
  if (mode == 3) {
    float offset = 1.0;
    float gain = 2.0;
    float pwr = 1.0;
    float signal = offset - abs(snoise(p));
    signal *= signal;
    float result = signal;
    float maxamp = 1.0;
    p *= lac;
    pwr *= rough;

    for (int i = 1; i <= 15; i++) {
      if (i > n) break;
      float weight = clamp(signal * gain, 0.0, 1.0);
      signal = offset - abs(snoise(p));
      signal *= signal;
      signal *= weight;
      result += signal * pwr;
      maxamp += pwr;
      p *= lac;
      pwr *= rough;
    }
    if (rmd > 0.001 && n < 15) {
      float weight = clamp(signal * gain, 0.0, 1.0);
      signal = offset - abs(snoise(p));
      signal *= signal;
      signal *= weight;
      result += rmd * signal * pwr;
      maxamp += rmd * pwr;
    }
    return uNormalize == 1 && maxamp > 0.0
      ? clamp(result / maxamp, 0.0, 1.0)
      : clamp(result, 0.0, 1.0);
  }

  // mode == 4: Blender noise_multi_fractal
  if (mode == 4) {
    float value = 1.0;
    float pwr = 1.0;
    for (int i = 0; i <= 15; i++) {
      if (i > n) break;
      value *= max(0.0, pwr * snoise(p) + 1.0);
      pwr *= rough;
      p *= lac;
    }
    if (rmd > 0.001 && n < 15) {
      value *= max(0.0, rmd * pwr * snoise(p) + 1.0);
    }
    return uNormalize == 1 ? clamp(value * 0.5, 0.0, 1.0) : clamp(value, 0.0, 1.0);
  }

  // mode == 5: Blender noise_hybrid_multi_fractal
  if (mode == 5) {
    float offset = 0.7;
    float gain = 2.0;
    float pwr = 1.0;
    float result = pwr * (snoise(p) + offset);
    float weight = gain * result;
    float maxamp = 1.0;
    p *= lac;
    pwr *= rough;

    for (int i = 1; i <= 15; i++) {
      if (i > n) break;
      weight = clamp(weight, 0.0, 1.0);
      float signal = pwr * (snoise(p) + offset);
      result += weight * signal;
      weight *= gain * signal;
      maxamp += pwr;
      p *= lac;
      pwr *= rough;
    }
    if (rmd > 0.001 && n < 15) {
      weight = clamp(weight, 0.0, 1.0);
      float signal = pwr * (snoise(p) + offset);
      result += rmd * weight * signal;
      maxamp += rmd * pwr;
    }
    return uNormalize == 1 && maxamp > 0.0
      ? clamp((result / maxamp) * 0.65, 0.0, 1.0)
      : clamp(result * 0.5, 0.0, 1.0);
  }

  // mode == 6: Blender noise_hetero_terrain
  float offset = 1.0;
  float pwr = 1.0;
  float value = pwr * (snoise(p) + offset);
  float maxamp = 1.0;
  p *= lac;
  pwr *= rough;

  for (int i = 1; i <= 15; i++) {
    if (i > n) break;
    float increment = pwr * (snoise(p) + offset) * value;
    value += increment;
    maxamp += pwr;
    p *= lac;
    pwr *= rough;
  }
  if (rmd > 0.001 && n < 15) {
    float increment = pwr * (snoise(p) + offset) * value;
    value += rmd * increment;
    maxamp += rmd * pwr;
  }
  return uNormalize == 1 && maxamp > 0.0
    ? clamp((value / maxamp) * 0.5, 0.0, 1.0)
    : clamp(value * 0.35, 0.0, 1.0);
}

float evalNoise(vec3 p) {
  if (uNoiseType == 0) return valueNoise3D(p);
  if (uNoiseType == 1) return clamp(snoise(p) * 0.5 + 0.5, 0.0, 1.0);
  return sampleFractal(p, uNoiseType);
}

void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float wCoord = uW + uTime * uSpeed;
  vec3 p = vec3((vUv * vec2(aspect, 1.0)) * uScale + uOffset, wCoord);

  // Blender-style 3D domain warping (Distortion)
  if (uDistortion != 0.0) {
    vec3 r = vec3(
      snoise(p + vec3(13.5, 0.0, 0.0)),
      snoise(p + vec3(0.0, 29.1, 0.0)),
      snoise(p + vec3(0.0, 0.0, 47.3))
    );
    p += r * uDistortion;
  }

  float v = evalNoise(p);
  v = clamp((v - 0.5) * uContrast + 0.5 + uBrightness, 0.0, 1.0);
  if (uThreshold >= 0.0) {
    v = smoothstep(uThreshold - uSoftness, uThreshold + uSoftness, v);
  }
  if (uInvert > 0.5) {
    v = 1.0 - v;
  }

  if (uColorOutput == 1) {
    float r = v;
    float g = evalNoise(p + vec3(31.7, 11.3, 7.1));
    float b = evalNoise(p + vec3(-19.2, 47.9, 23.4));
    fragColor = vec4(r, g, b, 1.0);
    return;
  }

  if (uUseTint == 1) {
    vec4 tinted = mix(uColorA, uColorB, v);
    fragColor = vec4(tinted.rgb, tinted.a);
    return;
  }

  // Opaque grayscale (black = 0, white = 1) matching Blender's Fac socket; luma masking turns black transparent and white opaque.
  fragColor = vec4(vec3(v), 1.0);
}
`;

/**
 * Blender 4.x-style GPU **NoiseTexture** following Cycles' `fractal_noise.h` math:
 * unit-length 3D Perlin gradients, `detail` (`0..15`, fractional, base octave included),
 * clamped `roughness` (`0..1`), `lacunarity`, 3D domain-warp `distortion`, `normalize`,
 * `w` in-place evolution, `colorOutput`, and `colorA`/`colorB` tinting.
 */
export class NoiseTexture extends ProceduralTexture {
  private _type: NoiseTextureType;
  private _normalize: boolean;
  private _colorOutput: boolean;
  private _colorA: SolidColorInput | null;
  private _colorB: SolidColorInput | null;

  readonly w: NumberSignal<this>;
  readonly detail: NumberSignal<this>;
  readonly lacunarity: NumberSignal<this>;
  readonly roughness: NumberSignal<this>;
  readonly distortion: NumberSignal<this>;

  /**
   * Creates a new `NoiseTexture`.
   *
   * **Options**
   * - `type?`: Blender 4.x noise algorithm. Default: `"fbm"`
   * - `w?`: Blender's `W` evolution coordinate (morphs noise in place). Default: `0`
   * - `detail?`: Fractional fractal detail count (`0..15`, matching Blender's Detail slider). `0` = base octave only, `1` = base + 1 octave, `5.2` = base + 5 full + 0.2 of the 6th. Default: `2`
   * - `octaves?`: Alias for `detail`.
   * - `lacunarity?`: Frequency multiplier per octave. Default: `2.0`
   * - `roughness?`: Amplitude multiplier per octave (`0..1`, Blender's Roughness). Default: `0.5`
   * - `gain?`: Alias for `roughness`.
   * - `distortion?`: 3D domain-warp distortion strength (matches Blender's Distortion slider). Default: `0`
   * - `normalize?`: Normalize fractal output into `[0..1]` (matches Blender 4.x's Normalize checkbox). Default: `true`
   * - `colorOutput?`: Optional RGB 3-channel noise output (like Blender's `Color` socket). Default: `false`
   * - `colorA?`: Optional tint for low values (`0`).
   * - `colorB?`: Optional tint for high values (`1`).
   *
   * **Inherited from `BaseProceduralTextureOptions`**
   * - `width?`: Backing-store width in pixels. Default: `512`
   * - `height?`: Backing-store height in pixels. Default: `512`
   * - `scale?`: Pattern frequency/scale multiplier. Default: `6`
   * - `seed?`: Deterministic seed offset. Default: `0`
   * - `offset?`: UV translation offset `[x, y]`. Default: `[0, 0]`
   * - `speed?`: Animation speed multiplier (`0` = static, cached after first render). Default: `0`
   * - `contrast?`: Output contrast multiplier around `0.5`. Default: `1`
   * - `brightness?`: Output brightness additive offset. Default: `0`
   * - `threshold?`: Optional smoothstep threshold in `[0..1]`; omit or set `< 0` for raw continuous values.
   * - `softness?`: Edge softness around `threshold`. Default: `0.15`
   * - `invert?`: Invert output (`1 - v`). Default: `false`
   * - `wrap?`: WebGL2 texture wrap mode when sampled. Default: `"repeat"`
   */
  constructor(options: NoiseTextureOptions = {}) {
    super(options);
    this._type = options.type ?? "fbm";
    this._normalize = options.normalize ?? true;
    this._colorOutput = options.colorOutput ?? false;
    this._colorA = options.colorA ?? "#000000";
    this._colorB = options.colorB ?? "#FFFFFF";

    this.w = createNumberSignal(options.w ?? 0, this);
    this.detail = createNumberSignal(
      Math.max(0, Math.min(15, options.detail ?? options.octaves ?? 2)),
      this,
    );
    this.lacunarity = createNumberSignal(options.lacunarity ?? 2.0, this);
    this.roughness = createNumberSignal(options.roughness ?? options.gain ?? 0.5, this);
    this.distortion = createNumberSignal(options.distortion ?? 0, this);
  }

  /** Alias for `detail` signal. */
  get octaves(): NumberSignal<this> {
    return this.detail;
  }

  /** Alias for `roughness` signal. */
  get gain(): NumberSignal<this> {
    return this.roughness;
  }

  get type(): NoiseTextureType {
    return this._type;
  }
  set type(value: NoiseTextureType) {
    if (value !== this._type) {
      this._type = value;
      this.markDirty();
    }
  }

  get normalize(): boolean {
    return this._normalize;
  }
  set normalize(value: boolean) {
    if (value !== this._normalize) {
      this._normalize = value;
      this.markDirty();
    }
  }

  get colorOutput(): boolean {
    return this._colorOutput;
  }
  set colorOutput(value: boolean) {
    if (value !== this._colorOutput) {
      this._colorOutput = value;
      this.markDirty();
    }
  }

  get colorA(): SolidColorInput | null {
    return this._colorA;
  }
  set colorA(value: SolidColorInput | null) {
    this._colorA = value;
    this.markDirty();
  }

  get colorB(): SolidColorInput | null {
    return this._colorB;
  }
  set colorB(value: SolidColorInput | null) {
    this._colorB = value;
    this.markDirty();
  }

  protected getFragmentShader(): string {
    return NOISE_FRAG;
  }

  protected override getUniforms(): Record<string, UniformValue> {
    const typeMap: Record<NoiseTextureType, number> = {
      value: 0,
      perlin: 1,
      fbm: 2,
      ridged: 3,
      multifractal: 4,
      "hybrid-multifractal": 5,
      "hetero-terrain": 6,
    };
    const useTint = this._colorA !== null || this._colorB !== null;
    return {
      uNoiseType: typeMap[this._type],
      uW: this.w(),
      uDetail: Math.max(0, Math.min(15, this.detail())),
      uLacunarity: this.lacunarity(),
      uRoughness: this.roughness(),
      uDistortion: this.distortion(),
      uNormalize: this._normalize ? 1 : 0,
      uColorOutput: this._colorOutput ? 1 : 0,
      uUseTint: useTint ? 1 : 0,
      uColorA: Color.toRGBA(this._colorA ?? "#000000"),
      uColorB: Color.toRGBA(this._colorB ?? "#ffffff"),
    };
  }
}
