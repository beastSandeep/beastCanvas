import { clamp01, Easing } from "../animation/easing";
import { createNumberSignal, NumberSignal } from "../animation/signal";
import type { Node } from "../shapes/Node";
import { EvaluationContext, fbm2D, Vec3 } from "./state";

/** Reusable falloff curve mapping normalized influence `t ∈ [0, 1]` to `[0, 1]`. */
export type FalloffFn = (t: number) => number;

export type FalloffPreset =
  | "linear"
  | "smooth"
  | "easeIn"
  | "easeOut"
  | "easeInOut"
  | "exponential"
  | "step";

export type FalloffInput = FalloffPreset | FalloffFn;

const FALLOFF_PRESETS: Record<FalloffPreset, FalloffFn> = {
  linear: (t) => clamp01(t),
  smooth: (t) => {
    const c = clamp01(t);
    return c * c * (3 - 2 * c);
  },
  easeIn: (t) => Easing.easeInCubic(clamp01(t)),
  easeOut: (t) => Easing.easeOutCubic(clamp01(t)),
  easeInOut: (t) => Easing.easeInOutCubic(clamp01(t)),
  exponential: (t) => {
    const c = clamp01(t);
    return c <= 0 ? 0 : Math.pow(c, 3.2);
  },
  step: (t) => (t >= 0.5 ? 1 : 0),
};

/** Resolves a named falloff preset or custom function into a callable `FalloffFn`. */
export function resolveFalloff(input: FalloffInput = "smooth"): FalloffFn {
  if (typeof input === "function") return input;
  return FALLOFF_PRESETS[input] ?? FALLOFF_PRESETS.smooth;
}

/**
 * Core procedural Field interface.
 * Evaluates spatial/temporal influence (normally in `[0, 1]`) at `position`.
 */
export interface Field {
  sample(position: Vec3, context: EvaluationContext): number;
}

export interface SpatialFieldOptions {
  /** Optional scene node (`Null` or shape) whose transform drives this field. */
  target?: Node | null;
  /** Static origin offset when `target` is omitted (or local offset relative to `target`). */
  position?: Partial<Vec3>;
  /** Falloff curve preset or custom function. @default "smooth" */
  falloff?: FalloffInput;
  /** Invert output (`1 - value`). @default false */
  invert?: boolean;
  /** Global strength multiplier. @default 1 */
  strength?: number;
}

/** Transforms world-space `p` into a field's local space (following `target`'s pos/rot/scale). */
function toLocalPoint(
  p: Vec3,
  target: Node | null | undefined,
  offset: Partial<Vec3> | undefined,
  out: Vec3,
): void {
  const ox = offset?.x ?? 0;
  const oy = offset?.y ?? 0;
  const oz = offset?.z ?? 0;

  if (!target) {
    out.x = p.x - ox;
    out.y = p.y - oy;
    out.z = p.z - oz;
    return;
  }

  target.syncReactiveProps();
  let dx = p.x - (target.position.x() + ox);
  let dy = p.y - (target.position.y() + oy);
  const dz = p.z - (target.position.z() + oz);

  // Inverse Z rotation (2D planar fields)
  const rz = (-target.rotation.z() * Math.PI) / 180;
  if (rz !== 0) {
    const c = Math.cos(rz);
    const s = Math.sin(rz);
    const rx = dx * c - dy * s;
    const ry = dx * s + dy * c;
    dx = rx;
    dy = ry;
  }

  const sx = target.scale.x();
  const sy = target.scale.y();
  const sz = target.scale.z();
  out.x = Math.abs(sx) > 1e-6 ? dx / sx : dx;
  out.y = Math.abs(sy) > 1e-6 ? dy / sy : dy;
  out.z = Math.abs(sz) > 1e-6 ? dz / sz : dz;
}

function finalizeInfluence(raw: number, falloff: FalloffFn, invert: boolean, strength: number): number {
  let v = falloff(clamp01(raw));
  if (invert) v = 1 - v;
  return clamp01(v * strength);
}

// --- CircleField ---
export interface CircleFieldOptions extends SpatialFieldOptions {
  /** Outer influence radius in world units. @default 200 */
  radius?: number;
  /** Optional inner radius where influence stays at `1.0`. @default 0 */
  innerRadius?: number;
  /** When `> 0`, turns the field into a hollow shockwave ring centered at `radius` with total thickness `ringWidth`. @default 0 */
  ringWidth?: number;
  /** When `true`, measures distance in 3D `(x, y, z)`; otherwise planar `(x, y)`. @default false */
  is3D?: boolean;
}

export class CircleField implements Field {
  target: Node | null;
  position: Partial<Vec3>;
  readonly radius: NumberSignal<this>;
  readonly innerRadius: NumberSignal<this>;
  readonly ringWidth: NumberSignal<this>;
  is3D: boolean;
  invert: boolean;
  readonly strength: NumberSignal<this>;
  private falloffFn: FalloffFn;
  private local: Vec3 = { x: 0, y: 0, z: 0 };

  /**
   * Creates a new `CircleField`.
   *
   * **Options**
   * - `radius?`: Outer influence radius in world units. Default: `200`
   * - `innerRadius?`: Optional inner radius where influence stays at `1.0`. Default: `0`
   * - `is3D?`: When `true`, measures distance in 3D `(x, y, z)`; otherwise planar `(x, y)`. Default: `false`
   * - `target?`: Optional scene node (`Null` or shape) whose transform drives this field.
   * - `position?`: Static origin offset when `target` is omitted (or local offset relative to `target`).
   * - `falloff?`: Falloff curve preset or custom function. Default: `"smooth"`
   * - `invert?`: Invert output (`1 - value`). Default: `false`
   * - `strength?`: Global strength multiplier. Default: `1`
   */
  constructor(options: CircleFieldOptions = {}) {
    this.target = options.target ?? null;
    this.position = options.position ?? {};
    this.radius = createNumberSignal<this>(options.radius ?? 200, this);
    this.innerRadius = createNumberSignal<this>(options.innerRadius ?? 0, this);
    this.ringWidth = createNumberSignal<this>(options.ringWidth ?? 0, this);
    this.is3D = options.is3D ?? false;
    this.invert = options.invert ?? false;
    this.strength = createNumberSignal<this>(options.strength ?? 1, this);
    this.falloffFn = resolveFalloff(options.falloff ?? "smooth");
  }

  setFalloff(falloff: FalloffInput): this {
    this.falloffFn = resolveFalloff(falloff);
    return this;
  }

  sample(position: Vec3, _context: EvaluationContext): number {
    void _context;
    toLocalPoint(position, this.target, this.position, this.local);
    const d = this.is3D
      ? Math.hypot(this.local.x, this.local.y, this.local.z)
      : Math.hypot(this.local.x, this.local.y);
    const ringW = this.ringWidth();
    let raw: number;
    if (ringW > 0) {
      raw = 1 - Math.abs(d - this.radius()) / Math.max(1e-6, ringW * 0.5);
    } else {
      const inner = this.innerRadius();
      const span = Math.max(1e-6, this.radius() - inner);
      raw = d <= inner ? 1 : 1 - (d - inner) / span;
    }
    return finalizeInfluence(raw, this.falloffFn, this.invert, this.strength());
  }
}

// --- BoxField ---
export interface BoxFieldOptions extends SpatialFieldOptions {
  /** Box width in world units. @default 240 */
  width?: number;
  /** Box height in world units. @default 240 */
  height?: number;
  /** Optional box depth (`0` for 2D planar check). @default 0 */
  depth?: number;
  /** Soft edge feather width in world units. @default 40 */
  feather?: number;
}

export class BoxField implements Field {
  target: Node | null;
  position: Partial<Vec3>;
  readonly width: NumberSignal<this>;
  readonly height: NumberSignal<this>;
  readonly depth: NumberSignal<this>;
  readonly feather: NumberSignal<this>;
  invert: boolean;
  readonly strength: NumberSignal<this>;
  private falloffFn: FalloffFn;
  private local: Vec3 = { x: 0, y: 0, z: 0 };

  /**
   * Creates a new `BoxField`.
   *
   * **Options**
   * - `width?`: Box width in world units. Default: `240`
   * - `height?`: Box height in world units. Default: `240`
   * - `depth?`: Optional box depth (`0` for 2D planar check). Default: `0`
   * - `feather?`: Soft edge feather width in world units. Default: `40`
   * - `target?`: Optional scene node (`Null` or shape) whose transform drives this field.
   * - `position?`: Static origin offset when `target` is omitted (or local offset relative to `target`).
   * - `falloff?`: Falloff curve preset or custom function. Default: `"smooth"`
   * - `invert?`: Invert output (`1 - value`). Default: `false`
   * - `strength?`: Global strength multiplier. Default: `1`
   */
  constructor(options: BoxFieldOptions = {}) {
    this.target = options.target ?? null;
    this.position = options.position ?? {};
    this.width = createNumberSignal<this>(options.width ?? 240, this);
    this.height = createNumberSignal<this>(options.height ?? 240, this);
    this.depth = createNumberSignal<this>(options.depth ?? 0, this);
    this.feather = createNumberSignal<this>(options.feather ?? 40, this);
    this.invert = options.invert ?? false;
    this.strength = createNumberSignal<this>(options.strength ?? 1, this);
    this.falloffFn = resolveFalloff(options.falloff ?? "smooth");
  }

  sample(position: Vec3, _context: EvaluationContext): number {
    void _context;
    toLocalPoint(position, this.target, this.position, this.local);
    const hx = this.width() * 0.5;
    const hy = this.height() * 0.5;
    const depth = this.depth();
    const hz = depth * 0.5;
    const dx = Math.abs(this.local.x) - hx;
    const dy = Math.abs(this.local.y) - hy;
    const dz = depth > 0 ? Math.abs(this.local.z) - hz : -Infinity;
    const outside = Math.max(dx, dy, dz);
    const feather = this.feather();
    const raw =
      outside <= 0
        ? 1
        : feather > 0
          ? 1 - outside / feather
          : 0;
    return finalizeInfluence(raw, this.falloffFn, this.invert, this.strength());
  }
}

// --- LineField ---
export interface LineFieldOptions extends SpatialFieldOptions {
  /** Segment start point in local/world space. @default { x: -200, y: 0, z: 0 } */
  from?: Partial<Vec3>;
  /** Segment end point in local/world space. @default { x: 200, y: 0, z: 0 } */
  to?: Partial<Vec3>;
  /** Influence radius around the line segment. @default 120 */
  radius?: number;
}

export class LineField implements Field {
  target: Node | null;
  position: Partial<Vec3>;
  from: Vec3;
  to: Vec3;
  readonly radius: NumberSignal<this>;
  invert: boolean;
  readonly strength: NumberSignal<this>;
  private falloffFn: FalloffFn;
  private local: Vec3 = { x: 0, y: 0, z: 0 };

  /**
   * Creates a new `LineField`.
   *
   * **Options**
   * - `from?`: Segment start point in local/world space. Default: `{ x: -200, y: 0, z: 0 }`
   * - `to?`: Segment end point in local/world space. Default: `{ x: 200, y: 0, z: 0 }`
   * - `radius?`: Influence radius around the line segment. Default: `120`
   * - `target?`: Optional scene node (`Null` or shape) whose transform drives this field.
   * - `position?`: Static origin offset when `target` is omitted (or local offset relative to `target`).
   * - `falloff?`: Falloff curve preset or custom function. Default: `"smooth"`
   * - `invert?`: Invert output (`1 - value`). Default: `false`
   * - `strength?`: Global strength multiplier. Default: `1`
   */
  constructor(options: LineFieldOptions = {}) {
    this.target = options.target ?? null;
    this.position = options.position ?? {};
    this.from = { x: options.from?.x ?? -200, y: options.from?.y ?? 0, z: options.from?.z ?? 0 };
    this.to = { x: options.to?.x ?? 200, y: options.to?.y ?? 0, z: options.to?.z ?? 0 };
    this.radius = createNumberSignal<this>(options.radius ?? 120, this);
    this.invert = options.invert ?? false;
    this.strength = createNumberSignal<this>(options.strength ?? 1, this);
    this.falloffFn = resolveFalloff(options.falloff ?? "smooth");
  }

  sample(position: Vec3, _context: EvaluationContext): number {
    void _context;
    toLocalPoint(position, this.target, this.position, this.local);
    const abx = this.to.x - this.from.x;
    const aby = this.to.y - this.from.y;
    const abz = this.to.z - this.from.z;
    const apx = this.local.x - this.from.x;
    const apy = this.local.y - this.from.y;
    const apz = this.local.z - this.from.z;
    const lenSq = abx * abx + aby * aby + abz * abz;
    const t = lenSq > 1e-8 ? clamp01((apx * abx + apy * aby + apz * abz) / lenSq) : 0;
    const dx = apx - abx * t;
    const dy = apy - aby * t;
    const dz = apz - abz * t;
    const d = Math.hypot(dx, dy, dz);
    const raw = 1 - d / Math.max(1e-6, this.radius());
    return finalizeInfluence(raw, this.falloffFn, this.invert, this.strength());
  }
}

// --- GradientField ---
export interface GradientFieldOptions extends SpatialFieldOptions {
  /** Gradient direction angle in degrees (`0` = +X left-to-right). @default 0 */
  angle?: number;
  /** Span length in world units across which influence ramps `0 → 1`. @default 600 */
  length?: number;
}

export class GradientField implements Field {
  target: Node | null;
  position: Partial<Vec3>;
  readonly angle: NumberSignal<this>;
  readonly length: NumberSignal<this>;
  invert: boolean;
  readonly strength: NumberSignal<this>;
  private falloffFn: FalloffFn;
  private local: Vec3 = { x: 0, y: 0, z: 0 };

  /**
   * Creates a new `GradientField`.
   *
   * **Options**
   * - `angle?`: Gradient direction angle in degrees (`0` = +X left-to-right). Default: `0`
   * - `length?`: Span length in world units across which influence ramps `0 → 1`. Default: `600`
   * - `target?`: Optional scene node (`Null` or shape) whose transform drives this field.
   * - `position?`: Static origin offset when `target` is omitted (or local offset relative to `target`).
   * - `falloff?`: Falloff curve preset or custom function. Default: `"smooth"`
   * - `invert?`: Invert output (`1 - value`). Default: `false`
   * - `strength?`: Global strength multiplier. Default: `1`
   */
  constructor(options: GradientFieldOptions = {}) {
    this.target = options.target ?? null;
    this.position = options.position ?? {};
    this.angle = createNumberSignal<this>(options.angle ?? 0, this);
    this.length = createNumberSignal<this>(options.length ?? 600, this);
    this.invert = options.invert ?? false;
    this.strength = createNumberSignal<this>(options.strength ?? 1, this);
    this.falloffFn = resolveFalloff(options.falloff ?? "linear");
  }

  sample(position: Vec3, _context: EvaluationContext): number {
    void _context;
    toLocalPoint(position, this.target, this.position, this.local);
    const rad = (this.angle() * Math.PI) / 180;
    const proj = this.local.x * Math.cos(rad) + this.local.y * Math.sin(rad);
    const raw = proj / Math.max(1e-6, this.length()) + 0.5;
    return finalizeInfluence(raw, this.falloffFn, this.invert, this.strength());
  }
}

// --- NoiseField ---
export interface NoiseFieldOptions {
  /** Spatial frequency scale (smaller = broader waves). @default 0.004 */
  scale?: number;
  /** Temporal animation speed. @default 0.35 */
  speed?: number;
  /** Enable or freeze temporal animation. @default true */
  animate?: boolean;
  /** Seamless circular loop duration in seconds (`0` = infinite scroll). @default 0 */
  loopPeriod?: number;
  /** Domain offset shifting the noise pattern. @default { x: 0, y: 0, z: 0 } */
  offset?: Partial<Vec3>;
  /** FBM octaves (`1..8`). @default 3 */
  octaves?: number;
  /** Frequency multiplier per octave. @default 2.02 */
  lacunarity?: number;
  /** Amplitude decay per octave (`0..1`). @default 0.5 */
  persistence?: number;
  /** Deterministic PRNG seed. @default 1337 */
  seed?: number;
  /** Ridge multifractal shaping (`1 - |2n - 1|`) for sharp crests. @default false */
  ridge?: boolean;
  /** Additive brightness bias before clamping (`-1..1`). @default 0 */
  bias?: number;
  /** Contrast power curve (`1` = neutral). @default 1 */
  contrast?: number;
  /** Global strength multiplier. @default 1 */
  strength?: number;
  /** Invert output (`1 - value`). @default false */
  invert?: boolean;
  /** Sampling plane (`"xy"` for 2D, `"xz"` for 3D ground/wave grids). @default "xy" */
  plane?: "xy" | "xz";
  /** Falloff curve preset or custom function. @default "linear" */
  falloff?: FalloffInput;
}

export class NoiseField implements Field {
  readonly scale: NumberSignal<this>;
  readonly speed: NumberSignal<this>;
  animate: boolean;
  readonly loopPeriod: NumberSignal<this>;
  offset: Partial<Vec3>;
  readonly octaves: NumberSignal<this>;
  readonly lacunarity: NumberSignal<this>;
  readonly persistence: NumberSignal<this>;
  readonly seed: NumberSignal<this>;
  ridge: boolean;
  readonly bias: NumberSignal<this>;
  readonly contrast: NumberSignal<this>;
  readonly strength: NumberSignal<this>;
  invert: boolean;
  plane: "xy" | "xz";
  private falloffFn: FalloffFn;

  /**
   * Creates a new `NoiseField`.
   *
   * **Options**
   * - `scale?`: Spatial frequency scale (smaller = broader waves). Default: `0.004`
   * - `speed?`: Temporal animation speed. Default: `0.35`
   * - `animate?`: Enable or freeze temporal animation. Default: `true`
   * - `loopPeriod?`: Seamless circular loop duration in seconds (`0` = infinite scroll). Default: `0`
   * - `offset?`: Domain offset shifting the noise pattern. Default: `{ x: 0, y: 0, z: 0 }`
   * - `octaves?`: FBM octaves (`1..8`). Default: `3`
   * - `lacunarity?`: Frequency multiplier per octave. Default: `2.02`
   * - `persistence?`: Amplitude decay per octave (`0..1`). Default: `0.5`
   * - `seed?`: Deterministic PRNG seed. Default: `1337`
   * - `ridge?`: Ridge multifractal shaping (`1 - |2n - 1|`) for sharp crests. Default: `false`
   * - `bias?`: Additive brightness bias before clamping (`-1..1`). Default: `0`
   * - `contrast?`: Contrast power curve (`1` = neutral). Default: `1`
   * - `strength?`: Global strength multiplier. Default: `1`
   * - `invert?`: Invert output (`1 - value`). Default: `false`
   * - `plane?`: Sampling plane (`"xy"` for 2D, `"xz"` for 3D ground/wave grids). Default: `"xy"`
   * - `falloff?`: Falloff curve preset or custom function. Default: `"linear"`
   */
  constructor(options: NoiseFieldOptions = {}) {
    this.scale = createNumberSignal<this>(options.scale ?? 0.004, this);
    this.speed = createNumberSignal<this>(options.speed ?? 0.35, this);
    this.animate = options.animate ?? true;
    this.loopPeriod = createNumberSignal<this>(options.loopPeriod ?? 0, this);
    this.offset = options.offset ?? {};
    this.octaves = createNumberSignal<this>(options.octaves ?? 3, this);
    this.lacunarity = createNumberSignal<this>(options.lacunarity ?? 2.02, this);
    this.persistence = createNumberSignal<this>(options.persistence ?? 0.5, this);
    this.seed = createNumberSignal<this>(options.seed ?? 1337, this);
    this.ridge = options.ridge ?? false;
    this.bias = createNumberSignal<this>(options.bias ?? 0, this);
    this.contrast = createNumberSignal<this>(options.contrast ?? 1, this);
    this.strength = createNumberSignal<this>(options.strength ?? 1, this);
    this.invert = options.invert ?? false;
    this.plane = options.plane ?? "xy";
    this.falloffFn = resolveFalloff(options.falloff ?? "linear");
  }

  sample(position: Vec3, context: EvaluationContext): number {
    let tx = this.offset.x ?? 0;
    let ty = this.offset.y ?? 0;
    const speed = this.speed();
    const loopPeriod = this.loopPeriod();
    if (this.animate) {
      if (loopPeriod > 0) {
        const angle = (context.time / loopPeriod) * Math.PI * 2;
        const r = speed * 2;
        tx += Math.cos(angle) * r;
        ty += Math.sin(angle) * r;
      } else {
        const t = context.time * speed;
        tx += t;
        ty -= t * 0.65;
      }
    }
    const scale = this.scale();
    const sy = this.plane === "xz" ? position.z : position.y;
    let n = fbm2D(
      position.x * scale + tx,
      sy * scale + ty,
      this.seed(),
      this.octaves(),
      this.lacunarity(),
      this.persistence(),
    );
    if (this.ridge) {
      n = 1 - Math.abs(n * 2 - 1);
    }
    n = clamp01(n + this.bias());
    const contrast = this.contrast();
    const shaped = contrast !== 1 ? Math.pow(n, Math.max(0.05, contrast)) : n;
    return finalizeInfluence(shaped, this.falloffFn, this.invert, this.strength());
  }
}

// --- WaveField ---
export interface WaveFieldOptions extends SpatialFieldOptions {
  /** Wave propagation mode (`"radial"` ripple or `"linear"` traveling wave). @default "radial" */
  mode?: "radial" | "linear";
  /** Wavelength in world units. @default 180 */
  wavelength?: number;
  /** Wave speed in cycles per second. @default 1.2 */
  speed?: number;
  /** Linear wave direction in degrees (ignored when `mode === "radial"`). @default 0 */
  angle?: number;
  /** Optional damping radius (`0` = infinite wave). @default 0 */
  dampingRadius?: number;
  /** Sampling plane (`"xy"` for 2D, `"xz"` for 3D ground/wave grids). @default "xy" */
  plane?: "xy" | "xz";
}

export class WaveField implements Field {
  target: Node | null;
  position: Partial<Vec3>;
  mode: "radial" | "linear";
  readonly wavelength: NumberSignal<this>;
  readonly speed: NumberSignal<this>;
  readonly angle: NumberSignal<this>;
  readonly dampingRadius: NumberSignal<this>;
  plane: "xy" | "xz";
  invert: boolean;
  readonly strength: NumberSignal<this>;
  private falloffFn: FalloffFn;
  private local: Vec3 = { x: 0, y: 0, z: 0 };

  /**
   * Creates a new `WaveField`.
   *
   * **Options**
   * - `mode?`: Wave propagation mode (`"radial"` ripple or `"linear"` traveling wave). Default: `"radial"`
   * - `wavelength?`: Wavelength in world units. Default: `180`
   * - `speed?`: Wave speed in cycles per second. Default: `1.2`
   * - `angle?`: Linear wave direction in degrees (ignored when `mode === "radial"`). Default: `0`
   * - `dampingRadius?`: Optional damping radius (`0` = infinite wave). Default: `0`
   * - `plane?`: Sampling plane (`"xy"` for 2D, `"xz"` for 3D ground/wave grids). Default: `"xy"`
   * - `target?`: Optional scene node (`Null` or shape) whose transform drives this field.
   * - `position?`: Static origin offset when `target` is omitted (or local offset relative to `target`).
   * - `falloff?`: Falloff curve preset or custom function. Default: `"smooth"`
   * - `invert?`: Invert output (`1 - value`). Default: `false`
   * - `strength?`: Global strength multiplier. Default: `1`
   */
  constructor(options: WaveFieldOptions = {}) {
    this.target = options.target ?? null;
    this.position = options.position ?? {};
    this.mode = options.mode ?? "radial";
    this.wavelength = createNumberSignal<this>(options.wavelength ?? 180, this);
    this.speed = createNumberSignal<this>(options.speed ?? 1.2, this);
    this.angle = createNumberSignal<this>(options.angle ?? 0, this);
    this.dampingRadius = createNumberSignal<this>(options.dampingRadius ?? 0, this);
    this.plane = options.plane ?? "xy";
    this.invert = options.invert ?? false;
    this.strength = createNumberSignal<this>(options.strength ?? 1, this);
    this.falloffFn = resolveFalloff(options.falloff ?? "linear");
  }

  sample(position: Vec3, context: EvaluationContext): number {
    toLocalPoint(position, this.target, this.position, this.local);
    const py = this.plane === "xz" ? this.local.z : this.local.y;
    let dist: number;
    if (this.mode === "linear") {
      const rad = (this.angle() * Math.PI) / 180;
      dist = this.local.x * Math.cos(rad) + py * Math.sin(rad);
    } else {
      dist = Math.hypot(this.local.x, py);
    }
    const phase = (dist / Math.max(1e-4, this.wavelength()) - context.time * this.speed()) * Math.PI * 2;
    let raw = Math.sin(phase) * 0.5 + 0.5;
    const dampR = this.dampingRadius();
    if (dampR > 0) {
      const damp = clamp01(1 - Math.abs(dist) / dampR);
      raw *= damp;
    }
    return finalizeInfluence(raw, this.falloffFn, this.invert, this.strength());
  }
}

// --- CurveField ---
export interface CurveFieldOptions extends SpatialFieldOptions {
  /** Ordered polyline control points defining the curve. */
  points: Vec3[];
  /** Influence radius around the curve. @default 100 */
  radius?: number;
}

export class CurveField implements Field {
  target: Node | null;
  position: Partial<Vec3>;
  points: Vec3[];
  readonly radius: NumberSignal<this>;
  invert: boolean;
  readonly strength: NumberSignal<this>;
  private falloffFn: FalloffFn;
  private local: Vec3 = { x: 0, y: 0, z: 0 };

  /**
   * Creates a new `CurveField`.
   *
   * **Options**
   * - `points`: Ordered polyline control points defining the curve.
   * - `radius?`: Influence radius around the curve. Default: `100`
   * - `target?`: Optional scene node (`Null` or shape) whose transform drives this field.
   * - `position?`: Static origin offset when `target` is omitted (or local offset relative to `target`).
   * - `falloff?`: Falloff curve preset or custom function. Default: `"smooth"`
   * - `invert?`: Invert output (`1 - value`). Default: `false`
   * - `strength?`: Global strength multiplier. Default: `1`
   */
  constructor(options: CurveFieldOptions) {
    this.target = options.target ?? null;
    this.position = options.position ?? {};
    this.points = options.points;
    this.radius = createNumberSignal<this>(options.radius ?? 100, this);
    this.invert = options.invert ?? false;
    this.strength = createNumberSignal<this>(options.strength ?? 1, this);
    this.falloffFn = resolveFalloff(options.falloff ?? "smooth");
  }

  sample(position: Vec3, _context: EvaluationContext): number {
    void _context;
    if (this.points.length === 0) return 0;
    toLocalPoint(position, this.target, this.position, this.local);
    let minD = Infinity;
    if (this.points.length === 1) {
      const p = this.points[0];
      minD = Math.hypot(this.local.x - p.x, this.local.y - p.y, this.local.z - p.z);
    } else {
      for (let i = 0; i < this.points.length - 1; i++) {
        const a = this.points[i];
        const b = this.points[i + 1];
        const abx = b.x - a.x;
        const aby = b.y - a.y;
        const abz = b.z - a.z;
        const apx = this.local.x - a.x;
        const apy = this.local.y - a.y;
        const apz = this.local.z - a.z;
        const lenSq = abx * abx + aby * aby + abz * abz;
        const t = lenSq > 1e-8 ? clamp01((apx * abx + apy * aby + apz * abz) / lenSq) : 0;
        const d = Math.hypot(apx - abx * t, apy - aby * t, apz - abz * t);
        if (d < minD) minD = d;
      }
    }
    const raw = 1 - minD / Math.max(1e-6, this.radius());
    return finalizeInfluence(raw, this.falloffFn, this.invert, this.strength());
  }
}

// --- CustomField ---
export interface CustomFieldOptions {
  /** User-defined mathematical field sampler (typically returning `[0, 1]`). */
  sample: (position: Vec3, context: EvaluationContext) => number;
  /** Clamp result to `[0, 1]`. @default true */
  clamp?: boolean;
  /** Invert output (`1 - value`). @default false */
  invert?: boolean;
  /** Optional falloff curve applied after sampling. @default "linear" */
  falloff?: FalloffInput;
  /** Strength multiplier. @default 1 */
  strength?: number;
}

export class CustomField implements Field {
  private sampler: (position: Vec3, context: EvaluationContext) => number;
  clamp: boolean;
  invert: boolean;
  readonly strength: NumberSignal<this>;
  private falloffFn: FalloffFn;

  /**
   * Creates a new `CustomField`.
   *
   * **Options**
   * - `sample`: User-defined mathematical field sampler (typically returning `[0, 1]`).
   * - `clamp?`: Clamp result to `[0, 1]`. Default: `true`
   * - `invert?`: Invert output (`1 - value`). Default: `false`
   * - `falloff?`: Optional falloff curve applied after sampling. Default: `"linear"`
   * - `strength?`: Strength multiplier. Default: `1`
   */
  constructor(options: CustomFieldOptions) {
    this.sampler = options.sample;
    this.clamp = options.clamp ?? true;
    this.invert = options.invert ?? false;
    this.strength = createNumberSignal<this>(options.strength ?? 1, this);
    this.falloffFn = resolveFalloff(options.falloff ?? "linear");
  }

  sample(position: Vec3, context: EvaluationContext): number {
    let v = this.sampler(position, context);
    if (this.clamp) v = clamp01(v);
    v = this.falloffFn(v);
    if (this.invert) v = 1 - v;
    v *= this.strength();
    return this.clamp ? clamp01(v) : v;
  }
}

// --- FieldStack ---
export type FieldCombineOp =
  | "add"
  | "subtract"
  | "multiply"
  | "min"
  | "max"
  | "invert"
  | "custom";

interface FieldLayer {
  field: Field | null;
  op: FieldCombineOp;
  weight: number;
  blend?: (current: number, incoming: number) => number;
}

/**
 * Combines multiple `Field`s sequentially using `add`, `subtract`, `multiply`,
 * `min`, `max`, `invert`, or custom blend functions.
 * Implements `Field` itself so it can be passed anywhere a normal field is accepted.
 */
export class FieldStack implements Field {
  private layers: FieldLayer[] = [];

  add(field: Field, weight = 1): this {
    this.layers.push({ field, op: "add", weight });
    return this;
  }

  subtract(field: Field, weight = 1): this {
    this.layers.push({ field, op: "subtract", weight });
    return this;
  }

  multiply(field: Field, weight = 1): this {
    this.layers.push({ field, op: "multiply", weight });
    return this;
  }

  min(field: Field, weight = 1): this {
    this.layers.push({ field, op: "min", weight });
    return this;
  }

  max(field: Field, weight = 1): this {
    this.layers.push({ field, op: "max", weight });
    return this;
  }

  invert(): this {
    this.layers.push({ field: null, op: "invert", weight: 1 });
    return this;
  }

  blend(field: Field, fn: (current: number, incoming: number) => number, weight = 1): this {
    this.layers.push({ field, op: "custom", weight, blend: fn });
    return this;
  }

  clear(): this {
    this.layers.length = 0;
    return this;
  }

  sample(position: Vec3, context: EvaluationContext): number {
    let acc = 0;
    for (let i = 0; i < this.layers.length; i++) {
      const layer = this.layers[i];
      if (layer.op === "invert") {
        acc = 1 - clamp01(acc);
        continue;
      }
      if (!layer.field) continue;
      const incoming = layer.field.sample(position, context) * layer.weight;
      switch (layer.op) {
        case "add":
          acc = clamp01(acc + incoming);
          break;
        case "subtract":
          acc = clamp01(acc - incoming);
          break;
        case "multiply":
          acc = i === 0 ? clamp01(incoming) : clamp01(acc * incoming);
          break;
        case "min":
          acc = i === 0 ? clamp01(incoming) : Math.min(acc, clamp01(incoming));
          break;
        case "max":
          acc = Math.max(acc, clamp01(incoming));
          break;
        case "custom":
          acc = layer.blend ? clamp01(layer.blend(acc, incoming)) : acc;
          break;
      }
    }
    return clamp01(acc);
  }
}
