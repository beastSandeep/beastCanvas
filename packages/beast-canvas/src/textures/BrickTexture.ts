import { Color, SolidColorInput } from "../core/Color";
import { UniformValue } from "../types";
import { BaseProceduralTextureOptions, ProceduralTexture } from "./ProceduralTexture";

export interface BrickTextureOptions extends BaseProceduralTextureOptions {
  /** Horizontal offset fraction for alternating rows (`0..1`). @default 0.5 */
  rowOffset?: number;
  /** Width multiplier on alternating rows. @default 1 */
  squash?: number;
  /** Brick width in UV cell units. @default 0.5 */
  brickWidth?: number;
  /** Row height in UV cell units. @default 0.25 */
  rowHeight?: number;
  /** Mortar thickness (`0..0.2`). @default 0.02 */
  mortarSize?: number;
  /** Mortar edge softness (`0..1`). @default 0.1 */
  mortarSmooth?: number;
  /** First brick color (defaults to white). */
  colorA?: SolidColorInput;
  /** Second brick color (defaults to light gray). */
  colorB?: SolidColorInput;
  /** Mortar color (defaults to black so mortar cuts out cleanly in masks). */
  mortarColor?: SolidColorInput;
}

const BRICK_FRAG = /* glsl */ `#version 300 es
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

uniform float uRowOffset;
uniform float uSquash;
uniform float uBrickWidth;
uniform float uRowHeight;
uniform float uMortarSize;
uniform float uMortarSmooth;
uniform vec4 uColorA;
uniform vec4 uColorB;
uniform vec4 uMortarColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21) + uSeed * 0.137);
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = (vUv * vec2(aspect, 1.0)) * uScale + uOffset + vec2(uTime * uSpeed, 0.0);

  float rowH = max(0.01, uRowHeight);
  float row = floor(p.y / rowH);
  float isOdd = mod(row, 2.0);
  float brickW = max(0.01, uBrickWidth * (isOdd > 0.5 ? max(0.1, uSquash) : 1.0));
  float xShifted = p.x + isOdd * uRowOffset * brickW;

  vec2 cell = vec2(floor(xShifted / brickW), row);
  float fx = fract(xShifted / brickW);
  float fy = fract(p.y / rowH);

  // Mortar distance relative to brick edge
  float mx = min(fx, 1.0 - fx) * brickW;
  float my = min(fy, 1.0 - fy) * rowH;
  float distToEdge = min(mx, my);

  float mSize = max(0.0, uMortarSize);
  float mSmooth = max(0.0005, uMortarSmooth * mSize + 0.0005);
  float brickMask = smoothstep(mSize - mSmooth, mSize + mSmooth, distToEdge);

  float rnd = hash21(cell);
  vec4 brickCol = mix(uColorA, uColorB, rnd);
  vec4 col = mix(uMortarColor, brickCol, brickMask);

  float v = dot(col.rgb, vec3(0.299, 0.587, 0.114));
  v = clamp((v - 0.5) * uContrast + 0.5 + uBrightness, 0.0, 1.0);
  if (uThreshold >= 0.0) {
    v = smoothstep(uThreshold - uSoftness, uThreshold + uSoftness, v);
  }
  if (uInvert > 0.5) {
    v = 1.0 - v;
    col.rgb = 1.0 - col.rgb;
  }

  fragColor = vec4(col.rgb, v * col.a);
}
`;

/**
 * Blender-inspired GPU **BrickTexture** with configurable brick size, row offset,
 * alternating row squash, mortar width/softness, and per-brick color variation.
 */
export class BrickTexture extends ProceduralTexture {
  private _rowOffset: number;
  private _squash: number;
  private _brickWidth: number;
  private _rowHeight: number;
  private _mortarSize: number;
  private _mortarSmooth: number;
  private _colorA: SolidColorInput;
  private _colorB: SolidColorInput;
  private _mortarColor: SolidColorInput;

  /**
   * Creates a new `BrickTexture`.
   *
   * **Options**
   * - `rowOffset?`: Horizontal offset fraction for alternating rows (`0..1`). Default: `0.5`
   * - `squash?`: Width multiplier on alternating rows. Default: `1`
   * - `brickWidth?`: Brick width in UV cell units. Default: `0.5`
   * - `rowHeight?`: Row height in UV cell units. Default: `0.25`
   * - `mortarSize?`: Mortar thickness (`0..0.2`). Default: `0.02`
   * - `mortarSmooth?`: Mortar edge softness (`0..1`). Default: `0.1`
   * - `colorA?`: First brick color (defaults to white).
   * - `colorB?`: Second brick color (defaults to light gray).
   * - `mortarColor?`: Mortar color (defaults to black so mortar cuts out cleanly in masks).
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
  constructor(options: BrickTextureOptions = {}) {
    super(options);
    this._rowOffset = options.rowOffset ?? 0.5;
    this._squash = options.squash ?? 1;
    this._brickWidth = options.brickWidth ?? 0.5;
    this._rowHeight = options.rowHeight ?? 0.25;
    this._mortarSize = options.mortarSize ?? 0.02;
    this._mortarSmooth = options.mortarSmooth ?? 0.1;
    this._colorA = options.colorA ?? "#e2e8f0";
    this._colorB = options.colorB ?? "#94a3b8";
    this._mortarColor = options.mortarColor ?? "#000000";
  }

  get rowOffset(): number {
    return this._rowOffset;
  }
  set rowOffset(value: number) {
    if (value !== this._rowOffset) {
      this._rowOffset = value;
      this.markDirty();
    }
  }

  get squash(): number {
    return this._squash;
  }
  set squash(value: number) {
    if (value !== this._squash) {
      this._squash = value;
      this.markDirty();
    }
  }

  get brickWidth(): number {
    return this._brickWidth;
  }
  set brickWidth(value: number) {
    if (value !== this._brickWidth) {
      this._brickWidth = value;
      this.markDirty();
    }
  }

  get rowHeight(): number {
    return this._rowHeight;
  }
  set rowHeight(value: number) {
    if (value !== this._rowHeight) {
      this._rowHeight = value;
      this.markDirty();
    }
  }

  get mortarSize(): number {
    return this._mortarSize;
  }
  set mortarSize(value: number) {
    if (value !== this._mortarSize) {
      this._mortarSize = value;
      this.markDirty();
    }
  }

  get mortarSmooth(): number {
    return this._mortarSmooth;
  }
  set mortarSmooth(value: number) {
    if (value !== this._mortarSmooth) {
      this._mortarSmooth = value;
      this.markDirty();
    }
  }

  get colorA(): SolidColorInput {
    return this._colorA;
  }
  set colorA(value: SolidColorInput) {
    this._colorA = value;
    this.markDirty();
  }

  get colorB(): SolidColorInput {
    return this._colorB;
  }
  set colorB(value: SolidColorInput) {
    this._colorB = value;
    this.markDirty();
  }

  get mortarColor(): SolidColorInput {
    return this._mortarColor;
  }
  set mortarColor(value: SolidColorInput) {
    this._mortarColor = value;
    this.markDirty();
  }

  protected getFragmentShader(): string {
    return BRICK_FRAG;
  }

  protected override getUniforms(): Record<string, UniformValue> {
    return {
      uRowOffset: this._rowOffset,
      uSquash: this._squash,
      uBrickWidth: this._brickWidth,
      uRowHeight: this._rowHeight,
      uMortarSize: this._mortarSize,
      uMortarSmooth: this._mortarSmooth,
      uColorA: Color.toRGBA(this._colorA),
      uColorB: Color.toRGBA(this._colorB),
      uMortarColor: Color.toRGBA(this._mortarColor),
    };
  }
}
