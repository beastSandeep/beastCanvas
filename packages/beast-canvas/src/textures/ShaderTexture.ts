import { Color } from "../core/Color";
import { Vector2, Vector3 } from "../core/math/Vector";
import { CustomUniformValue } from "../renderer/CustomShader";
import { UniformValue } from "../types";
import { BaseProceduralTextureOptions, ProceduralTexture } from "./ProceduralTexture";

export interface ShaderTextureOptions extends BaseProceduralTextureOptions {
  /** Custom GLSL uniforms (numbers, booleans, vectors, `Color`, or reactive getters `() => ...`). */
  uniforms?: Record<string, CustomUniformValue>;
}

const STANDARD_UNIFORMS = /* glsl */ `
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
`;

/**
 * Normalizes a user-supplied **WebGL2 GLSL ES 3.00** fragment shader so it can
 * run inside `ProceduralTexture`. Adds `#version 300 es`, `precision highp float;`,
 * and standard `ProceduralTexture` varyings/uniforms only when missing.
 */
export function preprocessShaderTextureFragment(rawSource: string): string {
  let src = rawSource.trimStart();
  const hasVersion = /^#version\b/.test(src);
  const hasHeader = /\bin\s+vec2\s+vUv\b/.test(src) || /\bout\s+vec4\s+fragColor\b/.test(src);

  if (!hasVersion) {
    src = `#version 300 es\nprecision highp float;\n${src}`;
  }
  if (!hasHeader) {
    src = src.replace(
      /(#version[^\n]*\n(?:\s*precision[^\n]*\n)?)/,
      `$1${STANDARD_UNIFORMS}\n`,
    );
  }
  return src;
}

function resolveUniform(val: CustomUniformValue): UniformValue {
  const raw = typeof val === "function" ? val() : val;
  if (typeof raw === "boolean") return raw ? 1 : 0;
  if (typeof raw === "number") return raw;
  if (raw instanceof Color) return [raw.r, raw.g, raw.b, raw.a];
  if (raw instanceof Vector2) return [raw.x(), raw.y()];
  if (raw instanceof Vector3) return [raw.x(), raw.y(), raw.z()];
  return raw as UniformValue;
}

/**
 * Reusable **WebGL2 GLSL ES 3.00** custom fragment shader texture.
 * Drop any GLSL ES 3.00 fragment shader directly onto `fill: new ShaderTexture(frag, options)`
 * without subclassing `ProceduralTexture`.
 *
 * ```ts
 * const tex = new ShaderTexture(`
 *   uniform vec4 uTint;
 *   void main() {
 *     float d = length(vUv - 0.5);
 *     fragColor = uTint * smoothstep(0.5, 0.0, d);
 *   }
 * `, {
 *   width: 512,
 *   height: 512,
 *   speed: 1,
 *   uniforms: { uTint: () => new Color("#38bdf8") },
 * });
 * ```
 */
export class ShaderTexture extends ProceduralTexture {
  private _fragment: string;
  private _customUniforms: Record<string, CustomUniformValue>;

  /**
   * Creates a new `ShaderTexture`.
   *
   * **Options**
   * - `uniforms?`: Custom GLSL uniforms (numbers, booleans, vectors, `Color`, or reactive getters `() => ...`).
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
  constructor(fragment: string, options: ShaderTextureOptions = {}) {
    super(options);
    this._fragment = preprocessShaderTextureFragment(fragment);
    this._customUniforms = { ...(options.uniforms ?? {}) };
  }

  /** Returns the preprocessed WebGL2 GLSL ES 3.00 fragment shader source. */
  get fragment(): string {
    return this._fragment;
  }

  /** Replaces the fragment shader source and forces recompilation on the next render. */
  setFragment(fragment: string): this {
    const next = preprocessShaderTextureFragment(fragment);
    if (next !== this._fragment) {
      this._fragment = next;
      // ProceduralTexture caches _program internally; dispose recreates it cleanly on next render
      this.dispose();
    }
    return this;
  }

  /** Sets or updates a custom uniform (static value or reactive getter). */
  setUniform(name: string, value: CustomUniformValue): this {
    this._customUniforms[name] = value;
    this.markDirty();
    return this;
  }

  /** Removes a custom uniform. */
  removeUniform(name: string): this {
    if (name in this._customUniforms) {
      delete this._customUniforms[name];
      this.markDirty();
    }
    return this;
  }

  protected getFragmentShader(): string {
    return this._fragment;
  }

  protected override getUniforms(): Record<string, UniformValue> {
    const resolved: Record<string, UniformValue> = {};
    for (const key in this._customUniforms) {
      resolved[key] = resolveUniform(this._customUniforms[key]);
    }
    return resolved;
  }
}
