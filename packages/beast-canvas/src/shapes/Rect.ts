import { GLContext } from "../core/GLContext";
import { Matrix4 } from "../core/math/Matrix";
import { getSdfProgram, SdfUniforms } from "../shader/sdfShader";
import { parseColor } from "../utils";
import { drawUnitQuad } from "./quad";
import { Shape, ShapeOptions } from "./Shape";

export interface RectOptions extends ShapeOptions {
  width?: number;
  height?: number;
  radius?: number;
}

/** SDF-based rounded rectangle with border stroke and crisp screen-space AA. */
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
    const program = getSdfProgram(ctx);

    // Step 1: Expand quad bounds slightly so outer stroke and AA aren't clipped at the edge
    const pad = Math.max(this.lineWidth, 0) + 4;
    this.mvp.set(viewProj).multiply(model);

    // Step 2: Bind shared SDF program and upload all Rect uniforms
    const uniforms: SdfUniforms = {
      uMVP: this.mvp,
      uShapeType: 0,
      uQuadSize: [this.width + pad, this.height + pad],
      uSize: [this.width, this.height],
      uRadius: this.radius,
      uLineWidth: this.lineWidth,
      uFill: parseColor(this.fill),
      uStroke: parseColor(this.stroke),
      uOpacity: this.opacity,
    };
    program.use();
    program.setUniforms(uniforms);

    // Step 3: Bind shared unit quad buffers (no VAO) and draw
    drawUnitQuad(ctx, program);
  }
}
