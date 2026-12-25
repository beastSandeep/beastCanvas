import { createSeededRandom, fbm2D } from "../procedural/state";

export interface SurfaceMapOptions {
  /** Map width in pixels. @default 128 */
  width?: number;
  /** Map height in pixels. @default 128 */
  height?: number;
  /** Deterministic PRNG seed. @default 1337 */
  seed?: number;
  /** Noise frequency scale. @default 4 */
  scale?: number;
}

export interface SurfaceHeightMap {
  readonly width: number;
  readonly height: number;
  readonly data: Float32Array;
}

/** Converts a grayscale heightfield (`[0..1]`) into a tangent-space RGB normal map (`RGBA`). */
export function heightToNormalMap(
  height: Float32Array,
  width: number,
  heightPx: number,
  strength = 2.0,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * heightPx * 4);
  const sample = (x: number, y: number) => {
    const xi = (x + width) % width;
    const yi = (y + heightPx) % heightPx;
    return height[yi * width + xi];
  };

  for (let y = 0; y < heightPx; y++) {
    for (let x = 0; x < width; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      const o = (y * width + x) * 4;
      out[o + 0] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      out[o + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      out[o + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      out[o + 3] = 255;
    }
  }
  return out;
}

/** Generates a procedural Voronoi edge **cracks** grayscale heightfield (`0` = crack, `1` = surface). */
export function generateCracksMap(options: SurfaceMapOptions & { cells?: number } = {}): SurfaceHeightMap {
  const width = Math.max(8, Math.round(options.width ?? 128));
  const height = Math.max(8, Math.round(options.height ?? 128));
  const cells = Math.max(4, Math.round(options.cells ?? 18));
  const rng = createSeededRandom(options.seed ?? 1337);
  const pts: Array<[number, number]> = Array.from({ length: cells }, () => [rng(), rng()]);
  const data = new Float32Array(width * height);

  for (let y = 0; y < height; y++) {
    const v = y / height;
    for (let x = 0; x < width; x++) {
      const u = x / width;
      let d1 = Infinity;
      let d2 = Infinity;
      for (let i = 0; i < cells; i++) {
        let dx = Math.abs(pts[i][0] - u);
        let dy = Math.abs(pts[i][1] - v);
        if (dx > 0.5) dx = 1 - dx;
        if (dy > 0.5) dy = 1 - dy;
        const d = Math.hypot(dx, dy);
        if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
      }
      const edge = d2 - d1;
      data[y * width + x] = Math.max(0, Math.min(1, edge * 14));
    }
  }
  return { width, height, data };
}

/** Generates an iteratively thermally eroded procedural heightfield. */
export function generateErosionMap(options: SurfaceMapOptions & { iterations?: number } = {}): SurfaceHeightMap {
  const width = Math.max(8, Math.round(options.width ?? 128));
  const height = Math.max(8, Math.round(options.height ?? 128));
  const scale = options.scale ?? 4;
  const seed = options.seed ?? 1337;
  const iterations = Math.max(1, Math.round(options.iterations ?? 6));
  const data = new Float32Array(width * height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      data[y * width + x] = fbm2D((x / width) * scale, (y / height) * scale, 4, seed);
    }
  }

  const talus = 0.035;
  for (let it = 0; it < iterations; it++) {
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const i = y * width + x;
        const c = data[i];
        const neighbors = [i - 1, i + 1, i - width, i + width];
        let maxDiff = 0;
        let lowest = -1;
        for (const n of neighbors) {
          const diff = c - data[n];
          if (diff > maxDiff) { maxDiff = diff; lowest = n; }
        }
        if (lowest !== -1 && maxDiff > talus) {
          const transfer = (maxDiff - talus) * 0.35;
          data[i] -= transfer;
          data[lowest] += transfer;
        }
      }
    }
  }
  return { width, height, data };
}

/** Generates a multi-octave procedural **weathering** / edge-wear mask (`[0..1]`). */
export function generateWeatheringMap(options: SurfaceMapOptions = {}): SurfaceHeightMap {
  const width = Math.max(8, Math.round(options.width ?? 128));
  const height = Math.max(8, Math.round(options.height ?? 128));
  const scale = options.scale ?? 5;
  const seed = options.seed ?? 1337;
  const data = new Float32Array(width * height);

  for (let y = 0; y < height; y++) {
    const v = y / height;
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const base = fbm2D(u * scale, v * scale, 5, seed);
      const streak = fbm2D(u * scale * 2.2, v * scale * 0.45, 3, seed + 71);
      data[y * width + x] = Math.max(0, Math.min(1, base * 0.65 + streak * 0.35));
    }
  }
  return { width, height, data };
}

/** Converts a heightfield into sharp **contour lines** (isolines, `0` = bg, `1` = line). */
export function generateContourMap(
  height: Float32Array,
  width: number,
  heightPx: number,
  bands = 10,
  thickness = 0.08,
): SurfaceHeightMap {
  const data = new Float32Array(width * heightPx);
  for (let i = 0; i < data.length; i++) {
    const v = (height[i] * bands) % 1;
    const dist = Math.min(v, 1 - v);
    data[i] = dist < thickness ? 1 : 0;
  }
  return { width, height: heightPx, data };
}

/** Converts a heightfield into a color-banded **topographic map** (`RGBA`). */
export function generateTopographicMap(
  height: Float32Array,
  width: number,
  heightPx: number,
  bands = 10,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * heightPx * 4);
  const stops: Array<[number, number, number]> = [
    [16, 48, 92],
    [32, 98, 138],
    [48, 152, 132],
    [122, 178, 96],
    [194, 172, 108],
    [138, 108, 86],
    [235, 240, 245],
  ];
  for (let i = 0; i < width * heightPx; i++) {
    const h = Math.max(0, Math.min(0.9999, height[i]));
    const s = h * (stops.length - 1);
    const idx = Math.floor(s);
    const t = s - idx;
    const a = stops[idx];
    const b = stops[Math.min(stops.length - 1, idx + 1)];
    const iso = Math.min((h * bands) % 1, 1 - ((h * bands) % 1)) < 0.055;
    const o = i * 4;
    const darken = iso ? 0.45 : 1.0;
    out[o + 0] = Math.round((a[0] + (b[0] - a[0]) * t) * darken);
    out[o + 1] = Math.round((a[1] + (b[1] - a[1]) * t) * darken);
    out[o + 2] = Math.round((a[2] + (b[2] - a[2]) * t) * darken);
    out[o + 3] = 255;
  }
  return out;
}

/** Generates a curl-like RG **surface flow map** (`RGBA`) for UV advection/distortion shaders. */
export function generateFlowMap(options: SurfaceMapOptions = {}): Uint8ClampedArray {
  const width = Math.max(8, Math.round(options.width ?? 128));
  const height = Math.max(8, Math.round(options.height ?? 128));
  const scale = options.scale ?? 3;
  const seed = options.seed ?? 1337;
  const eps = 0.015;
  const out = new Uint8ClampedArray(width * height * 4);

  for (let y = 0; y < height; y++) {
    const v = (y / height) * scale;
    for (let x = 0; x < width; x++) {
      const u = (x / width) * scale;
      const nX = fbm2D(u + eps, v, 3, seed) - fbm2D(u - eps, v, 3, seed);
      const nY = fbm2D(u, v + eps, 3, seed) - fbm2D(u, v - eps, 3, seed);
      const fx = -nY;
      const fy = nX;
      const len = Math.hypot(fx, fy) || 1;
      const o = (y * width + x) * 4;
      out[o + 0] = Math.round(((fx / len) * 0.5 + 0.5) * 255);
      out[o + 1] = Math.round(((fy / len) * 0.5 + 0.5) * 255);
      out[o + 2] = 128;
      out[o + 3] = 255;
    }
  }
  return out;
}
