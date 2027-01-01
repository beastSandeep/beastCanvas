export interface SoftNode {
  x: number;
  y: number;
  px: number;
  py: number;
}

export interface SoftBodyOptions {
  /** Number of ring vertices. @default 18 */
  segments?: number;
  /** Rest radius of the soft body ring. @default 80 */
  radius?: number;
  /** Edge spring stiffness iterations per step. @default 5 */
  iterations?: number;
  /** Velocity damping (`0.95..0.999`). @default 0.985 */
  damping?: number;
  /** Internal pressure pushing outward. @default 0.35 */
  pressure?: number;
}

/** Lightweight 2D Verlet **SoftBody** ring with structural edge constraints and pressure. */
export class SoftBody {
  readonly nodes: SoftNode[] = [];
  readonly restEdge: number;
  readonly radius: number;
  iterations: number;
  damping: number;
  pressure: number;
  gravityY = -280;
  floorY = -260;

  /**
   * Creates a new `SoftBody`.
   *
   * **Options**
   * - `segments?`: Number of ring vertices. Default: `18`
   * - `radius?`: Rest radius of the soft body ring. Default: `80`
   * - `iterations?`: Edge spring stiffness iterations per step. Default: `5`
   * - `damping?`: Velocity damping (`0.95..0.999`). Default: `0.985`
   * - `pressure?`: Internal pressure pushing outward. Default: `0.35`
   */
  constructor(options: SoftBodyOptions = {}) {
    const n = Math.max(6, Math.round(options.segments ?? 18));
    this.radius = options.radius ?? 80;
    this.iterations = Math.max(1, Math.round(options.iterations ?? 5));
    this.damping = options.damping ?? 0.985;
    this.pressure = options.pressure ?? 0.35;
    this.restEdge = 2 * this.radius * Math.sin(Math.PI / n);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const x = Math.cos(a) * this.radius;
      const y = Math.sin(a) * this.radius;
      this.nodes.push({ x, y, px: x, py: y });
    }
  }

  step(dt: number): this {
    const h = Math.max(0, Math.min(0.033, dt));
    if (h <= 0) return this;
    const h2 = h * h;
    const n = this.nodes.length;

    let cx = 0, cy = 0;
    for (const p of this.nodes) {
      const vx = (p.x - p.px) * this.damping;
      const vy = (p.y - p.py) * this.damping;
      p.px = p.x; p.py = p.y;
      p.x += vx;
      p.y += vy + this.gravityY * h2;
      cx += p.x; cy += p.y;
    }
    cx /= n; cy /= n;

    for (let it = 0; it < this.iterations; it++) {
      for (let i = 0; i < n; i++) {
        const a = this.nodes[i];
        const b = this.nodes[(i + 1) % n];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.0001;
        const diff = ((d - this.restEdge) / d) * 0.5;
        a.x += dx * diff; a.y += dy * diff;
        b.x -= dx * diff; b.y -= dy * diff;
      }
      // Internal radial pressure preserving volume
      for (const p of this.nodes) {
        const dx = p.x - cx;
        const dy = p.y - cy;
        const d = Math.hypot(dx, dy) || 0.0001;
        const pull = (this.radius - d) * this.pressure * 0.15;
        p.x += (dx / d) * pull;
        p.y += (dy / d) * pull;
        if (p.y < this.floorY) p.y = this.floorY;
      }
    }
    return this;
  }

  getOutline(): Array<{ x: number; y: number }> {
    return this.nodes.map((p) => ({ x: p.x, y: p.y }));
  }
}
