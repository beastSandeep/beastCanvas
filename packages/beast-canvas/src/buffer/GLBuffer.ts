import { GLContext } from "../core/GLContext";
import { BufferTarget, BufferUsage } from "../types";

/**
 * Wraps a GPU WebGLBuffer (VBO for vertices, EBO/IBO for indices, or UBO for uniform blocks).
 */
export class GLBuffer {
  readonly handle: WebGLBuffer;
  readonly glTarget: GLenum;
  byteLength = 0;

  constructor(
    private ctx: GLContext,
    target: BufferTarget,
  ) {
    const gl = ctx.gl;
    const handle = gl.createBuffer();
    if (!handle) throw new Error("Failed to create WebGLBuffer");

    this.handle = handle;
    this.glTarget =
      target === "index"
        ? gl.ELEMENT_ARRAY_BUFFER
        : target === "uniform"
          ? gl.UNIFORM_BUFFER
          : gl.ARRAY_BUFFER;
  }

  bind(): void {
    this.ctx.gl.bindBuffer(this.glTarget, this.handle);
  }

  /** Allocates GPU VRAM and copies `data` from CPU RAM into this buffer. */
  setData(data: BufferSource, usage: BufferUsage = "static"): void {
    const gl = this.ctx.gl;
    const glUsage =
      usage === "dynamic" ? gl.DYNAMIC_DRAW : usage === "stream" ? gl.STREAM_DRAW : gl.STATIC_DRAW;

    this.bind();
    gl.bufferData(this.glTarget, data, glUsage);
    this.byteLength = data.byteLength;
  }

  // /** Updates a slice of an already-allocated GPU buffer without reallocating VRAM. */
  // setSubData(data: BufferSource, dstByteOffset = 0): void {
  //   this.bind();
  //   this.ctx.gl.bufferSubData(this.glTarget, dstByteOffset, data);
  // }

  // /** Explicitly frees GPU VRAM (JS GC does not release WebGLBuffer memory). */
  // dispose(): void {
  //   this.ctx.gl.deleteBuffer(this.handle);
  // }
}
