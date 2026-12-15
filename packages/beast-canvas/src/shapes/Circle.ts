import { GLContext } from "../core/GLContext";
import { Matrix4 } from "../core/math/Matrix";
import { getSdfProgram, SdfUniforms } from "../shader/sdfShader";
import { parseColor } from "../utils";
import { drawUnitQuad } from "./quad";
import { Shape, ShapeOptions } from "./Shape";

export interface CircleOptions extends ShapeOptions {
  radius?: number;
}

/** SDF-based circle with border stroke and crisp screen-space AA. */
export class Circle extends Shape {
  radius: number;
  private mvp = new Matrix4();

  constructor(options: CircleOptions = {}) {
    super(options);
    this.radius = options.radius ?? 50;
  }

  draw(ctx: GLContext, model: Matrix4, viewProj: Matrix4): void {
    const program = getSdfProgram(ctx);

    // Step 1: Expand quad bounds slightly so outer stroke and AA aren't clipped
    const diameter = Math.max(this.radius, 0) * 2;
    const pad = Math.max(this.lineWidth, 0) + 4;
    this.mvp.set(viewProj).multiply(model);

    // Step 2: Bind shared SDF program and upload Circle uniforms
    const uniforms: SdfUniforms = {
      uMVP: this.mvp,
      uShapeType: 1,
      uQuadSize: [diameter + pad, diameter + pad],
      uSize: [diameter, diameter],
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
