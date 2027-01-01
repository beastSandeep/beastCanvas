import { createNumberSignal, NumberSignal } from "../animation/signal";
import { Framebuffer } from "../core/Framebuffer";
import { GLContext } from "../core/GLContext";
import { Program } from "../core/Program";
import { TextureWrap } from "../core/Texture2D";
import { VertexArray } from "../core/VertexArray";
import { UniformValue } from "../types";

export interface BaseProceduralTextureOptions {
  /** Backing-store width in pixels. @default 512 */
  width?: number;
  /** Backing-store height in pixels. @default 512 */
  height?: number;
  /** Pattern frequency/scale multiplier. @default 6 */
  scale?: number;
  /** Deterministic seed offset. @default 0 */
  seed?: number;
  /** UV translation offset `[x, y]`. @default [0, 0] */
  offset?: [number, number];
  /** Animation speed multiplier (`0` = static, cached after first render). @default 0 */
  speed?: number;
  /** Output contrast multiplier around `0.5`. @default 1 */
  contrast?: number;
  /** Output brightness additive offset. @default 0 */
  brightness?: number;
  /** Optional smoothstep threshold in `[0..1]`; omit or set `< 0` for raw continuous values. */
  threshold?: number;
  /** Edge softness around `threshold`. @default 0.15 */
  softness?: number;
  /** Invert output (`1 - v`). @default false */
  invert?: boolean;
  /** WebGL2 texture wrap mode when sampled. @default "repeat" */
  wrap?: TextureWrap;
}

const PROCEDURAL_VERT = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPosition;
out vec2 vUv;

void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

interface QuadCache {
  vao: VertexArray;
}

const quadCache = new WeakMap<GLContext, QuadCache>();

function getFullscreenQuad(ctx: GLContext): QuadCache {
  let cached = quadCache.get(ctx);
  if (!cached) {
    const vbo = ctx.buffer(
      "vertex",
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      "static",
    );
    const vao = ctx.vertexArray().setAttribute(0, { buffer: vbo, size: 2 });
    cached = { vao };
    quadCache.set(ctx, cached);
  }
  return cached;
}

function toGLWrap(gl: WebGL2RenderingContext, mode: TextureWrap): GLenum {
  return mode === "repeat"
    ? gl.REPEAT
    : mode === "mirrored-repeat"
      ? gl.MIRRORED_REPEAT
      : gl.CLAMP_TO_EDGE;
}

/**
 * Abstract base class for GPU-accelerated procedural textures.
 *
 * Numeric parameters (`scale`, `seed`, `speed`, `contrast`, `brightness`,
 * `threshold`, `softness`) are callable `NumberSignal`s:
 * - `tex.speed()`            -> read current value
 * - `tex.speed(0.5)`         -> set immediately
 * - `yield* tex.speed(1, 2)` -> tween over 2 seconds
 *
 * Outputs `vec4(vec3(v), v)` so every subclass works identically as:
 * - a `mask` texture (`mask: tex`)
 * - a normal `fill` (`fill: tex`) or `fillTexture` (`fillTexture: tex`)
 */
export abstract class ProceduralTexture {
  private _width: number;
  private _height: number;
  private _offset: [number, number];
  private _invert: boolean;
  private _wrap: TextureWrap;

  readonly scale: NumberSignal<this>;
  readonly seed: NumberSignal<this>;
  readonly speed: NumberSignal<this>;
  readonly contrast: NumberSignal<this>;
  readonly brightness: NumberSignal<this>;
  readonly threshold: NumberSignal<this>;
  readonly softness: NumberSignal<this>;

  private _dirty = true;
  private _lastTime = NaN;
  private _lastSignature = "";
  private _fbo: Framebuffer | null = null;
  private _program: Program | null = null;
  private _owner: GLContext | null = null;

  /**
   * Creates a new `ProceduralTexture`.
   *
   * **Options**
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
  constructor(options: BaseProceduralTextureOptions = {}) {
    this._width = Math.max(8, Math.round(options.width ?? 512));
    this._height = Math.max(8, Math.round(options.height ?? 512));
    this._offset = options.offset ? [options.offset[0], options.offset[1]] : [0, 0];
    this._invert = options.invert ?? false;
    this._wrap = options.wrap ?? "repeat";

    this.scale = createNumberSignal(options.scale ?? 6, this);
    this.seed = createNumberSignal(options.seed ?? 0, this);
    this.speed = createNumberSignal(options.speed ?? 0, this);
    this.contrast = createNumberSignal(options.contrast ?? 1, this);
    this.brightness = createNumberSignal(options.brightness ?? 0, this);
    this.threshold = createNumberSignal(options.threshold ?? -1, this);
    this.softness = createNumberSignal(options.softness ?? 0.15, this);
  }

  get width(): number {
    return this._width;
  }
  set width(value: number) {
    const next = Math.max(8, Math.round(value));
    if (next !== this._width) {
      this._width = next;
      this._dirty = true;
    }
  }

  get height(): number {
    return this._height;
  }
  set height(value: number) {
    const next = Math.max(8, Math.round(value));
    if (next !== this._height) {
      this._height = next;
      this._dirty = true;
    }
  }

  get offset(): [number, number] {
    return this._offset;
  }
  set offset(value: [number, number]) {
    this._offset = [value[0], value[1]];
    this._dirty = true;
  }

  get invert(): boolean {
    return this._invert;
  }
  set invert(value: boolean) {
    if (value !== this._invert) {
      this._invert = value;
      this._dirty = true;
    }
  }

  get wrap(): TextureWrap {
    return this._wrap;
  }
  set wrap(value: TextureWrap) {
    if (value !== this._wrap) {
      this._wrap = value;
      this._dirty = true;
    }
  }

  /** Forces regeneration on the next `render()` call. */
  markDirty(): this {
    this._dirty = true;
    return this;
  }

  /** GLSL ES 3.00 fragment shader source for this procedural texture. */
  protected abstract getFragmentShader(): string;

  /** Subclass-specific uniforms uploaded alongside base uniforms. */
  protected getUniforms(): Record<string, UniformValue> {
    return {};
  }

  /**
   * Renders (or reuses cached) GPU texture for `ctx` at `timeSeconds`.
   * Automatically detects signal changes and animates when `speed() !== 0`.
   */
  render(ctx: GLContext, timeSeconds = 0): WebGLTexture | null {
    const gl = ctx.gl;

    if (this._owner !== ctx) {
      this.dispose();
      this._owner = ctx;
      this._dirty = true;
    }

    if (!this._program) {
      this._program = ctx.program(PROCEDURAL_VERT, this.getFragmentShader());
    }

    // Save caller framebuffer & state BEFORE creating/resizing _fbo (Framebuffer.resize binds null)
    const prevFbo = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
    const prevViewport = gl.getParameter(gl.VIEWPORT) as Int32Array;
    const prevActiveTex = gl.getParameter(gl.ACTIVE_TEXTURE) as number;
    const prevBlend = gl.isEnabled(gl.BLEND);
    const prevDepth = gl.isEnabled(gl.DEPTH_TEST);
    const prevCull = gl.isEnabled(gl.CULL_FACE);

    if (!this._fbo) {
      this._fbo = new Framebuffer(ctx, {
        width: this._width,
        height: this._height,
        samples: 0,
        depth: false,
        linear: true,
      });
      this._dirty = true;
    } else {
      this._fbo.resize(this._width, this._height, 0);
    }

    const scale = this.scale();
    const seed = this.seed();
    const speed = this.speed();
    const contrast = this.contrast();
    const brightness = this.brightness();
    const threshold = this.threshold();
    const softness = Math.max(0.0001, this.softness());
    const extraUniforms = this.getUniforms();

    let sig = `${this._width}|${this._height}|${scale}|${seed}|${this._offset[0]}|${this._offset[1]}|${speed}|${contrast}|${brightness}|${threshold}|${softness}|${this._invert ? 1 : 0}|${this._wrap}`;
    for (const key in extraUniforms) {
      sig += `|${key}:${String(extraUniforms[key])}`;
    }

    const animated = speed !== 0;
    const needsRender =
      this._dirty || sig !== this._lastSignature || (animated && timeSeconds !== this._lastTime);

    if (!needsRender && this._fbo.texture) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, prevFbo);
      return this._fbo.texture;
    }

    // Unbind texture units 0 and 1 before drawing into _fbo to prevent WebGL2 feedback loops
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);

    this._fbo.bind();
    gl.viewport(0, 0, this._width, this._height);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    const quad = getFullscreenQuad(ctx);
    quad.vao.bind();
    this._program.use();
    this._program.setUniforms({
      uResolution: [this._width, this._height],
      uTime: timeSeconds,
      uScale: scale,
      uSeed: seed,
      uOffset: this._offset,
      uSpeed: speed,
      uContrast: contrast,
      uBrightness: brightness,
      uThreshold: threshold,
      uSoftness: softness,
      uInvert: this._invert ? 1 : 0,
      ...extraUniforms,
    });
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // Unbind _fbo BEFORE binding its color attachment to apply wrap parameters
    gl.bindFramebuffer(gl.FRAMEBUFFER, prevFbo);
    const tex = this._fbo.texture;
    if (tex) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      const glWrap = toGLWrap(gl, this._wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, glWrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, glWrap);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }

    // Restore caller GL state
    gl.activeTexture(prevActiveTex);
    gl.viewport(prevViewport[0], prevViewport[1], prevViewport[2], prevViewport[3]);
    if (prevBlend) gl.enable(gl.BLEND);
    if (prevDepth) gl.enable(gl.DEPTH_TEST);
    if (prevCull) gl.enable(gl.CULL_FACE);

    this._dirty = false;
    this._lastTime = timeSeconds;
    this._lastSignature = sig;
    return tex;
  }

  /** Releases GPU shader and framebuffer resources owned by this texture. */
  dispose(): void {
    this._fbo?.dispose();
    this._fbo = null;
    this._program?.dispose();
    this._program = null;
    this._owner = null;
    this._dirty = true;
    this._lastTime = NaN;
    this._lastSignature = "";
  }
}
