export class Renderer {
  clearColor: [number, number, number, number] = [0, 0, 0, 1];

  constructor(private gl: WebGL2RenderingContext) {}

  clear() {
    const gl = this.gl;

    gl.clearColor(...this.clearColor);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }

  drawArrays(mode: GLenum, first: number, count: number) {
    this.gl.drawArrays(mode, first, count);
  }

  drawElements(mode: GLenum, count: number, type: GLenum, offset: number) {
    this.gl.drawElements(mode, count, type, offset);
  }

  setViewport(width: number, height: number) {
    this.gl.viewport(0, 0, width, height);
  }
}
