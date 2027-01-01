import { GLBuffer } from "../buffer/GLBuffer";
import { BufferTarget, BufferUsage, Color } from "../types";
import { parseColor } from "../utils";
import { Program } from "./Program";
import { Texture2D, Texture2DOptions } from "./Texture2D";
import { VertexArray } from "./VertexArray";

export interface GLContextOptions extends WebGLContextAttributes {
  /** Device pixel ratio multiplier (defaults to window.devicePixelRatio). */
  dpr?: number;
}

/**
 * Owns the WebGL2RenderingContext, tracks canvas/viewport size, and caches
 * active GPU state slots so redundant driver calls are skipped.
 */
export class GLContext {
  readonly gl: WebGL2RenderingContext;
  readonly canvas: HTMLCanvasElement;
  dpr: number;
  /** Deterministic timeline timestamp in seconds for the current frame (set by `Renderer.render`). */
  time = 0;

  // Cached GPU state slots — prevents redundant gl.* state changes
  private activeProgram: WebGLProgram | null = null;
  activeVao: WebGLVertexArrayObject | null = null;
  /** True while the browser has lost the underlying WebGL2 context. */
  isContextLost = false;

  /** Optional callback fired when the GPU context is lost. */
  onContextLost?: () => void;
  /** Optional callback fired when the GPU context is restored. */
  onContextRestored?: () => void;

  /**
   * Creates a new `GLContext`.
   *
   * **Options**
   * - `dpr?`: Device pixel ratio multiplier (defaults to window.devicePixelRatio).
   *
   * **Inherited from `lib.dom.d`**
   * - `alpha?`
   * - `antialias?`
   * - `depth?`
   * - `desynchronized?`
   * - `failIfMajorPerformanceCaveat?`
   * - `powerPreference?`
   * - `premultipliedAlpha?`
   * - `preserveDrawingBuffer?`
   * - `stencil?`
   */
  constructor(target: HTMLCanvasElement | string, options: GLContextOptions = {}) {
    const canvas =
      typeof target === "string"
        ? (document.querySelector(target) as HTMLCanvasElement | null)
        : target;

    if (!canvas) {
      throw new Error(`Canvas not found: ${String(target)}`);
    }

    const { dpr = window.devicePixelRatio || 1, ...contextAttrs } = options;
    const gl = canvas.getContext("webgl2", {
      antialias: true,
      alpha: true,
      depth: true,
      ...contextAttrs,
    });

    if (!gl) {
      throw new Error("WebGL2 is not supported in this browser");
    }

    this.canvas = canvas;
    this.gl = gl;
    this.dpr = dpr;

    // Sync GPU slots to match our clean JS cache (important on Vite HMR reloads
    // where canvas.getContext("webgl2") returns an already-used context).
    gl.useProgram(null);
    gl.bindVertexArray(null);

    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      this.isContextLost = true;
      this.activeProgram = null;
      this.activeVao = null;
      this.onContextLost?.();
    });

    canvas.addEventListener("webglcontextrestored", () => {
      this.isContextLost = false;
      this.onContextRestored?.();
    });
  }

  /** Logical CSS width (used for Camera projection). */
  get width(): number {
    return this.canvas.width / this.dpr;
  }

  /** Logical CSS height (used for Camera projection). */
  get height(): number {
    return this.canvas.height / this.dpr;
  }

  /** Physical backing-store width in device pixels (used for Framebuffers & gl.viewport). */
  get pixelWidth(): number {
    return this.canvas.width;
  }

  /** Physical backing-store height in device pixels. */
  get pixelHeight(): number {
    return this.canvas.height;
  }

  /** Resizes both the GPU backing store (scaled by DPR) and CSS layout size. */
  resize(width: number, height: number, dpr = this.dpr): void {
    this.dpr = dpr;

    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);

    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;

    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  /** Clears color and depth buffers of the currently bound framebuffer. */
  clear(color: Color = [0, 0, 0, 1]): void {
    const rgba = parseColor(color);
    const gl = this.gl;
    gl.clearColor(rgba[0], rgba[1], rgba[2], rgba[3]);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }

  /** Binds a shader program if it is not already bound. */
  useProgram(program: WebGLProgram | null): void {
    if (this.activeProgram !== program) {
      this.gl.useProgram(program);
      this.activeProgram = program;
    }
  }

  /** Binds a Vertex Array Object if it is not already bound. */
  bindVAO(vao: WebGLVertexArrayObject | null): void {
    if (this.activeVao !== vao) {
      this.gl.bindVertexArray(vao);
      this.activeVao = vao;
    }
  }

  /** Creates a GPU buffer (`"vertex" | "index" | "uniform"`). */
  buffer(target: BufferTarget, data?: BufferSource, usage: BufferUsage = "static"): GLBuffer {
    if (target === "index") {
      // Unbind any active VAO so creating/uploading an index buffer never
      // overwrites the previous shape's ELEMENT_ARRAY_BUFFER slot!
      this.bindVAO(null);
    }
    const buf = new GLBuffer(this, target);
    if (data) buf.setData(data, usage);
    return buf;
  }

  /** Creates a WebGL2 Vertex Array Object (VAO). */
  vertexArray(): VertexArray {
    return new VertexArray(this);
  }

  /** Creates a WebGL2 2D texture wrapper. */
  texture(options: Texture2DOptions = {}): Texture2D {
    return new Texture2D(this, options);
  }

  /** Compiles and links a GLSL vertex + fragment shader program. */
  program(vertexSource: string, fragmentSource: string): Program {
    return new Program(this, vertexSource, fragmentSource);
  }

  /** Releases active WebGL2 bindings and forces the browser to free GPU memory via `WEBGL_lose_context`. */
  dispose(): void {
    const gl = this.gl;
    this.isContextLost = true;
    this.activeProgram = null;
    this.activeVao = null;
    try {
      gl.useProgram(null);
      gl.bindVertexArray(null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, null);
      const loseCtx = gl.getExtension("WEBGL_lose_context");
      loseCtx?.loseContext();
    } catch {
      // Ignore if context is already lost
    }
    this.canvas.width = 0;
    this.canvas.height = 0;
  }
}
