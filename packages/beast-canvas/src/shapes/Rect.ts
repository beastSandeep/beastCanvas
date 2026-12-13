import { Geometry } from "../core/Geometry";
import { Vector3 } from "../core/math/Vector";
import { Shape } from "../core/Shape";
import { Color } from "../types";

type RectOptions = {
  position?: Vector3;
  color?: Color;
};

export class Rect extends Shape {
  geometry: Geometry;

  constructor(
    public width: number,
    public height: number,
    options: RectOptions = {},
  ) {
    super(options.color);

    this.geometry = new Geometry(new Float32Array([0, 0, width, 0, width, height, 0, height]), 2);

    const position = options.position ?? new Vector3();

    this.transform.position.set(position.x(), position.y(), position.z());
  }
}
