import { GLBuffer } from "../buffer/GLBuffer";
import { GLContext } from "./GLContext";

/**
 * Describes how a vertex shader attribute slot reads bytes from a `GLBuffer`.
 */
export interface AttributeLayout {
  /** GPU buffer holding the vertex data. */
  buffer: GLBuffer;
  /** Number of components per vertex (`1..4`, e.g. `2` for `vec2`, `3` for `vec3`). */
  size: number;
  /** GL component type (defaults to `gl.FLOAT`). */
  type?: GLenum;
  /** Normalize integer components into `[0..1]` or `[-1..1]` (ignored for `gl.FLOAT`). */
  normalized?: boolean;
  /** Byte distance from one vertex to the next (`0` = tightly packed). */
  stride?: number;
  /** Byte offset where this attribute starts inside each vertex. */
  offset?: number;
  /** Set `> 0` for instanced attributes that advance once per `N` instances. */
  divisor?: number;
}

/**
 * Wraps a WebGL2 Vertex Array Object (VAO).
 *
 * A VAO is a saved GPU "wiring blueprint" that remembers:
 *   1. Which `enableVertexAttribArray(location)` slots are enabled
 *   2. Every `vertexAttribPointer` layout and which VBO supplied it
 *   3. Which index buffer (`ELEMENT_ARRAY_BUFFER`) is attached
 *
 * Setup happens once; drawing later only needs `vao.bind()` + `gl.drawElements(...)`.
 */
export class VertexArray {
  readonly handle: WebGLVertexArrayObject;
  /** True once `setIndexBuffer()` has attached an `ELEMENT_ARRAY_BUFFER` to this VAO. */
  hasIndexBuffer = false;

  constructor(private ctx: GLContext) {
    const vao = ctx.gl.createVertexArray();
    if (!vao) {
      throw new Error("Failed to create WebGLVertexArrayObject");
    }
    this.handle = vao;
  }

  /** Binds this VAO through `GLContext`'s state cache. */
  bind(): void {
    this.ctx.bindVAO(this.handle);
  }

  /** Unbinds this VAO (binds WebGL2's default VAO `null`). */
  unbind(): void {
    this.ctx.bindVAO(null);
  }

  /**
   * Configures a vertex attribute slot inside this VAO.
   * Uses `vertexAttribIPointer` automatically for unnormalized integer attributes.
   */
  setAttribute(location: number, layout: AttributeLayout): this {
    const gl = this.ctx.gl;
    const type = layout.type ?? gl.FLOAT;
    const isIntType =
      type === gl.INT ||
      type === gl.UNSIGNED_INT ||
      type === gl.SHORT ||
      type === gl.UNSIGNED_SHORT ||
      type === gl.BYTE ||
      type === gl.UNSIGNED_BYTE;

    this.bind();
    layout.buffer.bind();
    gl.enableVertexAttribArray(location);

    if (isIntType && !layout.normalized) {
      gl.vertexAttribIPointer(location, layout.size, type, layout.stride ?? 0, layout.offset ?? 0);
    } else {
      gl.vertexAttribPointer(
        location,
        layout.size,
        type,
        layout.normalized ?? false,
        layout.stride ?? 0,
        layout.offset ?? 0,
      );
    }

    if (layout.divisor !== undefined && layout.divisor > 0) {
      gl.vertexAttribDivisor(location, layout.divisor);
    }

    return this;
  }

  /**
   * Attaches an index buffer (`ELEMENT_ARRAY_BUFFER`) to this VAO.
   * The VAO MUST be bound first so WebGL2 records the index buffer inside it.
   */
  setIndexBuffer(buffer: GLBuffer): this {
    this.bind();
    buffer.bind();
    this.hasIndexBuffer = true;
    return this;
  }

  /** Frees this VAO from GPU memory. */
  dispose(): void {
    if (this.ctx.activeVao === this.handle) {
      this.ctx.bindVAO(null);
    }
    this.ctx.gl.deleteVertexArray(this.handle);
  }
}
