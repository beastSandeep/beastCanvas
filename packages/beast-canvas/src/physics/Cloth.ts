export interface ClothPoint {
  x: number;
  y: number;
  z: number;
  px: number;
  py: number;
  pz: number;
  pinned: boolean;
}

export interface ClothLink {
  a: number;
  b: number;
  restLength: number;
}

export interface ClothOptions {
  /** Grid rows. @default 12 */
  rows?: number;
  /** Grid columns. @default 16 */
  cols?: number;
  /** Rest spacing between adjacent cloth nodes. @default 26 */
  spacing?: number;
  /** Velocity damping factor (`0.95..0.999`). @default 0.985 */
  damping?: number;
  /** Constraint solver iterations per step. @default 4 */
  iterations?: number;
  /** Pin the top row automatically. @default true */
  pinTopRow?: boolean;
}

/**
 * Lightweight deterministic **Verlet Cloth** simulator with structural distance constraints,
 * pinned vertices, gravity, and animated wind forces.
 */
export class Cloth {
  readonly rows: number;
  readonly cols: number;
  readonly spacing: number;
  readonly points: ClothPoint[] = [];
  readonly links: ClothLink[] = [];
  damping: number;
  iterations: number;
  gravity: [number, number, number] = [0, -320, 0];
  wind: [number, number, number] = [0, 0, 0];

  /**
   * Creates a new `Cloth`.
   *
   * **Options**
   * - `rows?`: Grid rows. Default: `12`
   * - `cols?`: Grid columns. Default: `16`
   * - `spacing?`: Rest spacing between adjacent cloth nodes. Default: `26`
   * - `damping?`: Velocity damping factor (`0.95..0.999`). Default: `0.985`
   * - `iterations?`: Constraint solver iterations per step. Default: `4`
   * - `pinTopRow?`: Pin the top row automatically. Default: `true`
   */
  constructor(options: ClothOptions = {}) {
    this.rows = Math.max(2, Math.round(options.rows ?? 12));
    this.cols = Math.max(2, Math.round(options.cols ?? 16));
    this.spacing = options.spacing ?? 26;
    this.damping = options.damping ?? 0.985;
    this.iterations = Math.max(1, Math.round(options.iterations ?? 4));
    this.reset(options.pinTopRow ?? true);
  }

  reset(pinTopRow = true): this {
    this.points.length = 0;
    this.links.length = 0;
    const hw = (this.cols - 1) * this.spacing * 0.5;
    const hh = (this.rows - 1) * this.spacing * 0.5;

    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const x = c * this.spacing - hw;
        const y = hh - r * this.spacing;
        this.points.push({ x, y, z: 0, px: x, py: y, pz: 0, pinned: pinTopRow && r === 0 });
      }
    }
    const idx = (r: number, c: number) => r * this.cols + c;
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        if (c < this.cols - 1) this.links.push({ a: idx(r, c), b: idx(r, c + 1), restLength: this.spacing });
        if (r < this.rows - 1) this.links.push({ a: idx(r, c), b: idx(r + 1, c), restLength: this.spacing });
      }
    }
    return this;
  }

  pin(row: number, col: number, pinned = true): this {
    const p = this.points[row * this.cols + col];
    if (p) p.pinned = pinned;
    return this;
  }

  setWind(x: number, y: number, z: number): this {
    this.wind[0] = x; this.wind[1] = y; this.wind[2] = z;
    return this;
  }

  step(dt: number): this {
    const h = Math.max(0, Math.min(0.033, dt));
    if (h <= 0) return this;
    const h2 = h * h;
    const [gx, gy, gz] = this.gravity;
    const [wx, wy, wz] = this.wind;

    for (const p of this.points) {
      if (p.pinned) continue;
      const vx = (p.x - p.px) * this.damping;
      const vy = (p.y - p.py) * this.damping;
      const vz = (p.z - p.pz) * this.damping;
      p.px = p.x; p.py = p.y; p.pz = p.z;
      p.x += vx + (gx + wx) * h2;
      p.y += vy + (gy + wy) * h2;
      p.z += vz + (gz + wz) * h2;
    }

    for (let it = 0; it < this.iterations; it++) {
      for (const l of this.links) {
        const a = this.points[l.a];
        const b = this.points[l.b];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dy, dz) || 0.0001;
        const diff = (d - l.restLength) / d;
        if (a.pinned && b.pinned) continue;
        if (a.pinned) {
          b.x -= dx * diff; b.y -= dy * diff; b.z -= dz * diff;
        } else if (b.pinned) {
          a.x += dx * diff; a.y += dy * diff; a.z += dz * diff;
        } else {
          const half = diff * 0.5;
          a.x += dx * half; a.y += dy * half; a.z += dz * half;
          b.x -= dx * half; b.y -= dy * half; b.z -= dz * half;
        }
      }
    }
    return this;
  }

  /** Packs vertex positions into a flat `Float32Array` for `Mesh3D` rendering. */
  toPositionsArray(out = new Float32Array(this.points.length * 3)): Float32Array {
    for (let i = 0; i < this.points.length; i++) {
      const p = this.points[i];
      out[i * 3 + 0] = p.x;
      out[i * 3 + 1] = p.y;
      out[i * 3 + 2] = p.z;
    }
    return out;
  }
}
