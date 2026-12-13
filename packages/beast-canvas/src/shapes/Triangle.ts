import { Geometry } from "../core/Geometry";
import { Vector3 } from "../core/math/Vector";
import { Shape } from "../core/Shape";
import { Color } from "../types";

type TriangleOptions = {
  position?: Vector3;
  color?: Color;
};

export class Triangle extends Shape {
  geometry: Geometry;

  constructor(
    public width: number,
    public height: number,
    options: TriangleOptions = {},
  ) {
    super(options.color);

    this.geometry = new Geometry(new Float32Array([0, 0, width, 0, width / 2, height]), 2);

    const position = options.position ?? new Vector3();

    this.transform.position.set(position.x(), position.y(), position.z());
  }
}
