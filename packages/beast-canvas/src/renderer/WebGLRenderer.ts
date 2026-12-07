import { Scene } from "../scene/Scene";
import { Buffer } from "../shader/Buffer";
import { Program } from "../shader/Program";
import { Shader } from "../shader/Shader";
import { Shape } from "../shapes/Shape";

const vert = new Shader("vert");
vert.addAttribute("vec2", "a_position");
vert.setMainFunc("gl_Position = vec4(a_position, 0.0, 1.0);");

const frag = new Shader("frag");
frag.addUniform("vec4", "u_color");
frag.setMainFunc("gl_FragColor = u_color;");

export class WebGLRenderer {
  private gl: WebGLRenderingContext;

  private program: Program;
  private vertexBuffer: Buffer;

  private positionLocation: number;
  // private colorLocation: WebGLUniformLocation;

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl");

    if (!gl) {
      throw new Error("WebGL is not supported");
    }

    this.gl = gl;

    this.program = new Program(this.gl, vert, frag);
    this.vertexBuffer = new Buffer(this.gl);
    this.positionLocation = this.program.getLocation("attribute", "a_position");
    // this.colorLocation = this.program.getLocation("uniform", "u_color");
  }

  public clear(): void {
    this.gl.clearColor(0, 0, 0, 1);
    this.gl.clear(this.gl.COLOR_BUFFER_BIT);
  }

  public render(scene: Scene): void {
    const gl = this.gl;

    this.clear();

    this.program.use();

    for (const node of scene.children) {
      if (node instanceof Shape) {
        const vertices = node.geometry();

        this.vertexBuffer.upload(vertices);

        this.program.setUniform4fv("u_color", node.color.toArray());
        gl.vertexAttribPointer(this.positionLocation, 2, gl.FLOAT, false, 0, 0); // should be auto fetch from Rect
        gl.enableVertexAttribArray(this.positionLocation); // automatic form above

        gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 2); // also know according to object
      }
    }
  }
}
