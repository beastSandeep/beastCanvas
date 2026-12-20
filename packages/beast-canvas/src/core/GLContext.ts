import { GLBuffer } from "../buffer/GLBuffer";
import { Program } from "./Program";
import { BufferTarget, BufferUsage, Color } from "../types";
import { parseColor } from "../utils";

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

  // Cached GPU state slots — prevents redundant gl.* state changes
  private activeProgram: WebGLProgram | null = null;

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
    if (typeof color === "string") {
      color = parseColor(color);
    }
    const gl = this.gl;
    gl.clearColor(color[0], color[1], color[2], color[3]);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }

  /** Binds a shader program if it is not already bound. */
  useProgram(program: WebGLProgram | null): void {
    if (this.activeProgram !== program) {
      this.gl.useProgram(program);
      this.activeProgram = program;
    }
  }

  //BufferTarget = "vertex" | "index" | "uniform"
  //BufferUsage = "static" | "dynamic" | "stream"
  buffer(target: BufferTarget, data?: BufferSource, usage: BufferUsage = "static"): GLBuffer {
    const buf = new GLBuffer(this, target);
    if (data) buf.setData(data, usage);
    return buf;
  }

  program(vertexSource: string, fragmentSource: string): Program {
    return new Program(this, vertexSource, fragmentSource);
  }
}
