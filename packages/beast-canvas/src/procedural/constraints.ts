import { clamp01, lerp } from "../animation/easing";
import { evaluateBezierPoint, evaluateBezierTangent } from "../animation/motion";
import type { BezierCurve } from "../shapes/2D/BezierCurve";
import type { Node } from "../shapes/Node";
import { EvaluationContext, Vec3 } from "./state";

/** Base interface for deterministic per-node constraints. */
export interface Constraint {
  enabled: boolean;
  weight: number;
  evaluate(node: Node, context?: EvaluationContext): void;
}

export interface LookAtConstraintOptions {
  target: Node;
  /** `"2d"` rotates around Z only; `"3d"` computes yaw (Y) & pitch (X). @default "2d" */
  mode?: "2d" | "3d";
  /** Angle offset in degrees added after aiming. @default 0 */
  angleOffset?: number;
  weight?: number;
  enabled?: boolean;
}

/** Orients a `Node` toward a `target` (`"2d"` Z-axis or `"3d"` yaw/pitch). */
export class LookAtConstraint implements Constraint {
  target: Node;
  mode: "2d" | "3d";
  angleOffset: number;
  weight: number;
  enabled: boolean;

  /**
   * Creates a new `LookAtConstraint`.
   *
   * **Options**
   * - `target`
   * - `mode?`: `"2d"` rotates around Z only; `"3d"` computes yaw (Y) & pitch (X). Default: `"2d"`
   * - `angleOffset?`: Angle offset in degrees added after aiming. Default: `0`
   * - `weight?`
   * - `enabled?`
   */
  constructor(options: LookAtConstraintOptions) {
    this.target = options.target;
    this.mode = options.mode ?? "2d";
    this.angleOffset = options.angleOffset ?? 0;
    this.weight = options.weight ?? 1;
    this.enabled = options.enabled ?? true;
  }

  evaluate(node: Node): void {
    if (!this.enabled) return;
    const w = clamp01(this.weight);
    if (w <= 0) return;

    const dx = this.target.position.x() - node.position.x();
    const dy = this.target.position.y() - node.position.y();
    const dz = this.target.position.z() - node.position.z();

    if (this.mode === "2d") {
      const targetDeg = (Math.atan2(dy, dx) * 180) / Math.PI + this.angleOffset;
      node.rotation.z(lerp(node.rotation.z(), targetDeg, w));
    } else {
      const horiz = Math.hypot(dx, dz) || 1e-6;
      const yaw = (Math.atan2(dx, dz) * 180) / Math.PI + this.angleOffset;
      const pitch = -(Math.atan2(dy, horiz) * 180) / Math.PI;
      node.rotation.y(lerp(node.rotation.y(), yaw, w));
      node.rotation.x(lerp(node.rotation.x(), pitch, w));
    }
  }
}

export interface CopyAxisOptions {
  target: Node;
  axes?: { x?: boolean; y?: boolean; z?: boolean };
  offset?: Partial<Vec3>;
  multiplier?: number;
  weight?: number;
  enabled?: boolean;
}

/** Copies `target.position` on selected axes with optional offset and blend weight. */
export class CopyPositionConstraint implements Constraint {
  target: Node;
  axes: { x: boolean; y: boolean; z: boolean };
  offset: Partial<Vec3>;
  multiplier: number;
  weight: number;
  enabled: boolean;

  /**
   * Creates a new `CopyPositionConstraint`.
   *
   * **Options**
   * - `target`
   * - `axes?`
   * - `offset?`
   * - `multiplier?`
   * - `weight?`
   * - `enabled?`
   */
  constructor(options: CopyAxisOptions) {
    this.target = options.target;
    this.axes = { x: options.axes?.x ?? true, y: options.axes?.y ?? true, z: options.axes?.z ?? true };
    this.offset = options.offset ?? {};
    this.multiplier = options.multiplier ?? 1;
    this.weight = options.weight ?? 1;
    this.enabled = options.enabled ?? true;
  }

  evaluate(node: Node): void {
    if (!this.enabled) return;
    const w = clamp01(this.weight);
    if (w <= 0) return;
    if (this.axes.x) node.position.x(lerp(node.position.x(), this.target.position.x() * this.multiplier + (this.offset.x ?? 0), w));
    if (this.axes.y) node.position.y(lerp(node.position.y(), this.target.position.y() * this.multiplier + (this.offset.y ?? 0), w));
    if (this.axes.z) node.position.z(lerp(node.position.z(), this.target.position.z() * this.multiplier + (this.offset.z ?? 0), w));
  }
}

/** Copies `target.rotation` on selected axes with optional multiplier, offset, and weight. */
export class CopyRotationConstraint implements Constraint {
  target: Node;
  axes: { x: boolean; y: boolean; z: boolean };
  offset: Partial<Vec3>;
  multiplier: number;
  weight: number;
  enabled: boolean;

  /**
   * Creates a new `CopyRotationConstraint`.
   *
   * **Options**
   * - `target`
   * - `axes?`
   * - `offset?`
   * - `multiplier?`
   * - `weight?`
   * - `enabled?`
   */
  constructor(options: CopyAxisOptions) {
    this.target = options.target;
    this.axes = { x: options.axes?.x ?? true, y: options.axes?.y ?? true, z: options.axes?.z ?? true };
    this.offset = options.offset ?? {};
    this.multiplier = options.multiplier ?? 1;
    this.weight = options.weight ?? 1;
    this.enabled = options.enabled ?? true;
  }

  evaluate(node: Node): void {
    if (!this.enabled) return;
    const w = clamp01(this.weight);
    if (w <= 0) return;
    if (this.axes.x) node.rotation.x(lerp(node.rotation.x(), this.target.rotation.x() * this.multiplier + (this.offset.x ?? 0), w));
    if (this.axes.y) node.rotation.y(lerp(node.rotation.y(), this.target.rotation.y() * this.multiplier + (this.offset.y ?? 0), w));
    if (this.axes.z) node.rotation.z(lerp(node.rotation.z(), this.target.rotation.z() * this.multiplier + (this.offset.z ?? 0), w));
  }
}

/** Copies `target.scale` on selected axes with optional multiplier, offset, and weight. */
export class CopyScaleConstraint implements Constraint {
  target: Node;
  axes: { x: boolean; y: boolean; z: boolean };
  offset: Partial<Vec3>;
  multiplier: number;
  weight: number;
  enabled: boolean;

  /**
   * Creates a new `CopyScaleConstraint`.
   *
   * **Options**
   * - `target`
   * - `axes?`
   * - `offset?`
   * - `multiplier?`
   * - `weight?`
   * - `enabled?`
   */
  constructor(options: CopyAxisOptions) {
    this.target = options.target;
    this.axes = { x: options.axes?.x ?? true, y: options.axes?.y ?? true, z: options.axes?.z ?? true };
    this.offset = options.offset ?? {};
    this.multiplier = options.multiplier ?? 1;
    this.weight = options.weight ?? 1;
    this.enabled = options.enabled ?? true;
  }

  evaluate(node: Node): void {
    if (!this.enabled) return;
    const w = clamp01(this.weight);
    if (w <= 0) return;
    if (this.axes.x) node.scale.x(lerp(node.scale.x(), this.target.scale.x() * this.multiplier + (this.offset.x ?? 0), w));
    if (this.axes.y) node.scale.y(lerp(node.scale.y(), this.target.scale.y() * this.multiplier + (this.offset.y ?? 0), w));
    if (this.axes.z) node.scale.z(lerp(node.scale.z(), this.target.scale.z() * this.multiplier + (this.offset.z ?? 0), w));
  }
}

export interface LimitConstraintOptions {
  property?: "position" | "rotation" | "scale";
  min?: Partial<Vec3>;
  max?: Partial<Vec3>;
  weight?: number;
  enabled?: boolean;
}

/** Clamps a node's `position`, `rotation`, or `scale` inside `[min, max]` bounds. */
export class LimitConstraint implements Constraint {
  property: "position" | "rotation" | "scale";
  min: Partial<Vec3>;
  max: Partial<Vec3>;
  weight: number;
  enabled: boolean;

  /**
   * Creates a new `LimitConstraint`.
   *
   * **Options**
   * - `property?`
   * - `min?`
   * - `max?`
   * - `weight?`
   * - `enabled?`
   */
  constructor(options: LimitConstraintOptions = {}) {
    this.property = options.property ?? "position";
    this.min = options.min ?? {};
    this.max = options.max ?? {};
    this.weight = options.weight ?? 1;
    this.enabled = options.enabled ?? true;
  }

  evaluate(node: Node): void {
    if (!this.enabled) return;
    const w = clamp01(this.weight);
    if (w <= 0) return;
    const vec = node[this.property];
    const clampAxis = (cur: number, lo?: number, hi?: number) => {
      let c = cur;
      if (lo !== undefined && c < lo) c = lo;
      if (hi !== undefined && c > hi) c = hi;
      return lerp(cur, c, w);
    };
    vec.x(clampAxis(vec.x(), this.min.x, this.max.x));
    vec.y(clampAxis(vec.y(), this.min.y, this.max.y));
    vec.z(clampAxis(vec.z(), this.min.z, this.max.z));
  }
}

export interface DistanceConstraintOptions {
  target: Node;
  distance: number;
  /** `"inside"` keeps within radius, `"outside"` pushes out (collision shell!), `"exact"` locks on shell. @default "outside" */
  mode?: "inside" | "outside" | "exact";
  is3D?: boolean;
  weight?: number;
  enabled?: boolean;
}

/** Keeps a node inside, outside (collision shell), or exactly at `distance` from a `target`. */
export class DistanceConstraint implements Constraint {
  target: Node;
  distance: number;
  mode: "inside" | "outside" | "exact";
  is3D: boolean;
  weight: number;
  enabled: boolean;

  /**
   * Creates a new `DistanceConstraint`.
   *
   * **Options**
   * - `target`
   * - `distance`
   * - `mode?`: `"inside"` keeps within radius, `"outside"` pushes out (collision shell!), `"exact"` locks on shell. Default: `"outside"`
   * - `is3D?`
   * - `weight?`
   * - `enabled?`
   */
  constructor(options: DistanceConstraintOptions) {
    this.target = options.target;
    this.distance = Math.max(0, options.distance);
    this.mode = options.mode ?? "outside";
    this.is3D = options.is3D ?? false;
    this.weight = options.weight ?? 1;
    this.enabled = options.enabled ?? true;
  }

  evaluate(node: Node): void {
    if (!this.enabled) return;
    const w = clamp01(this.weight);
    if (w <= 0) return;
    const tx = this.target.position.x();
    const ty = this.target.position.y();
    const tz = this.target.position.z();
    const dx = node.position.x() - tx;
    const dy = node.position.y() - ty;
    const dz = this.is3D ? node.position.z() - tz : 0;
    const d = Math.hypot(dx, dy, dz);
    const shouldMove =
      (this.mode === "inside" && d > this.distance) ||
      (this.mode === "outside" && d < this.distance) ||
      (this.mode === "exact" && Math.abs(d - this.distance) > 1e-4);
    if (!shouldMove) return;

    const safe = Math.max(d, 1e-5);
    const nx = tx + (dx / safe) * this.distance;
    const ny = ty + (dy / safe) * this.distance;
    const nz = this.is3D ? tz + (dz / safe) * this.distance : node.position.z();
    node.position.x(lerp(node.position.x(), nx, w));
    node.position.y(lerp(node.position.y(), ny, w));
    if (this.is3D) node.position.z(lerp(node.position.z(), nz, w));
  }
}

export interface FollowPathConstraintOptions {
  curve: Pick<BezierCurve, "p0" | "p1" | "p2" | "p3" | "position">;
  /** Normalized progress `[0..1]` (supports reactive getter `() => ...`). */
  progress: number | (() => number);
  orient?: boolean;
  angleOffset?: number;
  weight?: number;
  enabled?: boolean;
}

/** Pins a node along a `BezierCurve` at normalized `progress` with optional tangent alignment. */
export class FollowPathConstraint implements Constraint {
  curve: Pick<BezierCurve, "p0" | "p1" | "p2" | "p3" | "position">;
  progress: number | (() => number);
  orient: boolean;
  angleOffset: number;
  weight: number;
  enabled: boolean;

  /**
   * Creates a new `FollowPathConstraint`.
   *
   * **Options**
   * - `curve`
   * - `progress`: Normalized progress `[0..1]` (supports reactive getter `() => ...`).
   * - `orient?`
   * - `angleOffset?`
   * - `weight?`
   * - `enabled?`
   */
  constructor(options: FollowPathConstraintOptions) {
    this.curve = options.curve;
    this.progress = options.progress;
    this.orient = options.orient ?? false;
    this.angleOffset = options.angleOffset ?? 0;
    this.weight = options.weight ?? 1;
    this.enabled = options.enabled ?? true;
  }

  evaluate(node: Node): void {
    if (!this.enabled) return;
    const w = clamp01(this.weight);
    if (w <= 0) return;
    const t = clamp01(typeof this.progress === "function" ? this.progress() : this.progress);
    const [px, py] = evaluateBezierPoint(this.curve, t);
    node.position.x(lerp(node.position.x(), px, w));
    node.position.y(lerp(node.position.y(), py, w));
    if (this.orient) {
      const [dx, dy] = evaluateBezierTangent(this.curve, t);
      if (Math.hypot(dx, dy) > 1e-5) {
        const deg = (Math.atan2(dy, dx) * 180) / Math.PI + this.angleOffset;
        node.rotation.z(lerp(node.rotation.z(), deg, w));
      }
    }
  }
}

export interface ParentConstraintOptions {
  target: Node;
  offset?: Partial<Vec3>;
  copyRotation?: boolean;
  copyScale?: boolean;
  weight?: number;
  enabled?: boolean;
}

/** Dynamic virtual parenting without modifying the scene graph hierarchy. */
export class ParentConstraint implements Constraint {
  target: Node;
  offset: Partial<Vec3>;
  copyRotation: boolean;
  copyScale: boolean;
  weight: number;
  enabled: boolean;

  /**
   * Creates a new `ParentConstraint`.
   *
   * **Options**
   * - `target`
   * - `offset?`
   * - `copyRotation?`
   * - `copyScale?`
   * - `weight?`
   * - `enabled?`
   */
  constructor(options: ParentConstraintOptions) {
    this.target = options.target;
    this.offset = options.offset ?? {};
    this.copyRotation = options.copyRotation ?? true;
    this.copyScale = options.copyScale ?? false;
    this.weight = options.weight ?? 1;
    this.enabled = options.enabled ?? true;
  }

  evaluate(node: Node): void {
    if (!this.enabled) return;
    const w = clamp01(this.weight);
    if (w <= 0) return;
    const ox = this.offset.x ?? 0;
    const oy = this.offset.y ?? 0;
    const oz = this.offset.z ?? 0;
    const rad = (this.target.rotation.z() * Math.PI) / 180;
    const rx = ox * Math.cos(rad) - oy * Math.sin(rad);
    const ry = ox * Math.sin(rad) + oy * Math.cos(rad);
    node.position.x(lerp(node.position.x(), this.target.position.x() + rx, w));
    node.position.y(lerp(node.position.y(), this.target.position.y() + ry, w));
    node.position.z(lerp(node.position.z(), this.target.position.z() + oz, w));
    if (this.copyRotation) {
      node.rotation.z(lerp(node.rotation.z(), this.target.rotation.z(), w));
    }
    if (this.copyScale) {
      node.scale.x(lerp(node.scale.x(), this.target.scale.x(), w));
      node.scale.y(lerp(node.scale.y(), this.target.scale.y(), w));
      node.scale.z(lerp(node.scale.z(), this.target.scale.z(), w));
    }
  }
}

/** Ordered, toggleable stack of constraints evaluated deterministically on a `Node`. */
export class ConstraintStack {
  readonly constraints: Constraint[] = [];

  add(constraint: Constraint): this {
    this.constraints.push(constraint);
    return this;
  }

  remove(constraint: Constraint): this {
    const idx = this.constraints.indexOf(constraint);
    if (idx !== -1) this.constraints.splice(idx, 1);
    return this;
  }

  clear(): this {
    this.constraints.length = 0;
    return this;
  }

  evaluate(node: Node, context?: EvaluationContext): void {
    for (let i = 0; i < this.constraints.length; i++) {
      const c = this.constraints[i];
      if (c.enabled) c.evaluate(node, context);
    }
  }
}
