import { Color, SolidColorInput } from "../core/Color";
import { UniformValue } from "../types";
import { BaseProceduralTextureOptions, ProceduralTexture } from "./ProceduralTexture";

export interface CheckerTextureOptions extends BaseProceduralTextureOptions {
  /** First tile color (or omit for grayscale `0`/`1` mask). */
  colorA?: SolidColorInput;
  /** Second tile color (or omit for grayscale `0`/`1` mask). */
  colorB?: SolidColorInput;
}

const CHECKER_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform float uTime;
uniform float uScale;
uniform vec2 uOffset;
uniform float uSpeed;
uniform float uContrast;
uniform float uBrightness;
uniform float uThreshold;
uniform float uSoftness;
uniform float uInvert;

uniform int uUseTint;
uniform vec4 uColorA;
uniform vec4 uColorB;

void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = (vUv * vec2(aspect, 1.0)) * uScale + uOffset + vec2(uTime * uSpeed, 0.0);
  vec2 cell = floor(p);
  float v = mod(cell.x + cell.y, 2.0);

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
 * Blender-inspired GPU **CheckerTexture** for masks, calibration grids, and stylized patterns.
 */
export class CheckerTexture extends ProceduralTexture {
  private _colorA: SolidColorInput | null;
  private _colorB: SolidColorInput | null;

  /**
   * Creates a new `CheckerTexture`.
   *
   * **Options**
   * - `colorA?`: First tile color (or omit for grayscale `0`/`1` mask).
   * - `colorB?`: Second tile color (or omit for grayscale `0`/`1` mask).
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
  constructor(options: CheckerTextureOptions = {}) {
    super(options);
    this._colorA = options.colorA ?? null;
    this._colorB = options.colorB ?? null;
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
    return CHECKER_FRAG;
  }

  protected override getUniforms(): Record<string, UniformValue> {
    const useTint = this._colorA !== null || this._colorB !== null;
    return {
      uUseTint: useTint ? 1 : 0,
      uColorA: Color.toRGBA(this._colorA ?? "#000000"),
      uColorB: Color.toRGBA(this._colorB ?? "#ffffff"),
    };
  }
}
