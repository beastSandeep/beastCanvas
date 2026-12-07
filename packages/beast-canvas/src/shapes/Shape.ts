// Shape.ts
import { Vector4 } from "../core/Vector";
import { Node } from "../scene/Node";

export abstract class Shape extends Node {
  public abstract color: Vector4;
  public abstract geometry(): Float32Array;
}
