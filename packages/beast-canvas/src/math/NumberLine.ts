import { SolidColorInput } from "../core/Color";
import { Line } from "../shapes/2D/Line";
import { Txt } from "../shapes/2D/Txt";
import { Group, GroupOptions } from "../shapes/Group";

export interface NumberLineOptions extends Omit<GroupOptions, "children" | "layout"> {
  /** Domain `[min, max, step?]`. @default [-5, 5, 1] */
  range?: readonly [number, number] | readonly [number, number, number];
  /** Total pixel length of the axis. @default 900 */
  length?: number;
  /** Orientation (`"horizontal"` or `"vertical"`). @default "horizontal" */
  orientation?: "horizontal" | "vertical";
  /** Axis line & tick color. @default "#94a3b8" */
  color?: SolidColorInput;
  /** Axis stroke width in px. @default 2.5 */
  strokeWidth?: number;
  /** Tick mark length in px. @default 12 */
  tickLength?: number;
  /** Show tick marks along the line. @default true */
  showTicks?: boolean;
  /** Show numeric tick labels. @default true */
  showNumbers?: boolean;
  /** Show arrowhead on the positive end. @default true */
  showArrow?: boolean;
  /** Font size for numeric labels. @default 18 */
  fontSize?: number;
  /** Label color. @default "#cbd5e1" */
  labelColor?: SolidColorInput;
}

/** Format a tick value cleanly without floating-point noise (`0.30000000004` -> `"0.3"`). */
export function formatTickValue(v: number): string {
  const rounded = Math.abs(v) < 1e-10 ? 0 : Number(v.toFixed(6));
  return String(rounded);
}

/**
 * 1D mathematical **NumberLine** with ticks, numeric labels, optional arrowhead,
 * and exact coordinate mapping helpers **`n2p(value)`** / **`p2n(px)`**.
 */
export class NumberLine extends Group {
  readonly range: [number, number, number];
  readonly length: number;
  readonly orientation: "horizontal" | "vertical";

  /**
   * Creates a new `NumberLine`.
   *
   * **Options**
   * - `range?`: `[min, max, step?]`. Default: `[-5, 5, 1]`
   * - `length?`: Total axis length in px. Default: `900`
   * - `orientation?`: `"horizontal"` | `"vertical"`. Default: `"horizontal"`
   * - `color?`: Axis & tick color. Default: `"#94a3b8"`
   * - `strokeWidth?`: Stroke width in px. Default: `2.5`
   * - `tickLength?`: Tick length in px. Default: `12`
   * - `showTicks?`: Show tick marks. Default: `true`
   * - `showNumbers?`: Show numeric labels. Default: `true`
   * - `showArrow?`: Show arrowhead on the positive end. Default: `true`
   * - `fontSize?`: Label font size. Default: `18`
   * - `labelColor?`: Label color. Default: `"#cbd5e1"`
   */
  constructor(options: NumberLineOptions = {}) {
    super({ ...options, name: options.name ?? "NumberLine", layout: false });
    const min = options.range?.[0] ?? -5;
    const max = options.range?.[1] ?? 5;
    const step = Math.max(1e-6, options.range?.[2] ?? 1);
    this.range = [min, max, step];
    this.length = options.length ?? 900;
    this.orientation = options.orientation ?? "horizontal";

    const axisColor = options.color ?? "#94a3b8";
    const sw = options.strokeWidth ?? 2.5;
    const tickLen = options.tickLength ?? 12;
    const showTicks = options.showTicks ?? true;
    const showNumbers = options.showNumbers ?? true;
    const showArrow = options.showArrow ?? true;
    const fontSize = options.fontSize ?? 18;
    const labelColor = options.labelColor ?? "#cbd5e1";

    const half = this.length * 0.5;
    const isH = this.orientation === "horizontal";

    this.add(
      new Line({
        from: isH ? [-half, 0] : [0, -half],
        to: isH ? [half, 0] : [0, half],
        stroke: axisColor,
        strokeWidth: sw,
        endArrow: showArrow,
      }),
    );

    if (showTicks || showNumbers) {
      const count = Math.floor((max - min) / step + 1e-9);
      for (let i = 0; i <= count; i++) {
        const val = min + i * step;
        const [px, py] = this.n2p(val);
        if (showTicks) {
          this.add(
            new Line({
              from: isH ? [px, -tickLen * 0.5] : [-tickLen * 0.5, py],
              to: isH ? [px, tickLen * 0.5] : [tickLen * 0.5, py],
              stroke: axisColor,
              strokeWidth: Math.max(1, sw * 0.75),
            }),
          );
        }
        if (showNumbers) {
          this.add(
            new Txt({
              text: formatTickValue(val),
              x: isH ? px : px - tickLen - fontSize * 0.8,
              y: isH ? py - tickLen - fontSize * 0.75 : py,
              fontSize,
              fontWeight: 500,
              fill: labelColor,
              padding: 4,
            }),
          );
        }
      }
    }
  }

  /** Converts a numeric value along the line to local pixel coordinates `[px, py]`. */
  n2p(value: number): [number, number] {
    const [min, max] = this.range;
    const t = max === min ? 0.5 : (value - min) / (max - min);
    const coord = (t - 0.5) * this.length;
    return this.orientation === "horizontal" ? [coord, 0] : [0, coord];
  }

  /** Converts a local pixel coordinate along the axis back to a numeric value. */
  p2n(px: number): number {
    const [min, max] = this.range;
    const t = px / Math.max(1e-6, this.length) + 0.5;
    return min + t * (max - min);
  }
}
