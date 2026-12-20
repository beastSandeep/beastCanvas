import { Shape } from "../shapes/Shape";
import { Color } from "../types";

export class Scene {
  readonly shapes: Shape[] = [];
  background: Color = [0.06, 0.07, 0.1, 1];

  add(...shapes: Shape[]): this {
    this.shapes.push(...shapes);
    return this;
  }

  // remove(shape: Shape): this {
  //   const idx = this.shapes.indexOf(shape);
  //   if (idx !== -1) this.shapes.splice(idx, 1);
  //   return this;
  // }
}
