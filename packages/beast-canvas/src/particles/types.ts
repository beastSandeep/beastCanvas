import type { Node } from "../shapes/Node";

export type ForceFieldKind =
  | "attractor"
  | "repulsor"
  | "vortex"
  | "turbulence"
  | "drag"
  | "gravity"
  | "wind"
  | "boxBounds"
  | "friction";

export const FORCE_KIND_ID: Record<ForceFieldKind, number> = {
  attractor: 0,
  repulsor: 1,
  vortex: 2,
  turbulence: 3,
  drag: 4,
  gravity: 5,
  wind: 6,
  boxBounds: 7,
  friction: 8,
};

export interface ParticleForceFieldOptions {
  /** Force behavior type. */
  kind: ForceFieldKind;
  /** Optional world-space center `[x, y, z]`. @default [0, 0, 0] */
  position?: [number, number, number];
  /** Optional scene `Node` / `Null` whose world position drives this force automatically. */
  target?: Node | null;
  /** Direction vector for `"vortex"` (axis), `"gravity"`, or `"wind"`. @default [0, 1, 0] */
  direction?: [number, number, number];
  /** Force intensity multiplier. @default 120 */
  strength?: number;
  /** Influence radius in world units (0 = infinite / global force). @default 420 */
  radius?: number;
  /** Attenuation exponent (`1` = linear, `2` = smooth inverse square). @default 1.5 */
  falloff?: number;
  /** Box half-extents for `"boxBounds"` (defaults to `radius`). */
  boxSize?: [number, number, number];
  /** Toggle this force field on/off without removing it. @default true */
  enabled?: boolean;
  /** Optional human-readable name. */
  name?: string;
}

/**
 * Dynamic force field used by `ParticleSystem` (WebGPU compute shader & WebGL2 fallback).
 *
 * Supports live position/strength/radius tweaking and optional `target: Null` tracking.
 */
export class ParticleForceField {
  readonly kind: ForceFieldKind;
  name: string;
  position: [number, number, number];
  target: Node | null;
  direction: [number, number, number];
  strength: number;
  radius: number;
  falloff: number;
  boxSize: [number, number, number];
  enabled: boolean;

  /**
   * Creates a new `ParticleForceField`.
   *
   * **Options**
   * - `kind`: Force behavior type.
   * - `position?`: Optional world-space center `[x, y, z]`. Default: `[0, 0, 0]`
   * - `target?`: Optional scene `Node` / `Null` whose world position drives this force automatically.
   * - `direction?`: Direction vector for `"vortex"` (axis), `"gravity"`, or `"wind"`. Default: `[0, 1, 0]`
   * - `strength?`: Force intensity multiplier. Default: `120`
   * - `radius?`: Influence radius in world units (0 = infinite / global force). Default: `420`
   * - `falloff?`: Attenuation exponent (`1` = linear, `2` = smooth inverse square). Default: `1.5`
   * - `boxSize?`: Box half-extents for `"boxBounds"` (defaults to `radius`).
   * - `enabled?`: Toggle this force field on/off without removing it. Default: `true`
   * - `name?`: Optional human-readable name.
   */
  constructor(options: ParticleForceFieldOptions) {
    this.kind = options.kind;
    this.name = options.name ?? options.kind;
    this.position = options.position ? [...options.position] : [0, 0, 0];
    this.target = options.target ?? null;
    this.direction = options.direction ? [...options.direction] : [0, 1, 0];
    this.strength = options.strength ?? (options.kind === "drag" ? 1.4 : 180);
    this.radius = options.radius ?? (options.kind === "gravity" || options.kind === "drag" || options.kind === "wind" ? 0 : 420);
    this.falloff = options.falloff ?? 1.5;
    this.boxSize = options.boxSize ? [...options.boxSize] : [560, 340, 360];
    this.enabled = options.enabled ?? true;
  }

  /** Resolves the active world position (from `target` if attached, otherwise `this.position`). */
  getWorldPosition(out: [number, number, number] = [0, 0, 0]): [number, number, number] {
    if (this.target) {
      out[0] = this.target.position.x();
      out[1] = this.target.position.y();
      out[2] = this.target.position.z();
    } else {
      out[0] = this.position[0];
      out[1] = this.position[1];
      out[2] = this.position[2];
    }
    return out;
  }

  setPosition(x: number, y: number, z = 0): this {
    this.position[0] = x;
    this.position[1] = y;
    this.position[2] = z;
    return this;
  }

  setDirection(x: number, y: number, z: number): this {
    this.direction[0] = x;
    this.direction[1] = y;
    this.direction[2] = z;
    return this;
  }

  setStrength(strength: number): this {
    this.strength = strength;
    return this;
  }

  setRadius(radius: number): this {
    this.radius = radius;
    return this;
  }

  setEnabled(enabled: boolean): this {
    this.enabled = enabled;
    return this;
  }
}

export type ParticleEmitterShape = "sphere" | "box" | "ring" | "point";
export type ParticleBackendMode = "auto" | "webgpu" | "webgl2";

export interface ParticleSystemOptions {
  /** Number of particles to simulate (WebGPU compute handles 10k–250k+ easily). @default 4096 */
  count?: number;
  /** Emitter shape used on initialization and respawn. @default "sphere" */
  emitter?: ParticleEmitterShape;
  /** Emitter center `[x, y, z]`. @default [0, 0, 0] */
  origin?: [number, number, number];
  /** Emitter radius (or half-extents for `"box"`). @default 260 */
  emitterRadius?: number;
  /** Initial random speed spread. @default 45 */
  initialSpeed?: number;
  /** Minimum/maximum particle lifetime in seconds. @default [2.2, 5.8] */
  lifeRange?: [number, number];
  /** Minimum/maximum billboard size in world units. @default [2.5, 6.5] */
  sizeRange?: [number, number];
  /** Start color (slow / newborn particles). @default "#38bdf8" */
  colorStart?: string;
  /** Mid-life / medium-speed color. @default "#818cf8" */
  colorMid?: string;
  /** Fast / peak-energy color. @default "#f472b6" */
  colorEnd?: string;
  /** Global simulation time scale. @default 1.0 */
  timeScale?: number;
  /** Maximum particle speed clamp (prevents tunneling / explosions). @default 650 */
  maxSpeed?: number;
  /** Deterministic PRNG seed. @default 1337 */
  seed?: number;
  /** Preferred execution backend: `"auto"` (WebGPU compute when available, else WebGL2 instanced fallback). @default "auto" */
  backend?: ParticleBackendMode;
  /** Initial force fields applied to this particle system. */
  forces?: ParticleForceField[];
  /** Automatically advance simulation inside `draw()` using real frame time. @default false */
  autoStep?: boolean;
  /** Optional debug name. */
  name?: string;
  /** Optional draw order. @default 5 */
  renderOrder?: number;
}
