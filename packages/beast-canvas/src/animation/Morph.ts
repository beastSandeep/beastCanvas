import { Color, FillInput, SolidColorInput, Vec2 } from "../core/Color";
import { Circle } from "../shapes/2D/Circle";
import { Polygon, PolygonOptions } from "../shapes/2D/Polygon";
import { Rect } from "../shapes/2D/Rect";
import { Triangle } from "../shapes/2D/Triangle";
import { Shape } from "../shapes/Shape";
import { clamp01, Easing, EasingFn, lerp } from "./easing";
import { createNumberSignal, NumberSignal } from "./signal";
import { ThreadGenerator } from "./Thread";

export type MorphTarget = Shape | Vec2[];

export interface MorphOptions extends Omit<PolygonOptions, "points"> {
  /** Source shape or contour polygon vertices. */
  from: MorphTarget;
  /** Target shape or contour polygon vertices. */
  to: MorphTarget;
  /** Uniform vertex count after closed arc-length resampling. @default 64 */
  samples?: number;
  /** Transform extracted shape contours into world coordinates. @default true */
  worldSpace?: boolean;
  /** Align target contour vertex winding/start index to prevent twisting. @default true */
  align?: boolean;
  /** Optional starting morph progress in `[0, 1]`. @default 0 */
  initialProgress?: number;
  /** Re-sample the `from` shape's live world contour every frame so morphing follows moving/rotating sources. @default false */
  trackFrom?: boolean;
}

export interface MorphPlayOptions {
  /** Starting progress value. Defaults to current `progress()`. */
  from?: number;
  /** Target progress value. @default 1 */
  to?: number;
  /** Easing function applied over `0..1`. @default Easing.easeInOutCubic */
  ease?: EasingFn;
  /** Optional per-frame callback with eased progress `t`. */
  onUpdate?: (t: number) => void;
}

export interface MorphToOptions {
  /** Uniform vertex count after closed arc-length resampling. @default 64 */
  samples?: number;
  /** Easing function applied over `0..1`. @default Easing.easeInOutCubic */
  ease?: EasingFn;
  /** Explicit parent container/scene view to host the temporary morph polygon. */
  parent?: {
    add: (...nodes: Shape[]) => unknown;
    remove?: (...nodes: Shape[]) => unknown;
  };
  /** Override fill during the morph. Defaults to `from`'s fill. */
  fill?: FillInput;
  /** Override stroke during the morph. Defaults to `from`'s stroke. */
  stroke?: SolidColorInput;
  /** Override strokeWidth during the morph. Defaults to `from`'s strokeWidth. */
  strokeWidth?: number;
  /** Override blendMode during the morph. Defaults to `from`'s blendMode. */
  blendMode?: PolygonOptions["blendMode"];
  /** Hide `from` while morphing and keep it hidden after completion. @default true */
  hideFrom?: boolean;
  /** Hide `to` while morphing and reveal it at completion. @default true */
  revealTo?: boolean;
  /** Remove the temporary morph polygon after completion. @default true */
  removeOnComplete?: boolean;
  /** Re-sample the `from` shape's live world contour every frame so morphing follows moving/rotating sources. @default false */
  trackFrom?: boolean;
  /** Optional callback fired each frame with eased progress `t`. */
  onUpdate?: (t: number) => void;
}

function isPointArray(target: MorphTarget): target is Vec2[] {
  return Array.isArray(target);
}

function clonePoints(pts: Vec2[]): Vec2[] {
  return pts.map(([x, y]) => [x, y]);
}

function ensureCCW(pts: Vec2[]): Vec2[] {
  if (pts.length < 3) return pts;
  let signedArea = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    signedArea += x1 * y2 - x2 * y1;
  }
  return signedArea < 0 ? [...pts].reverse() : pts;
}

/**
 * Generates a smooth rounded-rectangle contour centered at `(0, 0)` with `+Y` up.
 */
function buildRoundedRectPoints(w: number, h: number, r: number, cornerSteps = 4): Vec2[] {
  const hw = Math.max(0.5, w * 0.5);
  const hh = Math.max(0.5, h * 0.5);
  const cr = Math.max(0, Math.min(r, hw, hh));
  if (cr <= 0.5) {
    return [
      [-hw, -hh],
      [hw, -hh],
      [hw, hh],
      [-hw, hh],
    ];
  }
  const corners: Array<{ cx: number; cy: number; start: number }> = [
    { cx: hw - cr, cy: hh - cr, start: 0 },
    { cx: -hw + cr, cy: hh - cr, start: Math.PI * 0.5 },
    { cx: -hw + cr, cy: -hh + cr, start: Math.PI },
    { cx: hw - cr, cy: -hh + cr, start: Math.PI * 1.5 },
  ];
  const pts: Vec2[] = [];
  for (const c of corners) {
    for (let i = 0; i <= cornerSteps; i++) {
      const a = c.start + (i / cornerSteps) * (Math.PI * 0.5);
      pts.push([c.cx + Math.cos(a) * cr, c.cy + Math.sin(a) * cr]);
    }
  }
  return pts;
}

function tryGetSolidColor(input: unknown): Color | null {
  if (!input) return null;
  if (typeof input === "string") {
    try {
      return Color.solid(input);
    } catch {
      return null;
    }
  }
  if (input instanceof Color) {
    return input;
  }
  return null;
}

/**
 * `Morph` smoothly interpolates one closed 2D shape or polygon contour into another
 * using closed arc-length resampling and optimal circular vertex alignment so shapes
 * never twist or pop during transformation.
 *
 * ```ts
 * // Managed Morph instance:
 * const m = new Morph({ from: tri, to: waveRibbon, samples: 64, fill: "#c41537" });
 * view.add(m.shape);
 * yield* m.play(0.45, { ease: Easing.easeInOutCubic });
 *
 * // Zero-boilerplate static helper:
 * yield* Morph.to(rect, circle, 0.6, { parent: view, ease: Easing.easeInOutCubic });
 * ```
 */
export class Morph {
  /** Live GPU-rendered `Polygon` displaying the interpolated shape. */
  public readonly shape: Polygon;
  /** Reactive progress signal in `[0, 1]`. */
  public readonly progress: NumberSignal;
  /** Uniform number of vertices in both resampled contours. */
  public readonly samples: number;

  private fromPts: Vec2[] = [];
  private toPts: Vec2[] = [];
  private fromSource: MorphTarget;
  private worldSpace: boolean;
  private trackFrom: boolean;
  private align: boolean;
  private fromColor: Color | null = null;
  private toColor: Color | null = null;
  private fromStrokeColor: Color | null = null;
  private toStrokeColor: Color | null = null;
  private fromOpacity = 1;
  private toOpacity = 1;
  private interpolateOpacity = false;
  private lastProgress = -1;

  constructor(options: MorphOptions) {
    this.samples = Math.max(8, Math.round(options.samples ?? 64));
    this.align = options.align ?? true;
    this.worldSpace = options.worldSpace ?? true;
    this.trackFrom = options.trackFrom ?? false;
    this.fromSource = options.from;
    const worldSpace = this.worldSpace;

    const rawFrom = Morph.extractContour(options.from, this.samples, worldSpace);
    const rawTo = Morph.extractContour(options.to, this.samples, worldSpace);

    this.fromPts = Morph.resampleContour(ensureCCW(rawFrom), this.samples);
    const resampledTo = Morph.resampleContour(ensureCCW(rawTo), this.samples);
    this.toPts = this.align ? Morph.alignContours(this.fromPts, resampledTo) : resampledTo;

    if (!isPointArray(options.from) && !isPointArray(options.to)) {
      if (options.fill === undefined) {
        this.fromColor = tryGetSolidColor(options.from.fill());
        this.toColor = tryGetSolidColor(options.to.fill());
      }
      if (options.stroke === undefined) {
        this.fromStrokeColor = tryGetSolidColor(options.from.stroke());
        this.toStrokeColor = tryGetSolidColor(options.to.stroke());
      }
      if (options.opacity === undefined) {
        this.fromOpacity = options.from.opacity();
        this.toOpacity = options.to.opacity();
        this.interpolateOpacity = Math.abs(this.fromOpacity - this.toOpacity) > 1e-3;
      }
    }

    const rawFromFill = !isPointArray(options.from) ? options.from.fill() : undefined;
    const baseFill: FillInput =
      (options.fill as FillInput | undefined) ??
      (typeof rawFromFill === "string" || rawFromFill instanceof Color || Array.isArray(rawFromFill)
        ? (rawFromFill as FillInput)
        : "#ffffff");
    const rawFromStroke = !isPointArray(options.from) ? options.from.stroke() : undefined;
    const baseStroke: SolidColorInput | undefined =
      (options.stroke as SolidColorInput | undefined) ??
      (typeof rawFromStroke === "string" ||
      rawFromStroke instanceof Color ||
      Array.isArray(rawFromStroke)
        ? (rawFromStroke as SolidColorInput)
        : undefined);
    const baseLineWidth =
      options.strokeWidth ?? (!isPointArray(options.from) ? options.from.strokeWidth : 0);
    const baseBlendMode =
      options.blendMode ?? (!isPointArray(options.from) ? options.from.blendMode : "normal");

    this.shape = new Polygon({
      name: options.name ?? "morph",
      points: clonePoints(this.fromPts),
      fill: baseFill,
      stroke: baseStroke,
      strokeWidth: baseLineWidth,
      blendMode: baseBlendMode,
      radius: options.radius ?? 0,
      opacity: options.opacity ?? this.fromOpacity,
      renderOrder: options.renderOrder,
      visible: options.visible,
    });

    const start = clamp01(options.initialProgress ?? 0);
    this.progress = createNumberSignal(start);
    this.setProgress(start);
  }

  /** Updates the displayed polygon immediately to normalized progress `t` in `[0, 1]`. */
  public setProgress(t: number): void {
    const k = clamp01(t);
    this.progress(k);
    if (!this.trackFrom && Math.abs(k - this.lastProgress) < 1e-6) return;
    this.lastProgress = k;

    if (this.trackFrom) {
      const liveRaw = Morph.extractContour(this.fromSource, this.samples, this.worldSpace);
      this.fromPts = Morph.resampleContour(ensureCCW(liveRaw), this.samples);
    }

    const pts: Vec2[] = new Array(this.samples);
    for (let i = 0; i < this.samples; i++) {
      const a = this.fromPts[i];
      const b = this.toPts[i];
      pts[i] = [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
    }
    this.shape.setPoints(pts);

    if (this.fromColor && this.toColor) {
      this.shape.fill(Color.lerp(this.fromColor, this.toColor, k));
    }
    if (this.fromStrokeColor && this.toStrokeColor) {
      this.shape.stroke(Color.lerp(this.fromStrokeColor, this.toStrokeColor, k));
    }
    if (this.interpolateOpacity) {
      this.shape.opacity(lerp(this.fromOpacity, this.toOpacity, k));
    }
  }

  /** Replaces the source and target contours on this live `Morph` instance. */
  public setTargets(from: MorphTarget, to: MorphTarget, worldSpace = true): void {
    this.fromSource = from;
    this.worldSpace = worldSpace;
    const rawFrom = Morph.extractContour(from, this.samples, worldSpace);
    const rawTo = Morph.extractContour(to, this.samples, worldSpace);
    this.fromPts = Morph.resampleContour(ensureCCW(rawFrom), this.samples);
    const resampledTo = Morph.resampleContour(ensureCCW(rawTo), this.samples);
    this.toPts = this.align ? Morph.alignContours(this.fromPts, resampledTo) : resampledTo;
    this.lastProgress = -1;
    this.setProgress(this.progress());
  }

  /** Smoothly animates the morph progress over `duration` seconds. */
  public *play(duration = 0.5, options: MorphPlayOptions = {}): ThreadGenerator {
    const start = clamp01(options.from ?? this.progress());
    const end = clamp01(options.to ?? 1);
    const ease = options.ease ?? Easing.easeInOutCubic;
    const dur = Math.max(1e-6, duration);

    let elapsed = 0;
    while (elapsed < dur) {
      const raw = ease(clamp01(elapsed / dur));
      const t = lerp(start, end, raw);
      this.setProgress(t);
      options.onUpdate?.(t);
      elapsed += yield;
    }
    this.setProgress(end);
    options.onUpdate?.(end);
  }

  /**
   * Extracts a closed contour polygon from any supported `Shape` or raw vertex array.
   * When `worldSpace` is `true`, vertices are transformed via `shape.localToWorld()`.
   */
  public static extractContour(
    target: MorphTarget,
    samples = 64,
    worldSpace = true,
  ): Vec2[] {
    if (isPointArray(target)) {
      return clonePoints(target);
    }

    let localPts: Vec2[];
    if (target instanceof Polygon) {
      localPts = clonePoints(target.points);
    } else if (target instanceof Rect) {
      localPts = buildRoundedRectPoints(target.width(), target.height(), target.radius());
    } else if (target instanceof Circle) {
      const r = Math.max(0.5, target.radius());
      const segs = Math.max(12, samples);
      localPts = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        localPts.push([Math.cos(a) * r, Math.sin(a) * r]);
      }
    } else if (target instanceof Triangle) {
      const hw = Math.max(0.5, target.width() * 0.5);
      const hh = Math.max(0.5, target.height() * 0.5);
      localPts = [
        [0, hh],
        [-hw, -hh],
        [hw, -hh],
      ];
    } else {
      // Fallback: world-space bounding box rectangle
      const bbox = target.getBBox();
      return [
        [bbox.x, bbox.y],
        [bbox.x + bbox.width, bbox.y],
        [bbox.x + bbox.width, bbox.y + bbox.height],
        [bbox.x, bbox.y + bbox.height],
      ];
    }

    if (!worldSpace) return localPts;
    return localPts.map(([lx, ly]) => {
      const [wx, wy] = target.localToWorld([lx, ly, 0]);
      return [wx, wy] as Vec2;
    });
  }

  /**
   * Resamples a closed contour to exactly `count` vertices evenly spaced by arc length.
   */
  public static resampleContour(points: Vec2[], count: number): Vec2[] {
    if (points.length === 0) return [];
    if (points.length === 1) return Array.from({ length: count }, () => [points[0][0], points[0][1]]);

    const n = points.length;
    const cumLen: number[] = [0];
    let total = 0;
    for (let i = 0; i < n; i++) {
      const a = points[i];
      const b = points[(i + 1) % n];
      total += Math.hypot(b[0] - a[0], b[1] - a[1]);
      cumLen.push(total);
    }

    if (total <= 1e-6) {
      return Array.from({ length: count }, () => [points[0][0], points[0][1]]);
    }

    const out: Vec2[] = [];
    let seg = 0;
    for (let i = 0; i < count; i++) {
      const targetDist = (i / count) * total;
      while (seg < n - 1 && cumLen[seg + 1] < targetDist) seg++;
      const segStart = cumLen[seg];
      const segLen = Math.max(1e-6, cumLen[seg + 1] - segStart);
      const localT = clamp01((targetDist - segStart) / segLen);
      const a = points[seg];
      const b = points[(seg + 1) % n];
      out.push([lerp(a[0], b[0], localT), lerp(a[1], b[1], localT)]);
    }
    return out;
  }

  /**
   * Rotates `to`'s starting vertex index to minimize total squared vertex distance to `from`
   * so shapes morph cleanly without twisting inside-out.
   */
  public static alignContours(from: Vec2[], to: Vec2[]): Vec2[] {
    const n = Math.min(from.length, to.length);
    if (n <= 1) return clonePoints(to);

    let bestShift = 0;
    let bestCost = Number.POSITIVE_INFINITY;
    for (let shift = 0; shift < n; shift++) {
      let cost = 0;
      for (let i = 0; i < n; i++) {
        const a = from[i];
        const b = to[(i + shift) % n];
        const dx = a[0] - b[0];
        const dy = a[1] - b[1];
        cost += dx * dx + dy * dy;
        if (cost >= bestCost) break;
      }
      if (cost < bestCost) {
        bestCost = cost;
        bestShift = shift;
      }
    }

    if (bestShift === 0) return clonePoints(to);
    const aligned: Vec2[] = new Array(n);
    for (let i = 0; i < n; i++) {
      const b = to[(i + bestShift) % n];
      aligned[i] = [b[0], b[1]];
    }
    return aligned;
  }

  /**
   * Zero-boilerplate helper that morphs one `Shape` directly into another in world space.
   * Automatically hides `from` (and `to` during the transition), plays the morph, reveals `to`,
   * and cleans up the temporary morph polygon.
   */
  public static *to(
    from: Shape,
    to: Shape,
    duration = 0.5,
    options: MorphToOptions = {},
  ): ThreadGenerator {
    const host =
      options.parent ??
      (from.parent as unknown as MorphToOptions["parent"] | undefined);
    const hideFrom = options.hideFrom ?? true;
    const revealTo = options.revealTo ?? true;
    const removeOnComplete = options.removeOnComplete ?? true;

    const morph = new Morph({
      name: `${from.name}-morph-to-${to.name}`,
      from,
      to,
      samples: options.samples ?? 64,
      worldSpace: true,
      align: true,
      trackFrom: options.trackFrom ?? false,
      fill: options.fill,
      stroke: options.stroke,
      strokeWidth: options.strokeWidth,
      blendMode: options.blendMode,
    });

    if (host) {
      host.add(morph.shape);
    }

    if (hideFrom) from.opacity(0);
    if (revealTo) to.opacity(0);

    yield* morph.play(duration, {
      from: 0,
      to: 1,
      ease: options.ease ?? Easing.easeInOutCubic,
      onUpdate: options.onUpdate,
    });

    if (revealTo) to.opacity(1);
    if (removeOnComplete) {
      morph.shape.opacity(0);
      host?.remove?.(morph.shape);
    }
  }
}
