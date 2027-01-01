import { clamp01 } from "../animation/easing";
import { Color, SolidColorInput } from "../core/Color";
import { Field } from "./fields";
import { ColorTuple, EvaluationContext, ItemState, Vec3 } from "./state";

export type EffectBlend =
  | "replace"
  | "add"
  | "multiply"
  | "min"
  | "max"
  | "custom";

export interface EffectContext extends EvaluationContext {
  readonly index: number;
  readonly row: number;
  readonly col: number;
  readonly count: number;
  readonly basePosition: Vec3;
  readonly position: Vec3;
}

export interface EffectOptions {
  /** Optional field controlling per-item influence `[0..1]`. When omitted, full strength `1` is used. */
  field?: Field | null;
  /** Global effect multiplier. @default 1 */
  strength?: number;
  /** Blending mode applied when combining with previous effects. @default "replace" */
  blend?: EffectBlend;
  /** Optional custom blend function when `blend === "custom"`. */
  blendFn?: (current: number, target: number, weight: number) => number;
  /** Whether this effect is active. @default true */
  enabled?: boolean;

  // --- Predefined property deltas / targets ---
  position?: Partial<Vec3>;
  rotation?: number | Partial<Vec3>;
  scale?: number | Partial<Vec3>;
  color?: SolidColorInput;
  opacity?: number;

  /** Custom per-item effect callback receiving evaluated `item`, field `strength`, and `context`. */
  apply?: (item: ItemState, strength: number, context: EffectContext) => void;
}

/** Deterministic mathematical blend between `current` and `target` weighted by `w ∈ [0, 1]`. */
export function blendNumber(
  current: number,
  target: number,
  w: number,
  mode: EffectBlend = "replace",
  customFn?: (current: number, target: number, weight: number) => number,
): number {
  const weight = clamp01(w);
  if (weight <= 0) return current;
  switch (mode) {
    case "add":
      return current + target * weight;
    case "multiply":
      return current * (1 + (target - 1) * weight);
    case "min":
      return Math.min(current, current + (target - current) * weight);
    case "max":
      return Math.max(current, current + (target - current) * weight);
    case "custom":
      return customFn ? customFn(current, target, weight) : current + (target - current) * weight;
    case "replace":
    default:
      return current + (target - current) * weight;
  }
}

/**
 * Procedural Effect that modifies an `ItemState` based on a `Field`'s sampled influence.
 * Never mutates base properties — always operates on evaluated properties reset each frame.
 */
export class Effect {
  field: Field | null;
  strength: number;
  blend: EffectBlend;
  blendFn?: (current: number, target: number, weight: number) => number;
  enabled: boolean;

  position?: Partial<Vec3>;
  rotation?: number | Partial<Vec3>;
  scale?: number | Partial<Vec3>;
  color?: ColorTuple;
  opacity?: number;
  applyFn?: (item: ItemState, strength: number, context: EffectContext) => void;

  /**
   * Creates a new `Effect`.
   *
   * **Options**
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
    this.field = options.field ?? null;
    this.strength = options.strength ?? 1;
    this.blend = options.blend ?? "replace";
    this.blendFn = options.blendFn;
    this.enabled = options.enabled ?? true;

    this.position = options.position;
    this.rotation = options.rotation;
    this.scale = options.scale;
    this.color = options.color ? [...Color.toRGBA(options.color)] : undefined;
    this.opacity = options.opacity;
    this.applyFn = options.apply;
  }

  /** Evaluates this effect on a single `ItemState`. */
  evaluate(item: ItemState, context: EvaluationContext): void {
    if (!this.enabled) return;
    const raw = this.field ? this.field.sample(item.basePosition, context) : 1;
    const w = clamp01(raw * this.strength);
    if (w <= 0) return;

    if (this.position) {
      if (this.position.x !== undefined) {
        item.position.x = blendNumber(item.position.x, this.position.x, w, this.blend, this.blendFn);
      }
      if (this.position.y !== undefined) {
        item.position.y = blendNumber(item.position.y, this.position.y, w, this.blend, this.blendFn);
      }
      if (this.position.z !== undefined) {
        item.position.z = blendNumber(item.position.z, this.position.z, w, this.blend, this.blendFn);
      }
    }

    if (this.rotation !== undefined) {
      if (typeof this.rotation === "number") {
        item.rotation.z = blendNumber(item.rotation.z, this.rotation, w, this.blend, this.blendFn);
      } else {
        if (this.rotation.x !== undefined) {
          item.rotation.x = blendNumber(item.rotation.x, this.rotation.x, w, this.blend, this.blendFn);
        }
        if (this.rotation.y !== undefined) {
          item.rotation.y = blendNumber(item.rotation.y, this.rotation.y, w, this.blend, this.blendFn);
        }
        if (this.rotation.z !== undefined) {
          item.rotation.z = blendNumber(item.rotation.z, this.rotation.z, w, this.blend, this.blendFn);
        }
      }
    }

    if (this.scale !== undefined) {
      if (typeof this.scale === "number") {
        item.scale.x = blendNumber(item.scale.x, this.scale, w, this.blend, this.blendFn);
        item.scale.y = blendNumber(item.scale.y, this.scale, w, this.blend, this.blendFn);
        item.scale.z = blendNumber(item.scale.z, this.scale, w, this.blend, this.blendFn);
      } else {
        if (this.scale.x !== undefined) {
          item.scale.x = blendNumber(item.scale.x, this.scale.x, w, this.blend, this.blendFn);
        }
        if (this.scale.y !== undefined) {
          item.scale.y = blendNumber(item.scale.y, this.scale.y, w, this.blend, this.blendFn);
        }
        if (this.scale.z !== undefined) {
          item.scale.z = blendNumber(item.scale.z, this.scale.z, w, this.blend, this.blendFn);
        }
      }
    }

    if (this.color) {
      item.color[0] = blendNumber(item.color[0], this.color[0], w, this.blend, this.blendFn);
      item.color[1] = blendNumber(item.color[1], this.color[1], w, this.blend, this.blendFn);
      item.color[2] = blendNumber(item.color[2], this.color[2], w, this.blend, this.blendFn);
      item.color[3] = blendNumber(item.color[3], this.color[3], w, this.blend, this.blendFn);
    }

    if (this.opacity !== undefined) {
      item.opacity = clamp01(blendNumber(item.opacity, this.opacity, w, this.blend, this.blendFn));
    }

    if (this.applyFn) {
      this.applyFn(item, raw * this.strength, {
        ...context,
        index: item.index,
        row: item.row,
        col: item.col,
        count: item.count,
        basePosition: item.basePosition,
        position: item.position,
      });
    }
  }
}
