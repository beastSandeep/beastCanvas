import { createNumberSignal, NumberSignal } from "../animation/signal";
import { Path, PathOptions } from "../shapes/2D/Path";

export type ScalarFn = (x: number) => number;
export type ParametricFn = (t: number) => readonly [number, number];
export type PolarFn = (thetaRad: number) => number;
export type CoordToPixelFn = (x: number, y: number) => [number, number];

export interface FunctionGraphOptions extends Omit<PathOptions, "d" | "data" | "points" | "polar"> {
  /** Cartesian function `y = fn(x)`. */
  fn?: ScalarFn;
  /** Parametric function `t -> [x(t), y(t)]`. */
  parametric?: ParametricFn;
  /** Polar function `thetaRad -> r(thetaRad)`. */
  polar?: PolarFn;
  /** Domain `[min, max]` for Cartesian `fn`. @default [-5, 5] */
  xRange?: readonly [number, number];
  /** Optional Y clip clamp `[min, max]` used to break path across asymptotes (e.g. `tan(x)`, `1/x`). */
  yClip?: readonly [number, number];
  /** Parameter domain `[min, max]` for `parametric` or `polar`. @default [0, Math.PI * 2] */
  tRange?: readonly [number, number];
  /** Number of line samples along the domain (callable `NumberSignal`). @default 180 */
  samples?: number;
  /** Maps math coordinates `(x, y)` into local pixel coordinates `[px, py]`. */
  mapPoint?: CoordToPixelFn;
  /** Break path when consecutive Y jump exceeds this pixel distance (`0` disables). @default 0 */
  maxJumpPx?: number;
}

/**
 * Reactive mathematical curve built on `Path`:
 * - Supports **Cartesian** (`y = f(x)`), **Parametric** (`[x(t), y(t)]`), and **Polar** (`r = f(thetaRad)`).
 * - Automatically splits segments across `NaN`, `Infinity`, and sharp asymptotes (`tan(x)`, `1/x`).
 * - Inherits `stroke`, `strokeWidth`, `start`, `end`, `opacity`, and draw-on trimming from `Path`.
 */
export class FunctionGraph extends Path {
  /** Cartesian function `y = fn(x)` (if configured). */
  fn: ScalarFn | null;
  /** Parametric function `t -> [x, y]` (if configured). */
  parametric: ParametricFn | null;
  /** Polar function `thetaRad -> r` (if configured). */
  polarFn: PolarFn | null;
  xRange: [number, number];
  yClip: [number, number] | null;
  tRange: [number, number];
  /** Callable sample count signal. */
  readonly samples: NumberSignal<this>;
  mapPoint: CoordToPixelFn;
  maxJumpPx: number;
  private lastPathKey = "";

  /**
   * Creates a new `FunctionGraph`.
   *
   * **Options**
   * - `fn?`: Cartesian function `y = fn(x)`.
   * - `parametric?`: Parametric function `t => [x(t), y(t)]`.
   * - `polar?`: Polar function `thetaRad => r(thetaRad)`.
   * - `xRange?`: Domain `[min, max]` for Cartesian `fn`. Default: `[-5, 5]`
   * - `yClip?`: Optional Y clip `[min, max]` for splitting asymptotes.
   * - `tRange?`: Parameter domain `[min, max]` for `parametric`/`polar`. Default: `[0, 2π]`
   * - `samples?`: Sample resolution (callable `NumberSignal`). Default: `180`
   * - `mapPoint?`: Coordinate-to-pixel mapping function.
   * - `maxJumpPx?`: Break path when jump exceeds this pixel distance. Default: `0`
   */
  constructor(options: FunctionGraphOptions = {}) {
    const {
      fn,
      parametric,
      polar,
      xRange,
      yClip,
      tRange,
      samples,
      mapPoint,
      maxJumpPx,
      ...pathOptions
    } = options;
    super({
      fill: "transparent",
      fillOpacity: 0,
      stroke: pathOptions.stroke ?? "#38bdf8",
      strokeWidth: pathOptions.strokeWidth ?? 4,
      autoCenter: false,
      ...pathOptions,
    });
    this.fn = fn ?? null;
    this.parametric = parametric ?? null;
    this.polarFn = polar ?? null;
    this.xRange = [xRange?.[0] ?? -5, xRange?.[1] ?? 5];
    this.yClip = yClip ? [yClip[0], yClip[1]] : null;
    this.tRange = [tRange?.[0] ?? 0, tRange?.[1] ?? Math.PI * 2];
    this.samples = createNumberSignal<this>(Math.max(4, Math.round(samples ?? 180)), this);
    this.mapPoint = mapPoint ?? ((x, y) => [x, y]);
    this.maxJumpPx = maxJumpPx ?? 0;
    this.rebuild();
  }

  /** Rebuilds SVG path commands from the current function & domain (automatically skips NaN/Infinity/asymptotes). */
  rebuild(): void {
    const count = Math.max(4, Math.round(this.samples()));
    const cmds: string[] = [];
    let penDown = false;
    let prevPx = 0;
    let prevPy = 0;

    const pushPoint = (mx: number, my: number): void => {
      if (!Number.isFinite(mx) || !Number.isFinite(my)) {
        penDown = false;
        return;
      }
      if (this.yClip && (my < this.yClip[0] || my > this.yClip[1])) {
        penDown = false;
        return;
      }
      const [px, py] = this.mapPoint(mx, my);
      if (!Number.isFinite(px) || !Number.isFinite(py)) {
        penDown = false;
        return;
      }
      if (penDown && this.maxJumpPx > 0 && Math.hypot(px - prevPx, py - prevPy) > this.maxJumpPx) {
        penDown = false;
      }
      const rx = px.toFixed(2);
      const ry = py.toFixed(2);
      if (!penDown) {
        cmds.push(`M ${rx} ${ry}`);
        penDown = true;
      } else {
        cmds.push(`L ${rx} ${ry}`);
      }
      prevPx = px;
      prevPy = py;
    };

    if (this.fn) {
      const [x0, x1] = this.xRange;
      const step = (x1 - x0) / count;
      for (let i = 0; i <= count; i++) {
        const x = x0 + step * i;
        pushPoint(x, this.fn(x));
      }
    } else if (this.parametric) {
      const [t0, t1] = this.tRange;
      const step = (t1 - t0) / count;
      for (let i = 0; i <= count; i++) {
        const [x, y] = this.parametric(t0 + step * i);
        pushPoint(x, y);
      }
    } else if (this.polarFn) {
      const [t0, t1] = this.tRange;
      const step = (t1 - t0) / count;
      for (let i = 0; i <= count; i++) {
        const theta = t0 + step * i;
        const r = this.polarFn(theta);
        pushPoint(r * Math.cos(theta), r * Math.sin(theta));
      }
    }

    const nextD = cmds.join(" ");
    if (nextD !== this.lastPathKey) {
      this.lastPathKey = nextD;
      this.d = nextD;
    }
  }

  /** Evaluates the curve's numerical derivative `f'(x)` via central difference (Cartesian mode only). */
  derivativeAt(x: number, h = 1e-4): number {
    if (!this.fn) return 0;
    return (this.fn(x + h) - this.fn(x - h)) / (2 * h);
  }

  /** Evaluates `y = f(x)` (Cartesian mode) or returns `0`. */
  valueAt(x: number): number {
    return this.fn ? this.fn(x) : 0;
  }

  override syncReactiveProps(): void {
    // Rebuild dynamically so any signal read inside `fn`, `parametric`, or `polar` animates live.
    this.rebuild();
    super.syncReactiveProps();
  }
}
