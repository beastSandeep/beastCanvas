import { Node } from "../scene/Node";

export abstract class Shape extends Node {
  public abstract color: [number, number, number, number];
  public abstract geometry(): Float32Array;
}
