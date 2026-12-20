import { BezierCurve } from "../shapes/2D/BezierCurve";
import { Node } from "../shapes/Node";
import { clamp01, Easing, EasingFn } from "./easing";
import { CallableSignal } from "./signal";
import { ThreadGenerator } from "./Thread";

export interface FollowPathOptions {
  /** Easing function mapped over progress `0..1` (defaults to `Easing.easeInOutCubic`). */
  ease?: EasingFn;
  /** Align node `rotation.z` to the curve tangent angle (defaults to `false`). */
  orient?: boolean;
  /** Angle offset in degrees added when `orient: true` (defaults to `0`). */
  angleOffset?: number;
  /** Optional world-space offset `[dx, dy]`. */
  offset?: [number, number];
  /** Traverse curve in reverse (`1 -> 0`). Defaults to `false`. */
  reverse?: boolean;
}

export interface SpringToOptions {
  /** Hooke spring stiffness (defaults to `180`). */
  stiffness?: number;
  /** Velocity damping factor (defaults to `18`). */
  damping?: number;
  /** Object mass (defaults to `1`). */
  mass?: number;
  /** Stop threshold for both displacement and speed (defaults to `0.001`). */
  epsilon?: number;
  /** Safety max duration in seconds (defaults to `4`). */
  maxDuration?: number;
}

type CurveLike = Pick<BezierCurve, "p0" | "p1" | "p2" | "p3" | "position">;

/** Evaluates a cubic Bezier curve at `t` (`0..1`) in world space. */
export function evaluateBezierPoint(curve: CurveLike, t: number): [number, number] {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  const ox = curve.position.x();
  const oy = curve.position.y();
  const x =
    ox +
    uuu * curve.p0[0] +
    3 * uu * t * curve.p1[0] +
    3 * u * tt * curve.p2[0] +
    ttt * curve.p3[0];
  const y =
    oy +
    uuu * curve.p0[1] +
    3 * uu * t * curve.p1[1] +
    3 * u * tt * curve.p2[1] +
    ttt * curve.p3[1];
  return [x, y];
}

/** Evaluates the first derivative (tangent vector) of a cubic Bezier curve at `t`. */
export function evaluateBezierTangent(curve: CurveLike, t: number): [number, number] {
  const u = 1 - t;
  const dx =
    3 * u * u * (curve.p1[0] - curve.p0[0]) +
    6 * u * t * (curve.p2[0] - curve.p1[0]) +
    3 * t * t * (curve.p3[0] - curve.p2[0]);
  const dy =
    3 * u * u * (curve.p1[1] - curve.p0[1]) +
    6 * u * t * (curve.p2[1] - curve.p1[1]) +
    3 * t * t * (curve.p3[1] - curve.p2[1]);
  return [dx, dy];
}

/**
 * Animates any `Node`, `Shape`, `Light`, or `Group` smoothly along a `BezierCurve`.
 *
 * ```ts
 * yield* followPath(dot, curve, 1.8, { orient: true });
 * ```
 */
export function* followPath(
  node: Node,
  curve: CurveLike,
  duration = 1.5,
  options: FollowPathOptions = {},
): ThreadGenerator {
  const ease = options.ease ?? Easing.easeInOutCubic;
  const orient = options.orient ?? false;
  const angleOffset = options.angleOffset ?? 0;
  const ox = options.offset?.[0] ?? 0;
  const oy = options.offset?.[1] ?? 0;
  const reverse = options.reverse ?? false;

  const applyAt = (t: number) => {
    const [px, py] = evaluateBezierPoint(curve, t);
    node.position.x(px + ox);
    node.position.y(py + oy);
    if (orient) {
      const [dx, dy] = evaluateBezierTangent(curve, t);
      if (Math.hypot(dx, dy) > 1e-5) {
        const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
        node.rotation.z(deg + angleOffset + (reverse ? 180 : 0));
      }
    }
  };

  let elapsed = 0;
  while (elapsed < duration) {
    const raw = ease(clamp01(elapsed / Math.max(1e-6, duration)));
    applyAt(reverse ? 1 - raw : raw);
    elapsed += yield;
  }
  applyAt(reverse ? 0 : 1);
}

/**
 * Drives a numeric `CallableSignal<number>` using a damped spring harmonic oscillator.
 *
 * ```ts
 * yield* springTo(box.position.x, 220, { stiffness: 220, damping: 16 });
 * ```
 */
export function* springTo(
  signal: CallableSignal<number>,
  target: number,
  options: SpringToOptions = {},
): ThreadGenerator {
  const stiffness = options.stiffness ?? 180;
  const damping = options.damping ?? 18;
  const mass = Math.max(0.01, options.mass ?? 1);
  const epsilon = options.epsilon ?? 0.001;
  const maxDuration = options.maxDuration ?? 4;

  let value = signal();
  let velocity = 0;
  let elapsed = 0;

  while (elapsed < maxDuration) {
    const dt = (yield) || 1 / 60;
    const subSteps = 2;
    const h = Math.min(dt, 0.05) / subSteps;
    for (let i = 0; i < subSteps; i++) {
      const force = -stiffness * (value - target) - damping * velocity;
      const accel = force / mass;
      velocity += accel * h;
      value += velocity * h;
    }
    signal(value);
    elapsed += dt;
    if (Math.abs(value - target) <= epsilon && Math.abs(velocity) <= epsilon) {
      break;
    }
  }
  signal(target);
}
