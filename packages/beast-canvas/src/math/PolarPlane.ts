import { SolidColorInput } from "../core/Color";
import { Circle } from "../shapes/2D/Circle";
import { Line } from "../shapes/2D/Line";
import { Txt } from "../shapes/2D/Txt";
import { Group, GroupOptions } from "../shapes/Group";
import { FunctionGraph, FunctionGraphOptions, PolarFn } from "./FunctionGraph";
import { formatTickValue } from "./NumberLine";

export interface PolarPlaneOptions extends Omit<GroupOptions, "children" | "layout"> {
  /** Outer radius in world pixels. @default 340 */
  radius?: number;
  /** Maximum polar radius in math units. @default 4 */
  maxR?: number;
  /** Spacing between concentric grid circles in math units. @default 1 */
  rStep?: number;
  /** Angular spacing between radial spokes in degrees. @default 30 */
  angleStep?: number;
  /** Grid ring & spoke color. @default "#ffffff" */
  gridColor?: SolidColorInput;
  /** Show degree & radius labels. @default true */
  showLabels?: boolean;
  /** Label font size. @default 16 */
  fontSize?: number;
}

/**
 * 2D **PolarPlane** with concentric rings, radial angle spokes (degrees),
 * **`p2c(r, angleDeg)`** / **`c2p(x, y)`** helpers, and **`plotPolar(thetaRad => r)`**.
 */
export class PolarPlane extends Group {
  readonly planeRadius: number;
  readonly maxR: number;

  /**
   * Creates a new `PolarPlane`.
   *
   * **Options**
   * - `radius?`: Outer radius in world pixels. Default: `340`
   * - `maxR?`: Maximum polar radius in math units. Default: `4`
   * - `rStep?`: Ring step in math units. Default: `1`
   * - `angleStep?`: Spoke step in degrees. Default: `30`
   * - `gridColor?`: Ring & spoke color. Default: `"#ffffff"`
   * - `showLabels?`: Show degree & radius labels. Default: `true`
   * - `fontSize?`: Label font size. Default: `16`
   */
  constructor(options: PolarPlaneOptions = {}) {
    super({ ...options, name: options.name ?? "PolarPlane", layout: false });
    this.planeRadius = options.radius ?? 340;
    this.maxR = Math.max(1e-6, options.maxR ?? 4);
    const rStep = Math.max(1e-6, options.rStep ?? 1);
    const angleStep = Math.max(5, options.angleStep ?? 30);
    const gridColor = options.gridColor ?? "#ffffff";
    const showLabels = options.showLabels ?? true;
    const fontSize = options.fontSize ?? 16;

    const ringCount = Math.floor(this.maxR / rStep + 1e-9);
    for (let i = 1; i <= ringCount; i++) {
      const rVal = i * rStep;
      const rPx = (rVal / this.maxR) * this.planeRadius;
      this.add(
        new Circle({
          radius: rPx,
          fill: "transparent",
          stroke: gridColor,
          strokeWidth: i === ringCount ? 2.4 : 1.6,
          renderOrder: 0,
        }),
      );
      if (showLabels) {
        this.add(
          new Txt({
            text: formatTickValue(rVal),
            x: rPx + 6,
            y: -14,
            fontSize: Math.max(12, fontSize - 2),
            fontWeight: 500,
            fill: "#cbd5e1",
            padding: 2,
          }),
        );
      }
    }

    for (let deg = 0; deg < 360; deg += angleStep) {
      const rad = (deg * Math.PI) / 180;
      const ex = Math.cos(rad) * this.planeRadius;
      const ey = Math.sin(rad) * this.planeRadius;
      this.add(
        new Line({
          from: [0, 0],
          to: [ex, ey],
          stroke: gridColor,
          strokeWidth: deg % 90 === 0 ? 2.2 : 1.25,
          renderOrder: 0,
        }),
      );
      if (showLabels) {
        const lx = Math.cos(rad) * (this.planeRadius + fontSize * 1.45);
        const ly = Math.sin(rad) * (this.planeRadius + fontSize * 1.45);
        this.add(
          new Txt({
            text: `${deg}°`,
            x: lx,
            y: ly,
            fontSize,
            fontWeight: 500,
            fill: "#cbd5e1",
            opacity: 0.85,
            padding: 2,
          }),
        );
      }
    }
  }

  /** Converts polar coordinates `(r, angleDeg)` in degrees to local pixels `[px, py]`. */
  p2c(r: number, angleDeg: number): [number, number] {
    const rad = (angleDeg * Math.PI) / 180;
    const scale = this.planeRadius / this.maxR;
    return [r * Math.cos(rad) * scale, r * Math.sin(rad) * scale];
  }

  /** Converts local pixels `[px, py]` back to polar `{ r, angleDeg }`. */
  c2p(px: number, py: number): { r: number; angleDeg: number } {
    const scale = this.maxR / this.planeRadius;
    return {
      r: Math.hypot(px, py) * scale,
      angleDeg: (Math.atan2(py, px) * 180) / Math.PI,
    };
  }

  /**
   * Plots a polar curve `r = fn(thetaRad)` (radians so `Math.cos(4 * theta)` works directly)
   * and attaches it to this `PolarPlane`.
   */
  plotPolar(
    polar: PolarFn,
    options: Omit<FunctionGraphOptions, "polar" | "mapPoint"> = {},
  ): FunctionGraph {
    const scale = this.planeRadius / this.maxR;
    const graph = new FunctionGraph({
      tRange: [0, Math.PI * 2],
      samples: 240,
      stroke: "#fbbf24",
      strokeWidth: 3.5,
      ...options,
      polar,
      mapPoint: (x, y) => [x * scale, y * scale],
    });
    this.add(graph);
    return graph;
  }
}
