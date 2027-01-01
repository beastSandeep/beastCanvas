import { GLContext } from "./GLContext";

export type TextureFilter = "nearest" | "linear";
export type TextureWrap = "clamp" | "repeat" | "mirrored-repeat";

export type TextureSource =
  | HTMLImageElement
  | HTMLCanvasElement
  | ImageBitmap
  | ImageData
  | OffscreenCanvas;

export interface Texture2DOptions {
  /** Pixel source to upload immediately on creation. */
  source?: TextureSource;
  /** Raw byte array upload (requires `width` and `height`). */
  data?: ArrayBufferView | null;
  width?: number;
  height?: number;
  /** Minification filter (defaults to `"linear"`). */
  minFilter?: TextureFilter;
  /** Magnification filter (defaults to `"linear"`). */
  magFilter?: TextureFilter;
  /** Horizontal wrap mode (defaults to `"clamp"`). */
  wrapS?: TextureWrap;
  /** Vertical wrap mode (defaults to `"clamp"`). */
  wrapT?: TextureWrap;
  /** Flip Y axis on upload so image top matches UV `y = 1` (defaults to `true`). */
  flipY?: boolean;
  /** Generate mipmaps automatically after upload (defaults to `false`). */
  mipmaps?: boolean;
}

/**
 * Wraps a WebGL2 2D texture (`WebGLTexture`).
 *
 * Designed for images, offscreen 2D `<canvas>` text rendering, and video frames.
 */
export class Texture2D {
  readonly handle: WebGLTexture;
  width = 0;
  height = 0;

  private flipY: boolean;
  private mipmaps: boolean;

  /**
   * Creates a new `Texture2D`.
   *
   * **Options**
   * - `source?`: Pixel source to upload immediately on creation.
   * - `data?`: Raw byte array upload (requires `width` and `height`).
   * - `width?`
   * - `height?`
   * - `minFilter?`: Minification filter (defaults to `"linear"`).
   * - `magFilter?`: Magnification filter (defaults to `"linear"`).
   * - `wrapS?`: Horizontal wrap mode (defaults to `"clamp"`).
   * - `wrapT?`: Vertical wrap mode (defaults to `"clamp"`).
   * - `flipY?`: Flip Y axis on upload so image top matches UV `y = 1` (defaults to `true`).
   * - `mipmaps?`: Generate mipmaps automatically after upload (defaults to `false`).
   */
  constructor(
    private ctx: GLContext,
    options: Texture2DOptions = {},
  ) {
    const gl = ctx.gl;
    const handle = gl.createTexture();
    if (!handle) {
      throw new Error("Failed to create WebGLTexture");
    }

    this.handle = handle;
    this.flipY = options.flipY ?? true;
    this.mipmaps = options.mipmaps ?? false;

    // Configure filtering and wrap modes before uploading pixels
    this.bind(0);
    this.setFiltering(options.minFilter ?? "linear", options.magFilter ?? "linear");
    this.setWrap(options.wrapS ?? "clamp", options.wrapT ?? "clamp");

    if (options.source) {
      this.setSource(options.source);
    } else if (options.width && options.height) {
      this.setRawData(options.data ?? null, options.width, options.height);
    }

    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  /** Binds this texture to a GPU texture unit (`0..N`) for shader `sampler2D` sampling. */
  bind(unit = 0): void {
    const gl = this.ctx.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, this.handle);
  }

  /** Sets texture minification and magnification filtering. */
  setFiltering(minFilter: TextureFilter, magFilter: TextureFilter): this {
    const gl = this.ctx.gl;
    const min =
      this.mipmaps && minFilter === "linear"
        ? gl.LINEAR_MIPMAP_LINEAR
        : minFilter === "nearest"
          ? gl.NEAREST
          : gl.LINEAR;
    const mag = magFilter === "nearest" ? gl.NEAREST : gl.LINEAR;

    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mag);
    return this;
  }

  /** Sets horizontal (`wrapS`) and vertical (`wrapT`) UV wrapping behavior. */
  setWrap(wrapS: TextureWrap, wrapT: TextureWrap): this {
    const gl = this.ctx.gl;
    const toGL = (mode: TextureWrap): GLenum =>
      mode === "repeat"
        ? gl.REPEAT
        : mode === "mirrored-repeat"
          ? gl.MIRRORED_REPEAT
          : gl.CLAMP_TO_EDGE;

    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, toGL(wrapS));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, toGL(wrapT));
    return this;
  }

  /** Uploads a DOM image, canvas, ImageBitmap, or ImageData into GPU memory. */
  setSource(source: TextureSource): this {
    const gl = this.ctx.gl;
    this.bind(0);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, this.flipY ? 1 : 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    // Restore default WebGL2 state so canvas2D textures (Txt/Latex/Code) never flip upside-down
    if (this.flipY) gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);

    this.width = source.width;
    this.height = source.height;

    if (this.mipmaps) {
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    return this;
  }

  /** Allocates or updates raw `RGBA` byte data of known dimensions. */
  setRawData(data: ArrayBufferView | null, width: number, height: number): this {
    const gl = this.ctx.gl;
    this.bind(0);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, this.flipY ? 1 : 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    if (this.flipY) gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);

    this.width = width;
    this.height = height;

    if (this.mipmaps && data) {
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    return this;
  }

  /** Frees GPU VRAM owned by this texture. */
  dispose(): void {
    this.ctx.gl.deleteTexture(this.handle);
  }
}
