import { EvaluationContext, ItemState, resetItemState, Vec3 } from "./state";
import type { MeshGeometry } from "../shapes/3D/Mesh3D";
import type { Node } from "../shapes/Node";

/** Reusable geometry modifier function (pairs directly with `bendMesh`, `twistMesh`, `waveMesh`, etc.). */
export type GeometryModifierFn = (geometry: MeshGeometry, context: EvaluationContext) => MeshGeometry;

/** Reusable per-item property modifier function. */
export type ItemModifierFn = (item: ItemState, context: EvaluationContext) => void;

/** Composable Modifier wrapping either a custom 3D geometry deformer or an item-state operation. */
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

export interface ArrayModifierOptions {
  /** Number of generated copies (including the original). @default 5 */
  count?: number;
  /** Constant world-space offset added per copy. @default { x: 80, y: 0, z: 0 } */
  constantOffset?: Partial<Vec3>;
  /** Relative offset multiplied by `itemSize` per copy. @default { x: 0, y: 0, z: 0 } */
  relativeOffset?: Partial<Vec3>;
  /** Reference item dimensions used by `relativeOffset`. @default { x: 40, y: 40, z: 40 } */
  itemSize?: Partial<Vec3>;
  /** Incremental Euler rotation in degrees per copy. @default { x: 0, y: 0, z: 0 } */
  rotationStep?: Partial<Vec3>;
  /** Incremental scale delta per copy. @default { x: 0, y: 0, z: 0 } */
  scaleStep?: Partial<Vec3>;
  /** Optional target object whose transform contributes per-copy offset (like Blender Object Offset). */
  objectOffset?: Node | null;
  enabled?: boolean;
}

/**
 * Blender-style **ArrayModifier** supporting constant offset, relative offset,
 * incremental rotation/scale, and optional `objectOffset` node tracking.
 */
export class ArrayModifier {
  count: number;
  constantOffset: Partial<Vec3>;
  relativeOffset: Partial<Vec3>;
  itemSize: Partial<Vec3>;
  rotationStep: Partial<Vec3>;
  scaleStep: Partial<Vec3>;
  objectOffset: Node | null;
  enabled: boolean;

  /**
   * Creates a new `ArrayModifier`.
   *
   * **Options**
   * - `count?`: Number of generated copies (including the original). Default: `5`
   * - `constantOffset?`: Constant world-space offset added per copy. Default: `{ x: 80, y: 0, z: 0 }`
   * - `relativeOffset?`: Relative offset multiplied by `itemSize` per copy. Default: `{ x: 0, y: 0, z: 0 }`
   * - `itemSize?`: Reference item dimensions used by `relativeOffset`. Default: `{ x: 40, y: 40, z: 40 }`
   * - `rotationStep?`: Incremental Euler rotation in degrees per copy. Default: `{ x: 0, y: 0, z: 0 }`
   * - `scaleStep?`: Incremental scale delta per copy. Default: `{ x: 0, y: 0, z: 0 }`
   * - `objectOffset?`: Optional target object whose transform contributes per-copy offset (like Blender Object Offset).
   * - `enabled?`
   */
  constructor(options: ArrayModifierOptions = {}) {
    this.count = Math.max(1, Math.round(options.count ?? 5));
    this.constantOffset = options.constantOffset ?? { x: 80, y: 0, z: 0 };
    this.relativeOffset = options.relativeOffset ?? {};
    this.itemSize = options.itemSize ?? { x: 40, y: 40, z: 40 };
    this.rotationStep = options.rotationStep ?? {};
    this.scaleStep = options.scaleStep ?? {};
    this.objectOffset = options.objectOffset ?? null;
    this.enabled = options.enabled ?? true;
  }

  /** Applies the array transform sequentially across `items`. */
  evaluate(items: readonly ItemState[], _ctx?: EvaluationContext): void {
    void _ctx;
    if (!this.enabled) return;

    const sx = (this.constantOffset.x ?? 0) + (this.relativeOffset.x ?? 0) * (this.itemSize.x ?? 40);
    const sy = (this.constantOffset.y ?? 0) + (this.relativeOffset.y ?? 0) * (this.itemSize.y ?? 40);
    const sz = (this.constantOffset.z ?? 0) + (this.relativeOffset.z ?? 0) * (this.itemSize.z ?? 40);

    const ox = this.objectOffset ? this.objectOffset.position.x() : 0;
    const oy = this.objectOffset ? this.objectOffset.position.y() : 0;
    const oz = this.objectOffset ? this.objectOffset.position.z() : 0;

    const rx = (this.rotationStep.x ?? 0) + (this.objectOffset ? this.objectOffset.rotation.x() : 0);
    const ry = (this.rotationStep.y ?? 0) + (this.objectOffset ? this.objectOffset.rotation.y() : 0);
    const rz = (this.rotationStep.z ?? 0) + (this.objectOffset ? this.objectOffset.rotation.z() : 0);

    const limit = Math.min(items.length, this.count);
    for (let i = 0; i < limit; i++) {
      const item = items[i];
      item.position.x += (sx + ox) * i;
      item.position.y += (sy + oy) * i;
      item.position.z += (sz + oz) * i;
      item.rotation.x += rx * i;
      item.rotation.y += ry * i;
      item.rotation.z += rz * i;
      item.scale.x *= 1 + (this.scaleStep.x ?? 0) * i;
      item.scale.y *= 1 + (this.scaleStep.y ?? 0) * i;
      item.scale.z *= 1 + (this.scaleStep.z ?? 0) * i;
    }
  }
}

export interface LinearArrayOptions {
  /** Spacing between consecutive items. @default 70 */
  spacing?: number;
  /** Normalized direction vector. @default { x: 1, y: 0, z: 0 } */
  direction?: Partial<Vec3>;
  /** Center the array around `(0, 0, 0)`. @default true */
  center?: boolean;
  /** Incremental rotation per item in degrees. */
  rotationStep?: Partial<Vec3>;
  enabled?: boolean;
}

/** Arranges items evenly along an arbitrary 3D direction vector. */
export class LinearArray {
  spacing: number;
  direction: Vec3;
  center: boolean;
  rotationStep: Partial<Vec3>;
  enabled: boolean;

  /**
   * Creates a new `LinearArray`.
   *
   * **Options**
   * - `spacing?`: Spacing between consecutive items. Default: `70`
   * - `direction?`: Normalized direction vector. Default: `{ x: 1, y: 0, z: 0 }`
   * - `center?`: Center the array around `(0, 0, 0)`. Default: `true`
   * - `rotationStep?`: Incremental rotation per item in degrees.
   * - `enabled?`
   */
  constructor(options: LinearArrayOptions = {}) {
    this.spacing = options.spacing ?? 70;
    const dx = options.direction?.x ?? 1;
    const dy = options.direction?.y ?? 0;
    const dz = options.direction?.z ?? 0;
    const len = Math.hypot(dx, dy, dz) || 1;
    this.direction = { x: dx / len, y: dy / len, z: dz / len };
    this.center = options.center ?? true;
    this.rotationStep = options.rotationStep ?? {};
    this.enabled = options.enabled ?? true;
  }

  evaluate(items: readonly ItemState[]): void {
    if (!this.enabled || items.length === 0) return;
    const half = this.center ? (items.length - 1) * 0.5 : 0;
    for (let i = 0; i < items.length; i++) {
      const k = (i - half) * this.spacing;
      const item = items[i];
      item.position.x = this.direction.x * k;
      item.position.y = this.direction.y * k;
      item.position.z = this.direction.z * k;
      item.rotation.x = (this.rotationStep.x ?? 0) * i;
      item.rotation.y = (this.rotationStep.y ?? 0) * i;
      item.rotation.z = (this.rotationStep.z ?? 0) * i;
    }
  }
}

export interface RadialArrayOptions {
  /** Circle radius in world units. @default 220 */
  radius?: number;
  /** Start angle in degrees. @default 0 */
  startAngle?: number;
  /** End angle in degrees. @default 360 */
  endAngle?: number;
  /** Orient each item toward/away from center. @default true */
  orientToCenter?: boolean;
  /** Arrangement plane (`"xy"` for 2D, `"xz"` for 3D). @default "xy" */
  plane?: "xy" | "xz";
  /** Optional incremental vertical offset per item. @default 0 */
  stepOffset?: number;
  enabled?: boolean;
}

/** Arranges items in a circular arc or full ring on `"xy"` or `"xz"`. */
export class RadialArray {
  radius: number;
  startAngle: number;
  endAngle: number;
  orientToCenter: boolean;
  plane: "xy" | "xz";
  stepOffset: number;
  enabled: boolean;

  /**
   * Creates a new `RadialArray`.
   *
   * **Options**
   * - `radius?`: Circle radius in world units. Default: `220`
   * - `startAngle?`: Start angle in degrees. Default: `0`
   * - `endAngle?`: End angle in degrees. Default: `360`
   * - `orientToCenter?`: Orient each item toward/away from center. Default: `true`
   * - `plane?`: Arrangement plane (`"xy"` for 2D, `"xz"` for 3D). Default: `"xy"`
   * - `stepOffset?`: Optional incremental vertical offset per item. Default: `0`
   * - `enabled?`
   */
  constructor(options: RadialArrayOptions = {}) {
    this.radius = options.radius ?? 220;
    this.startAngle = options.startAngle ?? 0;
    this.endAngle = options.endAngle ?? 360;
    this.orientToCenter = options.orientToCenter ?? true;
    this.plane = options.plane ?? "xy";
    this.stepOffset = options.stepOffset ?? 0;
    this.enabled = options.enabled ?? true;
  }

  evaluate(items: readonly ItemState[]): void {
    if (!this.enabled || items.length === 0) return;
    const spanDeg = this.endAngle - this.startAngle;
    const isFull = Math.abs(Math.abs(spanDeg) - 360) < 0.01;
    const denom = isFull ? items.length : Math.max(1, items.length - 1);

    for (let i = 0; i < items.length; i++) {
      const deg = this.startAngle + (spanDeg * i) / denom;
      const rad = (deg * Math.PI) / 180;
      const x = Math.cos(rad) * this.radius;
      const y = Math.sin(rad) * this.radius;
      const item = items[i];
      if (this.plane === "xz") {
        item.position.x = x;
        item.position.z = y;
        item.position.y = i * this.stepOffset;
        if (this.orientToCenter) item.rotation.y = -deg + 90;
      } else {
        item.position.x = x;
        item.position.y = y;
        item.position.z = i * this.stepOffset;
        if (this.orientToCenter) item.rotation.z = deg;
      }
    }
  }
}

export interface SpiralArrayOptions {
  /** Starting spiral radius. @default 40 */
  startRadius?: number;
  /** Ending spiral radius. @default 320 */
  endRadius?: number;
  /** Number of full revolutions. @default 3 */
  turns?: number;
  /** Total height progression along Z (or Y on `"xz"` plane). @default 0 */
  height?: number;
  /** Arrangement plane (`"xy"` or `"xz"`). @default "xy" */
  plane?: "xy" | "xz";
  /** Align rotation to spiral tangent. @default true */
  orientToTangent?: boolean;
  enabled?: boolean;
}

/** Arranges items along a smooth Archimedean / helical 2D or 3D spiral. */
export class SpiralArray {
  startRadius: number;
  endRadius: number;
  turns: number;
  height: number;
  plane: "xy" | "xz";
  orientToTangent: boolean;
  enabled: boolean;

  /**
   * Creates a new `SpiralArray`.
   *
   * **Options**
   * - `startRadius?`: Starting spiral radius. Default: `40`
   * - `endRadius?`: Ending spiral radius. Default: `320`
   * - `turns?`: Number of full revolutions. Default: `3`
   * - `height?`: Total height progression along Z (or Y on `"xz"` plane). Default: `0`
   * - `plane?`: Arrangement plane (`"xy"` or `"xz"`). Default: `"xy"`
   * - `orientToTangent?`: Align rotation to spiral tangent. Default: `true`
   * - `enabled?`
   */
  constructor(options: SpiralArrayOptions = {}) {
    this.startRadius = options.startRadius ?? 40;
    this.endRadius = options.endRadius ?? 320;
    this.turns = options.turns ?? 3;
    this.height = options.height ?? 0;
    this.plane = options.plane ?? "xy";
    this.orientToTangent = options.orientToTangent ?? true;
    this.enabled = options.enabled ?? true;
  }

  evaluate(items: readonly ItemState[]): void {
    if (!this.enabled || items.length === 0) return;
    const denom = Math.max(1, items.length - 1);
    for (let i = 0; i < items.length; i++) {
      const t = i / denom;
      const deg = t * this.turns * 360;
      const rad = (deg * Math.PI) / 180;
      const r = this.startRadius + (this.endRadius - this.startRadius) * t;
      const h = (t - 0.5) * this.height;
      const x = Math.cos(rad) * r;
      const y = Math.sin(rad) * r;
      const item = items[i];
      if (this.plane === "xz") {
        item.position.x = x;
        item.position.z = y;
        item.position.y = h;
        if (this.orientToTangent) item.rotation.y = -deg + 90;
      } else {
        item.position.x = x;
        item.position.y = y;
        item.position.z = h;
        if (this.orientToTangent) item.rotation.z = deg + 90;
      }
    }
  }
}

export interface ArrayModifierLike {
  enabled: boolean;
  evaluate(items: readonly ItemState[], context?: EvaluationContext): void;
}

export type GeometryModifierEntry = {
  enabled: boolean;
  apply(geom: MeshGeometry, context: EvaluationContext): MeshGeometry;
};

/** Ordered, toggleable stack of array/item modifiers and optional geometry deformers. */
export class ModifierStack {
  readonly itemModifiers: ArrayModifierLike[] = [];
  readonly geometryModifiers: GeometryModifierEntry[] = [];

  add(mod: ArrayModifierLike): this {
    this.itemModifiers.push(mod);
    return this;
  }

  addGeometry(
    apply: (geom: MeshGeometry, context: EvaluationContext) => MeshGeometry,
    enabled = true,
  ): this {
    this.geometryModifiers.push({ enabled, apply });
    return this;
  }

  remove(mod: ArrayModifierLike): this {
    const idx = this.itemModifiers.indexOf(mod);
    if (idx !== -1) this.itemModifiers.splice(idx, 1);
    return this;
  }

  clear(): this {
    this.itemModifiers.length = 0;
    this.geometryModifiers.length = 0;
    return this;
  }

  evaluate(items: readonly ItemState[], context: EvaluationContext, resetBase = false): void {
    if (resetBase) {
      for (let i = 0; i < items.length; i++) resetItemState(items[i]);
    }
    for (let m = 0; m < this.itemModifiers.length; m++) {
      const mod = this.itemModifiers[m];
      if (mod.enabled) mod.evaluate(items, context);
    }
  }

  evaluateGeometry(geom: MeshGeometry, context: EvaluationContext): MeshGeometry {
    let out = geom;
    for (let i = 0; i < this.geometryModifiers.length; i++) {
      const mod = this.geometryModifiers[i];
      if (mod.enabled) out = mod.apply(out, context);
    }
    return out;
  }
}
