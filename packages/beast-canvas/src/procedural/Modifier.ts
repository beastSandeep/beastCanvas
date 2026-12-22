import type { MeshGeometry } from "../shapes/3D/Mesh3D";
import { EvaluationContext, ItemState } from "./state";

/** Reusable geometry modifier function (pairs directly with `bendMesh`, `twistMesh`, `waveMesh`, etc.). */
export type GeometryModifierFn = (geometry: MeshGeometry, context: EvaluationContext) => MeshGeometry;

/** Reusable per-item property modifier function. */
export type ItemModifierFn = (item: ItemState, context: EvaluationContext) => void;

/**
 * Composable Modifier wrapping either a custom 3D geometry deformer or an item-state operation.
 */
export class Modifier {
  enabled = true;
  private fn: ItemModifierFn;

  constructor(fn: ItemModifierFn, enabled = true) {
    this.fn = fn;
    this.enabled = enabled;
  }

  evaluate(item: ItemState, context: EvaluationContext): void {
    if (!this.enabled) return;
    this.fn(item, context);
  }
}
