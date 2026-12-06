import { Shape } from "./Shape";

export type RectOptions = {
  width: number;
  height?: number;
  color?: [number, number, number, number];
};

export class Rect extends Shape {
  public width: number;
  public height: number;
  public color: [number, number, number, number];

  constructor(options: RectOptions) {
    super();

    this.width = options.width;
    this.height = options.height ?? options.width;
    this.color = options.color ?? [1, 1, 1, 1];
  }

  public geometry(): Float32Array {
    return new Float32Array([
      0,
      0,
      this.width,
      0,
      0,
      this.height,

      0,
      this.height,
      this.width,
      0,
      this.width,
      this.height,
    ]);
  }
}
