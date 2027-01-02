import { clamp01, lerp } from "../animation/easing";
import { Color, SolidColorInput } from "../core/Color";
import type { Node } from "../shapes/Node";
import { Repeater } from "./Repeater";
import { Effect, EffectBlend, EffectOptions } from "./effects";
import { FalloffInput, resolveFalloff } from "./fields";
import { Field } from "./fields";
import { ColorTuple, createSeededRandom, hash2D, ItemState, Vec3 } from "./state";

interface BaseEffectorOptions {
  field?: Field | null;
  strength?: number;
  blend?: EffectBlend;
  enabled?: boolean;
}

// 1. Attractor
export interface AttractorOptions extends BaseEffectorOptions {
  target: Node;
  /** Maximum pull distance in world units. @default 120 */
  amount?: number;
  /** Soft collision shell preventing items from clipping inside the target. @default 0 */
  minDistance?: number;
  /** Pull in 3D `(x, y, z)` instead of planar `(x, y)`. @default false */
  is3D?: boolean;
}

export class Attractor extends Effect {
  /**
   * Creates a new `Attractor`.
   *
   * **Options**
   * - `target`
   * - `amount?`: Maximum pull distance in world units. Default: `120`
   * - `minDistance?`: Soft collision shell preventing items from clipping inside the target. Default: `0`
   * - `is3D?`: Pull in 3D `(x, y, z)` instead of planar `(x, y)`. Default: `false`
   * - `field?`
   * - `strength?`
   * - `blend?`
   * - `enabled?`
   */
  constructor(options: AttractorOptions) {
    const amount = options.amount ?? 120;
    const minDist = options.minDistance ?? 0;
    const is3D = options.is3D ?? false;
    super({
      ...options,
      apply: (item, strength) => {
        const tx = options.target.position.x();
        const ty = options.target.position.y();
        const tz = options.target.position.z();
        const dx = tx - item.position.x;
        const dy = ty - item.position.y;
        const dz = is3D ? tz - item.position.z : 0;
        const d = Math.hypot(dx, dy, dz) || 1e-5;
        const move = Math.min(d - minDist, amount * strength);
        if (move <= 0) return;
        item.position.x += (dx / d) * move;
        item.position.y += (dy / d) * move;
        if (is3D) item.position.z += (dz / d) * move;
      },
    });
  }
}

// 2. Repulsor
export interface RepulsorOptions extends BaseEffectorOptions {
  target: Node;
  /** Push distance in world units. @default 120 */
  amount?: number;
  /** Soft denominator damping to prevent jitter right at the center. @default 36 */
  damping?: number;
  /** Minimum exclusion radius around target. @default 0 */
  clearance?: number;
  is3D?: boolean;
}

export class Repulsor extends Effect {
  /**
   * Creates a new `Repulsor`.
   *
   * **Options**
   * - `target`
   * - `amount?`: Push distance in world units. Default: `120`
   * - `damping?`: Soft denominator damping to prevent jitter right at the center. Default: `36`
   * - `clearance?`: Minimum exclusion radius around target. Default: `0`
   * - `is3D?`
   * - `field?`
   * - `strength?`
   * - `blend?`
   * - `enabled?`
   */
  constructor(options: RepulsorOptions) {
    const amount = options.amount ?? 120;
    const damping = options.damping ?? 36;
    const clearance = options.clearance ?? 0;
    const is3D = options.is3D ?? false;
    super({
      ...options,
      apply: (item, strength) => {
        const tx = options.target.position.x();
        const ty = options.target.position.y();
        const tz = options.target.position.z();
        const dx = item.position.x - tx;
        const dy = item.position.y - ty;
        const dz = is3D ? item.position.z - tz : 0;
        const d = Math.hypot(dx, dy, dz);
        const safe = Math.hypot(d, damping);
        const push = amount * strength + Math.max(0, clearance - d);
        item.position.x += (dx / safe) * push;
        item.position.y += (dy / safe) * push;
        if (is3D) item.position.z += (dz / safe) * push;
      },
    });
  }
}

// 3. ProximityEffector
export interface ProximityEffectorOptions extends BaseEffectorOptions {
  targets: Node[];
  radius?: number;
  scale?: number;
  rotation?: number;
  color?: SolidColorInput;
  opacity?: number;
  is3D?: boolean;
}

export class ProximityEffector extends Effect {
  /**
   * Creates a new `ProximityEffector`.
   *
   * **Options**
   * - `targets`
   * - `radius?`
   * - `scale?`
   * - `rotation?`
   * - `color?`
   * - `opacity?`
   * - `is3D?`
   * - `field?`
   * - `strength?`
   * - `blend?`
   * - `enabled?`
   */
  constructor(options: ProximityEffectorOptions) {
    const radius = Math.max(1e-4, options.radius ?? 220);
    const targetColor = options.color ? Color.toRGBA(options.color) : null;
    const is3D = options.is3D ?? false;
    super({
      ...options,
      apply: (item, strength) => {
        let minD = Infinity;
        for (let i = 0; i < options.targets.length; i++) {
          const t = options.targets[i];
          const d = Math.hypot(
            item.basePosition.x - t.position.x(),
            item.basePosition.y - t.position.y(),
            is3D ? item.basePosition.z - t.position.z() : 0,
          );
          if (d < minD) minD = d;
        }
        const raw = clamp01(1 - minD / radius) * strength;
        const p = raw * raw * (3 - 2 * raw);
        if (p <= 0) return;
        if (options.scale !== undefined) {
          item.scale.x = lerp(item.scale.x, options.scale, p);
          item.scale.y = lerp(item.scale.y, options.scale, p);
          item.scale.z = lerp(item.scale.z, options.scale, p);
        }
        if (options.rotation !== undefined) {
          item.rotation.z = lerp(item.rotation.z, options.rotation, p);
        }
        if (targetColor) {
          item.color[0] = lerp(item.color[0], targetColor[0], p);
          item.color[1] = lerp(item.color[1], targetColor[1], p);
          item.color[2] = lerp(item.color[2], targetColor[2], p);
        }
        if (options.opacity !== undefined) {
          item.opacity = lerp(item.opacity, options.opacity, p);
        }
      },
    });
  }
}

// 4. PushEffector
export class PushEffector extends Effect {
  /**
   * Creates a new `PushEffector`.
   *
   * **Options**
   * - `field?`
   * - `strength?`
   * - `blend?`
   * - `enabled?`
   * - `direction?`
   * - `distance?`
   */
  constructor(options: BaseEffectorOptions & { direction?: Partial<Vec3>; distance?: number }) {
    const dx = options.direction?.x ?? 0;
    const dy = options.direction?.y ?? 1;
    const dz = options.direction?.z ?? 0;
    const len = Math.hypot(dx, dy, dz) || 1;
    const dist = options.distance ?? 60;
    super({
      ...options,
      apply: (item, s) => {
        item.position.x += (dx / len) * dist * s;
        item.position.y += (dy / len) * dist * s;
        item.position.z += (dz / len) * dist * s;
      },
    });
  }
}

// 5. PullEffector
export class PullEffector extends Effect {
  /**
   * Creates a new `PullEffector`.
   *
   * **Options**
   * - `field?`
   * - `strength?`
   * - `blend?`
   * - `enabled?`
   * - `point?`
   * - `factor?`
   * - `is3D?`
   */
  constructor(options: BaseEffectorOptions & { point?: Partial<Vec3>; factor?: number; is3D?: boolean }) {
    const px = options.point?.x ?? 0;
    const py = options.point?.y ?? 0;
    const pz = options.point?.z ?? 0;
    const factor = options.factor ?? 0.5;
    const is3D = options.is3D ?? false;
    super({
      ...options,
      apply: (item, s) => {
        const k = clamp01(factor * s);
        item.position.x = lerp(item.position.x, px, k);
        item.position.y = lerp(item.position.y, py, k);
        if (is3D) item.position.z = lerp(item.position.z, pz, k);
      },
    });
  }
}

// 6. ScaleEffector
export class ScaleEffector extends Effect {
  /**
   * Creates a new `ScaleEffector`.
   *
   * **Options**
   * - `field?`
   * - `strength?`
   * - `blend?`
   * - `enabled?`
   * - `scale`
   */
  constructor(options: BaseEffectorOptions & { scale: number | Partial<Vec3> }) {
    super({ ...options, scale: options.scale });
  }
}

// 7. RotationEffector
export class RotationEffector extends Effect {
  /**
   * Creates a new `RotationEffector`.
   *
   * **Options**
   * - `field?`
   * - `strength?`
   * - `blend?`
   * - `enabled?`
   * - `rotation`
   */
  constructor(options: BaseEffectorOptions & { rotation: number | Partial<Vec3> }) {
    super({ ...options, rotation: options.rotation });
  }
}

// 8. ColorEffector
export interface ColorEffectorOptions extends BaseEffectorOptions {
  /** Gradient color stops blended across field strength `0..1`. */
  stops: SolidColorInput[];
}

export class ColorEffector extends Effect {
  /**
   * Creates a new `ColorEffector`.
   *
   * **Options**
   * - `stops`: Gradient color stops blended across field strength `0..1`.
   * - `field?`
   * - `strength?`
   * - `blend?`
   * - `enabled?`
   */
  constructor(options: ColorEffectorOptions) {
    const rgbaStops: ColorTuple[] = options.stops.map((s) => [...Color.toRGBA(s)]);
    super({
      ...options,
      apply: (item, strength) => {
        if (rgbaStops.length === 0) return;
        const t = clamp01(strength);
        if (rgbaStops.length === 1) {
          item.color[0] = rgbaStops[0][0];
          item.color[1] = rgbaStops[0][1];
          item.color[2] = rgbaStops[0][2];
          item.color[3] = rgbaStops[0][3];
          return;
        }
        const scaled = t * (rgbaStops.length - 1);
        const idx = Math.min(rgbaStops.length - 2, Math.floor(scaled));
        const localT = scaled - idx;
        const a = rgbaStops[idx];
        const b = rgbaStops[idx + 1];
        item.color[0] = lerp(a[0], b[0], localT);
        item.color[1] = lerp(a[1], b[1], localT);
        item.color[2] = lerp(a[2], b[2], localT);
        item.color[3] = lerp(a[3], b[3], localT);
      },
    });
  }
}

// 9. RandomEffector (deterministic seeded per-item offsets)
export interface RandomEffectorOptions extends BaseEffectorOptions {
  seed?: number;
  position?: Partial<Vec3>;
  rotation?: number | Partial<Vec3>;
  scale?: number;
  opacity?: number;
}

export class RandomEffector extends Effect {
  /**
   * Creates a new `RandomEffector`.
   *
   * **Options**
   * - `seed?`
   * - `position?`
   * - `rotation?`
   * - `scale?`
   * - `opacity?`
   * - `field?`
   * - `strength?`
   * - `blend?`
   * - `enabled?`
   */
  constructor(options: RandomEffectorOptions = {}) {
    const seed = options.seed ?? 1337;
    const rngCheck = createSeededRandom(seed);
    void rngCheck;
    super({
      ...options,
      apply: (item, s) => {
        const rx = hash2D(item.index, 1, seed) * 2 - 1;
        const ry = hash2D(item.index, 2, seed) * 2 - 1;
        const rz = hash2D(item.index, 3, seed) * 2 - 1;
        if (options.position) {
          item.position.x += rx * (options.position.x ?? 0) * s;
          item.position.y += ry * (options.position.y ?? 0) * s;
          item.position.z += rz * (options.position.z ?? 0) * s;
        }
        if (options.rotation !== undefined) {
          if (typeof options.rotation === "number") {
            item.rotation.z += rz * options.rotation * s;
          } else {
            item.rotation.x += rx * (options.rotation.x ?? 0) * s;
            item.rotation.y += ry * (options.rotation.y ?? 0) * s;
            item.rotation.z += rz * (options.rotation.z ?? 0) * s;
          }
        }
        if (options.scale !== undefined) {
          const factor = Math.max(0, 1 + (hash2D(item.index, 4, seed) * 2 - 1) * options.scale * s);
          item.scale.x *= factor;
          item.scale.y *= factor;
          item.scale.z *= factor;
        }
        if (options.opacity !== undefined) {
          item.opacity = clamp01(item.opacity + (hash2D(item.index, 5, seed) * 2 - 1) * options.opacity * s);
        }
      },
    });
  }
}

// 10. PlainEffector (classic Cinema 4D uniform transform/color effector)
export class PlainEffector extends Effect {
  /**
   * Creates a new `PlainEffector`.
   *
   * **Inherited from `EffectOptions`**
   * - `field?`: Optional field controlling per-item influence `[0..1]`. When omitted, full strength `1` is used.
   * - `strength?`: Global effect multiplier. Default: `1`
   * - `blend?`: Blending mode applied when combining with previous effects. Default: `"replace"`
   * - `blendFn?`: Optional custom blend function when `blend === "custom"`.
   * - `enabled?`: Whether this effect is active. Default: `true`
   * - `position?`
   * - `rotation?`
   * - `scale?`
   * - `color?`
   * - `opacity?`
   * - `apply?`: Custom per-item effect callback receiving evaluated `item`, field `strength`, and `context`.
   */
  constructor(options: EffectOptions = {}) {
    super(options);
  }
}

// 11. DelayEffector (deterministic time-shifted / damped wave response)
export interface DelayEffectorOptions extends BaseEffectorOptions {
  /** Time lag in seconds per unit normalized index. @default 0.35 */
  delay?: number;
  /** Target vertical offset or custom response callback. */
  callback?: (item: ItemState, delayedTime: number, strength: number) => void;
  /** Simple vertical oscillation amplitude when `callback` is omitted. @default 40 */
  amplitude?: number;
  frequency?: number;
}

export class DelayEffector extends Effect {
  /**
   * Creates a new `DelayEffector`.
   *
   * **Options**
   * - `delay?`: Time lag in seconds per unit normalized index. Default: `0.35`
   * - `callback?`: Target vertical offset or custom response callback.
   * - `amplitude?`: Simple vertical oscillation amplitude when `callback` is omitted. Default: `40`
   * - `frequency?`
   * - `field?`
   * - `strength?`
   * - `blend?`
   * - `enabled?`
   */
  constructor(options: DelayEffectorOptions = {}) {
    const delay = options.delay ?? 0.35;
    const amp = options.amplitude ?? 40;
    const freq = options.frequency ?? 2;
    super({
      ...options,
      apply: (item, strength, ctx) => {
        const u = item.count > 1 ? item.index / (item.count - 1) : 0;
        const delayedTime = Math.max(0, ctx.time - u * delay);
        if (options.callback) {
          options.callback(item, delayedTime, strength);
        } else {
          item.position.y += Math.sin(delayedTime * freq * Math.PI * 2) * amp * strength;
        }
      },
    });
  }
}

// 12. StepEffector (maps normalized item index through a falloff curve)
export interface StepEffectorOptions extends BaseEffectorOptions {
  falloff?: FalloffInput;
  scale?: number;
  rotation?: number;
  position?: Partial<Vec3>;
  opacity?: number;
}

export class StepEffector extends Effect {
  /**
   * Creates a new `StepEffector`.
   *
   * **Options**
   * - `falloff?`
   * - `scale?`
   * - `rotation?`
   * - `position?`
   * - `opacity?`
   * - `field?`
   * - `strength?`
   * - `blend?`
   * - `enabled?`
   */
  constructor(options: StepEffectorOptions = {}) {
    const curve = resolveFalloff(options.falloff ?? "linear");
    super({
      ...options,
      apply: (item, s) => {
        const u = item.count > 1 ? item.index / (item.count - 1) : 0;
        const w = curve(u) * s;
        if (options.scale !== undefined) {
          const k = lerp(1, options.scale, w);
          item.scale.x *= k;
          item.scale.y *= k;
          item.scale.z *= k;
        }
        if (options.rotation !== undefined) {
          item.rotation.z += options.rotation * w;
        }
        if (options.position) {
          item.position.x += (options.position.x ?? 0) * w;
          item.position.y += (options.position.y ?? 0) * w;
          item.position.z += (options.position.z ?? 0) * w;
        }
        if (options.opacity !== undefined) {
          item.opacity = clamp01(lerp(item.opacity, options.opacity, w));
        }
      },
    });
  }
}

// 13. ShaderEffector (maps any procedural Field/Noise sampler into transforms & opacity)
export interface ShaderEffectorOptions extends BaseEffectorOptions {
  shader: Field;
  scale?: number;
  rotation?: number;
  position?: Partial<Vec3>;
  opacity?: number;
}

export class ShaderEffector extends Effect {
  /**
   * Creates a new `ShaderEffector`.
   *
   * **Options**
   * - `shader`
   * - `scale?`
   * - `rotation?`
   * - `position?`
   * - `opacity?`
   * - `field?`
   * - `strength?`
   * - `blend?`
   * - `enabled?`
   */
  constructor(options: ShaderEffectorOptions) {
    super({
      ...options,
      field: options.shader,
      scale: options.scale,
      rotation: options.rotation,
      position: options.position,
      opacity: options.opacity,
    });
  }
}

// 14. InheritanceEffector (morphs item transforms toward another Repeater arrangement!)
export interface InheritanceEffectorOptions extends BaseEffectorOptions {
  target: Repeater;
  /** Morph blend factor (`0` = source, `1` = target). @default 1 */
  morph?: number;
}

export class InheritanceEffector extends Effect {
  morph: number;
  /**
   * Creates a new `InheritanceEffector`.
   *
   * **Options**
   * - `target`
   * - `morph?`: Morph blend factor (`0` = source, `1` = target). Default: `1`
   * - `field?`
   * - `strength?`
   * - `blend?`
   * - `enabled?`
   */
  constructor(options: InheritanceEffectorOptions) {
    const selfMorph = options.morph ?? 1;
    super({
      ...options,
      apply: (item, s) => {
        const tgt = options.target.items[item.index % options.target.items.length];
        if (!tgt) return;
        const w = clamp01(this.morph * s);
        item.position.x = lerp(item.position.x, tgt.basePosition.x, w);
        item.position.y = lerp(item.position.y, tgt.basePosition.y, w);
        item.position.z = lerp(item.position.z, tgt.basePosition.z, w);
        item.rotation.x = lerp(item.rotation.x, tgt.baseRotation.x, w);
        item.rotation.y = lerp(item.rotation.y, tgt.baseRotation.y, w);
        item.rotation.z = lerp(item.rotation.z, tgt.baseRotation.z, w);
        item.scale.x = lerp(item.scale.x, tgt.baseScale.x, w);
        item.scale.y = lerp(item.scale.y, tgt.baseScale.y, w);
        item.scale.z = lerp(item.scale.z, tgt.baseScale.z, w);
      },
    });
    this.morph = selfMorph;
  }
}
