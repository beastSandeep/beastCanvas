import { GLBuffer } from "../buffer/GLBuffer";
import { GLContext } from "../core/GLContext";
import { Matrix4 } from "../core/math/Matrix";
import { CubeUniforms, getCubeProgram } from "../shader/cubeShader";
import { Program } from "../shader/Program";
import { parseColor } from "../utils";
import { Shape, ShapeOptions } from "./Shape";

export interface CubeOptions extends ShapeOptions {
  /** Equal width, height, and depth shorthand (defaults to `120`). */
  size?: number;
  width?: number;
  height?: number;
  depth?: number;
}

interface CubeResources {
  program: Program;
  vertexBuffer: GLBuffer;
  indexBuffer: GLBuffer;
}

const cubeCache = new WeakMap<GLContext, CubeResources>();

function getCubeResources(ctx: GLContext): CubeResources {
  let res = cubeCache.get(ctx);
  if (res) return res;

  // 24 vertices (4 per face) interleaved as: [px, py, pz, nx, ny, nz, u, v]
  // prettier-ignore
  const vertices = new Float32Array([
    // Front (+Z)
    -0.5, -0.5,  0.5,   0,  0,  1,   0, 0,
     0.5, -0.5,  0.5,   0,  0,  1,   1, 0,
     0.5,  0.5,  0.5,   0,  0,  1,   1, 1,
    -0.5,  0.5,  0.5,   0,  0,  1,   0, 1,
    // Back (-Z)
     0.5, -0.5, -0.5,   0,  0, -1,   0, 0,
    -0.5, -0.5, -0.5,   0,  0, -1,   1, 0,
    -0.5,  0.5, -0.5,   0,  0, -1,   1, 1,
     0.5,  0.5, -0.5,   0,  0, -1,   0, 1,
    // Top (+Y)
    -0.5,  0.5,  0.5,   0,  1,  0,   0, 0,
     0.5,  0.5,  0.5,   0,  1,  0,   1, 0,
     0.5,  0.5, -0.5,   0,  1,  0,   1, 1,
    -0.5,  0.5, -0.5,   0,  1,  0,   0, 1,
    // Bottom (-Y)
    -0.5, -0.5, -0.5,   0, -1,  0,   0, 0,
     0.5, -0.5, -0.5,   0, -1,  0,   1, 0,
     0.5, -0.5,  0.5,   0, -1,  0,   1, 1,
    -0.5, -0.5,  0.5,   0, -1,  0,   0, 1,
    // Right (+X)
     0.5, -0.5,  0.5,   1,  0,  0,   0, 0,
     0.5, -0.5, -0.5,   1,  0,  0,   1, 0,
     0.5,  0.5, -0.5,   1,  0,  0,   1, 1,
     0.5,  0.5,  0.5,   1,  0,  0,   0, 1,
    // Left (-X)
    -0.5, -0.5, -0.5,  -1,  0,  0,   0, 0,
    -0.5, -0.5,  0.5,  -1,  0,  0,   1, 0,
    -0.5,  0.5,  0.5,  -1,  0,  0,   1, 1,
    -0.5,  0.5, -0.5,  -1,  0,  0,   0, 1,
  ]);

  // 36 indices (2 CCW triangles per face)
  // prettier-ignore
  const indices = new Uint16Array([
     0,  1,  2,   0,  2,  3, // Front
     4,  5,  6,   4,  6,  7, // Back
     8,  9, 10,   8, 10, 11, // Top
    12, 13, 14,  12, 14, 15, // Bottom
    16, 17, 18,  16, 18, 19, // Right
    20, 21, 22,  20, 22, 23, // Left
  ]);

  res = {
    program: getCubeProgram(ctx),
    vertexBuffer: ctx.buffer("vertex", vertices, "static"),
    indexBuffer: ctx.buffer("index", indices, "static"),
  };
  cubeCache.set(ctx, res);
  return res;
}

/** 3D lit box mesh with anti-aliased face edge outlines. */
export class Cube extends Shape {
  width: number;
  height: number;
  depth: number;
  private mvp = new Matrix4();
  private normalMatrix = new Matrix4();

  constructor(options: CubeOptions = {}) {
    super({
      ...options,
      stroke: options.stroke ?? "#ffffff",
      lineWidth: options.lineWidth ?? 1.5,
    });
    const size = options.size ?? 120;
    this.width = options.width ?? size;
    this.height = options.height ?? size;
    this.depth = options.depth ?? size;
  }

  override isOpaque(): boolean {
    const fillAlpha = parseColor(this.fill)[3];
    const strokeAlpha = this.lineWidth > 0 ? parseColor(this.stroke)[3] : 1;
    return this.opacity >= 1 && fillAlpha >= 1 && strokeAlpha >= 1;
  }

  draw(ctx: GLContext, model: Matrix4, viewProj: Matrix4): void {
    const res = getCubeResources(ctx);
    const gl = ctx.gl;

    // Step 1: Compute MVP and inverse-transpose normal matrix
    this.mvp.set(viewProj).multiply(model);
    this.normalMatrix.setInverseOf(model).transpose();

    // Step 2: Bind shader program and upload Cube uniforms
    const uniforms: CubeUniforms = {
      uMVP: this.mvp,
      uNormalMatrix: this.normalMatrix,
      uSize: [this.width, this.height, this.depth],
      uFill: parseColor(this.fill),
      uStroke: parseColor(this.stroke),
      uLineWidth: this.lineWidth,
      uOpacity: this.opacity,
    };
    res.program.use();
    res.program.setUniforms(uniforms);

    // Step 3: Bind interleaved vertex buffer (8 floats = 32 bytes stride) without VAO
    const stride = 8 * 4;
    res.vertexBuffer.bind();

    const posLoc = res.program.getAttributeLocation("aPosition");
    const normLoc = res.program.getAttributeLocation("aNormal");
    const uvLoc = res.program.getAttributeLocation("aUV");

    if (posLoc !== -1) {
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 3, gl.FLOAT, false, stride, 0);
    }
    if (normLoc !== -1) {
      gl.enableVertexAttribArray(normLoc);
      gl.vertexAttribPointer(normLoc, 3, gl.FLOAT, false, stride, 3 * 4);
    }
    if (uvLoc !== -1) {
      gl.enableVertexAttribArray(uvLoc);
      gl.vertexAttribPointer(uvLoc, 2, gl.FLOAT, false, stride, 6 * 4);
    }

    // Step 4: Bind index buffer and issue the indexed 36-index cube draw call
    res.indexBuffer.bind();
    gl.drawElements(gl.TRIANGLES, 36, gl.UNSIGNED_SHORT, 0);

    // Step 5: Disable extra attribute arrays on default VAO so 2-attr/1-attr shapes don't read stale slots
    if (normLoc !== -1) gl.disableVertexAttribArray(normLoc);
    if (uvLoc !== -1) gl.disableVertexAttribArray(uvLoc);
  }
}
