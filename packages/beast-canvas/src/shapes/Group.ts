import { GLContext } from "../core/GLContext";
import { Matrix4 } from "../core/math/Matrix";
import { Shape, ShapeOptions } from "./Shape";

export type GroupOptions = Pick<
  ShapeOptions,
  | "name"
  | "x"
  | "y"
  | "z"
  | "rotationX"
  | "rotationY"
  | "rotationZ"
  | "rotation"
  | "scale"
  | "pivot"
  | "opacity"
  | "visible"
  | "renderOrder"
>;

/**
 * Empty hierarchy container that groups multiple shapes together.
 *
 * Moving, rotating, scaling, hiding, or fading a `Group` automatically propagates
 * to every child added via `group.add(...)` during `Renderer.render()`.
 */
export class Group extends Shape {
  constructor(options: GroupOptions = {}) {
    super(options);
  }

  /** Removes all children from this group. */
  clear(): this {
    for (const child of this.children) {
      child.parent = null;
    }
    this.children.length = 0;
    return this;
  }

  /** A Group draws nothing itself; `Renderer` traverses `this.children`. */
  draw(_ctx: GLContext, _model: Matrix4, _viewProj: Matrix4): void {
    void _ctx;
    void _model;
    void _viewProj;
  }
}
