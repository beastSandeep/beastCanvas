import { ItemState, Vec3 } from "./state";

export type SymmetryAxis = "x" | "y" | "z" | "radial";

/** Applies **N-fold radial or axis mirror symmetry** across `items`. */
export class SymmetryModifier {
  mode: SymmetryAxis;
  folds: number;
  enabled: boolean;

  /**
   * Creates a new `SymmetryModifier`.
   *
   * **Options**
   * - `mode?`
   * - `folds?`
   * - `enabled?`
   */
  constructor(options: { mode?: SymmetryAxis; folds?: number; enabled?: boolean } = {}) {
    this.mode = options.mode ?? "radial";
    this.folds = Math.max(2, Math.round(options.folds ?? 6));
    this.enabled = options.enabled ?? true;
  }

  evaluate(items: readonly ItemState[]): void {
    if (!this.enabled || items.length === 0) return;
    if (this.mode === "x" || this.mode === "y" || this.mode === "z") {
      const half = Math.ceil(items.length / 2);
      for (let i = half; i < items.length; i++) {
        const src = items[i - half];
        const dst = items[i];
        dst.position.x = this.mode === "x" ? -src.position.x : src.position.x;
        dst.position.y = this.mode === "y" ? -src.position.y : src.position.y;
        dst.position.z = this.mode === "z" ? -src.position.z : src.position.z;
        dst.rotation.z = -src.rotation.z;
      }
      return;
    }
    const perFold = Math.max(1, Math.ceil(items.length / this.folds));
    for (let i = 0; i < items.length; i++) {
      const fold = Math.floor(i / perFold);
      const src = items[i % perFold];
      const angle = (fold / this.folds) * Math.PI * 2;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      const dst = items[i];
      dst.position.x = src.position.x * c - src.position.y * s;
      dst.position.y = src.position.x * s + src.position.y * c;
      dst.position.z = src.position.z;
      dst.rotation.z = src.rotation.z + (angle * 180) / Math.PI;
    }
  }
}

export type TessellationPattern = "square" | "triangle" | "hex";

/** Generates tile centers for **square, triangle, or hexagonal tessellations**. */
export function generateTessellation(options: {
  pattern?: TessellationPattern;
  rows?: number;
  cols?: number;
  size?: number;
} = {}): Vec3[] {
  const pattern = options.pattern ?? "hex";
  const rows = Math.max(1, Math.round(options.rows ?? 6));
  const cols = Math.max(1, Math.round(options.cols ?? 8));
  const size = options.size ?? 64;
  const out: Vec3[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let x = (c - (cols - 1) * 0.5) * size;
      let y = ((rows - 1) * 0.5 - r) * size;
      if (pattern === "hex") {
        x += r % 2 === 1 ? size * 0.5 : 0;
        y *= 0.8660254;
      } else if (pattern === "triangle") {
        x = (c - (cols - 1) * 0.5) * size * 0.55;
        y = ((rows - 1) * 0.5 - r) * size * 0.8660254;
      }
      out.push({ x, y, z: 0 });
    }
  }
  return out;
}

export type FriezePattern = "hop" | "jump" | "sidle" | "spin";

/** Arranges items into classic 1D repeating **Frieze symmetry groups**. */
export class FriezeModifier {
  pattern: FriezePattern;
  spacing: number;
  amplitude: number;
  enabled: boolean;

  /**
   * Creates a new `FriezeModifier`.
   *
   * **Options**
   * - `pattern?`
   * - `spacing?`
   * - `amplitude?`
   * - `enabled?`
   */
  constructor(options: { pattern?: FriezePattern; spacing?: number; amplitude?: number; enabled?: boolean } = {}) {
    this.pattern = options.pattern ?? "hop";
    this.spacing = options.spacing ?? 70;
    this.amplitude = options.amplitude ?? 48;
    this.enabled = options.enabled ?? true;
  }

  evaluate(items: readonly ItemState[]): void {
    if (!this.enabled || items.length === 0) return;
    const half = (items.length - 1) * 0.5;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const odd = i % 2 === 1;
      it.position.x = (i - half) * this.spacing;
      if (this.pattern === "hop") {
        it.position.y = 0;
      } else if (this.pattern === "jump") {
        it.position.y = odd ? -this.amplitude : this.amplitude;
        it.scale.y = Math.abs(it.scale.y) * (odd ? -1 : 1);
      } else if (this.pattern === "sidle") {
        it.position.y = 0;
        it.scale.x = Math.abs(it.scale.x) * (odd ? -1 : 1);
      } else {
        // spin (180° alternating glide rotation)
        it.position.y = odd ? -this.amplitude * 0.5 : this.amplitude * 0.5;
        it.rotation.z += odd ? 180 : 0;
      }
    }
  }
}

export type WallpaperGroup = "p1" | "p2" | "pm" | "p4m" | "p6m";

/** Generates fundamental-domain clone transforms for 2D **Wallpaper symmetry groups**. */
export function generateWallpaperTransforms(options: {
  group?: WallpaperGroup;
  rows?: number;
  cols?: number;
  cellSize?: number;
} = {}): Array<{ x: number; y: number; rotationDeg: number; scaleX: number; scaleY: number }> {
  const group = options.group ?? "p4m";
  const rows = Math.max(1, Math.round(options.rows ?? 4));
  const cols = Math.max(1, Math.round(options.cols ?? 4));
  const size = options.cellSize ?? 90;
  const out: Array<{ x: number; y: number; rotationDeg: number; scaleX: number; scaleY: number }> = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const bx = (c - (cols - 1) * 0.5) * size;
      const by = ((rows - 1) * 0.5 - r) * size;
      if (group === "p1") {
        out.push({ x: bx, y: by, rotationDeg: 0, scaleX: 1, scaleY: 1 });
      } else if (group === "p2") {
        out.push({ x: bx, y: by, rotationDeg: 0, scaleX: 1, scaleY: 1 });
        out.push({ x: bx, y: by, rotationDeg: 180, scaleX: 1, scaleY: 1 });
      } else if (group === "pm") {
        out.push({ x: bx, y: by, rotationDeg: 0, scaleX: 1, scaleY: 1 });
        out.push({ x: bx, y: by, rotationDeg: 0, scaleX: -1, scaleY: 1 });
      } else if (group === "p4m") {
        for (let k = 0; k < 4; k++) {
          out.push({ x: bx, y: by, rotationDeg: k * 90, scaleX: 1, scaleY: 1 });
          out.push({ x: bx, y: by, rotationDeg: k * 90, scaleX: -1, scaleY: 1 });
        }
      } else {
        // p6m
        for (let k = 0; k < 6; k++) {
          out.push({ x: bx, y: by, rotationDeg: k * 60, scaleX: 1, scaleY: 1 });
        }
      }
    }
  }
  return out;
}

/** Applies self-similar **Recursive Repetition** (fractal scale decay + rotation step). */
export class RecursiveModifier {
  scaleDecay: number;
  rotationStep: number;
  offsetStep: Partial<Vec3>;
  enabled: boolean;

  /**
   * Creates a new `RecursiveModifier`.
   *
   * **Options**
   * - `scaleDecay?`
   * - `rotationStep?`
   * - `offsetStep?`
   * - `enabled?`
   */
  constructor(options: {
    scaleDecay?: number;
    rotationStep?: number;
    offsetStep?: Partial<Vec3>;
    enabled?: boolean;
  } = {}) {
    this.scaleDecay = options.scaleDecay ?? 0.78;
    this.rotationStep = options.rotationStep ?? 18;
    this.offsetStep = options.offsetStep ?? { x: 0, y: 0, z: 0 };
    this.enabled = options.enabled ?? true;
  }

  evaluate(items: readonly ItemState[]): void {
    if (!this.enabled) return;
    let s = 1;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      it.scale.x *= s;
      it.scale.y *= s;
      it.scale.z *= s;
      it.rotation.z += this.rotationStep * i;
      it.position.x += (this.offsetStep.x ?? 0) * i * s;
      it.position.y += (this.offsetStep.y ?? 0) * i * s;
      it.position.z += (this.offsetStep.z ?? 0) * i * s;
      s *= this.scaleDecay;
    }
  }
}
