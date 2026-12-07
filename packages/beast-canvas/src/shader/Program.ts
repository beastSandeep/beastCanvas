import { Shader } from "./Shader";

export class Program {
  private program: WebGLProgram;

  constructor(
    private gl: WebGLRenderingContext,
    private vertexShader: Shader,
    private fragmentShader: Shader,
  ) {
    this.program = this.createProgram();
  }

  private createShader(shader: Shader): WebGLShader {
    const gl = this.gl;

    const type = shader.type === "vert" ? gl.VERTEX_SHADER : gl.FRAGMENT_SHADER;

    const compiled = gl.createShader(type);

    if (!compiled) {
      throw new Error("Failed to create shader");
    }

    gl.shaderSource(compiled, shader.source);
    gl.compileShader(compiled);

    if (!gl.getShaderParameter(compiled, gl.COMPILE_STATUS)) {
      const error = gl.getShaderInfoLog(compiled);
      gl.deleteShader(compiled);
      throw new Error(`Shader compilation failed: ${error}`);
    }
    return compiled;
  }

  private createProgram(): WebGLProgram {
    const gl = this.gl;

    const vertex = this.createShader(this.vertexShader);
    const fragment = this.createShader(this.fragmentShader);

    const program = gl.createProgram();

    if (!program) {
      throw new Error("Failed to create program");
    }

    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);

    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`Program linking failed: ${gl.getProgramInfoLog(program)}`);
    }

    gl.deleteShader(vertex);
    gl.deleteShader(fragment);

    return program;
  }

  public use(): void {
    this.gl.useProgram(this.program);
  }

  public getProgram(): WebGLProgram {
    return this.program;
  }

  public getLocation(type: "attribute", name: string): number;
  public getLocation(type: "uniform", name: string): WebGLUniformLocation;
  public getLocation(type: "attribute" | "uniform", name: string) {
    if (type === "attribute") {
      return this.gl.getAttribLocation(this.program, name);
    }

    const location = this.gl.getUniformLocation(this.program, name);

    if (location === null) {
      throw new Error(`Uniform "${name}" not found`);
    }

    return location;
  }

  public setUniform4fv(name: string, value: [number, number, number, number]) {
    const location = this.getLocation("uniform", name);
    this.gl.uniform4fv(location, value);
  }
}
