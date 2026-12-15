import { GLContext } from "../core/GLContext";
import { Matrix4 } from "../core/math/Matrix";
import { Vector3 } from "../core/math/Vector";
import { Transform } from "../core/Transform";
import { Color } from "../types";

export interface ShapeOptions {
  x?: number;
  y?: number;
  z?: number;
  rotationX?: number;
  rotationY?: number;
  rotationZ?: number;
  /** Shorthand alias for `rotationZ`. */
  rotation?: number;
  scale?: number | Vector3;
  fill?: Color;
  stroke?: Color;
  lineWidth?: number;
  opacity?: number;
  visible?: boolean;
}

export abstract class Shape {
  readonly transform = new Transform();
  fill: Color;
  stroke: Color;
  lineWidth: number;
  opacity: number;
  visible: boolean;
  /** Draw order bias within the transparent pass (lower draws earlier, e.g. `-1` for floors). */
  renderOrder = 0;

  constructor(options: ShapeOptions = {}) {
    this.transform.position.set(options.x ?? 0, options.y ?? 0, options.z ?? 0);
    this.transform.rotation.set(
      options.rotationX ?? 0,
      options.rotationY ?? 0,
      options.rotationZ ?? options.rotation ?? 0,
    );

    if (typeof options.scale === "number") {
      this.transform.scale.set(options.scale, options.scale, options.scale);
    } else if (options.scale) {
      this.transform.scale.set(options.scale.x(), options.scale.y(), options.scale.z());
    }

    this.fill = options.fill ?? [1, 0, 0, 1];
    this.stroke = options.stroke ?? [1, 0, 0, 1];
    this.lineWidth = options.lineWidth ?? 2;
    this.opacity = options.opacity ?? 1;
    this.visible = options.visible ?? true;
  }

  /** Whether this shape can write to the depth buffer in the opaque pass. */
  isOpaque(): boolean {
    return false;
  }

  abstract draw(ctx: GLContext, model: Matrix4, viewProj: Matrix4): void;
}
