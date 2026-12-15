import { GLBuffer } from "../buffer/GLBuffer";
import { GLContext } from "../core/GLContext";
import { Program } from "../shader/Program";

export interface QuadBuffers {
  vertexBuffer: GLBuffer;
  indexBuffer: GLBuffer;
}

const quadCache = new WeakMap<GLContext, QuadBuffers>();

/**
 * Returns a shared unit quad (`[-0.5, +0.5]` in XY, 4 vertices, 6 indices)
 * cached once per GLContext so SDF shapes share one GPU buffer pair.
 */
export function getQuadBuffers(ctx: GLContext): QuadBuffers {
  let buffers = quadCache.get(ctx);
  if (buffers) return buffers;

  // Counter-clockwise unit quad corners centered at (0, 0)
  const vertices = new Float32Array([-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5]);
  const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);

  buffers = {
    vertexBuffer: ctx.buffer("vertex", vertices, "static"),
    indexBuffer: ctx.buffer("index", indices, "static"),
  };
  quadCache.set(ctx, buffers);
  return buffers;
}

/**
 * Binds the shared unit quad buffers and configures `aPosition` directly (no VAO).
 */
export function drawUnitQuad(ctx: GLContext, program: Program): void {
  const gl = ctx.gl;
  const { vertexBuffer, indexBuffer } = getQuadBuffers(ctx);

  vertexBuffer.bind();
  const posLoc = program.getAttributeLocation("aPosition");
  if (posLoc !== -1) {
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
  }

  indexBuffer.bind();
  gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
}
