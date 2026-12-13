import { Engine } from "../core/Engine";
import { Color } from "../types";

export class Material {
  private gl = Engine.current.gl;

  constructor(public color: Color = [1, 0, 1, 1]) {
    // Upload material data to GPU
  }
}
