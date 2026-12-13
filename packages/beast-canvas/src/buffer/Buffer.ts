export class GLBuffer {
  private buffer: WebGLBuffer;
  private gl: WebGL2RenderingContext;
  private target: GLenum;

  constructor(gl: WebGL2RenderingContext, target: GLenum) {
    this.gl = gl;
    this.target = target;

    const buffer = gl.createBuffer();

    if (!buffer) {
      throw new Error("Failed to create buffer");
    }

    this.buffer = buffer;
  }

  bind() {
    this.gl.bindBuffer(this.target, this.buffer);
  }

  unbind() {
    this.gl.bindBuffer(this.target, null);
  }

  setData(data: BufferSource, usage: GLenum = this.gl.STATIC_DRAW) {
    this.bind();
    this.gl.bufferData(this.target, data, usage);
  }

  delete() {
    this.gl.deleteBuffer(this.buffer);
  }
}
