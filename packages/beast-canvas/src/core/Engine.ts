export class Engine {
  static current: Engine;

  public gl: WebGL2RenderingContext;

  constructor() {
    const canvas = document.getElementById("beast-canvas") as HTMLCanvasElement;

    const gl = canvas.getContext("webgl2");

    if (!gl) throw new Error("WebGL2 not supported");

    this.gl = gl;
    Engine.current = this;
  }
}
