import { Color } from "../types";
import { Geometry } from "./Geometry";
import { Material } from "./Material";
import { Transform } from "./Transform";

export abstract class Shape {
  abstract geometry: Geometry;

  transform = new Transform();
  material: Material;

  constructor(color: Color = [1, 0, 1, 1]) {
    this.material = new Material(color);
  }
}
