import { GLBuffer } from "../buffer/GLBuffer";
import { GLContext } from "../core/GLContext";
import { Matrix4 } from "../core/math/Matrix";
import { Program } from "../core/Program";
import { parseColor } from "../utils";
import { Shape, ShapeOptions } from "./Shape";

export interface RectOptions extends ShapeOptions {
  width?: number;
  height?: number;
  /** Kept for API compatibility; unused in this simple solid-color rectangle. */
  radius?: number;
}

const RECT_VERTEX_SHADER = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPosition;

uniform mat4 uMVP;
uniform vec2 uSize;

void main() {
  gl_Position = uMVP * vec4(aPosition * uSize, 0.0, 1.0);
}
`;

const RECT_FRAGMENT_SHADER = /* glsl */ `#version 300 es
precision highp float;

uniform vec4 uColor;
uniform float uOpacity;

out vec4 fragColor;

void main() {
  fragColor = vec4(uColor.rgb, uColor.a * uOpacity);
}
`;

interface RectResources {
  program: Program;
  vertexBuffer: GLBuffer;
  indexBuffer: GLBuffer;
}

const rectCache = new WeakMap<GLContext, RectResources>();

function getRectResources(ctx: GLContext): RectResources {
  let res = rectCache.get(ctx);
  if (res) return res;

  // Unit rectangle centered at (0, 0): 4 corners, 2 triangles (6 indices)
  const vertices = new Float32Array([
    -0.5,
    -0.5, // 0: bottom-left
    0.5,
    -0.5, // 1: bottom-right
    0.5,
    0.5, // 2: top-right
    -0.5,
    0.5, // 3: top-left
  ]);
  const indices = new Uint16Array([0, 1, 2, 0, 2, 3]);

  res = {
    program: ctx.program(RECT_VERTEX_SHADER, RECT_FRAGMENT_SHADER),
    vertexBuffer: ctx.buffer("vertex", vertices, "static"),
    indexBuffer: ctx.buffer("index", indices, "static"),
  };
  rectCache.set(ctx, res);
  return res;
}

/** Simple solid-color rectangle using the library's Program and GLBuffer directly. */
export class Rect extends Shape {
  width: number;
  height: number;
  radius: number;
  private mvp = new Matrix4();

  constructor(options: RectOptions = {}) {
    super(options);
    this.width = options.width ?? 100;
    this.height = options.height ?? 100;
    this.radius = options.radius ?? 0;
  }

  draw(ctx: GLContext, model: Matrix4, viewProj: Matrix4): void {
    const gl = ctx.gl;
    const { program, vertexBuffer, indexBuffer } = getRectResources(ctx);

    // Combine camera (viewProj) and object transform (model)
    this.mvp.set(viewProj).multiply(model);

    // Bind program through GLContext cache and upload uniforms
    program.use();
    program.setUniforms({
      uMVP: this.mvp,
      uSize: [this.width, this.height],
      uColor: parseColor(this.fill),
      uOpacity: this.opacity,
    });

    // Bind vertex buffer and point attribute aPosition at it
    vertexBuffer.bind();
    const posLoc = program.getAttributeLocation("aPosition");
    if (posLoc !== -1) {
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
    }

    // Bind index buffer and draw 6 indices (2 triangles)
    indexBuffer.bind();
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
  }
}
