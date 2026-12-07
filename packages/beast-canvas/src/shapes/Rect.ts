import { Vector4 } from "../core/Vector";
import { Shape } from "./Shape";
const resolution = [800, 600];

export type RectOptions = {
  x?: number;
  y?: number;
  width: number;
  height?: number;
  color?: Vector4;
};

export class Rect extends Shape {
  public x: number;
  public y: number;
  public width: number;
  public height: number;
  public color: Vector4;

  constructor(options: RectOptions) {
    super();

    this.x = options.x ?? 0;
    this.y = options.y ?? 0;
    this.width = options.width;
    this.height = options.height ?? options.width;
    this.color = options.color?.divide(255) ?? new Vector4(1, 0, 1, 1);
  }

  //prettier-ignore
  public geometry(): Float32Array {
    const width = this.width / resolution[0];
    const height = this.width / resolution[1];

    const x = this.x / resolution[0];
    const y = this.y / resolution[1];

    return new Float32Array([
      x - width / 2, y - height / 2,
      width + x - width / 2, y - height / 2,
      x - width / 2, height + y - height / 2,

      x - width / 2, height + y - height / 2,
      width + x - width / 2, y - height / 2,
      width + x - width / 2, height + y - height / 2,
    ]);
  }
}
