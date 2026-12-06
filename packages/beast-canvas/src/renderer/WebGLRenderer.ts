import { Scene } from "../scene/Scene";
import { Shape } from "../shapes/Shape";

const vertexShaderSource = `
  attribute vec2 a_position;

  void main() {
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
`;

const fragmentShaderSource = `
  precision mediump float;

  uniform vec4 u_color;

  void main() {
    gl_FragColor = u_color;
  }
`;

export class WebGLRenderer {
  private gl: WebGLRenderingContext;

  private program: WebGLProgram;
  private vertexBuffer: WebGLBuffer;

  private positionLocation: number;
  private colorLocation: WebGLUniformLocation;

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl");

    if (!gl) {
      throw new Error("WebGL is not supported");
    }

    this.gl = gl;

    this.program = this.createProgram();
    this.vertexBuffer = this.createBuffer();

    this.positionLocation = gl.getAttribLocation(this.program, "a_position");

    const colorLocation = gl.getUniformLocation(this.program, "u_color");

    if (!colorLocation) {
      throw new Error("Color uniform not found");
    }

    this.colorLocation = colorLocation;
  }

  public clear(): void {
    this.gl.clearColor(0, 0, 0, 1);
    this.gl.clear(this.gl.COLOR_BUFFER_BIT);
  }

  public render(scene: Scene): void {
    const gl = this.gl;

    this.clear();

    gl.useProgram(this.program);

    for (const node of scene.children) {
      if (node instanceof Shape) {
        const vertices = node.geometry();

        gl.bindBuffer(gl.ARRAY_BUFFER, this.vertexBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);

        gl.uniform4fv(this.colorLocation, node.color);
        gl.enableVertexAttribArray(this.positionLocation);

        gl.vertexAttribPointer(this.positionLocation, 2, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 2);
      }
    }
  }

  private createShader(type: number, source: string): WebGLShader {
    const shader = this.gl.createShader(type);

    if (!shader) {
      throw new Error("Failed to create shader");
    }

    this.gl.shaderSource(shader, source);
    this.gl.compileShader(shader);

    if (!this.gl.getShaderParameter(shader, this.gl.COMPILE_STATUS)) {
      const error = this.gl.getShaderInfoLog(shader);
      this.gl.deleteShader(shader);
      throw new Error(`Shader compilation failed: ${error}`);
    }

    return shader;
  }

  private createProgram(): WebGLProgram {
    const gl = this.gl;

    const vertexShader = this.createShader(gl.VERTEX_SHADER, vertexShaderSource);

    const fragmentShader = this.createShader(gl.FRAGMENT_SHADER, fragmentShaderSource);

    const program = gl.createProgram();

    if (!program) {
      throw new Error("Failed to create program");
    }

    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const error = gl.getProgramInfoLog(program);
      throw new Error(`Program linking failed: ${error}`);
    }

    gl.deleteShader(vertexShader);
    gl.deleteShader(fragmentShader);

    return program;
  }

  private createBuffer(): WebGLBuffer {
    const buffer = this.gl.createBuffer();

    if (!buffer) {
      throw new Error("Failed to create buffer");
    }

    return buffer;
  }
}
