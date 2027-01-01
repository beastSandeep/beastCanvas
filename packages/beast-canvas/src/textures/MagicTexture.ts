import { UniformValue } from "../types";
import { BaseProceduralTextureOptions, ProceduralTexture } from "./ProceduralTexture";

export interface MagicTextureOptions extends BaseProceduralTextureOptions {
  /** Iteration depth of the trigonometric interference pattern (`1..10`). @default 3 */
  depth?: number;
  /** Distortion intensity (matches Blender's Distortion slider). @default 1 */
  distortion?: number;
  /** Output psychedelic RGB interference colors instead of grayscale. @default false */
  colorOutput?: boolean;
}

const MAGIC_FRAG = /* glsl */ `#version 300 es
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

uniform int uDepth;
uniform float uDistortion;
uniform int uColorOutput;

void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = ((vUv - 0.5) * vec2(aspect, 1.0)) * uScale + uOffset;

  float dist = uDistortion * 0.1;
  float t = uTime * uSpeed * 0.35;

  float x = sin((p.x + p.y + t) * 5.0);
  float y = cos((-p.x + p.y - t) * 5.0);
  float z = -cos((-p.x - p.y + t) * 5.0);

  if (uDepth > 0) {
    x *= dist;
    y *= dist;
    z *= dist;
    float y2 = -cos(x - y + z);
    y2 *= dist;
    if (uDepth > 1) {
      x = cos(x - y2 - z) * dist;
      if (uDepth > 2) {
        y2 = sin(-x - y2 - z) * dist;
        if (uDepth > 3) {
          z = -cos(-x - y2 + z) * dist;
          if (uDepth > 4) {
            x = sin(x + y2 - z) * dist;
          }
        }
      }
    }
    y = y2;
  }

  vec3 rgb = clamp(vec3(x, y, z) * 0.5 + 0.5, 0.0, 1.0);
  float v = dot(rgb, vec3(0.299, 0.587, 0.114));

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
 * Blender-inspired GPU **MagicTexture** producing swirling trigonometric interference patterns.
 */
export class MagicTexture extends ProceduralTexture {
  private _depth: number;
  private _distortion: number;
  private _colorOutput: boolean;

  /**
   * Creates a new `MagicTexture`.
   *
   * **Options**
   * - `depth?`: Iteration depth of the trigonometric interference pattern (`1..10`). Default: `3`
   * - `distortion?`: Distortion intensity (matches Blender's Distortion slider). Default: `1`
   * - `colorOutput?`: Output psychedelic RGB interference colors instead of grayscale. Default: `false`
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
  constructor(options: MagicTextureOptions = {}) {
    super(options);
    this._depth = Math.max(0, Math.min(10, Math.round(options.depth ?? 3)));
    this._distortion = options.distortion ?? 1;
    this._colorOutput = options.colorOutput ?? false;
  }

  get depth(): number {
    return this._depth;
  }
  set depth(value: number) {
    const next = Math.max(0, Math.min(10, Math.round(value)));
    if (next !== this._depth) {
      this._depth = next;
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
    return MAGIC_FRAG;
  }

  protected override getUniforms(): Record<string, UniformValue> {
    return {
      uDepth: this._depth,
      uDistortion: this._distortion,
      uColorOutput: this._colorOutput ? 1 : 0,
    };
  }
}
