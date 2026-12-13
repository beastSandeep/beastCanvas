import { GLBuffer } from "../buffer/Buffer";

class Uniform {
  constructor(
    private gl: WebGL2RenderingContext,
    private location: WebGLUniformLocation,
  ) {}

  setFloat(value: number) {
    this.gl.uniform1f(this.location, value);
  }

  setInt(value: number) {
    this.gl.uniform1i(this.location, value);
  }

  setVector2(value: Float32List) {
    this.gl.uniform2fv(this.location, value);
  }

  setVector3(value: Float32List) {
    this.gl.uniform3fv(this.location, value);
  }

  setVector4(value: Float32List) {
    this.gl.uniform4fv(this.location, value);
  }

  setMatrix4(value: Float32List) {
    this.gl.uniformMatrix4fv(this.location, false, value);
  }
}

type AttributeOptions = {
  buffer: GLBuffer;
  size: number;
  type?: GLenum;
  normalized?: boolean;
  stride?: number;
  offset?: number;
};
class Attribute {
  constructor(
    private gl: WebGL2RenderingContext,
    private location: number,
  ) {}

  pointer(options: AttributeOptions) {
    const gl = this.gl;

    options.buffer.bind();

    gl.enableVertexAttribArray(this.location);

    gl.vertexAttribPointer(
      this.location,
      options.size,
      options.type ?? gl.FLOAT,
      options.normalized ?? false,
      options.stride ?? 0,
      options.offset ?? 0,
    );
  }
}
export class Program {
  private program: WebGLProgram;
  private gl: WebGL2RenderingContext;

  private attributes = new Map<string, number>();
  private uniforms = new Map<string, Uniform>();

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;

    const prgm = gl.createProgram();
    this.program = prgm;
  }

  attachShader(...shaders: WebGLShader[]) {
    for (const shader of shaders) {
      this.gl.attachShader(this.program, shader);
    }
  }

  link() {
    this.gl.linkProgram(this.program);

    if (!this.gl.getProgramParameter(this.program, this.gl.LINK_STATUS)) {
      const error = this.gl.getProgramInfoLog(this.program);
      throw new Error(`Program linking failed: ${error}`);
    }
  }

  use() {
    this.gl.useProgram(this.program);
  }

  attribute(name: string): Attribute {
    if (!this.attributes.has(name)) {
      const location = this.gl.getAttribLocation(this.program, name);

      if (location === -1) {
        throw new Error(`Attribute not found: ${name}`);
      }

      this.attributes.set(name, location);
    }

    return new Attribute(this.gl, this.attributes.get(name)!);
  }

  uniform(name: string): Uniform {
    if (!this.uniforms.has(name)) {
      const location = this.gl.getUniformLocation(this.program, name);

      if (location === null) {
        throw new Error(`Uniform not found: ${name}`);
      }

      this.uniforms.set(name, new Uniform(this.gl, location));
    }

    return this.uniforms.get(name)!;
  }

  delete() {
    this.gl.deleteProgram(this.program);
  }
}
