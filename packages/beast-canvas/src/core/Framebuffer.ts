import { GLContext } from "./GLContext";

export interface FramebufferOptions {
  /** Backing-store width in physical pixels. */
  width: number;
  /** Backing-store height in physical pixels. */
  height: number;
  /**
   * MSAA sample count (`0` = single-sample non-MSAA FBO, `2`/`4`/`8` = multisampled).
   * Automatically clamped to the GPU's `gl.MAX_SAMPLES`.
   */
  samples?: number;
  /** Include a 24-bit depth attachment for 3D occlusion (defaults to `true`). */
  depth?: boolean;
  /** Texture filtering for single-sample FBO (`gl.LINEAR` if true, `gl.NEAREST` if false). Defaults to `true`. */
  linear?: boolean;
}

/**
 * WebGL2 Offscreen Framebuffer Object (FBO) supporting hardware MSAA
 * (`renderbufferStorageMultisample`) and fast `blitFramebuffer` resolve to screen.
 */
export class Framebuffer {
  private fbo: WebGLFramebuffer | null = null;
  private colorRbo: WebGLRenderbuffer | null = null;
  private depthRbo: WebGLRenderbuffer | null = null;
  private colorTex: WebGLTexture | null = null;

  /** Underlying `WebGLFramebuffer` handle (or `null` if unavailable). */
  get handle(): WebGLFramebuffer | null {
    return this.fbo;
  }

  private _width = 0;
  private _height = 0;
  private _samples = 0;
  private _hasDepth: boolean;
  private _linear: boolean;
  private _ready = false;

  readonly maxSamples: number;

  /**
   * Creates a new `Framebuffer`.
   *
   * **Options**
   * - `width`: Backing-store width in physical pixels.
   * - `height`: Backing-store height in physical pixels.
   * - `samples?`: MSAA sample count (`0` = single-sample non-MSAA FBO, `2`/`4`/`8` = multisampled). Automatically clamped to the GPU's `gl.MAX_SAMPLES`.
   * - `depth?`: Include a 24-bit depth attachment for 3D occlusion (defaults to `true`).
   * - `linear?`: Texture filtering for single-sample FBO (`gl.LINEAR` if true, `gl.NEAREST` if false). Defaults to `true`.
   */
  constructor(
    private ctx: GLContext,
    options: FramebufferOptions,
  ) {
    const gl = ctx.gl;
    const rawMax = gl.getParameter(gl.MAX_SAMPLES);
    this.maxSamples = typeof rawMax === "number" ? rawMax : 0;
    this._hasDepth = options.depth ?? true;
    this._linear = options.linear ?? true;
    this.resize(options.width, options.height, options.samples ?? 0);
  }

  get width(): number {
    return this._width;
  }

  get height(): number {
    return this._height;
  }

  get samples(): number {
    return this._samples;
  }

  get ready(): boolean {
    return this._ready;
  }

  /** Underlying texture attachment (available when `samples === 0`). */
  get texture(): WebGLTexture | null {
    return this.colorTex;
  }

  /**
   * Recreates GPU attachments only if dimensions or sample count changed.
   * Returns `true` when the FBO is complete and ready for rendering.
   */
  resize(width: number, height: number, samples = this._samples): boolean {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    const clampedSamples = Math.max(0, Math.min(this.maxSamples, Math.round(samples)));

    if (this._ready && w === this._width && h === this._height && clampedSamples === this._samples) {
      return true;
    }

    this.dispose();
    this._width = w;
    this._height = h;
    this._samples = clampedSamples;

    const gl = this.ctx.gl;
    this.fbo = gl.createFramebuffer();
    if (!this.fbo) return false;

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);

    if (clampedSamples > 0) {
      // Multisampled color renderbuffer (RGBA8)
      this.colorRbo = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.colorRbo);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, clampedSamples, gl.RGBA8, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.colorRbo);

      if (this._hasDepth) {
        this.depthRbo = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, this.depthRbo);
        gl.renderbufferStorageMultisample(
          gl.RENDERBUFFER,
          clampedSamples,
          gl.DEPTH_COMPONENT24,
          w,
          h,
        );
        gl.framebufferRenderbuffer(
          gl.FRAMEBUFFER,
          gl.DEPTH_ATTACHMENT,
          gl.RENDERBUFFER,
          this.depthRbo,
        );
      }
    } else {
      // Single-sample color texture (can also be sampled in post-processing shaders)
      const filter = this._linear ? gl.LINEAR : gl.NEAREST;
      this.colorTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.colorTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        this.colorTex,
        0,
      );

      if (this._hasDepth) {
        this.depthRbo = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, this.depthRbo);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
        gl.framebufferRenderbuffer(
          gl.FRAMEBUFFER,
          gl.DEPTH_ATTACHMENT,
          gl.RENDERBUFFER,
          this.depthRbo,
        );
      }
    }

    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);

    this._ready = status === gl.FRAMEBUFFER_COMPLETE;
    if (!this._ready) {
      this.dispose();
    }
    return this._ready;
  }

  /** Binds this FBO as the active draw target. */
  bind(): void {
    this.ctx.gl.bindFramebuffer(this.ctx.gl.FRAMEBUFFER, this.fbo);
  }

  /** Restores rendering to the default screen framebuffer. */
  unbind(): void {
    this.ctx.gl.bindFramebuffer(this.ctx.gl.FRAMEBUFFER, null);
  }

  /**
   * Resolves this FBO into another (typically single-sample) `Framebuffer`.
   * Guaranteed WebGL2 spec-compliant regardless of the canvas's `antialias` attribute.
   */
  blitTo(target: Framebuffer, filter?: number): void {
    if (!this._ready || !this.fbo || !target.ready || !target.fbo) return;
    const gl = this.ctx.gl;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target.fbo);
    gl.blitFramebuffer(
      0,
      0,
      this._width,
      this._height,
      0,
      0,
      target.width,
      target.height,
      gl.COLOR_BUFFER_BIT,
      filter ?? gl.NEAREST,
    );
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
  }

  /**
   * Resolves and blits the color buffer to the default screen framebuffer.
   * Uses `gl.NEAREST` by default to prevent moiré/ghosting on crisp 2D & grid lines.
   *
   * Note: In WebGL2, `blitFramebuffer` from a multisampled FBO directly to a
   * multisampled default framebuffer (`antialias: true`) throws `INVALID_OPERATION`.
   * Use `blitTo(singleSampleFbo)` + fullscreen quad when the canvas has `antialias: true`.
   */
  blitToScreen(dstWidth = this._width, dstHeight = this._height, filter?: number): void {
    if (!this._ready || !this.fbo) return;
    const gl = this.ctx.gl;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    gl.blitFramebuffer(
      0,
      0,
      this._width,
      this._height,
      0,
      0,
      dstWidth,
      dstHeight,
      gl.COLOR_BUFFER_BIT,
      filter ?? gl.NEAREST,
    );
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
  }

  /** Releases all allocated GPU framebuffer, renderbuffer, and texture resources. */
  dispose(): void {
    const gl = this.ctx.gl;
    if (this.fbo) gl.deleteFramebuffer(this.fbo);
    if (this.colorRbo) gl.deleteRenderbuffer(this.colorRbo);
    if (this.depthRbo) gl.deleteRenderbuffer(this.depthRbo);
    if (this.colorTex) gl.deleteTexture(this.colorTex);
    this.fbo = null;
    this.colorRbo = null;
    this.depthRbo = null;
    this.colorTex = null;
    this._ready = false;
  }
}
