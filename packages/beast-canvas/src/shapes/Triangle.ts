import { GLContext } from "../core/GLContext";
import { Matrix4 } from "../core/math/Matrix";
import { getSdfProgram, SdfUniforms } from "../shader/sdfShader";
import { parseColor } from "../utils";
import { drawUnitQuad } from "./quad";
import { Shape, ShapeOptions } from "./Shape";

export interface TriangleOptions extends ShapeOptions {
  width?: number;
  height?: number;
}

/** SDF-based isosceles triangle with border stroke and crisp screen-space AA. */
export class Triangle extends Shape {
  width: number;
  height: number;
  private mvp = new Matrix4();

  constructor(options: TriangleOptions = {}) {
    super(options);
    this.width = options.width ?? 100;
    this.height = options.height ?? 100;
  }

  draw(ctx: GLContext, model: Matrix4, viewProj: Matrix4): void {
    const program = getSdfProgram(ctx);

    // Step 1: Extra padding ensures acute-corner strokes and AA don't clip at the quad border
    const pad = Math.max(this.lineWidth, 0) * 2 + 8;
    this.mvp.set(viewProj).multiply(model);

    // Step 2: Bind shared SDF program and upload Triangle uniforms
    const uniforms: SdfUniforms = {
      uMVP: this.mvp,
      uShapeType: 2,
      uQuadSize: [this.width + pad, this.height + pad],
      uSize: [this.width, this.height],
      uRadius: 0,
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
