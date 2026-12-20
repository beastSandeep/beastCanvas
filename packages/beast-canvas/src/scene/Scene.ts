import { Shape } from "../shapes/Shape";
import { Color } from "../types";

export class SceneVariables {
  private map = new Map<string, string>();

  get(key: string, fallback = ""): string {
    return this.map.get(key) ?? fallback;
  }

  set(key: string, value: string): void {
    this.map.set(key, value);
  }
}

export class Scene {
  readonly shapes: Shape[] = [];
  readonly variables = new SceneVariables();
  background: Color = [0.06, 0.07, 0.1, 1];

  add(...shapes: Shape[]): this {
    this.shapes.push(...shapes);
    return this;
  }

  /** Removes a shape from the root of the scene. */
  remove(shape: Shape): this {
    const idx = this.shapes.indexOf(shape);
    if (idx !== -1) this.shapes.splice(idx, 1);
    return this;
  }
}
