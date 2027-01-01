import { UniformValue } from "../types";
import { BaseProceduralTextureOptions, ProceduralTexture } from "./ProceduralTexture";

export interface WhiteNoiseTextureOptions extends BaseProceduralTextureOptions {
  /** Output per-pixel random RGB color instead of grayscale. @default false */
  colorOutput?: boolean;
}

const WHITE_NOISE_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform float uTime;
uniform float uSeed;
uniform float uSpeed;
uniform float uContrast;
uniform float uBrightness;
uniform float uThreshold;
uniform float uSoftness;
uniform float uInvert;
uniform int uColorOutput;

float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 hash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}

void main() {
  vec2 px = floor(vUv * uResolution);
  float t = floor(uTime * uSpeed * 30.0);
  vec3 seed = vec3(px, uSeed + t);

  vec3 rgb = hash33(seed);
  float v = uColorOutput == 1
    ? dot(rgb, vec3(0.299, 0.587, 0.114))
    : hash13(seed);

  v = clamp((v - 0.5) * uContrast + 0.5 + uBrightness, 0.0, 1.0);
  if (uThreshold >= 0.0) {
    v = smoothstep(uThreshold - uSoftness, uThreshold + uSoftness, v);
  }
  if (uInvert > 0.5) {
    v = 1.0 - v;
    rgb = 1.0 - rgb;
  }

  if (uColorOutput == 1) {
    fragColor = vec4(rgb, v);
    return;
  }

  fragColor = vec4(vec3(v), 1.0);
}
`;

/**
 * Blender-inspired GPU **WhiteNoiseTexture** generating deterministic per-pixel hash noise
 * (film grain, static, dithering masks).
 */
export class WhiteNoiseTexture extends ProceduralTexture {
  private _colorOutput: boolean;

  /**
   * Creates a new `WhiteNoiseTexture`.
   *
   * **Options**
   * - `colorOutput?`: Output per-pixel random RGB color instead of grayscale. Default: `false`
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
  constructor(options: WhiteNoiseTextureOptions = {}) {
    super(options);
    this._colorOutput = options.colorOutput ?? false;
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

  protected getFragmentShader(): string {
    return WHITE_NOISE_FRAG;
  }

  protected override getUniforms(): Record<string, UniformValue> {
    return {
      uColorOutput: this._colorOutput ? 1 : 0,
    };
  }
}
