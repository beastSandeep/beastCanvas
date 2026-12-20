import { GLContext } from "../core/GLContext";
import { Matrix4 } from "../core/math/Matrix";
import { UniformValue } from "../types";

interface UniformEntry {
  location: WebGLUniformLocation;
  type: GLenum;
}

export class Program {
  readonly handle: WebGLProgram;
  private uniforms = new Map<string, UniformEntry>();
  private attributes = new Map<string, number>();

  constructor(
    private ctx: GLContext,
    vertexSource: string,
    fragmentSource: string,
  ) {
    const gl = ctx.gl;
    const vs = this.compileShader(gl.VERTEX_SHADER, vertexSource);
    const fs = this.compileShader(gl.FRAGMENT_SHADER, fragmentSource);

    const program = gl.createProgram();
    if (!program) throw new Error("Failed to create WebGLProgram");

    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);

    // Detach and delete intermediate shader objects right after linking to avoid GPU leaks
    gl.detachShader(program, vs);
    gl.detachShader(program, fs);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error(`Program link failed:\n${log}`);
    }

    this.handle = program;
    this.introspect();
  }

  use(): void {
    this.ctx.useProgram(this.handle);
  }

  getAttributeLocation(name: string): number {
    return this.attributes.get(name) ?? -1;
  }

  /**
   * Uploads a uniform value using its introspected GLSL type.
   * Silently no-ops if the uniform was stripped by the GLSL compiler.
   */
  setUniform(name: string, value: UniformValue): this {
    const entry = this.uniforms.get(name);
    if (!entry) return this;

    this.use();
    const gl = this.ctx.gl;
    const loc = entry.location;
    const raw = value instanceof Matrix4 ? value.elements : value;

    switch (entry.type) {
      case gl.FLOAT:
        // Handle both scalar floats and float[] array uniforms (e.g. uGradOffsets[8])
        if (typeof raw === "number") {
          gl.uniform1f(loc, raw);
        } else {
          gl.uniform1fv(loc, raw as Float32List);
        }
        break;
      case gl.INT:
      case gl.BOOL:
      case gl.SAMPLER_2D:
        gl.uniform1i(loc, typeof raw === "boolean" ? (raw ? 1 : 0) : Number(raw));
        break;
      case gl.FLOAT_VEC2:
        gl.uniform2fv(loc, raw as Float32List);
        break;
      case gl.FLOAT_VEC3:
        gl.uniform3fv(loc, raw as Float32List);
        break;
      case gl.FLOAT_VEC4:
        gl.uniform4fv(loc, raw as Float32List);
        break;
      case gl.FLOAT_MAT4:
        gl.uniformMatrix4fv(loc, false, raw as Float32List);
        break;
      default:
        throw new Error(`Unsupported uniform type ${entry.type} for "${name}"`);
    }

    return this;
  }

  // {uColor : [1,1,1], uTime:10}
  setUniforms(values: Record<string, UniformValue>): this {
    for (const [name, value] of Object.entries(values)) {
      this.setUniform(name, value);
    }
    return this;
  }

  /** Explicitly frees the compiled WebGLProgram from GPU memory. */
  dispose(): void {
    this.ctx.gl.deleteProgram(this.handle);
  }

  private compileShader(type: GLenum, source: string): WebGLShader {
    const gl = this.ctx.gl;
    const shader = gl.createShader(type);
    if (!shader) throw new Error("Failed to create WebGLShader");

    gl.shaderSource(shader, source.trimStart());
    gl.compileShader(shader);

    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      const label = type === gl.VERTEX_SHADER ? "Vertex" : "Fragment";
      throw new Error(`${label} shader compile failed:\n${log}`);
    }

    return shader;
  }

  /** Caches every active attribute and uniform location/type once at link time. */
  private introspect(): void {
    const gl = this.ctx.gl;

    const attrCount = gl.getProgramParameter(this.handle, gl.ACTIVE_ATTRIBUTES) as number;
    for (let i = 0; i < attrCount; i++) {
      const info = gl.getActiveAttrib(this.handle, i);
      if (!info) continue;
      this.attributes.set(info.name, gl.getAttribLocation(this.handle, info.name));
    }

    const uniCount = gl.getProgramParameter(this.handle, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < uniCount; i++) {
      const info = gl.getActiveUniform(this.handle, i);
      if (!info) continue;
      const loc = gl.getUniformLocation(this.handle, info.name);
      if (loc) {
        // WebGL2 reports array uniforms as "name[0]" — strip "[0]" for clean lookup
        const cleanName = info.name.endsWith("[0]") ? info.name.slice(0, -3) : info.name;
        this.uniforms.set(cleanName, { location: loc, type: info.type });
      }
    }
  }
}
