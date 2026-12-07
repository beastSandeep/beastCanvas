// Scene.ts
import { Node } from "./Node";

export class Scene {
  public children: Node[] = [];

  public add(node: Node): void {
    this.children.push(node);
  }

  public remove(node: Node): void {
    this.children = this.children.filter((child) => child !== node);
  }

  public clear(): void {
    this.children = [];
  }
}
