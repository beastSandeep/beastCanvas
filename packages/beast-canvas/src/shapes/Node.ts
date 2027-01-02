import { followPath, FollowPathOptions } from "../animation/motion";
import { createNumberSignal, NumberSignal, SignalProp, Vec3Input } from "../animation/signal";
import { ThreadGenerator } from "../animation/Thread";
import { Matrix4 } from "../core/math/Matrix";
import { Vector3 } from "../core/math/Vector";
import { toVec3, Vec2Like, Vec3Like } from "../core/vecLike";
import { PolarOptions, Transform } from "../core/Transform";
import type { Constraint } from "../procedural/constraints";
import { EvaluationContext, seededNoise2D } from "../procedural/state";

export interface NodeOptions {
  /** Human-readable label shown in Scene Graph, `BBox` overlay, and `Debug` logs. */
  name?: string;
  /** Optional Motion Canvas-style reference (`createRef<T>()`) populated automatically on construction. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ref?: (value: any) => unknown;
  /** Optional position shorthand (`[x, y?, z?]`, `{ x, y?, z? }`, `Vector2`/`Vector3`) or reactive getter `() => ...`. */
  position?: Vec2Like | Vec3Like | (() => Vec2Like | Vec3Like);
  /** Optional polar/spherical coordinate initializer (`{ r, tX/theta/t, tY/phi, center }`), backed by `position`. */
  polar?: PolarOptions;
  /** World/local X coordinate (px) or reactive getter `() => ...`. @default 0 */
  x?: SignalProp<number>;
  /** World/local Y coordinate (px, +Y is up) or reactive getter `() => ...`. @default 0 */
  y?: SignalProp<number>;
  /** World/local Z coordinate (+Z is toward camera) or reactive getter `() => ...`. @default 0 */
  z?: SignalProp<number>;
  /** Rotation around the X axis in degrees. @default 0 */
  rotationX?: number;
  /** Rotation around the Y axis in degrees. @default 0 */
  rotationY?: number;
  /** Rotation around the Z axis in degrees (CW positive) or reactive getter `() => ...`. @default 0 */
  rotationZ?: SignalProp<number>;
  /** Shorthand alias for `rotationZ` in degrees or reactive getter `() => ...`. @default 0 */
  rotation?: SignalProp<number>;
  /** Uniform scale multiplier, `[sx, sy?, sz?]`, `{ x, y?, z? }`, or 3D `Vector3`. @default 1 */
  scale?: Vec3Like;
  /** Local pivot (`[px, py?, pz?]`, uniform `number`, `{ x, y?, z? }`, or `Vector3`) around which rotation and scaling occur. @default (0, 0, 0) */
  pivot?: Vec3Like;
  /** Opacity in `[0, 1]` or reactive getter `() => ...`. Multiplies down to all child nodes. @default 1 */
  opacity?: SignalProp<number>;
  /** Toggle visibility without removing from the scene graph (supports reactive `() => boolean`). @default true */
  visible?: SignalProp<boolean>;
  /** Draw order bias in the transparent pass (lower draws earlier, e.g. `-1`). @default 0 */
  renderOrder?: number;
  /** CSS `flex-grow` weight when placed inside a `Layout` or `Group({ layout: true })`. @default 0 */
  grow?: number;
  /** CSS margin shorthand (`all`, `[v, h]`, or `[top, right, bottom, left]`) inside a flex layout. @default 0 */
  margin?: number | readonly [number, number] | readonly [number, number, number, number];
}

/**
 * Top-level scene graph node in Beast Canvas (inspired by Motion Canvas's `Node`).
 *
 * Every container (`Group`, `Layout`), `Light`, and renderable 2D/3D `Shape`
 * extends `Node`, inheriting transform (`position`, `rotation`, `scale`, `pivot`),
 * parent/child hierarchy (`add`, `remove`, `children`), `opacity`, `visible`,
 * and reactive axis getters (`x: () => ...`).
 */
export class Node extends Transform {
  /** Optional human-readable label for debugging and the Scene Graph panel. */
  name: string;
  /** Parent node if nested, or `null` at scene root. */
  parent: Node | null = null;
  /** Child nodes inheriting this node's transform and opacity. */
  readonly children: Node[] = [];
  /**
   * Animatable opacity signal in `[0, 1]`:
   * - `node.opacity()` reads
   * - `node.opacity(0.5)` sets immediately
   * - `yield* node.opacity(0, 0.5, ease)` tweens smoothly
   */
  readonly opacity: NumberSignal<this>;
  private _visible: SignalProp<boolean>;
  /** Draw order bias within the transparent pass (lower draws earlier, e.g. `-1` for floors). */
  renderOrder: number;
  /** Animatable CSS `flex-grow` signal (`grow()`, `grow(v)`, `yield* grow(v, dur, ease)`). */
  readonly grow: NumberSignal<this>;
  /** CSS margin shorthand inside flex layouts (`all`, `[v, h]`, or `[top, right, bottom, left]`). */
  margin: number | readonly [number, number] | readonly [number, number, number, number];
  /** Attached constraints evaluated automatically before rendering. */
  readonly constraints: Constraint[] = [];

  /** Optional reactive getters for `position`, axes (`x`/`y`/`z`), `rotationZ`, and `opacity`. */
  protected reactivePosition: (() => Vec2Like | Vec3Like) | null = null;
  protected reactiveX: (() => number) | null = null;
  protected reactiveY: (() => number) | null = null;
  protected reactiveZ: (() => number) | null = null;
  protected reactiveRotationZ: (() => number) | null = null;
  protected reactiveOpacity: (() => number) | null = null;

  /**
   * Creates a new `Node`.
   *
   * **Options**
   * - `name?`: Human-readable label shown in Scene Graph, `BBox` overlay, and `Debug` logs.
   * - `position?`: Optional position shorthand (`[x, y?, z?]`, `{ x, y?, z? }`, `Vector2`/`Vector3`) or reactive getter `() => ...`.
   * - `polar?`: Optional polar/spherical coordinate initializer (`{ r, tX/theta/t, tY/phi, center }`), backed by `position`.
   * - `x?`: World/local X coordinate (px) or reactive getter `() => ...`. Default: `0`
   * - `y?`: World/local Y coordinate (px, +Y is up) or reactive getter `() => ...`. Default: `0`
   * - `z?`: World/local Z coordinate (+Z is toward camera) or reactive getter `() => ...`. Default: `0`
   * - `rotationX?`: Rotation around the X axis in degrees. Default: `0`
   * - `rotationY?`: Rotation around the Y axis in degrees. Default: `0`
   * - `rotationZ?`: Rotation around the Z axis in degrees (CW positive) or reactive getter `() => ...`. Default: `0`
   * - `rotation?`: Shorthand alias for `rotationZ` in degrees or reactive getter `() => ...`. Default: `0`
   * - `scale?`: Uniform scale multiplier, `[sx, sy?, sz?]`, `{ x, y?, z? }`, or 3D `Vector3`. Default: `1`
   * - `pivot?`: Local pivot (`[px, py?, pz?]`, uniform `number`, `{ x, y?, z? }`, or `Vector3`) around which rotation and scaling occur. Default: `(0, 0, 0)`
   * - `opacity?`: Opacity in `[0, 1]` or reactive getter `() => ...`. Multiplies down to all child nodes. Default: `1`
   * - `visible?`: Toggle visibility without removing from the scene graph (supports reactive `() => boolean`). Default: `true`
   * - `renderOrder?`: Draw order bias in the transparent pass (lower draws earlier, e.g. `-1`). Default: `0`
   * - `grow?`: CSS `flex-grow` weight when placed inside a `Layout` or `Group({ layout: true })`. Default: `0`
   * - `margin?`: CSS margin shorthand (`all`, `[v, h]`, or `[top, right, bottom, left]`) inside a flex layout. Default: `0`
   */
  constructor(options: NodeOptions = {}) {
    super();
    this.name = options.name ?? this.constructor.name;
    this.reactivePosition = typeof options.position === "function" ? options.position : null;
    this.reactiveX = typeof options.x === "function" ? options.x : null;
    this.reactiveY = typeof options.y === "function" ? options.y : null;
    this.reactiveZ = typeof options.z === "function" ? options.z : null;
    const basePos: [number, number, number] =
      options.position !== undefined && !this.reactivePosition
        ? toVec3(options.position as Vec3Like)
        : [0, 0, 0];
    this.position.set(
      this.reactiveX ? 0 : typeof options.x === "number" ? options.x : basePos[0],
      this.reactiveY ? 0 : typeof options.y === "number" ? options.y : basePos[1],
      this.reactiveZ ? 0 : typeof options.z === "number" ? options.z : basePos[2],
    );
    if (options.polar !== undefined) {
      this.polar.set(options.polar);
    }
    const rotZOpt = options.rotationZ ?? options.rotation;
    this.reactiveRotationZ = typeof rotZOpt === "function" ? rotZOpt : null;
    this.rotation.set(
      options.rotationX ?? 0,
      options.rotationY ?? 0,
      this.reactiveRotationZ ? 0 : typeof rotZOpt === "number" ? rotZOpt : 0,
    );

    if (options.scale !== undefined) {
      this.scale.set(...toVec3(options.scale, [1, 1, 1]));
    }

    if (options.pivot !== undefined) {
      this.pivot.set(...toVec3(options.pivot, [0, 0, 0]));
    }

    this.reactiveOpacity = typeof options.opacity === "function" ? options.opacity : null;
    this.opacity = createNumberSignal<this>(
      this.reactiveOpacity ? 1 : typeof options.opacity === "number" ? options.opacity : 1,
      this,
    );
    this.grow = createNumberSignal<this>(
      typeof options.grow === "number" ? options.grow : 0,
      this,
    );
    this.margin = options.margin ?? 0;
    this._visible = options.visible ?? true;
    this.renderOrder = options.renderOrder ?? 0;

    if (options.ref) {
      options.ref(this);
    }
  }

  get visible(): boolean {
    return typeof this._visible === "function" ? this._visible() : this._visible;
  }

  set visible(value: SignalProp<boolean>) {
    this._visible = value;
  }

  /** Attaches one or more child nodes to this node's transform hierarchy. */
  add(...nodes: Node[]): this {
    for (const child of nodes) {
      if (child === this) continue;
      if (child.parent && child.parent !== this) {
        child.parent.remove(child);
      }
      if (!this.children.includes(child)) {
        child.parent = this;
        this.children.push(child);
      }
    }
    return this;
  }

  /** Detaches one or more child nodes (or detaches this node from its parent when called with no args). */
  remove(...nodes: Node[]): this {
    if (nodes.length === 0) {
      this.parent?.remove(this);
      return this;
    }
    for (const child of nodes) {
      const idx = this.children.indexOf(child);
      if (idx !== -1) {
        this.children.splice(idx, 1);
        child.parent = null;
      }
    }
    return this;
  }

  /**
   * Releases resources owned by this node and all descendants, clears constraints
   * and reactive getters, and detaches from `parent`. Safe to call multiple times.
   */
  dispose(): void {
    const kids = this.children.slice();
    this.children.length = 0;
    for (const child of kids) {
      child.parent = null;
      child.dispose();
    }
    this.constraints.length = 0;
    this.reactivePosition = null;
    this.reactiveX = null;
    this.reactiveY = null;
    this.reactiveZ = null;
    this.reactiveRotationZ = null;
    this.reactiveOpacity = null;
    if (this.parent) {
      this.parent.remove(this);
    }
  }

  /** Evaluates reactive position getters and attached constraints before building this node's world matrix. */
  syncReactiveProps(): void {
    if (this.reactivePosition) {
      const [px, py, pz] = toVec3(this.reactivePosition() as Vec3Like);
      this.position.set(px, py, pz);
    }
    if (this.reactiveX) this.position.x(this.reactiveX());
    if (this.reactiveY) this.position.y(this.reactiveY());
    if (this.reactiveZ) this.position.z(this.reactiveZ());
    if (this.reactiveRotationZ) this.rotation.z(this.reactiveRotationZ());
    if (this.reactiveOpacity) this.opacity(this.reactiveOpacity());
    this.evaluateConstraints();
  }

  /** Attaches a constraint (`LookAtConstraint`, `DistanceConstraint`, etc.) directly to this node. */
  addConstraint(constraint: Constraint): this {
    this.constraints.push(constraint);
    return this;
  }

  /** Removes a previously attached constraint. */
  removeConstraint(constraint: Constraint): this {
    const idx = this.constraints.indexOf(constraint);
    if (idx !== -1) this.constraints.splice(idx, 1);
    return this;
  }

  /** Removes all constraints from this node. */
  clearConstraints(): this {
    this.constraints.length = 0;
    return this;
  }

  /** Evaluates all enabled constraints attached to this node. */
  evaluateConstraints(context?: EvaluationContext): void {
    for (let i = 0; i < this.constraints.length; i++) {
      const c = this.constraints[i];
      if (c.enabled) c.evaluate(this, context);
    }
  }

  /** Computes the full local-to-world 4x4 matrix by walking up `this.parent`. */
  getWorldMatrix(): Matrix4 {
    const local = this.getMatrix();
    if (!this.parent) return new Matrix4(local);
    return this.parent.getWorldMatrix().multiply(local);
  }

  /**
   * Reads or sets this node's world (absolute) `[x, y, z]` position in scene coordinates:
   * - `node.worldPosition()` → `[x, y, z]`
   * - `node.worldPosition([200, 100])` → moves the node to that exact world spot (adjusting local `position` if parented)
   */
  worldPosition(): [number, number, number];
  worldPosition(target: Vec3Input): this;
  worldPosition(target?: Vec3Input): [number, number, number] | this {
    if (target === undefined) {
      const e = this.getWorldMatrix().elements;
      return [e[12], e[13], e[14]];
    }
    const cur = this.worldPosition();
    const wx = typeof target === "number" ? target : target[0];
    const wy = typeof target === "number" ? target : (target[1] ?? cur[1]);
    const wz = typeof target === "number" ? target : (target[2] ?? cur[2]);
    if (!this.parent) {
      this.position.set(wx, wy, wz);
    } else {
      const [lx, ly, lz] = this.parent.worldToLocal([wx, wy, wz]);
      this.position.set(lx, ly, lz);
    }
    return this;
  }

  /** Converts a point from this node's local space into scene world space. */
  localToWorld(point: [number, number, number]): [number, number, number] {
    const v = this.getWorldMatrix().multiplyVector3(
      new Vector3(point[0], point[1], point[2]),
    );
    return [v.x(), v.y(), v.z()];
  }

  /** Converts a point from scene world space into this node's local space. */
  worldToLocal(point: [number, number, number]): [number, number, number] {
    const inv = new Matrix4().setInverseOf(this.getWorldMatrix());
    const v = inv.multiplyVector3(new Vector3(point[0], point[1], point[2]));
    return [v.x(), v.y(), v.z()];
  }

  /** Immediately orients this node toward a `target` (`"2d"` Z-axis or `"3d"` yaw/pitch). */
  lookAt(target: Node, mode: "2d" | "3d" = "2d", angleOffset = 0): this {
    const dx = target.position.x() - this.position.x();
    const dy = target.position.y() - this.position.y();
    const dz = target.position.z() - this.position.z();
    if (mode === "2d") {
      // Negate atan2 because positive rotation.z is clockwise in +Y-up world space
      this.rotation.z((-Math.atan2(dy, dx) * 180) / Math.PI + angleOffset);
    } else {
      const horiz = Math.hypot(dx, dz) || 1e-6;
      this.rotation.y((Math.atan2(dx, dz) * 180) / Math.PI + angleOffset);
      this.rotation.x(-(Math.atan2(dy, horiz) * 180) / Math.PI);
    }
    return this;
  }

  /** Smooth sinusoidal oscillation along `"x"`, `"y"`, or `"z"`. */
  *oscillate(
    axis: "x" | "y" | "z" = "y",
    amplitude = 28,
    frequency = 1.5,
    duration = 2.0,
  ): ThreadGenerator {
    const base = this.position[axis]();
    let elapsed = 0;
    while (elapsed < duration) {
      this.position[axis](base + Math.sin(elapsed * frequency * Math.PI * 2) * amplitude);
      elapsed += yield;
    }
    this.position[axis](base);
  }

  /** Gentle ambient vertical float motion. */
  *float(amplitude = 14, frequency = 0.8, duration = 3.0): ThreadGenerator {
    yield* this.oscillate("y", amplitude, frequency, duration);
  }

  /** Coupled tilt + squash/stretch wobble motion. */
  *wobble(amount = 10, frequency = 2.2, duration = 1.6): ThreadGenerator {
    const baseRz = this.rotation.z();
    const baseSx = this.scale.x();
    const baseSy = this.scale.y();
    let elapsed = 0;
    while (elapsed < duration) {
      const w = Math.sin(elapsed * frequency * Math.PI * 2);
      const decay = 1 - Math.min(1, elapsed / Math.max(1e-6, duration));
      this.rotation.z(baseRz + w * amount * decay);
      this.scale.x(baseSx * (1 + w * 0.06 * decay));
      this.scale.y(baseSy * (1 - w * 0.06 * decay));
      elapsed += yield;
    }
    this.rotation.z(baseRz);
    this.scale.x(baseSx);
    this.scale.y(baseSy);
  }

  /** After Effects–style deterministic seeded noise wiggle. */
  *wiggle(amplitude = 18, frequency = 3.0, seed = 1337, duration = 2.0): ThreadGenerator {
    const bx = this.position.x();
    const by = this.position.y();
    let elapsed = 0;
    while (elapsed < duration) {
      const nx = seededNoise2D(elapsed * frequency, 1.3, seed) * 2 - 1;
      const ny = seededNoise2D(elapsed * frequency, 7.9, seed + 17) * 2 - 1;
      this.position.x(bx + nx * amplitude);
      this.position.y(by + ny * amplitude);
      elapsed += yield;
    }
    this.position.x(bx);
    this.position.y(by);
  }

  /** High-frequency micro-vibration around the node's current position. */
  *vibrate(intensity = 6, frequency = 22, duration = 0.8): ThreadGenerator {
    const bx = this.position.x();
    const by = this.position.y();
    let elapsed = 0;
    while (elapsed < duration) {
      const k = elapsed * frequency * Math.PI * 2;
      this.position.x(bx + Math.sin(k) * intensity);
      this.position.y(by + Math.cos(k * 1.37) * intensity);
      elapsed += yield;
    }
    this.position.x(bx);
    this.position.y(by);
  }

  /** Smooth ambient drift at constant velocity `(vx, vy)` per second. */
  *drift(vx = 24, vy = 10, duration = 3.0): ThreadGenerator {
    const bx = this.position.x();
    const by = this.position.y();
    let elapsed = 0;
    while (elapsed < duration) {
      this.position.x(bx + vx * elapsed);
      this.position.y(by + vy * elapsed);
      elapsed += yield;
    }
  }

  /** Physics-inspired damped pendulum swing around `rotation.z`. */
  *pendulum(maxAngleDeg = 28, frequency = 1.4, damping = 0.8, duration = 3.0): ThreadGenerator {
    const baseRz = this.rotation.z();
    let elapsed = 0;
    while (elapsed < duration) {
      const decay = Math.exp(-damping * elapsed);
      this.rotation.z(baseRz + Math.sin(elapsed * frequency * Math.PI * 2) * maxAngleDeg * decay);
      elapsed += yield;
    }
    this.rotation.z(baseRz);
  }

  /** Smoothly animates this node along a `BezierCurve` or `Spline` (`yield* node.followPath(curve, 1.5, { orient: true })`). */
  *followPath(
    curve: Parameters<typeof followPath>[1],
    duration = 1.5,
    options: FollowPathOptions = {},
  ): ThreadGenerator {
    yield* followPath(this, curve, duration, options);
  }

  /** Circular or elliptical orbit around `(centerX, centerY)`. */
  *orbit(
    radiusX = 160,
    radiusY = radiusX,
    centerX = 0,
    centerY = 0,
    duration = 3.0,
    turns = 1,
  ): ThreadGenerator {
    let elapsed = 0;
    while (elapsed < duration) {
      const a = (elapsed / Math.max(1e-6, duration)) * turns * Math.PI * 2;
      this.position.x(centerX + Math.cos(a) * radiusX);
      this.position.y(centerY + Math.sin(a) * radiusY);
      elapsed += yield;
    }
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type NodeConstructor<T extends Node = Node> = abstract new (...args: any[]) => T;

/**
 * Type guard and array filter helper for scene graph nodes (matching Motion Canvas `is()`):
 * - Curried filter: `box.children.filter(is(Polygon)).map((p) => p.radius(10, 1))`
 * - Direct guard:   `if (is(child, Polygon)) return child.radius(10, 1);`
 */
export function is<T extends Node>(ctor: NodeConstructor<T>): (node: unknown) => node is T;
export function is<T extends Node>(node: unknown, ctor: NodeConstructor<T>): node is T;
export function is<T extends Node>(
  nodeOrCtor: unknown,
  maybeCtor?: NodeConstructor<T>,
): ((node: unknown) => node is T) | boolean {
  if (maybeCtor !== undefined) {
    return nodeOrCtor instanceof maybeCtor;
  }
  const ctor = nodeOrCtor as NodeConstructor<T>;
  return (node: unknown): node is T => node instanceof ctor;
}
