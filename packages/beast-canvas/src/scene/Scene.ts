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
  /** Logical canvas width in world pixels (used by `view.Left`, `view.Right`, etc.). @default 1920 */
  width = 1920;
  /** Logical canvas height in world pixels (used by `view.Top`, `view.Bottom`, etc.). @default 1080 */
  height = 1080;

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

  /** Disposes every shape (and nested resources) in this scene and clears `shapes`. */
  dispose(): void {
    const list = this.shapes.slice();
    this.shapes.length = 0;
    for (const shape of list) {
      shape.dispose();
    }
  }
}
