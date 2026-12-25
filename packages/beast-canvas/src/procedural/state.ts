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

  // Normalized grid/cloner metadata (0..1 unless noted)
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
