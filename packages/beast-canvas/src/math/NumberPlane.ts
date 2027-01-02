import { createNumberSignal, NumberSignal } from "../animation/signal";
import { SolidColorInput } from "../core/Color";
import { Line } from "../shapes/2D/Line";
import { Axes, AxesOptions } from "./Axes";

export interface NumberPlaneOptions extends AxesOptions {
  /** Major grid line color. @default "rgba(56, 189, 248, 0.35)" */
  gridColor?: SolidColorInput;
  /** Major grid stroke width in px. @default 1.5 */
  gridStrokeWidth?: number;
  /** Minor subdivisions per major step (`0` disables minor grid). @default 2 */
  minorSubdivisions?: number;
  /** Minor grid line color. @default "rgba(148, 163, 184, 0.16)" */
  minorGridColor?: SolidColorInput;
}

/**
 * 2D Cartesian **NumberPlane** — extends `Axes` with crisp major & minor background
 * coordinate grid lines (matching Manim's `NumberPlane`).
 */
export class NumberPlane extends Axes {
  /** Callable minor grid subdivisions per major step (`0`–`16`). */
  readonly minorSubdivisions: NumberSignal<this>;
  private readonly minorColor: SolidColorInput;
  private readonly minorStrokeWidth: number;
  private minorLines: Line[] = [];
  private lastMinorSubs = -1;

  /**
   * Creates a new `NumberPlane`.
   *
   * **Options**
   * - `gridColor?`: Major grid color. Default: `"rgba(56, 189, 248, 0.35)"`
   * - `gridStrokeWidth?`: Major grid stroke width. Default: `1.5`
   * - `minorSubdivisions?`: Minor lines per major step (`0` disables). Default: `2`
   * - `minorGridColor?`: Minor grid color. Default: `"rgba(148, 163, 184, 0.16)"`
   * - Plus all `AxesOptions` (`xRange`, `yRange`, `width`, `height`, `showNumbers`, `xLabel`, `yLabel`, ...).
   */
  constructor(options: NumberPlaneOptions = {}) {
    super({ ...options, name: options.name ?? "NumberPlane" });

    const gridColor = options.gridColor ?? "rgba(56, 189, 248, 0.35)";
    const gridSW = options.gridStrokeWidth ?? 1.5;
    const minorSubs = Math.max(0, Math.min(16, Math.round(options.minorSubdivisions ?? 2)));
    this.minorColor = options.minorGridColor ?? "rgba(148, 163, 184, 0.16)";
    this.minorStrokeWidth = Math.max(0.8, gridSW * 0.6);
    this.minorSubdivisions = createNumberSignal<this>(minorSubs, this);

    const majorLines = this.buildGridLines(this.xRange[2], this.yRange[2], gridColor, gridSW);
    // Insert major grid behind axis lines & labels
    this.children.unshift(...majorLines);
    for (const l of majorLines) l.parent = this;

    // Insert minor grid behind major grid
    this.rebuildMinorIfNeeded();
  }

  private buildGridLines(
    stepX: number,
    stepY: number,
    color: SolidColorInput,
    sw: number,
  ): Line[] {
    const [xMin, xMax] = this.xRange;
    const [yMin, yMax] = this.yRange;
    const halfW = this.axisWidth * 0.5;
    const halfH = this.axisHeight * 0.5;
    const lines: Line[] = [];

    const xCount = Math.floor((xMax - xMin) / stepX + 1e-9);
    for (let i = 0; i <= xCount; i++) {
      const vx = xMin + i * stepX;
      if (Math.abs(vx) < 1e-9) continue;
      const [px] = this.c2p(vx, 0);
      lines.push(
        new Line({
          from: [px, -halfH],
          to: [px, halfH],
          stroke: color,
          strokeWidth: sw,
          renderOrder: 0,
        }),
      );
    }

    const yCount = Math.floor((yMax - yMin) / stepY + 1e-9);
    for (let i = 0; i <= yCount; i++) {
      const vy = yMin + i * stepY;
      if (Math.abs(vy) < 1e-9) continue;
      const [, py] = this.c2p(0, vy);
      lines.push(
        new Line({
          from: [-halfW, py],
          to: [halfW, py],
          stroke: color,
          strokeWidth: sw,
          renderOrder: 0,
        }),
      );
    }

    return lines;
  }

  private rebuildMinorIfNeeded(): void {
    const subs = Math.max(0, Math.min(16, Math.round(this.minorSubdivisions())));
    if (subs === this.lastMinorSubs) return;
    this.lastMinorSubs = subs;

    if (this.minorLines.length > 0) {
      this.children.splice(0, this.minorLines.length);
      for (const old of this.minorLines) {
        old.parent = null;
        old.dispose();
      }
      this.minorLines = [];
    }

    if (subs > 1) {
      const lines = this.buildGridLines(
        this.xRange[2] / subs,
        this.yRange[2] / subs,
        this.minorColor,
        this.minorStrokeWidth,
      );
      this.minorLines = lines;
      this.children.unshift(...lines);
      for (const l of lines) l.parent = this;
    }
  }

  override syncReactiveProps(): void {
    this.rebuildMinorIfNeeded();
    super.syncReactiveProps();
  }
}
