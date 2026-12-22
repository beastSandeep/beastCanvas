export type Point2D = [number, number];

/** Trims an open or closed 2D polyline to normalized range `[start, end]`. */
export function trimPath(
  points: readonly Point2D[],
  start = 0,
  end = 1,
): Point2D[] {
  if (points.length < 2) return [...points];
  const s = Math.max(0, Math.min(1, start));
  const e = Math.max(0, Math.min(1, end));
  if (e <= s) return [];

  const lens: number[] = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    lens.push(total);
  }
  if (total <= 1e-6) return [...points];

  const sampleAt = (u: number): Point2D => {
    const target = u * total;
    for (let i = 1; i < lens.length; i++) {
      if (target <= lens[i]) {
        const span = Math.max(1e-6, lens[i] - lens[i - 1]);
        const t = (target - lens[i - 1]) / span;
        return [
          points[i - 1][0] + (points[i][0] - points[i - 1][0]) * t,
          points[i - 1][1] + (points[i][1] - points[i - 1][1]) * t,
        ];
      }
    }
    return [...points[points.length - 1]] as Point2D;
  };

  const out: Point2D[] = [sampleAt(s)];
  for (let i = 1; i < points.length - 1; i++) {
    const u = lens[i] / total;
    if (u > s && u < e) out.push([points[i][0], points[i][1]]);
  }
  out.push(sampleAt(e));
  return out;
}

/** Rounds sharp corners of a closed 2D polygon using quadratic fillet curves. */
export function roundCorners(
  points: readonly Point2D[],
  radius = 16,
  segments = 4,
): Point2D[] {
  const n = points.length;
  if (n < 3 || radius <= 0) return points.map((p) => [p[0], p[1]]);
  const segs = Math.max(1, Math.round(segments));
  const out: Point2D[] = [];

  for (let i = 0; i < n; i++) {
    const prev = points[(i - 1 + n) % n];
    const curr = points[i];
    const next = points[(i + 1) % n];

    const v1x = prev[0] - curr[0], v1y = prev[1] - curr[1];
    const v2x = next[0] - curr[0], v2y = next[1] - curr[1];
    const l1 = Math.hypot(v1x, v1y) || 1;
    const l2 = Math.hypot(v2x, v2y) || 1;
    const r = Math.min(radius, l1 * 0.45, l2 * 0.45);

    const pStart: Point2D = [curr[0] + (v1x / l1) * r, curr[1] + (v1y / l1) * r];
    const pEnd: Point2D = [curr[0] + (v2x / l2) * r, curr[1] + (v2y / l2) * r];

    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const u = 1 - t;
      out.push([
        u * u * pStart[0] + 2 * u * t * curr[0] + t * t * pEnd[0],
        u * u * pStart[1] + 2 * u * t * curr[1] + t * t * pEnd[1],
      ]);
    }
  }
  return out;
}

/** Offsets a closed 2D polygon outward (`distance > 0`) or inward (`distance < 0`). */
export function offsetPolygon(points: readonly Point2D[], distance = 12): Point2D[] {
  const n = points.length;
  if (n < 3) return points.map((p) => [p[0], p[1]]);
  const out: Point2D[] = [];
  for (let i = 0; i < n; i++) {
    const prev = points[(i - 1 + n) % n];
    const curr = points[i];
    const next = points[(i + 1) % n];

    const e1x = curr[0] - prev[0], e1y = curr[1] - prev[1];
    const e2x = next[0] - curr[0], e2y = next[1] - curr[1];
    const l1 = Math.hypot(e1x, e1y) || 1;
    const l2 = Math.hypot(e2x, e2y) || 1;

    const n1x = e1y / l1, n1y = -e1x / l1;
    const n2x = e2y / l2, n2y = -e2x / l2;
    let nx = n1x + n2x;
    let ny = n1y + n2y;
    const nl = Math.hypot(nx, ny) || 1;
    nx /= nl; ny /= nl;
    out.push([curr[0] + nx * distance, curr[1] + ny * distance]);
  }
  return out;
}

/** Resamples a closed/open polyline to exactly `targetCount` evenly spaced points. */
export function resamplePath(points: readonly Point2D[], targetCount: number): Point2D[] {
  const count = Math.max(2, Math.round(targetCount));
  if (points.length === 0) return [];
  if (points.length === 1) return Array.from({ length: count }, () => [points[0][0], points[0][1]] as Point2D);
  const out: Point2D[] = [];
  for (let i = 0; i < count; i++) {
    const u = i / (count - 1);
    const trimmed = trimPath(points, 0, Math.max(1e-4, u));
    out.push(trimmed[trimmed.length - 1] ?? [points[0][0], points[0][1]]);
  }
  return out;
}

/** Smoothly morphs between any two 2D polygons (auto-resamples if vertex counts differ). */
export function morphPolygons(
  polyA: readonly Point2D[],
  polyB: readonly Point2D[],
  t: number,
): Point2D[] {
  const count = Math.max(polyA.length, polyB.length);
  const a = polyA.length === count ? polyA : resamplePath(polyA, count);
  const b = polyB.length === count ? polyB : resamplePath(polyB, count);
  return a.map((p, i) => [
    p[0] + (b[i][0] - p[0]) * t,
    p[1] + (b[i][1] - p[1]) * t,
  ]);
}

function pointInPolygon(x: number, y: number, poly: readonly Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Deterministic 2D boolean predicate (`"union"`, `"subtract"`, `"intersect"`) over two polygons.
 */
export function booleanPolygons(
  polyA: readonly Point2D[],
  polyB: readonly Point2D[],
  op: "union" | "subtract" | "intersect",
): (x: number, y: number) => boolean {
  return (x: number, y: number) => {
    const inA = pointInPolygon(x, y, polyA);
    const inB = pointInPolygon(x, y, polyB);
    if (op === "union") return inA || inB;
    if (op === "subtract") return inA && !inB;
    return inA && inB;
  };
}

export interface Metaball2D {
  x: number;
  y: number;
  radius: number;
}

/** Evaluates a smooth 2D metaball implicit scalar field (`>= 1` means inside the merged surface). */
export function sampleMetaballField(
  x: number,
  y: number,
  balls: readonly Metaball2D[],
): number {
  let sum = 0;
  for (let i = 0; i < balls.length; i++) {
    const b = balls[i];
    const dx = x - b.x;
    const dy = y - b.y;
    sum += (b.radius * b.radius) / Math.max(1e-4, dx * dx + dy * dy);
  }
  return sum;
}
