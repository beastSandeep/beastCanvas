import { createSeededRandom, Vec3 } from "./state";

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5)); // ~2.399963 rad (~137.508°)

export interface FibonacciOptions {
  /** Number of points to generate. @default 64 */
  count?: number;
  /** Outer disk or sphere radius. @default 260 */
  radius?: number;
  /** Generate on a 3D unit sphere instead of a 2D phyllotaxis disk. @default false */
  sphere3D?: boolean;
  /** Target plane for 2D disk layout (`"xy"` or `"xz"`). @default "xy" */
  plane?: "xy" | "xz";
}

/** Generates evenly spaced golden-angle Fibonacci spiral points (2D disk or 3D sphere). */
export function sampleFibonacci(options: FibonacciOptions = {}): Vec3[] {
  const count = Math.max(1, Math.round(options.count ?? 64));
  const radius = options.radius ?? 260;
  const sphere3D = options.sphere3D ?? false;
  const plane = options.plane ?? "xy";
  const out: Vec3[] = [];

  for (let i = 0; i < count; i++) {
    const theta = i * GOLDEN_ANGLE;
    if (sphere3D) {
      const y = count > 1 ? 1 - (i / (count - 1)) * 2 : 0;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      out.push({
        x: Math.cos(theta) * r * radius,
        y: y * radius,
        z: Math.sin(theta) * r * radius,
      });
    } else {
      const r = radius * Math.sqrt((i + 0.5) / count);
      const a = Math.cos(theta) * r;
      const b = Math.sin(theta) * r;
      out.push(plane === "xz" ? { x: a, y: 0, z: b } : { x: a, y: b, z: 0 });
    }
  }
  return out;
}

export interface ScatterOptions {
  /** Desired number of scattered points. @default 64 */
  count?: number;
  /** Bounds `[width, height, depth?]` centered at origin. @default [800, 500, 0] */
  spread?: [number, number] | [number, number, number];
  /** Deterministic PRNG seed. @default 1337 */
  seed?: number;
  /** Optional density probability callback returning `[0..1]` for weighted rejection sampling. */
  weight?: (pos: Vec3) => number;
  /** Target plane when depth is 0 (`"xy"` or `"xz"`). @default "xy" */
  plane?: "xy" | "xz";
}

/** Deterministic weighted scatter across a 2D/3D box volume. */
export function sampleScatter(options: ScatterOptions = {}): Vec3[] {
  const count = Math.max(1, Math.round(options.count ?? 64));
  const [sw, sh, sd = 0] = options.spread ?? [800, 500, 0];
  const rng = createSeededRandom(options.seed ?? 1337);
  const plane = options.plane ?? "xy";
  const weight = options.weight;
  const out: Vec3[] = [];
  const maxAttempts = count * 24;

  for (let attempt = 0; attempt < maxAttempts && out.length < count; attempt++) {
    const a = (rng() - 0.5) * sw;
    const b = (rng() - 0.5) * sh;
    const c = sd > 0 ? (rng() - 0.5) * sd : 0;
    const pos: Vec3 = plane === "xz" ? { x: a, y: c, z: b } : { x: a, y: b, z: c };
    if (weight && rng() > Math.max(0, Math.min(1, weight(pos)))) continue;
    out.push(pos);
  }
  return out;
}

export interface PoissonDiskOptions {
  /** Area `[width, height]` centered at origin. @default [800, 500] */
  spread?: [number, number];
  /** Minimum distance between any two sampled points. @default 42 */
  minDistance?: number;
  /** Maximum number of points to emit (0 = fill area). @default 0 */
  maxCount?: number;
  /** Candidate attempts per active point. @default 20 */
  attempts?: number;
  /** Deterministic PRNG seed. @default 1337 */
  seed?: number;
  /** Target plane (`"xy"` or `"xz"`). @default "xy" */
  plane?: "xy" | "xz";
}

/**
 * Deterministic Bridson-style **Poisson Disk** blue-noise sampling.
 * Guarantees no two points are closer than `minDistance`.
 */
export function samplePoissonDisk(options: PoissonDiskOptions = {}): Vec3[] {
  const [width, height] = options.spread ?? [800, 500];
  const r = Math.max(4, options.minDistance ?? 42);
  const rSq = r * r;
  const maxCount = Math.max(0, Math.round(options.maxCount ?? 0));
  const k = Math.max(4, Math.round(options.attempts ?? 20));
  const rng = createSeededRandom(options.seed ?? 1337);
  const plane = options.plane ?? "xy";

  const cellSize = r / Math.SQRT2;
  const cols = Math.max(1, Math.ceil(width / cellSize));
  const rows = Math.max(1, Math.ceil(height / cellSize));
  const grid = new Int32Array(cols * rows).fill(-1);

  const pts: Array<[number, number]> = [];
  const active: number[] = [];

  const addPoint = (x: number, y: number) => {
    const idx = pts.length;
    pts.push([x, y]);
    active.push(idx);
    const gx = Math.min(cols - 1, Math.max(0, Math.floor(x / cellSize)));
    const gy = Math.min(rows - 1, Math.max(0, Math.floor(y / cellSize)));
    grid[gy * cols + gx] = idx;
  };

  addPoint(width * 0.5, height * 0.5);

  while (active.length > 0 && (maxCount === 0 || pts.length < maxCount)) {
    const aIdx = Math.floor(rng() * active.length);
    const [bx, by] = pts[active[aIdx]];
    let found = false;

    for (let i = 0; i < k; i++) {
      const angle = rng() * Math.PI * 2;
      const dist = r * (1 + rng());
      const nx = bx + Math.cos(angle) * dist;
      const ny = by + Math.sin(angle) * dist;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;

      const gx = Math.floor(nx / cellSize);
      const gy = Math.floor(ny / cellSize);
      let ok = true;
      for (let oy = Math.max(0, gy - 2); oy <= Math.min(rows - 1, gy + 2) && ok; oy++) {
        for (let ox = Math.max(0, gx - 2); ox <= Math.min(cols - 1, gx + 2); ox++) {
          const nIdx = grid[oy * cols + ox];
          if (nIdx === -1) continue;
          const dx = pts[nIdx][0] - nx;
          const dy = pts[nIdx][1] - ny;
          if (dx * dx + dy * dy < rSq) {
            ok = false;
            break;
          }
        }
      }
      if (ok) {
        addPoint(nx, ny);
        found = true;
        break;
      }
    }
    if (!found) active.splice(aIdx, 1);
  }

  return pts.map(([px, py]) => {
    const x = px - width * 0.5;
    const y = py - height * 0.5;
    return plane === "xz" ? { x, y: 0, z: y } : { x, y, z: 0 };
  });
}

export interface VoronoiCell {
  index: number;
  seed: Vec3;
  centroid: Vec3;
  nearestDistance: number;
}

export interface VoronoiOptions {
  /** Number of Voronoi cells. @default 24 */
  count?: number;
  /** Bounds `[width, height]` centered at origin. @default [800, 500] */
  spread?: [number, number];
  /** Lloyd relaxation iterations for more even organic cells. @default 2 */
  relaxIterations?: number;
  /** Deterministic PRNG seed. @default 1337 */
  seed?: number;
  /** Target plane (`"xy"` or `"xz"`). @default "xy" */
  plane?: "xy" | "xz";
}

/**
 * Generates deterministic **Voronoi cell seeds** with optional Lloyd relaxation,
 * returning each cell's relaxed centroid and nearest-neighbor distance.
 */
export function sampleVoronoiCells(options: VoronoiOptions = {}): VoronoiCell[] {
  const count = Math.max(2, Math.round(options.count ?? 24));
  const [width, height] = options.spread ?? [800, 500];
  const relax = Math.max(0, Math.min(8, Math.round(options.relaxIterations ?? 2)));
  const rng = createSeededRandom(options.seed ?? 1337);
  const plane = options.plane ?? "xy";

  const seeds: Array<[number, number]> = Array.from({ length: count }, () => [
    (rng() - 0.5) * width,
    (rng() - 0.5) * height,
  ]);

  // Fast grid-based Lloyd relaxation
  const samplesX = 28;
  const samplesY = 20;
  for (let it = 0; it < relax; it++) {
    const sumX = new Float64Array(count);
    const sumY = new Float64Array(count);
    const cnt = new Int32Array(count);

    for (let gy = 0; gy < samplesY; gy++) {
      const py = ((gy + 0.5) / samplesY - 0.5) * height;
      for (let gx = 0; gx < samplesX; gx++) {
        const px = ((gx + 0.5) / samplesX - 0.5) * width;
        let best = 0;
        let bestD = Infinity;
        for (let i = 0; i < count; i++) {
          const dx = seeds[i][0] - px;
          const dy = seeds[i][1] - py;
          const d = dx * dx + dy * dy;
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        }
        sumX[best] += px;
        sumY[best] += py;
        cnt[best]++;
      }
    }
    for (let i = 0; i < count; i++) {
      if (cnt[i] > 0) {
        seeds[i][0] = sumX[i] / cnt[i];
        seeds[i][1] = sumY[i] / cnt[i];
      }
    }
  }

  return seeds.map(([sx, sy], i) => {
    let nearest = Infinity;
    for (let j = 0; j < count; j++) {
      if (i === j) continue;
      const d = Math.hypot(seeds[j][0] - sx, seeds[j][1] - sy);
      if (d < nearest) nearest = d;
    }
    const p: Vec3 = plane === "xz" ? { x: sx, y: 0, z: sy } : { x: sx, y: sy, z: 0 };
    return {
      index: i,
      seed: p,
      centroid: p,
      nearestDistance: Number.isFinite(nearest) ? nearest : 0,
    };
  });
}
