//prettier-ignore
type ShaderDataType =| "float"| "int"| "bool"| "uint"| "vec2"  | "vec3"| "vec4"| "ivec2"| "ivec3"| "ivec4"| "uvec2"| "uvec3"| "uvec4"| "bvec2"| "bvec3"| "bvec4"| "mat2"| "mat3"| "mat4"| "sampler2D"| "samplerCube";

export class Shader {
  private inputs: string[] = [];
  private uniforms: string[] = [];
  private outputs: string[] = [];
  private shaderType: "vs" | "fs";

  private mainSource = ``;

  constructor(shaderType: "vs" | "fs") {
    this.shaderType = shaderType;
  }

  addInput(dataType: ShaderDataType, name: string) {
    if (this.shaderType !== "vs") {
      throw new Error("Attributes are only valid in vertex shaders.");
    }
    this.inputs.push(`in ${dataType} ${name};`);
  }

  addUniform(dataType: ShaderDataType, name: string) {
    this.uniforms.push(`uniform ${dataType} ${name};`);
  }

  addOutput(dataType: ShaderDataType, name: string) {
    this.outputs.push(`out ${dataType} ${name};`);
  }

  setMain(sourceCode: string) {
    this.mainSource = sourceCode;
  }

  getSource(): string {
    return `#version 300 es

  ${this.shaderType === "fs" ? "precision mediump float;" : ""}

  ${this.inputs.join("\n")}
  ${this.uniforms.join("\n")}
  ${this.outputs.join("\n")}

  void main() {
    ${this.mainSource}
  }
  `;
  }

  compile(gl: WebGL2RenderingContext): WebGLShader {
    const shader = gl.createShader(
      this.shaderType === "vs" ? gl.VERTEX_SHADER : gl.FRAGMENT_SHADER,
    );

    if (!shader) {
      throw new Error("Failed to create shader");
    }

    gl.shaderSource(shader, this.getSource());
    gl.compileShader(shader);

    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const error = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`Shader compilation failed: ${error}`);
    }

    return shader;
  }
}
