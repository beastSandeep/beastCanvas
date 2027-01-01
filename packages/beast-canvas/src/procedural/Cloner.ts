import { Color } from "../core/Color";
import { InstancedMesh, InstancedMeshOptions } from "../shapes/3D/InstancedMesh";
import { Group } from "../shapes/Group";
import { Shape } from "../shapes/Shape";
import { Effect, EffectOptions } from "./effects";
import {
  sampleFibonacci,
  samplePoissonDisk,
  sampleScatter,
  sampleVoronoiCells,
} from "./distributions";
import { Field } from "./fields";
import { ArrayModifierLike } from "./modifiers";
import {
  applyItemStateToShape,
  createEvaluationContext,
  createItemState,
  createSeededRandom,
  EvaluationContext,
  ItemState,
  resetItemState,
  Vec3,
} from "./state";

export type GridStagger = "none" | "row" | "column" | "hex";

export interface GridCellMeta {
  index: number;
  row: number;
  col: number;
  layer: number;
  u: number;
  v: number;
  w: number;
  distFromCenter: number;
  angle: number;
  checker: 0 | 1;
  isEdge: boolean;
  position: Vec3;
}

export type ClonerLayout =
  | "grid"
  | "line"
  | "circle"
  | "spiral"
  | "curve"
  | "random"
  | "fibonacci"
  | "scatter"
  | "poisson"
  | "voronoi"
  | "custom";

export interface ClonerOptions {
  /** Layout arrangement mode. @default "grid" */
  layout?: ClonerLayout;
  /** Source shape factory called once per clone (or a single template shape cloned via `item`). */
  createItem: (index: number, row: number, col: number) => Shape;
  /** Number of clones for `"line"`, `"circle"`, `"spiral"`, `"curve"`, `"random"`, `"custom"`. @default 12 */
  count?: number;
  /** Row count for `"grid"` layout. @default 5 */
  rows?: number;
  /** Column count for `"grid"` layout. @default 8 */
  columns?: number;
  /** Spacing between grid cells or line items. @default 16 */
  gap?: number;
  /** Optional X gap override for grids. */
  gapX?: number;
  /** Optional Y gap override for grids. */
  gapY?: number;
  /** Optional Z gap override for 3D lattice grids. */
  gapZ?: number;
  /** Depth layer count for 3D volumetric grids (`rows × columns × layers`). @default 1 */
  layers?: number;
  /** Row/column/hex stagger arrangement mode. @default "none" */
  stagger?: GridStagger;
  /** Fractional stagger shift (`0.5` = classic brick/hex offset). @default 0.5 */
  staggerAmount?: number;
  /** Optional cell predicate to carve shapes out of the grid. */
  filter?: (meta: GridCellMeta) => boolean;
  /** Optional field used to carve out cells where `sample(pos) < maskThreshold`. */
  maskField?: Field | null;
  /** Threshold used with `maskField`. @default 0.5 */
  maskThreshold?: number;
  /** Radius for `"circle"` / `"spiral"` layouts. @default 220 */
  radius?: number;
  /** Outer radius for `"spiral"` layout. @default 340 */
  endRadius?: number;
  /** Number of spiral turns. @default 2.5 */
  turns?: number;
  /** Random bounds `[width, height]` for `"random"`, `"scatter"`, `"poisson"`, `"voronoi"` layouts. @default [800, 500] */
  spread?: [number, number];
  /** Minimum spacing for `"poisson"` layout. @default 42 */
  minDistance?: number;
  /** Generate 3D Fibonacci sphere points for `"fibonacci"` layout. @default false */
  fibonacci3D?: boolean;
  /** Lloyd relaxation iterations for `"voronoi"` layout. @default 2 */
  relaxIterations?: number;
  /** Deterministic PRNG seed for `"random"`, `"scatter"`, `"poisson"`, `"voronoi"` layouts. @default 1337 */
  seed?: number;
  /** Curve points for `"curve"` layout. */
  curvePoints?: Vec3[];
  /** Custom position callback for `"custom"` layout. */
  positionAt?: (index: number, count: number) => Partial<Vec3>;
  /** Optional container name. */
  name?: string;
  /** Grid plane (`"xy"` for 2D, `"xz"` for 3D ground/wave grids). @default "xy" */
  plane?: "xy" | "xz";
  /** Optional initial uniform/per-axis scale for instanced-only clones. */
  baseScale?: number | Partial<Vec3>;
  /** Optional initial base color for instanced-only clones. */
  baseColor?: string;
}

/**
 * Procedural Cloner (Cinema 4D MoGraph-style) that generates multiple arranged `Shape`
 * instances, preserves immutable base states, and evaluates `Effect` stacks deterministically.
 */
export class Cloner extends Group {
  readonly items: ItemState[] = [];
  readonly shapes: Shape[] = [];
  readonly effects: Effect[] = [];
  readonly modifiers: ArrayModifierLike[] = [];
  /** Automatically evaluates effects each frame during rendering. @default true */
  autoEvaluate = true;
  private boundMesh: InstancedMesh | null = null;

  /**
   * Creates a new `Cloner`.
   *
   * **Options**
   * - `layout?`: Layout arrangement mode. Default: `"grid"`
   * - `createItem`: Source shape factory called once per clone (or a single template shape cloned via `item`).
   * - `count?`: Number of clones for `"line"`, `"circle"`, `"spiral"`, `"curve"`, `"random"`, `"custom"`. Default: `12`
   * - `rows?`: Row count for `"grid"` layout. Default: `5`
   * - `columns?`: Column count for `"grid"` layout. Default: `8`
   * - `gap?`: Spacing between grid cells or line items. Default: `16`
   * - `gapX?`: Optional X gap override for grids.
   * - `gapY?`: Optional Y gap override for grids.
   * - `gapZ?`: Optional Z gap override for 3D lattice grids.
   * - `layers?`: Depth layer count for 3D volumetric grids (`rows × columns × layers`). Default: `1`
   * - `stagger?`: Row/column/hex stagger arrangement mode. Default: `"none"`
   * - `staggerAmount?`: Fractional stagger shift (`0.5` = classic brick/hex offset). Default: `0.5`
   * - `filter?`: Optional cell predicate to carve shapes out of the grid.
   * - `maskField?`: Optional field used to carve out cells where `sample(pos) < maskThreshold`.
   * - `maskThreshold?`: Threshold used with `maskField`. Default: `0.5`
   * - `radius?`: Radius for `"circle"` / `"spiral"` layouts. Default: `220`
   * - `endRadius?`: Outer radius for `"spiral"` layout. Default: `340`
   * - `turns?`: Number of spiral turns. Default: `2.5`
   * - `spread?`: Random bounds `[width, height]` for `"random"`, `"scatter"`, `"poisson"`, `"voronoi"` layouts. Default: `[800, 500]`
   * - `minDistance?`: Minimum spacing for `"poisson"` layout. Default: `42`
   * - `fibonacci3D?`: Generate 3D Fibonacci sphere points for `"fibonacci"` layout. Default: `false`
   * - `relaxIterations?`: Lloyd relaxation iterations for `"voronoi"` layout. Default: `2`
   * - `seed?`: Deterministic PRNG seed for `"random"`, `"scatter"`, `"poisson"`, `"voronoi"` layouts. Default: `1337`
   * - `curvePoints?`: Curve points for `"curve"` layout.
   * - `positionAt?`: Custom position callback for `"custom"` layout.
   * - `name?`: Optional container name.
   * - `plane?`: Grid plane (`"xy"` for 2D, `"xz"` for 3D ground/wave grids). Default: `"xy"`
   * - `baseScale?`: Optional initial uniform/per-axis scale for instanced-only clones.
   * - `baseColor?`: Optional initial base color for instanced-only clones.
   */
  constructor(options: ClonerOptions) {
    super({ name: options.name ?? "Cloner" });

    const layout = options.layout ?? "grid";
    const rows = Math.max(1, Math.round(options.rows ?? 5));
    const cols = Math.max(1, Math.round(options.columns ?? 8));
    const layers = layout === "grid" ? Math.max(1, Math.round(options.layers ?? 1)) : 1;
    const totalCandidates =
      layout === "grid"
        ? rows * cols * layers
        : Math.max(1, Math.round(options.count ?? 12));

    const gap = options.gap ?? 16;
    const gx = options.gapX ?? gap;
    const gy = options.gapY ?? gap;
    const gz = options.gapZ ?? gap;
    const stagger = options.stagger ?? "none";
    const staggerAmt = options.staggerAmount ?? 0.5;
    const radius = options.radius ?? 220;
    const endRadius = options.endRadius ?? 340;
    const turns = options.turns ?? 2.5;
    const rng = createSeededRandom(options.seed ?? 1337);
    const [spreadW, spreadH] = options.spread ?? [800, 500];
    const maskCtx = createEvaluationContext({ time: 0 });
    const maskThreshold = options.maskThreshold ?? 0.5;
    const plane = options.plane ?? "xy";

    const precomputed =
      layout === "fibonacci"
        ? sampleFibonacci({ count: totalCandidates, radius, sphere3D: options.fibonacci3D, plane })
        : layout === "scatter"
          ? sampleScatter({ count: totalCandidates, spread: options.spread, seed: options.seed, plane })
          : layout === "poisson"
            ? samplePoissonDisk({
                spread: options.spread,
                minDistance: options.minDistance,
                maxCount: totalCandidates,
                seed: options.seed,
                plane,
              })
            : layout === "voronoi"
              ? sampleVoronoiCells({
                  count: totalCandidates,
                  spread: options.spread,
                  relaxIterations: options.relaxIterations,
                  seed: options.seed,
                  plane,
                }).map((c) => c.centroid)
              : null;

    const effectiveCandidates = precomputed ? precomputed.length : totalCandidates;
    const cells: GridCellMeta[] = [];
    for (let i = 0; i < effectiveCandidates; i++) {
      const layerSize = rows * cols;
      const layer = layout === "grid" ? Math.floor(i / layerSize) : 0;
      const inLayer = layout === "grid" ? i % layerSize : i;
      const row = layout === "grid" ? Math.floor(inLayer / cols) : 0;
      const col = layout === "grid" ? inLayer % cols : i;

      let px = 0;
      let py = 0;
      let pz = 0;

      if (layout === "grid") {
        let offX = 0;
        let offY = 0;
        if (stagger === "row" || stagger === "hex") {
          offX = row % 2 === 1 ? gx * staggerAmt : 0;
        } else if (stagger === "column") {
          offY = col % 2 === 1 ? gy * staggerAmt : 0;
        }
        const rowStep = stagger === "hex" ? gy * 0.8660254 : gy;
        px = (col - (cols - 1) * 0.5) * gx + offX;
        const primaryY = ((rows - 1) * 0.5 - row) * rowStep + offY;
        const depthZ = (layer - (layers - 1) * 0.5) * gz;
        if (plane === "xz") {
          pz = -primaryY;
          py = depthZ;
        } else {
          py = primaryY;
          pz = depthZ;
        }
      } else if (layout === "line") {
        px = (i - (totalCandidates - 1) * 0.5) * gx;
      } else if (layout === "circle") {
        const a = (i / totalCandidates) * Math.PI * 2;
        px = Math.cos(a) * radius;
        py = Math.sin(a) * radius;
      } else if (layout === "spiral") {
        const t = totalCandidates > 1 ? i / (totalCandidates - 1) : 0;
        const a = t * turns * Math.PI * 2;
        const r = radius + (endRadius - radius) * t;
        px = Math.cos(a) * r;
        py = Math.sin(a) * r;
      } else if (layout === "curve" && options.curvePoints && options.curvePoints.length >= 2) {
        const pts = options.curvePoints;
        const t = totalCandidates > 1 ? i / (totalCandidates - 1) : 0;
        const scaled = t * (pts.length - 1);
        const seg = Math.min(pts.length - 2, Math.floor(scaled));
        const localT = scaled - seg;
        const a = pts[seg];
        const b = pts[seg + 1];
        px = a.x + (b.x - a.x) * localT;
        py = a.y + (b.y - a.y) * localT;
        pz = a.z + (b.z - a.z) * localT;
      } else if (precomputed) {
        px = precomputed[i].x;
        py = precomputed[i].y;
        pz = precomputed[i].z;
      } else if (layout === "random") {
        px = (rng() - 0.5) * spreadW;
        py = (rng() - 0.5) * spreadH;
      } else if (layout === "custom" && options.positionAt) {
        const p = options.positionAt(i, totalCandidates);
        px = p.x ?? 0;
        py = p.y ?? 0;
        pz = p.z ?? 0;
      }

      const u = layout === "grid" ? (cols > 1 ? col / (cols - 1) : 0.5) : totalCandidates > 1 ? i / (totalCandidates - 1) : 0.5;
      const v = layout === "grid" ? (rows > 1 ? row / (rows - 1) : 0.5) : 0.5;
      const w = layout === "grid" ? (layers > 1 ? layer / (layers - 1) : 0.5) : 0.5;
      const distFromCenter = Math.hypot((u - 0.5) * 2, (v - 0.5) * 2, layers > 1 ? (w - 0.5) * 2 : 0) / Math.SQRT2;
      const angle = Math.atan2(v - 0.5, u - 0.5);
      const checker: 0 | 1 = ((row + col + layer) & 1) as 0 | 1;
      const isEdge =
        layout === "grid"
          ? row === 0 || row === rows - 1 || col === 0 || col === cols - 1 || (layers > 1 && (layer === 0 || layer === layers - 1))
          : i === 0 || i === totalCandidates - 1;

      const meta: GridCellMeta = {
        index: cells.length,
        row,
        col,
        layer,
        u,
        v,
        w,
        distFromCenter: Math.min(1, distFromCenter),
        angle,
        checker,
        isEdge,
        position: { x: px, y: py, z: pz },
      };

      if (options.filter && !options.filter(meta)) continue;
      if (options.maskField && options.maskField.sample(meta.position, maskCtx) < maskThreshold) continue;
      cells.push(meta);
    }

    const finalCount = cells.length;
    for (let i = 0; i < finalCount; i++) {
      const m = cells[i];
      const shape = options.createItem(i, m.row, m.col);
      const rawFill =
        typeof shape.fill === "function" ? shape.fill() : (shape.fill as unknown as string);
      const fillRgba = Color.toRGBA(rawFill as string);
      const state = createItemState({
        index: i,
        row: m.row,
        col: m.col,
        layer: m.layer,
        count: finalCount,
        u: m.u,
        v: m.v,
        w: m.w,
        distFromCenter: m.distFromCenter,
        angle: m.angle,
        checker: m.checker,
        isEdge: m.isEdge,
        position: m.position,
        rotation: {
          x: shape.rotation.x(),
          y: shape.rotation.y(),
          z: shape.rotation.z(),
        },
        scale: {
          x: shape.scale.x(),
          y: shape.scale.y(),
          z: shape.scale.z(),
        },
        color: fillRgba,
        opacity:
          typeof shape.opacity === "function" ? shape.opacity() : (shape.opacity as unknown as number),
      });

      this.items.push(state);
      this.shapes.push(shape);
      applyItemStateToShape(state, shape);
      this.add(shape);
    }
  }

  /** Appends an `Effect` / effector (or options object) to this cloner's ordered effect stack. */
  addEffect(effect: Effect | EffectOptions): this {
    this.effects.push(effect instanceof Effect ? effect : new Effect(effect));
    return this;
  }

  /** Alias for `addEffect()` matching Cinema 4D MoGraph effector terminology. */
  addEffector(effector: Effect | EffectOptions): this {
    return this.addEffect(effector);
  }

  /** Appends a Blender-style array/item modifier to run after reset and before effects. */
  addModifier(modifier: ArrayModifierLike): this {
    this.modifiers.push(modifier);
    return this;
  }

  /** Removes all effects from this cloner. */
  clearEffects(): this {
    this.effects.length = 0;
    return this;
  }

  /** Creates, binds, and returns an `InstancedMesh` sized to this cloner's item count. */
  toInstancedMesh(options: Omit<InstancedMeshOptions, "count"> = {}): InstancedMesh {
    const mesh = new InstancedMesh({
      ...options,
      name: options.name ?? `${this.name}-instanced`,
      count: Math.max(1, this.items.length),
    });
    this.bindInstancedMesh(mesh);
    return mesh;
  }

  /**
   * Binds an `InstancedMesh` so this cloner automatically updates it every frame
   * without manual `evaluateToInstancedMesh()` calls inside your animation loop.
   */
  bindInstancedMesh(mesh: InstancedMesh | null): this {
    this.boundMesh = mesh;
    if (mesh) {
      // Hide duplicate cloned child shapes so only the single instanced draw call renders
      for (const s of this.shapes) s.visible = false;
    }
    return this;
  }

  /**
   * Deterministically resets every clone to its immutable base state, runs all
   * effects in order, and writes evaluated properties to either the bound `InstancedMesh`
   * or the renderable child shapes.
   */
  evaluate(context?: Partial<EvaluationContext>): this {
    if (this.boundMesh) {
      return this.evaluateToInstancedMesh(this.boundMesh, context);
    }
    const ctx = createEvaluationContext(context);
    for (let i = 0; i < this.items.length; i++) {
      resetItemState(this.items[i]);
    }
    for (let m = 0; m < this.modifiers.length; m++) {
      if (this.modifiers[m].enabled) this.modifiers[m].evaluate(this.items, ctx);
    }
    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      for (let e = 0; e < this.effects.length; e++) {
        this.effects[e].evaluate(item, ctx);
      }
      applyItemStateToShape(item, this.shapes[i]);
    }
    return this;
  }

  /** Evaluates this cloner directly into a single GPU-instanced `InstancedMesh` (1 draw call for thousands of clones). */
  evaluateToInstancedMesh(
    mesh: InstancedMesh,
    context?: Partial<EvaluationContext>,
  ): this {
    const ctx = createEvaluationContext(context);
    const limit = Math.min(this.items.length, mesh.count);
    for (let i = 0; i < limit; i++) {
      resetItemState(this.items[i]);
    }
    for (let m = 0; m < this.modifiers.length; m++) {
      if (this.modifiers[m].enabled) this.modifiers[m].evaluate(this.items, ctx);
    }
    for (let i = 0; i < limit; i++) {
      const item = this.items[i];
      for (let e = 0; e < this.effects.length; e++) {
        this.effects[e].evaluate(item, ctx);
      }
      mesh.setTransformAt(i, {
        x: item.position.x,
        y: item.position.y,
        z: item.position.z,
        rx: item.rotation.x,
        ry: item.rotation.y,
        rz: item.rotation.z,
        sx: item.scale.x,
        sy: item.scale.y,
        sz: item.scale.z,
      });
      mesh.setColorAt(i, [
        item.color[0],
        item.color[1],
        item.color[2],
        item.color[3] * item.opacity,
      ]);
    }
    mesh.commit();
    return this;
  }
}

/**
 * Writes an array of evaluated `ItemState`s straight into a single `InstancedMesh`
 * draw call (useful when evaluating thousands of lightweight items without `Shape` nodes).
 */
export function syncItemsToInstancedMesh(
  items: readonly ItemState[],
  mesh: InstancedMesh,
): void {
  const limit = Math.min(items.length, mesh.count);
  for (let i = 0; i < limit; i++) {
    const item = items[i];
    mesh.setTransformAt(i, {
      x: item.position.x,
      y: item.position.y,
      z: item.position.z,
      rx: item.rotation.x,
      ry: item.rotation.y,
      rz: item.rotation.z,
      sx: item.scale.x,
      sy: item.scale.y,
      sz: item.scale.z,
    });
    mesh.setColorAt(i, [
      item.color[0],
      item.color[1],
      item.color[2],
      item.color[3] * item.opacity,
    ]);
  }
  mesh.commit();
}

export interface GridClonerOptions extends Omit<ClonerOptions, "layout" | "count"> {
  rows: number;
  columns: number;
}

/** Convenience `Cloner` pre-configured for `"grid"` layout. */
export class Grid extends Cloner {
  /**
   * Creates a new `Grid`.
   *
   * **Options**
   * - `rows`: Row count for `"grid"` layout. Default: `5`
   * - `columns`: Column count for `"grid"` layout. Default: `8`
   * - `name?`: Optional container name.
   * - `radius?`: Radius for `"circle"` / `"spiral"` layouts. Default: `220`
   * - `gap?`: Spacing between grid cells or line items. Default: `16`
   * - `createItem`: Source shape factory called once per clone (or a single template shape cloned via `item`).
   * - `gapX?`: Optional X gap override for grids.
   * - `gapY?`: Optional Y gap override for grids.
   * - `gapZ?`: Optional Z gap override for 3D lattice grids.
   * - `layers?`: Depth layer count for 3D volumetric grids (`rows × columns × layers`). Default: `1`
   * - `stagger?`: Row/column/hex stagger arrangement mode. Default: `"none"`
   * - `staggerAmount?`: Fractional stagger shift (`0.5` = classic brick/hex offset). Default: `0.5`
   * - `filter?`: Optional cell predicate to carve shapes out of the grid.
   * - `maskField?`: Optional field used to carve out cells where `sample(pos) < maskThreshold`.
   * - `maskThreshold?`: Threshold used with `maskField`. Default: `0.5`
   * - `endRadius?`: Outer radius for `"spiral"` layout. Default: `340`
   * - `turns?`: Number of spiral turns. Default: `2.5`
   * - `spread?`: Random bounds `[width, height]` for `"random"`, `"scatter"`, `"poisson"`, `"voronoi"` layouts. Default: `[800, 500]`
   * - `minDistance?`: Minimum spacing for `"poisson"` layout. Default: `42`
   * - `fibonacci3D?`: Generate 3D Fibonacci sphere points for `"fibonacci"` layout. Default: `false`
   * - `relaxIterations?`: Lloyd relaxation iterations for `"voronoi"` layout. Default: `2`
   * - `seed?`: Deterministic PRNG seed for `"random"`, `"scatter"`, `"poisson"`, `"voronoi"` layouts. Default: `1337`
   * - `curvePoints?`: Curve points for `"curve"` layout.
   * - `positionAt?`: Custom position callback for `"custom"` layout.
   * - `plane?`: Grid plane (`"xy"` for 2D, `"xz"` for 3D ground/wave grids). Default: `"xy"`
   * - `baseScale?`: Optional initial uniform/per-axis scale for instanced-only clones.
   * - `baseColor?`: Optional initial base color for instanced-only clones.
   */
  constructor(options: GridClonerOptions) {
    super({ ...options, layout: "grid", name: options.name ?? "Grid" });
  }
}
