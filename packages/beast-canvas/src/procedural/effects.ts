import { clamp01, EasingFn } from "../animation/easing";
import { createNumberSignal, NumberSignal } from "../animation/signal";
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
  /** Optional identifier for `repeater.getEffect(name)`, `removeEffect(name)`, and `toggleEffect(name)`. */
  name?: string;
  /** Optional field controlling per-item influence `[0..1]`. When omitted, full strength `1` is used. */
  field?: Field | null;
  /** Global effect multiplier (callable `NumberSignal` on the `Effect` instance). @default 1 */
  strength?: number;
  /** Optional easing curve applied to the clamped influence weight `w ∈ [0, 1]`. */
  ease?: EasingFn;
  /** Blending mode applied when combining with previous effects. @default "replace" */
  blend?: EffectBlend;
  /** Optional custom blend function when `blend === "custom"`. */
  blendFn?: (current: number, target: number, weight: number) => number;
  /** Whether this effect is active. @default true */
  enabled?: boolean;
  /**
   * When `true` (default), items with effective weight `<= 0` are skipped completely.
   * Set to `false` when combining a `field` with a custom `apply()` callback that should
   * still run on resting items outside the field (with `strength = 0`).
   * @default true
   */
  skipZero?: boolean;
  /**
   * Color interpolation space used when blending `color`.
   * - `"srgb"` *(default)*: fast channel-wise blend
   * - `"oklch"`: perceptually uniform blend via `Color.lerp()`
   * @default "srgb"
   */
  colorSpace?: "srgb" | "oklch";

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

interface MutableEffectContext {
  time: number;
  frame: number;
  deltaTime: number;
  fps: number;
  width: number;
  height: number;
  index: number;
  row: number;
  col: number;
  count: number;
  basePosition: Vec3;
  position: Vec3;
}

/**
 * Procedural Effect that modifies an `ItemState` based on a `Field`'s sampled influence.
 * Never mutates base properties — always operates on evaluated properties reset each frame.
 */
export class Effect {
  name?: string;
  field: Field | null;
  /** Animatable global strength signal (`fx.strength()`, `fx.strength(0.5)`, `yield* fx.strength(1, 0.8)`). */
  readonly strength: NumberSignal<this>;
  ease?: EasingFn;
  blend: EffectBlend;
  blendFn?: (current: number, target: number, weight: number) => number;
  enabled: boolean;
  skipZero: boolean;
  colorSpace: "srgb" | "oklch";

  position?: Partial<Vec3>;
  rotation?: number | Partial<Vec3>;
  scale?: number | Partial<Vec3>;
  color?: ColorTuple;
  opacity?: number;
  applyFn?: (item: ItemState, strength: number, context: EffectContext) => void;

  /** Reusable scratch context to avoid allocating a new object per tile per frame. */
  private readonly scratchCtx: MutableEffectContext = {
    time: 0,
    frame: 0,
    deltaTime: 0,
    fps: 60,
    width: 1920,
    height: 1080,
    index: 0,
    row: 0,
    col: 0,
    count: 0,
    basePosition: { x: 0, y: 0, z: 0 },
    position: { x: 0, y: 0, z: 0 },
  };

  /**
   * Creates a new `Effect`.
   *
   * **Options**
   * - `name?`: Optional identifier for `getEffect(name)`, `removeEffect(name)`, and `toggleEffect(name)`.
   * - `field?`: Optional field controlling per-item influence `[0..1]`. When omitted, full strength `1` is used.
   * - `strength?`: Global effect multiplier (callable `NumberSignal`). Default: `1`
   * - `ease?`: Optional easing curve applied to the clamped influence weight `w ∈ [0, 1]`.
   * - `blend?`: Blending mode applied when combining with previous effects. Default: `"replace"`
   * - `blendFn?`: Optional custom blend function when `blend === "custom"`.
   * - `enabled?`: Whether this effect is active. Default: `true`
   * - `skipZero?`: Skip items when weight `<= 0` (set `false` to still run `apply()` on resting items). Default: `true`
   * - `colorSpace?`: `"srgb"` (fast) or `"oklch"` (perceptual) color blending. Default: `"srgb"`
   * - `position?`
   * - `rotation?`
   * - `scale?`
   * - `color?`
   * - `opacity?`
   * - `apply?`: Custom per-item effect callback receiving evaluated `item`, field `strength`, and `context`.
   */
  constructor(options: EffectOptions = {}) {
    this.name = options.name;
    this.field = options.field ?? null;
    this.strength = createNumberSignal<this>(options.strength ?? 1, this);
    this.ease = options.ease;
    this.blend = options.blend ?? "replace";
    this.blendFn = options.blendFn;
    this.enabled = options.enabled ?? true;
    this.skipZero = options.skipZero ?? true;
    this.colorSpace = options.colorSpace ?? "srgb";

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
    const strengthVal = this.strength();
    const raw = this.field ? this.field.sample(item.basePosition, context) : 1;
    const scaled = raw * strengthVal;
    const clamped = clamp01(scaled);
    const w = this.ease ? this.ease(clamped) : clamped;

    if (w <= 0 && (this.skipZero || !this.applyFn)) return;

    if (w > 0) {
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
        // Use multiplicative blending for `scale` when `blend === "add"` so `scale: 1`
        // always means unchanged (1×) and `scale: 1.35` means +35%, never 2.35×.
        const scaleBlend = this.blend === "add" ? "multiply" : this.blend;
        if (typeof this.scale === "number") {
          item.scale.x = blendNumber(item.scale.x, this.scale, w, scaleBlend, this.blendFn);
          item.scale.y = blendNumber(item.scale.y, this.scale, w, scaleBlend, this.blendFn);
          item.scale.z = blendNumber(item.scale.z, this.scale, w, scaleBlend, this.blendFn);
        } else {
          if (this.scale.x !== undefined) {
            item.scale.x = blendNumber(item.scale.x, this.scale.x, w, scaleBlend, this.blendFn);
          }
          if (this.scale.y !== undefined) {
            item.scale.y = blendNumber(item.scale.y, this.scale.y, w, scaleBlend, this.blendFn);
          }
          if (this.scale.z !== undefined) {
            item.scale.z = blendNumber(item.scale.z, this.scale.z, w, scaleBlend, this.blendFn);
          }
        }
      }

      if (this.color) {
        if (this.colorSpace === "oklch") {
          const mixed = Color.lerp(
            Color.rgba(item.color[0], item.color[1], item.color[2], item.color[3]),
            Color.rgba(this.color[0], this.color[1], this.color[2], this.color[3]),
            w,
            "oklch",
          );
          const rgba = mixed.toRGBA();
          item.color[0] = rgba[0];
          item.color[1] = rgba[1];
          item.color[2] = rgba[2];
          item.color[3] = rgba[3];
        } else {
          item.color[0] = blendNumber(item.color[0], this.color[0], w, this.blend, this.blendFn);
          item.color[1] = blendNumber(item.color[1], this.color[1], w, this.blend, this.blendFn);
          item.color[2] = blendNumber(item.color[2], this.color[2], w, this.blend, this.blendFn);
          item.color[3] = blendNumber(item.color[3], this.color[3], w, this.blend, this.blendFn);
        }
      }

      if (this.opacity !== undefined) {
        item.opacity = clamp01(blendNumber(item.opacity, this.opacity, w, this.blend, this.blendFn));
      }
    }

    if (this.applyFn) {
      const s = this.scratchCtx;
      s.time = context.time;
      s.frame = context.frame;
      s.deltaTime = context.deltaTime;
      s.fps = context.fps;
      s.width = context.width;
      s.height = context.height;
      s.index = item.index;
      s.row = item.row;
      s.col = item.col;
      s.count = item.count;
      s.basePosition = item.basePosition;
      s.position = item.position;
      this.applyFn(item, this.ease ? this.ease(clamp01(scaled)) : scaled, s);
    }
  }
}
