import { clamp01, Easing } from "../animation/easing";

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
