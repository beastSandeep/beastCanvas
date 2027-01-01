import { Color, SolidColorInput } from "../core/Color";
import { UniformValue } from "../types";
import { BaseProceduralTextureOptions, ProceduralTexture } from "./ProceduralTexture";

export type WaveTextureType = "bands" | "rings";
export type WaveTextureProfile = "sin" | "saw" | "triangle";
export type WaveTextureDirection = "x" | "y" | "diagonal";

export interface WaveTextureOptions extends BaseProceduralTextureOptions {
  /** Wave layout (`"bands"` or `"rings"`). @default "bands" */
  type?: WaveTextureType;
  /** Wave profile (`"sin"`, `"saw"`, or `"triangle"`). @default "sin" */
  profile?: WaveTextureProfile;
  /** Direction for `"bands"` mode (`"x"`, `"y"`, or `"diagonal"`). @default "x" */
  direction?: WaveTextureDirection;
  /** Noise distortion amount (matches Blender's Distortion slider). @default 0 */
  distortion?: number;
  /** Distortion detail octaves (`1..6`). @default 2 */
  detail?: number;
  /** Phase offset in radians. @default 0 */
  phaseOffset?: number;
  /** Optional tint for low values (`0`). */
  colorA?: SolidColorInput;
  /** Optional tint for high values (`1`). */
  colorB?: SolidColorInput;
}

const WAVE_FRAG = /* glsl */ `#version 300 es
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

uniform int uWaveType;
uniform int uProfile;
uniform int uDirection;
uniform float uDistortion;
uniform int uDetail;
uniform float uPhaseOffset;
uniform int uUseTint;
uniform vec4 uColorA;
uniform vec4 uColorB;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21) + uSeed * 0.137);
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float sum = 0.0;
  float amp = 0.5;
  float norm = 0.0;
  for (int i = 0; i < 6; i++) {
    if (i >= uDetail) break;
    sum += amp * valueNoise(p);
    norm += amp;
    p *= 2.02;
    amp *= 0.5;
  }
  return norm > 0.0 ? sum / norm : 0.0;
}

void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = ((vUv - 0.5) * vec2(aspect, 1.0)) * uScale + uOffset;

  float n = 0.0;
  if (uWaveType == 0) {
    if (uDirection == 0) n = p.x;
    else if (uDirection == 1) n = p.y;
    else n = (p.x + p.y) * 0.70710678;
  } else {
    n = length(p);
  }

  n = n * 6.2831853 + uPhaseOffset + uTime * uSpeed * 3.1415926;

  if (uDistortion > 0.0) {
    n += uDistortion * (fbm(p * 1.5 + vec2(uTime * uSpeed * 0.25)) * 2.0 - 1.0) * 3.1415926;
  }

  float v = 0.0;
  if (uProfile == 0) {
    v = 0.5 + 0.5 * sin(n);
  } else if (uProfile == 1) {
    v = fract(n / 6.2831853);
  } else {
    v = abs(fract(n / 6.2831853) * 2.0 - 1.0);
  }

  v = clamp((v - 0.5) * uContrast + 0.5 + uBrightness, 0.0, 1.0);
  if (uThreshold >= 0.0) {
    v = smoothstep(uThreshold - uSoftness, uThreshold + uSoftness, v);
  }
  if (uInvert > 0.5) {
    v = 1.0 - v;
  }

  if (uUseTint == 1) {
    vec4 tinted = mix(uColorA, uColorB, v);
    fragColor = vec4(tinted.rgb, tinted.a);
    return;
  }

  fragColor = vec4(vec3(v), 1.0);
}
`;

/**
 * Blender-inspired GPU **WaveTexture** (`bands` / `rings`, `sin` / `saw` / `triangle`)
 * with domain-warp `distortion` and optional tint colors.
 */
export class WaveTexture extends ProceduralTexture {
  private _type: WaveTextureType;
  private _profile: WaveTextureProfile;
  private _direction: WaveTextureDirection;
  private _distortion: number;
  private _detail: number;
  private _phaseOffset: number;
  private _colorA: SolidColorInput | null;
  private _colorB: SolidColorInput | null;

  /**
   * Creates a new `WaveTexture`.
   *
   * **Options**
   * - `type?`: Wave layout (`"bands"` or `"rings"`). Default: `"bands"`
   * - `profile?`: Wave profile (`"sin"`, `"saw"`, or `"triangle"`). Default: `"sin"`
   * - `direction?`: Direction for `"bands"` mode (`"x"`, `"y"`, or `"diagonal"`). Default: `"x"`
   * - `distortion?`: Noise distortion amount (matches Blender's Distortion slider). Default: `0`
   * - `detail?`: Distortion detail octaves (`1..6`). Default: `2`
   * - `phaseOffset?`: Phase offset in radians. Default: `0`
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
  constructor(options: WaveTextureOptions = {}) {
    super(options);
    this._type = options.type ?? "bands";
    this._profile = options.profile ?? "sin";
    this._direction = options.direction ?? "x";
    this._distortion = options.distortion ?? 0;
    this._detail = Math.max(1, Math.min(6, Math.round(options.detail ?? 2)));
    this._phaseOffset = options.phaseOffset ?? 0;
    this._colorA = options.colorA ?? null;
    this._colorB = options.colorB ?? null;
  }

  get type(): WaveTextureType {
    return this._type;
  }
  set type(value: WaveTextureType) {
    if (value !== this._type) {
      this._type = value;
      this.markDirty();
    }
  }

  get profile(): WaveTextureProfile {
    return this._profile;
  }
  set profile(value: WaveTextureProfile) {
    if (value !== this._profile) {
      this._profile = value;
      this.markDirty();
    }
  }

  get direction(): WaveTextureDirection {
    return this._direction;
  }
  set direction(value: WaveTextureDirection) {
    if (value !== this._direction) {
      this._direction = value;
      this.markDirty();
    }
  }

  get distortion(): number {
    return this._distortion;
  }
  set distortion(value: number) {
    if (value !== this._distortion) {
      this._distortion = value;
      this.markDirty();
    }
  }

  get detail(): number {
    return this._detail;
  }
  set detail(value: number) {
    const next = Math.max(1, Math.min(6, Math.round(value)));
    if (next !== this._detail) {
      this._detail = next;
      this.markDirty();
    }
  }

  get phaseOffset(): number {
    return this._phaseOffset;
  }
  set phaseOffset(value: number) {
    if (value !== this._phaseOffset) {
      this._phaseOffset = value;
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
    return WAVE_FRAG;
  }

  protected override getUniforms(): Record<string, UniformValue> {
    const useTint = this._colorA !== null || this._colorB !== null;
    return {
      uWaveType: this._type === "bands" ? 0 : 1,
      uProfile: this._profile === "sin" ? 0 : this._profile === "saw" ? 1 : 2,
      uDirection: this._direction === "x" ? 0 : this._direction === "y" ? 1 : 2,
      uDistortion: this._distortion,
      uDetail: this._detail,
      uPhaseOffset: this._phaseOffset,
      uUseTint: useTint ? 1 : 0,
      uColorA: Color.toRGBA(this._colorA ?? "#000000"),
      uColorB: Color.toRGBA(this._colorB ?? "#ffffff"),
    };
  }
}
