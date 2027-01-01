import { GLBuffer } from "../buffer";
import { UniformValue } from "../types";
import { GLContext } from "./GLContext";
import { Program } from "./Program";
import { AttributeLayout, VertexArray } from "./VertexArray";

export type DrawMode = "triangles" | "lines" | "line_strip" | "points";

export interface RenderObjectOptions {
  /** Compiled GLSL vertex shader source. */
  vertex: string;
  /** Compiled GLSL fragment shader source. */
  fragment: string;
  /** Interleaved vertex float data. */
  vertices: Float32Array<ArrayBuffer>;
  /** Optional index buffer data (`Uint16Array` or `Uint32Array`). */
  indices?: Uint16Array<ArrayBuffer> | Uint32Array<ArrayBuffer>;
  /** Attribute layouts matching `layout(location = N)` in the vertex shader. */
  attributes: Array<{
    location: number;
    size: number;
    stride?: number;
    offset?: number;
    normalized?: boolean;
  }>;
  /** Primitive draw mode (defaults to `"triangles"`). */
  mode?: DrawMode;
  /** Optional default uniforms applied before every `draw()`. */
  uniforms?: Record<string, UniformValue>;
  /** Number of vertices per attribute if no `indices` are given (auto-inferred if omitted). */
  vertexCount?: number;
}

const MODE_MAP: Record<DrawMode, (gl: WebGL2RenderingContext) => number> = {
  triangles: (gl) => gl.TRIANGLES,
  lines: (gl) => gl.LINES,
  line_strip: (gl) => gl.LINE_STRIP,
  points: (gl) => gl.POINTS,
};

const FULLSCREEN_VERT = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aUv;
out vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

/**
 * Clean high-level WebGL2 drawable encapsulating a `Program`, `VertexArray`,
 * vertex/index `GLBuffer`s, draw mode, and default uniforms.
 *
 * Eliminates raw `gl.createBuffer` / `bindVertexArray` / `drawElements` boilerplate
 * for custom shapes, shaders, and GPU passes.
 *
 * @example
 * ```ts
 * const quad = RenderObject.quad(ctx, fragShader, { uColor: [1, 0.3, 0.5, 1] });
 * quad.draw({ uTime: t });
 * ```
 */
export class RenderObject {
  readonly program: Program;
  readonly vao: VertexArray;
  readonly vbo: GLBuffer;
  readonly ibo: GLBuffer | null;
  readonly mode: DrawMode;
  readonly count: number;
  readonly defaultUniforms: Record<string, UniformValue>;

  private disposed = false;

  /**
   * Creates a new `RenderObject`.
   *
   * **Options**
   * - `vertex`: Compiled GLSL vertex shader source.
   * - `fragment`: Compiled GLSL fragment shader source.
   * - `vertices`: Interleaved vertex float data.
   * - `indices?`: Optional index buffer data (`Uint16Array` or `Uint32Array`).
   * - `attributes`: Attribute layouts matching `layout(location = N)` in the vertex shader.
   * - `mode?`: Primitive draw mode (defaults to `"triangles"`).
   * - `uniforms?`: Optional default uniforms applied before every `draw()`.
   * - `vertexCount?`: Number of vertices per attribute if no `indices` are given (auto-inferred if omitted).
   */
  constructor(
    readonly ctx: GLContext,
    options: RenderObjectOptions,
  ) {
    this.program = ctx.program(options.vertex, options.fragment);
    this.vbo = ctx.buffer("vertex", options.vertices, "static");
    this.ibo = options.indices ? ctx.buffer("index", options.indices, "static") : null;
    this.mode = options.mode ?? "triangles";
    this.defaultUniforms = { ...(options.uniforms ?? {}) };

    this.vao = ctx.vertexArray();
    for (const attr of options.attributes) {
      const layout: AttributeLayout = {
        buffer: this.vbo,
        size: attr.size,
        stride: attr.stride ?? 0,
        offset: attr.offset ?? 0,
        normalized: attr.normalized ?? false,
      };
      this.vao.setAttribute(attr.location, layout);
    }
    if (this.ibo) {
      this.vao.setIndexBuffer(this.ibo);
    }

    if (options.indices) {
      this.count = options.indices.length;
    } else if (options.vertexCount !== undefined) {
      this.count = options.vertexCount;
    } else {
      const first = options.attributes[0];
      const floatsPerVert = first
        ? first.stride && first.stride > 0
          ? first.stride / 4
          : first.size
        : 2;
      this.count = Math.floor(options.vertices.length / Math.max(1, floatsPerVert));
    }
  }

  /**
   * Convenience factory for a fullscreen clip-space quad (`[-1, 1]`) with
   * `location = 0` (`vec2 aPos`) and `location = 1` (`vec2 aUv`).
   */
  static quad(
    ctx: GLContext,
    fragment: string,
    uniforms: Record<string, UniformValue> = {},
    vertex: string = FULLSCREEN_VERT,
  ): RenderObject {
    return new RenderObject(ctx, {
      vertex,
      fragment,
      vertices: new Float32Array([
        -1, -1, 0, 0,
        1, -1, 1, 0,
        1, 1, 1, 1,
        -1, 1, 0, 1,
      ]),
      indices: new Uint16Array([0, 1, 2, 0, 2, 3]),
      attributes: [
        { location: 0, size: 2, stride: 16, offset: 0 },
        { location: 1, size: 2, stride: 16, offset: 8 },
      ],
      mode: "triangles",
      uniforms,
    });
  }

  /** Updates vertex buffer data dynamically without recreating the VAO. */
  updateVertices(data: Float32Array<ArrayBuffer>): this {
    this.vbo.setData(data, "dynamic");
    return this;
  }

  /** Binds shader + VAO, merges optional per-draw `uniforms`, and issues the GL draw call. */
  draw(uniforms?: Record<string, UniformValue>): void {
    if (this.disposed || this.count <= 0) return;
    const gl = this.ctx.gl;
    this.program.use();

    if (Object.keys(this.defaultUniforms).length > 0) {
      this.program.setUniforms(this.defaultUniforms);
    }
    if (uniforms && Object.keys(uniforms).length > 0) {
      this.program.setUniforms(uniforms);
    }

    this.vao.bind();
    const glMode = MODE_MAP[this.mode](gl);
    if (this.ibo) {
      const indexType =
        this.ibo.byteLength >= this.count * 4 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
      gl.drawElements(glMode, this.count, indexType, 0);
    } else {
      gl.drawArrays(glMode, 0, this.count);
    }
  }

  /** Frees GPU buffers, VAO, and shader program owned by this `RenderObject`. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.vao.dispose();
    this.vbo.dispose();
    this.ibo?.dispose();
    this.program.dispose();
  }
}
