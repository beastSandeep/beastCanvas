import { Engine } from "../core/Engine";

export class Geometry {
  private gl = Engine.current.gl;

  constructor(
    public vertices: Float32Array | Float64Array,
    public size: number,
  ) {
    // Upload geometry data to GPU
  }
}
