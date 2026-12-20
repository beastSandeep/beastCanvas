import { SignalProp } from "../animation/signal";
import { Vector3 } from "../core/math/Vector";
import { Transform } from "../core/Transform";

export interface NodeOptions {
  /** Optional debug label shown in Scene Graph, `Debug` logs, and crash reports. */
  name?: string;
  x?: SignalProp<number>;
  y?: SignalProp<number>;
  z?: SignalProp<number>;
  rotationX?: number;
  rotationY?: number;
  rotationZ?: number;
  /** Shorthand alias for `rotationZ`. */
  rotation?: number;
  scale?: number | Vector3;
  /** Local pivot point `[x, y, z]` around which rotation and scaling occur. */
  pivot?: Vector3;
  opacity?: number;
  visible?: boolean;
  /** Draw order bias within the transparent pass (lower draws earlier). */
  renderOrder?: number;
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
  opacity: number;
  visible: boolean;
  /** Draw order bias within the transparent pass (lower draws earlier, e.g. `-1` for floors). */
  renderOrder: number;

  /** Optional reactive getters for position axes (`x: () => ...`). */
  protected reactiveX: (() => number) | null = null;
  protected reactiveY: (() => number) | null = null;
  protected reactiveZ: (() => number) | null = null;

  constructor(options: NodeOptions = {}) {
    super();
    this.name = options.name ?? this.constructor.name;
    this.reactiveX = typeof options.x === "function" ? options.x : null;
    this.reactiveY = typeof options.y === "function" ? options.y : null;
    this.reactiveZ = typeof options.z === "function" ? options.z : null;
    this.position.set(
      this.reactiveX ? this.reactiveX() : typeof options.x === "number" ? options.x : 0,
      this.reactiveY ? this.reactiveY() : typeof options.y === "number" ? options.y : 0,
      this.reactiveZ ? this.reactiveZ() : typeof options.z === "number" ? options.z : 0,
    );
    this.rotation.set(
      options.rotationX ?? 0,
      options.rotationY ?? 0,
      options.rotationZ ?? options.rotation ?? 0,
    );

    if (typeof options.scale === "number") {
      this.scale.set(options.scale, options.scale, options.scale);
    } else if (options.scale) {
      this.scale.set(options.scale.x(), options.scale.y(), options.scale.z());
    }

    if (options.pivot) {
      this.pivot.set(options.pivot.x(), options.pivot.y(), options.pivot.z());
    }

    this.opacity = options.opacity ?? 1;
    this.visible = options.visible ?? true;
    this.renderOrder = options.renderOrder ?? 0;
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

  /** Evaluates reactive position getters before building this node's world matrix. */
  syncReactiveProps(): void {
    if (this.reactiveX) this.position.x(this.reactiveX());
    if (this.reactiveY) this.position.y(this.reactiveY());
    if (this.reactiveZ) this.position.z(this.reactiveZ());
  }
}
