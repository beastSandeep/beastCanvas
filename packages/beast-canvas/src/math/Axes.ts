import { createNumberSignal, NumberSignal, SignalProp } from "../animation/signal";
import { SolidColorInput } from "../core/Color";
import { Circle, CircleOptions } from "../shapes/2D/Circle";
import { Line, LineOptions } from "../shapes/2D/Line";
import { Path, PathOptions } from "../shapes/2D/Path";
import { Rect } from "../shapes/2D/Rect";
import { Txt } from "../shapes/2D/Txt";
import { Group, GroupOptions } from "../shapes/Group";
import { FunctionGraph, FunctionGraphOptions, ParametricFn, ScalarFn } from "./FunctionGraph";
import { formatTickValue } from "./NumberLine";

export interface AxesOptions extends Omit<GroupOptions, "children" | "layout"> {
  /** Horizontal domain `[min, max, step?]`. @default [-5, 5, 1] */
  xRange?: readonly [number, number] | readonly [number, number, number];
  /** Vertical domain `[min, max, step?]`. @default [-3, 3, 1] */
  yRange?: readonly [number, number] | readonly [number, number, number];
  /** Total pixel width of the X axis. @default 1280 */
  width?: number;
  /** Total pixel height of the Y axis. @default 720 */
  height?: number;
  /** Axis line & tick color. @default "#cbd5e1" */
  axisColor?: SolidColorInput;
  /** Axis stroke width in px. @default 2.5 */
  strokeWidth?: number;
  /** Show ticks on both axes. @default true */
  showTicks?: boolean;
  /** Show numeric labels on both axes. @default false */
  showNumbers?: boolean;
  /** Show arrowheads on positive ends. @default true */
  showArrows?: boolean;
  /** Font size for numeric labels & axis titles. @default 18 */
  fontSize?: number;
  /** Optional X-axis title label (e.g. `"x"`). */
  xLabel?: string;
  /** Optional Y-axis title label (e.g. `"y"`). */
  yLabel?: string;
}

export interface AreaOptions extends Omit<PathOptions, "d" | "data" | "points"> {
  /** Number of horizontal samples along the shaded interval. @default 80 */
  samples?: number;
}

export interface RiemannRectsOptions {
  /** Horizontal interval `[xStart, xEnd]` (defaults to graph's `xRange`). */
  xRange?: readonly [number, number];
  /** Width of each rectangle in math units. @default 0.5 */
  dx?: number;
  /** Where to sample `f(x)` inside each subinterval. @default "left" */
  inputSample?: "left" | "center" | "right";
  /** Fill color or callback by rect index. @default "#38bdf8" */
  fill?: SolidColorInput | ((index: number, count: number) => SolidColorInput);
  /** Fill opacity. @default 0.45 */
  opacity?: number;
  /** Optional border stroke color. @default "#e0f2fe" */
  stroke?: SolidColorInput;
  /** Optional border stroke width. @default 1 */
  strokeWidth?: number;
}

export interface TangentLineOptions extends Omit<LineOptions, "from" | "to"> {
  /** Half-length of the tangent segment in math units (total span = `length`). @default 2 */
  length?: number;
}

/**
 * Group of Riemann sum rectangles returned by `axes.riemannRects(...)`.
 *
 * Exposes callable **`dx`** and **`strokeWidth`** signals so you can smoothly
 * animate rectangle subdivision and borders in tandem:
 * ```ts
 * yield* rects.dx(Math.PI / 80, 1.3, Easing.easeInOutSine).also(rects.strokeWidth(0, 1.3));
 * ```
 * Plus a live **`sum()`** readout converging toward the exact integral.
 */
export class RiemannRectsGroup extends Group {
  /** Callable rectangle width signal in math units. */
  readonly dx: NumberSignal<this>;
  /** Callable border stroke width signal applied to current and rebuilt rectangles. */
  readonly strokeWidth: NumberSignal<this>;
  private readonly rebuildFn: (dx: number, group: RiemannRectsGroup) => number;
  private lastDx = Number.NaN;
  private lastStrokeWidth = Number.NaN;
  private _sum = 0;

  constructor(
    initialDx: number,
    rebuildFn: (dx: number, group: RiemannRectsGroup) => number,
    initialStrokeWidth = 1,
  ) {
    super({ name: "RiemannRects", layout: false });
    this.rebuildFn = rebuildFn;
    this.dx = createNumberSignal<this>(Math.max(1e-4, initialDx), this);
    this.strokeWidth = createNumberSignal<this>(Math.max(0, initialStrokeWidth), this);
    this.rebuildIfNeeded();
  }

  /** Returns the current numeric Riemann sum estimate `Σ f(xᵢ) · Δx`. */
  sum(): number {
    this.rebuildIfNeeded();
    return this._sum;
  }

  private rebuildIfNeeded(): void {
    const nextDx = Math.max(1e-4, this.dx());
    const nextSw = Math.max(0, this.strokeWidth());
    if (nextDx !== this.lastDx) {
      this.lastDx = nextDx;
      this.lastStrokeWidth = nextSw;
      this._sum = this.rebuildFn(nextDx, this);
      return;
    }
    if (nextSw !== this.lastStrokeWidth) {
      this.lastStrokeWidth = nextSw;
      for (const child of this.children) {
        if (child instanceof Rect) {
          child.strokeWidth(nextSw);
        }
      }
    }
  }

  override syncReactiveProps(): void {
    this.rebuildIfNeeded();
    super.syncReactiveProps();
  }
}

/**
 * 2D Cartesian **Axes** coordinate system with exact **`c2p(x, y)`** / **`p2c(px, py)`**
 * mapping and factory helpers for Manim-style plotting:
 * - `axes.plot(fn, opts)` → reactive `FunctionGraph`
 * - `axes.plotParametric(fn, opts)` → reactive parametric `FunctionGraph`
 * - `axes.dot(x, y, opts)` → reactive `Circle`
 * - `axes.area(fnOrGraph, range, opts)` → shaded integral `Path`
 * - `axes.riemannRects(fnOrGraph, opts)` → `Group` of Riemann rectangles
 * - `axes.tangentLine(fnOrGraph, x, opts)` → live numerical-derivative `Line`
 */
export class Axes extends Group {
  readonly xRange: [number, number, number];
  readonly yRange: [number, number, number];
  readonly axisWidth: number;
  readonly axisHeight: number;

  /**
   * Creates a new `Axes`.
   *
   * **Options**
   * - `xRange?`: `[min, max, step?]`. Default: `[-5, 5, 1]`
   * - `yRange?`: `[min, max, step?]`. Default: `[-3, 3, 1]`
   * - `width?`: Total pixel width. Default: `1280`
   * - `height?`: Total pixel height. Default: `720`
   * - `axisColor?`: Axis & tick color. Default: `"#cbd5e1"`
   * - `strokeWidth?`: Stroke width in px. Default: `2.5`
   * - `showTicks?`: Show ticks on both axes. Default: `true`
   * - `showNumbers?`: Show numeric labels. Default: `false`
   * - `showArrows?`: Show arrowheads on positive ends. Default: `true`
   * - `fontSize?`: Label font size. Default: `18`
   * - `xLabel?` / `yLabel?`: Optional axis labels.
   */
  constructor(options: AxesOptions = {}) {
    super({ ...options, name: options.name ?? "Axes", layout: false });
    this.xRange = [options.xRange?.[0] ?? -5, options.xRange?.[1] ?? 5, Math.max(1e-6, options.xRange?.[2] ?? 1)];
    this.yRange = [options.yRange?.[0] ?? -3, options.yRange?.[1] ?? 3, Math.max(1e-6, options.yRange?.[2] ?? 1)];
    this.axisWidth = options.width ?? 1280;
    this.axisHeight = options.height ?? 720;

    const axisColor = options.axisColor ?? "#cbd5e1";
    const sw = options.strokeWidth ?? 2.5;
    const showTicks = options.showTicks ?? true;
    const showNumbers = options.showNumbers ?? false;
    const showArrows = options.showArrows ?? true;
    const fontSize = options.fontSize ?? 18;

    const [xMin, xMax, xStep] = this.xRange;
    const [yMin, yMax, yStep] = this.yRange;
    const [ox, oy] = this.c2p(0, 0);
    const halfW = this.axisWidth * 0.5;
    const halfH = this.axisHeight * 0.5;
    const axisY = Math.max(-halfH, Math.min(halfH, oy));
    const axisX = Math.max(-halfW, Math.min(halfW, ox));

    // Main X & Y axis lines
    this.add(
      new Line({
        from: [-halfW, axisY],
        to: [halfW, axisY],
        stroke: axisColor,
        strokeWidth: sw,
        endArrow: showArrows,
      }),
      new Line({
        from: [axisX, -halfH],
        to: [axisX, halfH],
        stroke: axisColor,
        strokeWidth: sw,
        endArrow: showArrows,
      }),
    );

    if (showTicks || showNumbers) {
      const tick = 10;
      const xCount = Math.floor((xMax - xMin) / xStep + 1e-9);
      for (let i = 0; i <= xCount; i++) {
        const vx = xMin + i * xStep;
        if (Math.abs(vx) < 1e-9) continue;
        const [px] = this.c2p(vx, 0);
        if (showTicks) {
          this.add(
            new Line({
              from: [px, axisY - tick * 0.5],
              to: [px, axisY + tick * 0.5],
              stroke: axisColor,
              strokeWidth: Math.max(1, sw * 0.7),
            }),
          );
        }
        if (showNumbers) {
          this.add(
            new Txt({
              text: formatTickValue(vx),
              x: px,
              y: axisY - tick - fontSize * 0.75,
              fontSize,
              fontWeight: 500,
              fill: axisColor,
              opacity: 0.85,
              padding: 4,
            }),
          );
        }
      }

      const yCount = Math.floor((yMax - yMin) / yStep + 1e-9);
      for (let i = 0; i <= yCount; i++) {
        const vy = yMin + i * yStep;
        if (Math.abs(vy) < 1e-9) continue;
        const [, py] = this.c2p(0, vy);
        if (showTicks) {
          this.add(
            new Line({
              from: [axisX - tick * 0.5, py],
              to: [axisX + tick * 0.5, py],
              stroke: axisColor,
              strokeWidth: Math.max(1, sw * 0.7),
            }),
          );
        }
        if (showNumbers) {
          this.add(
            new Txt({
              text: formatTickValue(vy),
              x: axisX - tick - fontSize * 0.9,
              y: py,
              fontSize,
              fontWeight: 500,
              fill: axisColor,
              opacity: 0.85,
              padding: 4,
            }),
          );
        }
      }
    }

    if (options.xLabel) {
      this.add(
        new Txt({
          text: options.xLabel,
          x: halfW + fontSize * 1.1,
          y: axisY,
          fontSize: fontSize + 4,
          fontWeight: 700,
          fill: axisColor,
          padding: 4,
        }),
      );
    }
    if (options.yLabel) {
      this.add(
        new Txt({
          text: options.yLabel,
          x: axisX,
          y: halfH + fontSize * 1.1,
          fontSize: fontSize + 4,
          fontWeight: 700,
          fill: axisColor,
          padding: 4,
        }),
      );
    }
  }

  /** Converts math coordinates `(x, y)` to local pixel coordinates `[px, py]`. */
  c2p(x: number, y: number): [number, number] {
    const [xMin, xMax] = this.xRange;
    const [yMin, yMax] = this.yRange;
    const tx = xMax === xMin ? 0.5 : (x - xMin) / (xMax - xMin);
    const ty = yMax === yMin ? 0.5 : (y - yMin) / (yMax - yMin);
    return [(tx - 0.5) * this.axisWidth, (ty - 0.5) * this.axisHeight];
  }

  /** Converts local pixel coordinates `[px, py]` back to math coordinates `(x, y)`. */
  p2c(px: number, py: number): [number, number] {
    const [xMin, xMax] = this.xRange;
    const [yMin, yMax] = this.yRange;
    const tx = px / Math.max(1e-6, this.axisWidth) + 0.5;
    const ty = py / Math.max(1e-6, this.axisHeight) + 0.5;
    return [xMin + tx * (xMax - xMin), yMin + ty * (yMax - yMin)];
  }

  /** Plots a Cartesian function `y = fn(x)` and attaches it directly to this `Axes`. */
  plot(fn: ScalarFn, options: Omit<FunctionGraphOptions, "fn" | "mapPoint"> = {}): FunctionGraph {
    const [yMin, yMax] = this.yRange;
    const yPad = (yMax - yMin) * 0.25;
    const graph = new FunctionGraph({
      xRange: [this.xRange[0], this.xRange[1]],
      yClip: [yMin - yPad, yMax + yPad],
      maxJumpPx: this.axisHeight * 0.9,
      ...options,
      fn,
      mapPoint: (x, y) => this.c2p(x, y),
    });
    this.add(graph);
    return graph;
  }

  /** Plots a parametric function `t -> [x(t), y(t)]` and attaches it to this `Axes`. */
  plotParametric(
    parametric: ParametricFn,
    options: Omit<FunctionGraphOptions, "parametric" | "mapPoint"> = {},
  ): FunctionGraph {
    const graph = new FunctionGraph({
      ...options,
      parametric,
      mapPoint: (x, y) => this.c2p(x, y),
    });
    this.add(graph);
    return graph;
  }

  /** Adds a `Circle` dot positioned in math coordinates (supports reactive getters for `x`/`y`). */
  dot(
    x: SignalProp<number>,
    y: SignalProp<number>,
    options: Omit<CircleOptions, "x" | "y" | "position"> = {},
  ): Circle {
    const d = new Circle({
      radius: options.radius ?? 8,
      fill: options.fill ?? "#fbbf24",
      ...options,
      position: () => {
        const mx = typeof x === "function" ? x() : x;
        const my = typeof y === "function" ? y() : y;
        return this.c2p(mx, my);
      },
    });
    this.add(d);
    return d;
  }

  /** Creates and attaches a shaded area `Path` between `fnOrGraph(x)` and the X axis (`y = 0`). */
  area(
    fnOrGraph: ScalarFn | FunctionGraph,
    xRange: readonly [number, number] = [this.xRange[0], this.xRange[1]],
    options: AreaOptions = {},
  ): Path {
    const fn: ScalarFn =
      typeof fnOrGraph === "function" ? fnOrGraph : (x: number) => fnOrGraph.valueAt(x);
    const samples = Math.max(4, Math.round(options.samples ?? 80));
    const [x0, x1] = xRange;
    const step = (x1 - x0) / samples;
    const [sx, baseY] = this.c2p(x0, 0);
    const cmds = [`M ${sx.toFixed(2)} ${baseY.toFixed(2)}`];
    for (let i = 0; i <= samples; i++) {
      const x = x0 + step * i;
      const y = fn(x);
      if (!Number.isFinite(y)) continue;
      const [px, py] = this.c2p(x, y);
      cmds.push(`L ${px.toFixed(2)} ${py.toFixed(2)}`);
    }
    const [ex] = this.c2p(x1, 0);
    cmds.push(`L ${ex.toFixed(2)} ${baseY.toFixed(2)} Z`);

    const p = new Path({
      fill: options.fill ?? "#38bdf8",
      fillOpacity: options.fillOpacity ?? 0.3,
      stroke: options.stroke ?? "transparent",
      strokeWidth: options.strokeWidth ?? 0,
      autoCenter: false,
      ...options,
      d: cmds.join(" "),
    });
    this.add(p);
    return p;
  }

  /**
   * Creates and attaches reactive Riemann sum rectangles approximating the integral
   * of `fnOrGraph`. Animate `rects.dx(...)` to watch the estimate converge smoothly!
   */
  riemannRects(
    fnOrGraph: ScalarFn | FunctionGraph,
    options: RiemannRectsOptions = {},
  ): RiemannRectsGroup {
    const fn: ScalarFn =
      typeof fnOrGraph === "function" ? fnOrGraph : (x: number) => fnOrGraph.valueAt(x);
    const [x0, x1] = options.xRange ?? [this.xRange[0], this.xRange[1]];
    const initialDx = Math.max(1e-4, options.dx ?? 0.5);
    const mode = options.inputSample ?? "left";
    const fillOpt = options.fill ?? "#38bdf8";
    const opOpt = options.opacity ?? 0.45;
    const strokeOpt = options.stroke ?? "#e0f2fe";
    const swOpt = options.strokeWidth ?? 1;

    const rebuild = (dx: number, target: RiemannRectsGroup): number => {
      // Dispose previous rectangles cleanly before creating the new subdivision
      const old = target.children.slice();
      target.children.length = 0;
      for (const child of old) {
        child.parent = null;
        child.dispose();
      }

      const count = Math.max(1, Math.min(256, Math.round((x1 - x0) / dx)));
      const step = (x1 - x0) / count;
      let totalArea = 0;

      for (let i = 0; i < count; i++) {
        const left = x0 + i * step;
        const right = x0 + (i + 1) * step;
        const sx = mode === "center" ? (left + right) * 0.5 : mode === "right" ? right : left;
        const val = fn(sx);
        if (!Number.isFinite(val)) continue;
        totalArea += val * step;
        const [px0, py0] = this.c2p(left, 0);
        const [px1, py1] = this.c2p(right, val);
        const w = Math.max(0.75, Math.abs(px1 - px0));
        const h = Math.max(0.5, Math.abs(py1 - py0));
        const fill = typeof fillOpt === "function" ? fillOpt(i, count) : fillOpt;
        target.add(
          new Rect({
            x: (px0 + px1) * 0.5,
            y: (py0 + py1) * 0.5,
            width: w,
            height: h,
            fill,
            opacity: opOpt,
            stroke: strokeOpt,
            strokeWidth: Math.max(0, target.strokeWidth()),
          }),
        );
      }
      return totalArea;
    };

    const group = new RiemannRectsGroup(initialDx, rebuild, swOpt);
    this.add(group);
    return group;
  }

  /** Creates and attaches a reactive tangent `Line` to `fnOrGraph` at `x` (supports reactive `() => number`). */
  tangentLine(
    fnOrGraph: ScalarFn | FunctionGraph,
    x: SignalProp<number>,
    options: TangentLineOptions = {},
  ): Line {
    const fn: ScalarFn =
      typeof fnOrGraph === "function" ? fnOrGraph : (v: number) => fnOrGraph.valueAt(v);
    const halfLen = (options.length ?? 2) * 0.5;
    const h = 1e-4;
    const line = new Line({
      stroke: options.stroke ?? "#f472b6",
      strokeWidth: options.strokeWidth ?? 3,
      ...options,
      from: () => {
        const mx = typeof x === "function" ? x() : x;
        const my = fn(mx);
        const slope = (fn(mx + h) - fn(mx - h)) / (2 * h);
        return this.c2p(mx - halfLen, my - slope * halfLen);
      },
      to: () => {
        const mx = typeof x === "function" ? x() : x;
        const my = fn(mx);
        const slope = (fn(mx + h) - fn(mx - h)) / (2 * h);
        return this.c2p(mx + halfLen, my + slope * halfLen);
      },
    });
    this.add(line);
    return line;
  }
}
