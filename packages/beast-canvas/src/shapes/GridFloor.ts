import { GLContext } from "../core/GLContext";
import { Matrix4 } from "../core/math/Matrix";
import { getGridProgram, GridUniforms } from "../shader/gridShader";
import { Color } from "../types";
import { parseColor } from "../utils";
import { drawUnitQuad } from "./quad";
import { Shape, ShapeOptions } from "./Shape";

export interface GridFloorOptions extends ShapeOptions {
  /** Total floor extent along X and Z (defaults to `2400`). */
  size?: number;
  /** Spacing between minor grid lines (defaults to `50`). */
  cellSize?: number;
  /** Number of minor cells per major line (defaults to `4`). */
  majorEvery?: number;
  /** Minor grid line width in screen pixels (defaults to `1`). */
  lineWidth?: number;
  /** Major grid line width in screen pixels (defaults to `1.5`). */
  majorLineWidth?: number;
  /** X/Z origin axis line width in screen pixels (defaults to `2`). */
  axisLineWidth?: number;
  /** Distance from floor center where radial fade begins (defaults to `size * 0.15`). */
  fadeStart?: number;
  /** Distance from floor center where radial fade reaches zero (defaults to `size * 0.48`). */
  fadeEnd?: number;
  /** Alias for `fadeEnd` (for backwards compatibility). */
  fadeRadius?: number;
  /** Camera distance where far horizon fade begins in perspective mode (defaults to `size * 0.35`). */
  farFadeStart?: number;
  /** Camera distance where far horizon fade reaches zero; set `<= 0` or `Infinity` to disable (defaults to `size * 0.9`). */
  farFadeEnd?: number;
  /** Fade falloff curve exponent (`> 1` softens the far tail; defaults to `1.6`). */
  fadePower?: number;
  /** Show colored X and Z origin axes (defaults to `true`). */
  showAxes?: boolean;
  /** Optional floor plane base tint color (defaults to transparent `[0, 0, 0, 0]`). */
  floorColor?: Color;
  /** Minor grid line color. */
  minorColor?: Color;
  /** Major grid line color. */
  majorColor?: Color;
  /** X-axis (`z = 0`) highlight color. */
  axisXColor?: Color;
  /** Z-axis (`x = 0`) highlight color. */
  axisZColor?: Color;
}

/** Procedural XZ ground grid with pristine AA filtering, X/Z axes, and radial/far fade controls. */
export class GridFloor extends Shape {
  size: number;
  cellSize: number;
  majorEvery: number;
  majorLineWidth: number;
  axisLineWidth: number;
  fadeStart: number;
  fadeEnd: number;
  farFadeStart: number;
  farFadeEnd: number;
  fadePower: number;
  showAxes: boolean;
  floorColor: Color;
  minorColor: Color;
  majorColor: Color;
  axisXColor: Color;
  axisZColor: Color;
  private mvp = new Matrix4();

  constructor(options: GridFloorOptions = {}) {
    super({
      ...options,
      lineWidth: options.lineWidth ?? 1,
    });
    this.renderOrder = -1;
    this.size = options.size ?? 2400;
    this.cellSize = options.cellSize ?? 50;
    this.majorEvery = options.majorEvery ?? 4;
    this.majorLineWidth = options.majorLineWidth ?? 1.5;
    this.axisLineWidth = options.axisLineWidth ?? 2;

    this.fadeStart = options.fadeStart ?? this.size * 0.15;
    this.fadeEnd = options.fadeEnd ?? options.fadeRadius ?? this.size * 0.48;
    this.farFadeStart = options.farFadeStart ?? this.size * 0.35;
    this.farFadeEnd = options.farFadeEnd ?? this.size * 0.9;
    this.fadePower = options.fadePower ?? 1.6;

    this.showAxes = options.showAxes ?? true;
    this.floorColor = options.floorColor ?? [0, 0, 0, 0];
    this.minorColor = options.minorColor ?? [148, 163, 184, 55];
    this.majorColor = options.majorColor ?? [148, 163, 184, 120];
    this.axisXColor = options.axisXColor ?? "#ef4444";
    this.axisZColor = options.axisZColor ?? "#3b82f6";
  }

  /** Alias for `fadeEnd` (backwards-compatible property). */
  get fadeRadius(): number {
    return this.fadeEnd;
  }

  set fadeRadius(value: number) {
    this.fadeEnd = value;
  }

  draw(ctx: GLContext, model: Matrix4, viewProj: Matrix4): void {
    const program = getGridProgram(ctx);

    // Step 1: Compute combined MVP matrix
    this.mvp.set(viewProj).multiply(model);

    // Step 2: Normalize far fade bounds (disabled cleanly if Infinity or <= 0)
    const farFadeEnabled = Number.isFinite(this.farFadeEnd) && this.farFadeEnd > 0;
    const farFadeStart = farFadeEnabled ? Math.max(this.farFadeStart, 0) : 0;
    const farFadeEnd = farFadeEnabled ? this.farFadeEnd : -1;

    // Step 3: Bind grid shader and upload all GridFloor uniforms
    const uniforms: GridUniforms = {
      uMVP: this.mvp,
      uGridSize: this.size,
      uCellSize: this.cellSize,
      uMajorEvery: this.majorEvery,
      uLineWidth: this.lineWidth,
      uMajorLineWidth: this.majorLineWidth,
      uAxisLineWidth: this.axisLineWidth,
      uFadeStart: this.fadeStart,
      uFadeEnd: this.fadeEnd,
      uFarFadeStart: farFadeStart,
      uFarFadeEnd: farFadeEnd,
      uFadePower: this.fadePower,
      uShowAxes: this.showAxes,
      uFloorColor: parseColor(this.floorColor),
      uMinorColor: parseColor(this.minorColor),
      uMajorColor: parseColor(this.majorColor),
      uAxisXColor: parseColor(this.axisXColor),
      uAxisZColor: parseColor(this.axisZColor),
      uOpacity: this.opacity,
    };
    program.use();
    program.setUniforms(uniforms);

    // Step 4: Draw using the shared unit quad buffers (no VAO)
    drawUnitQuad(ctx, program);
  }
}
