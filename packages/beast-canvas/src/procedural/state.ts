import { Color } from "../core/Color";
import type { Shape } from "../shapes/Shape";

/** Lightweight mutable 3D vector used inside procedural evaluation loops to avoid per-frame allocations. */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Normalized RGBA tuple `[0..1, 0..1, 0..1, 0..1]`. */
export type ColorTuple = [number, number, number, number];

/** Deterministic per-frame evaluation context passed to fields, effects, drivers, and modifiers. */
export interface EvaluationContext {
  /** Elapsed timeline time in seconds. */
  time: number;
  /** Zero-based frame index (`Math.round(time * fps)`). */
  frame: number;
  /** Active timeline framerate (frames per second). */
  fps: number;
  /** Time step between frames in seconds (`1 / fps`). */
  deltaTime: number;
  /** Scene logical width in world units. */
  width: number;
  /** Scene logical height in world units. */
  height: number;
}

/**
 * Separates immutable **base** properties from mutable **evaluated** properties
 * so procedural evaluation never causes cumulative transform drift across frames.
 */
export interface ItemState {
  readonly index: number;
  readonly row: number;
  readonly col: number;
  readonly layer: number;
  readonly count: number;

  // Normalized grid/repeater metadata (0..1 unless noted)
  readonly u: number;
  readonly v: number;
  readonly w: number;
  readonly distFromCenter: number;
  readonly angle: number;
  readonly checker: 0 | 1;
  readonly isEdge: boolean;

  // Base (preserved original state)
  readonly basePosition: Vec3;
  readonly baseRotation: Vec3;
  readonly baseScale: Vec3;
  readonly baseColor: ColorTuple;
  baseOpacity: number;

  // Evaluated (reset from base each frame, then modified by effects)
  readonly position: Vec3;
  readonly rotation: Vec3;
  readonly scale: Vec3;
  readonly color: ColorTuple;
  opacity: number;

  /** Arbitrary user-defined per-item properties for custom fields/effects. */
  readonly custom: Record<string, number | string | boolean>;
}

export interface CreateItemStateOptions {
  index?: number;
  row?: number;
  col?: number;
  layer?: number;
  count?: number;
  u?: number;
  v?: number;
  w?: number;
  distFromCenter?: number;
  angle?: number;
  checker?: 0 | 1;
  isEdge?: boolean;
  position?: Partial<Vec3>;
  rotation?: Partial<Vec3>;
  scale?: number | Partial<Vec3>;
  color?: ColorTuple | string;
  opacity?: number;
  custom?: Record<string, number | string | boolean>;
}

/** Creates an `EvaluationContext` with sensible defaults. */
export function createEvaluationContext(
  partial: Partial<EvaluationContext> = {},
): EvaluationContext {
  const fps = partial.fps ?? 60;
  const time = partial.time ?? 0;
  return {
    time,
    frame: partial.frame ?? Math.round(time * fps),
    fps,
    deltaTime: partial.deltaTime ?? (fps > 0 ? 1 / fps : 1 / 60),
    width: partial.width ?? 1920,
    height: partial.height ?? 1080,
  };
}

/** Builds a new `ItemState` whose evaluated properties initially match its base properties. */
export function createItemState(options: CreateItemStateOptions = {}): ItemState {
  const bx = options.position?.x ?? 0;
  const by = options.position?.y ?? 0;
  const bz = options.position?.z ?? 0;

  const rx = options.rotation?.x ?? 0;
  const ry = options.rotation?.y ?? 0;
  const rz = options.rotation?.z ?? 0;

  const sx = typeof options.scale === "number" ? options.scale : (options.scale?.x ?? 1);
  const sy = typeof options.scale === "number" ? options.scale : (options.scale?.y ?? 1);
  const sz = typeof options.scale === "number" ? options.scale : (options.scale?.z ?? 1);

  const rgba: ColorTuple = options.color
    ? [...Color.toRGBA(options.color)]
    : [1, 1, 1, 1];
  const opacity = options.opacity ?? 1;

  return {
    index: options.index ?? 0,
    row: options.row ?? 0,
    col: options.col ?? 0,
    layer: options.layer ?? 0,
    count: options.count ?? 1,

    u: options.u ?? 0,
    v: options.v ?? 0,
    w: options.w ?? 0,
    distFromCenter: options.distFromCenter ?? 0,
    angle: options.angle ?? 0,
    checker: options.checker ?? 0,
    isEdge: options.isEdge ?? false,

    basePosition: { x: bx, y: by, z: bz },
    baseRotation: { x: rx, y: ry, z: rz },
    baseScale: { x: sx, y: sy, z: sz },
    baseColor: [rgba[0], rgba[1], rgba[2], rgba[3]],
    baseOpacity: opacity,

    position: { x: bx, y: by, z: bz },
    rotation: { x: rx, y: ry, z: rz },
    scale: { x: sx, y: sy, z: sz },
    color: [rgba[0], rgba[1], rgba[2], rgba[3]],
    opacity,

    custom: options.custom ? { ...options.custom } : {},
  };
}

/** Resets an item's evaluated properties back to its immutable base state (zero allocations). */
export function resetItemState(item: ItemState): void {
  item.position.x = item.basePosition.x;
  item.position.y = item.basePosition.y;
  item.position.z = item.basePosition.z;

  item.rotation.x = item.baseRotation.x;
  item.rotation.y = item.baseRotation.y;
  item.rotation.z = item.baseRotation.z;

  item.scale.x = item.baseScale.x;
  item.scale.y = item.baseScale.y;
  item.scale.z = item.baseScale.z;

  item.color[0] = item.baseColor[0];
  item.color[1] = item.baseColor[1];
  item.color[2] = item.baseColor[2];
  item.color[3] = item.baseColor[3];

  item.opacity = item.baseOpacity;
}

/** Copies evaluated properties into base properties (use only when intentionally baking state). */
export function commitBaseState(item: ItemState): void {
  item.basePosition.x = item.position.x;
  item.basePosition.y = item.position.y;
  item.basePosition.z = item.position.z;

  item.baseRotation.x = item.rotation.x;
  item.baseRotation.y = item.rotation.y;
  item.baseRotation.z = item.rotation.z;

  item.baseScale.x = item.scale.x;
  item.baseScale.y = item.scale.y;
  item.baseScale.z = item.scale.z;

  item.baseColor[0] = item.color[0];
  item.baseColor[1] = item.color[1];
  item.baseColor[2] = item.color[2];
  item.baseColor[3] = item.color[3];

  item.baseOpacity = item.opacity;
}

/** Writes evaluated `ItemState` properties onto a renderable Beast Canvas `Shape`. */
export function applyItemStateToShape(item: ItemState, shape: Shape): void {
  shape.position.set(item.position.x, item.position.y, item.position.z);
  shape.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
  shape.scale.set(item.scale.x, item.scale.y, item.scale.z);
  const nextColor: [number, number, number, number] = [
    item.color[0],
    item.color[1],
    item.color[2],
    item.color[3],
  ];
  if (typeof shape.fill === "function") {
    shape.fill(nextColor);
  } else {
    (shape as unknown as { fill: [number, number, number, number] }).fill = nextColor;
  }
  if (typeof shape.opacity === "function") {
    shape.opacity(item.opacity);
  } else {
    (shape as unknown as { opacity: number }).opacity = item.opacity;
  }
}

/** Deterministic seeded PRNG (Mulberry32) returning values in `[0, 1)`. */
export function createSeededRandom(seed = 1337): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic 2D hash returning `[0, 1)`. */
export function hash2D(ix: number, iy: number, seed = 1337): number {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(seed | 0, 1442695041);
  h = (h ^ (h >>> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Deterministic smooth 2D value noise returning `[0, 1]`. */
export function seededNoise2D(x: number, y: number, seed = 1337): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/** Deterministic multi-octave fractal Brownian motion (FBM) noise in `[0, 1]`. */
export function fbm2D(
  x: number,
  y: number,
  seed = 1337,
  octaves = 4,
  lacunarity = 2.02,
  persistence = 0.5,
): number {
  let total = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  const count = Math.max(1, Math.min(8, Math.round(octaves)));
  for (let i = 0; i < count; i++) {
    total += seededNoise2D(x * freq, y * freq, seed + i * 97) * amp;
    norm += amp;
    freq *= lacunarity;
    amp *= persistence;
  }
  return norm > 0 ? total / norm : 0;
}

// ---------------------------------------------------------------------------
// Classic Ken Perlin Improved Noise (2002): 256-entry permutation table,
// C² quintic fade (6t⁵ - 15t⁴ + 10t³), unit-length gradients (zero axis bias)
// ---------------------------------------------------------------------------

/** Official 256-entry Ken Perlin Improved Noise permutation table (2002). */
export const PERLIN_PERM_256: readonly number[] = [
  151, 160, 137, 91, 90, 15, 131, 13, 201, 95, 96, 53, 194, 233, 7, 225,
  140, 36, 103, 30, 69, 142, 8, 99, 37, 240, 21, 10, 23, 190, 6, 148,
  247, 120, 234, 75, 0, 26, 197, 62, 94, 252, 219, 203, 117, 35, 11, 32,
  57, 177, 33, 88, 237, 149, 56, 87, 174, 20, 125, 136, 171, 168, 68, 175,
  74, 165, 71, 134, 139, 48, 27, 166, 77, 146, 158, 231, 83, 111, 229, 122,
  60, 211, 133, 230, 220, 105, 92, 41, 55, 46, 245, 40, 244, 102, 143, 54,
  65, 25, 63, 161, 1, 216, 80, 73, 209, 76, 132, 187, 208, 89, 18, 169,
  200, 196, 135, 130, 116, 188, 159, 86, 164, 100, 109, 198, 173, 186, 3, 64,
  52, 217, 226, 250, 124, 123, 5, 202, 38, 147, 118, 126, 255, 82, 85, 212,
  207, 206, 59, 227, 47, 16, 58, 17, 182, 189, 28, 42, 223, 183, 170, 213,
  119, 248, 152, 2, 44, 154, 163, 70, 221, 153, 101, 155, 167, 43, 172, 9,
  129, 22, 39, 253, 19, 98, 108, 110, 79, 113, 224, 232, 178, 185, 112, 104,
  218, 246, 97, 228, 251, 34, 242, 193, 238, 210, 144, 12, 191, 179, 162, 241,
  81, 51, 145, 235, 249, 14, 239, 107, 49, 192, 214, 31, 181, 199, 106, 157,
  184, 84, 204, 176, 115, 121, 50, 45, 127, 4, 150, 254, 138, 236, 205, 93,
  222, 114, 67, 29, 24, 72, 243, 141, 128, 195, 78, 66, 215, 61, 156, 180,
];

/** Builds a doubled 512-entry permutation table (`seed = 0` gives canonical Perlin table). */
export function buildPerlinPermTable(seed = 0): Uint8Array {
  const base = new Uint8Array(256);
  for (let i = 0; i < 256; i++) base[i] = PERLIN_PERM_256[i];
  if (seed !== 0) {
    const rng = createSeededRandom(seed);
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = base[i];
      base[i] = base[j];
      base[j] = tmp;
    }
  }
  const doubled = new Uint8Array(512);
  doubled.set(base, 0);
  doubled.set(base, 256);
  return doubled;
}

const DEFAULT_PERM_CACHE = new Map<number, Uint8Array>();
function getPerm(seed: number): Uint8Array {
  const s = seed | 0;
  let table = DEFAULT_PERM_CACHE.get(s);
  if (!table) {
    table = buildPerlinPermTable(s);
    if (DEFAULT_PERM_CACHE.size > 64) DEFAULT_PERM_CACHE.clear();
    DEFAULT_PERM_CACHE.set(s, table);
  }
  return table;
}

function perlinFade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function grad1D(hash: number, x: number): number {
  return (hash & 1) === 0 ? x : -x;
}

const INV_SQRT2 = 0.7071067811865476;
const GRAD2_DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [INV_SQRT2, INV_SQRT2],
  [-INV_SQRT2, INV_SQRT2],
  [INV_SQRT2, -INV_SQRT2],
  [-INV_SQRT2, -INV_SQRT2],
];

function grad2D(hash: number, x: number, y: number): number {
  const g = GRAD2_DIRS[hash & 7];
  return g[0] * x + g[1] * y;
}

/** Official Ken Perlin 2002 3D gradient function (12 edge directions). */
function grad3D(hash: number, x: number, y: number, z: number): number {
  const h = hash & 15;
  const u = h < 8 ? x : y;
  const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
  return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
}

/** Deterministic 1D Ken Perlin Improved gradient noise returning `[-1, 1]`. */
export function perlinNoise1D(x: number, seed = 1337): number {
  const p = getPerm(seed);
  const ix = Math.floor(x) & 255;
  const fx = x - Math.floor(x);
  const u = perlinFade(fx);
  const g0 = grad1D(p[ix], fx);
  const g1 = grad1D(p[ix + 1], fx - 1);
  return Math.max(-1, Math.min(1, (g0 + (g1 - g0) * u) * 2));
}

/** Deterministic 2D Ken Perlin Improved gradient noise returning `[-1, 1]`. */
export function perlinNoise2D(x: number, y: number, seed = 1337): number {
  const p = getPerm(seed);
  const xi = Math.floor(x) & 255;
  const yi = Math.floor(y) & 255;
  const fx = x - Math.floor(x);
  const fy = y - Math.floor(y);
  const u = perlinFade(fx);
  const v = perlinFade(fy);

  const aa = p[p[xi] + yi];
  const ab = p[p[xi] + yi + 1];
  const ba = p[p[xi + 1] + yi];
  const bb = p[p[xi + 1] + yi + 1];

  const nx0 = grad2D(aa, fx, fy) + (grad2D(ba, fx - 1, fy) - grad2D(aa, fx, fy)) * u;
  const nx1 = grad2D(ab, fx, fy - 1) + (grad2D(bb, fx - 1, fy - 1) - grad2D(ab, fx, fy - 1)) * u;
  // Unit-length 2D Perlin gradients peak at ±(1/√2), so scale by √2 to span [-1, 1] accurately
  return Math.max(-1, Math.min(1, (nx0 + (nx1 - nx0) * v) * Math.SQRT2));
}

/** Deterministic 3D Ken Perlin Improved gradient noise (2002) returning `[-1, 1]`. */
export function perlinNoise3D(x: number, y: number, z: number, seed = 1337): number {
  const p = getPerm(seed);
  const X = Math.floor(x) & 255;
  const Y = Math.floor(y) & 255;
  const Z = Math.floor(z) & 255;
  const xf = x - Math.floor(x);
  const yf = y - Math.floor(y);
  const zf = z - Math.floor(z);
  const u = perlinFade(xf);
  const v = perlinFade(yf);
  const w = perlinFade(zf);

  const A = p[X] + Y;
  const AA = p[A] + Z;
  const AB = p[A + 1] + Z;
  const B = p[X + 1] + Y;
  const BA = p[B] + Z;
  const BB = p[B + 1] + Z;

  const x1 = grad3D(p[AA], xf, yf, zf) + (grad3D(p[BA], xf - 1, yf, zf) - grad3D(p[AA], xf, yf, zf)) * u;
  const x2 =
    grad3D(p[AB], xf, yf - 1, zf) + (grad3D(p[BB], xf - 1, yf - 1, zf) - grad3D(p[AB], xf, yf - 1, zf)) * u;
  const y1 = x1 + (x2 - x1) * v;

  const x3 =
    grad3D(p[AA + 1], xf, yf, zf - 1) +
    (grad3D(p[BA + 1], xf - 1, yf, zf - 1) - grad3D(p[AA + 1], xf, yf, zf - 1)) * u;
  const x4 =
    grad3D(p[AB + 1], xf, yf - 1, zf - 1) +
    (grad3D(p[BB + 1], xf - 1, yf - 1, zf - 1) - grad3D(p[AB + 1], xf, yf - 1, zf - 1)) * u;
  const y2 = x3 + (x4 - x3) * v;

  return Math.max(-1, Math.min(1, y1 + (y2 - y1) * w));
}

/** Deterministic multi-octave fractal Perlin noise returning approximately `[-1, 1]`. */
export function perlinFbm(
  x: number,
  y: number,
  seed = 1337,
  octaves = 4,
  lacunarity = 2.02,
  persistence = 0.5,
): number {
  let total = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  const count = Math.max(1, Math.min(8, Math.round(octaves)));
  for (let i = 0; i < count; i++) {
    total += perlinNoise2D(x * freq, y * freq, seed + i * 131) * amp;
    norm += amp;
    freq *= lacunarity;
    amp *= persistence;
  }
  return norm > 0 ? total / norm : 0;
}
