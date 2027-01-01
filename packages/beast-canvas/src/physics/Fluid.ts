import { createSeededRandom } from "../procedural/state";

export interface FluidParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  density: number;
}

export interface FluidSim2DOptions {
  /** Number of fluid particles. @default 120 */
  count?: number;
  /** Kernel smoothing radius. @default 34 */
  smoothingRadius?: number;
  /** Rest density target. @default 2.2 */
  restDensity?: number;
  /** Pressure stiffness constant. @default 180 */
  stiffness?: number;
  /** Viscosity damping. @default 0.14 */
  viscosity?: number;
  /** Half bounds `[halfW, halfH]`. @default [300, 220] */
  bounds?: [number, number];
  /** Deterministic seed. @default 1337 */
  seed?: number;
}

/** Lightweight 2D **Fluid** (SPH-inspired pressure + viscosity) particle solver. */
export class FluidSim2D {
  readonly particles: FluidParticle[] = [];
  smoothingRadius: number;
  restDensity: number;
  stiffness: number;
  viscosity: number;
  bounds: [number, number];
  gravityY = -360;

  /**
   * Creates a new `FluidSim2D`.
   *
   * **Options**
   * - `count?`: Number of fluid particles. Default: `120`
   * - `smoothingRadius?`: Kernel smoothing radius. Default: `34`
   * - `restDensity?`: Rest density target. Default: `2.2`
   * - `stiffness?`: Pressure stiffness constant. Default: `180`
   * - `viscosity?`: Viscosity damping. Default: `0.14`
   * - `bounds?`: Half bounds `[halfW, halfH]`. Default: `[300, 220]`
   * - `seed?`: Deterministic seed. Default: `1337`
   */
  constructor(options: FluidSim2DOptions = {}) {
    const count = Math.max(4, Math.round(options.count ?? 120));
    this.smoothingRadius = options.smoothingRadius ?? 34;
    this.restDensity = options.restDensity ?? 2.2;
    this.stiffness = options.stiffness ?? 180;
    this.viscosity = options.viscosity ?? 0.14;
    this.bounds = options.bounds ? [...options.bounds] : [300, 220];
    const rng = createSeededRandom(options.seed ?? 1337);
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: (rng() - 0.5) * this.bounds[0] * 1.1,
        y: (rng() - 0.1) * this.bounds[1] * 0.9,
        vx: 0,
        vy: 0,
        density: 0,
      });
    }
  }

  step(dt: number): this {
    const h = Math.max(0, Math.min(0.025, dt));
    if (h <= 0) return this;
    const rad = this.smoothingRadius;
    const radSq = rad * rad;
    const n = this.particles.length;

    // 1. Compute local density
    for (let i = 0; i < n; i++) {
      const a = this.particles[i];
      let rho = 1;
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const b = this.particles[j];
        const dSq = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
        if (dSq < radSq) {
          const q = 1 - Math.sqrt(dSq) / rad;
          rho += q * q;
        }
      }
      a.density = rho;
    }

    // 2. Pressure + viscosity forces
    const [hw, hh] = this.bounds;
    for (let i = 0; i < n; i++) {
      const a = this.particles[i];
      let fx = 0, fy = this.gravityY;
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const b = this.particles[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dSq = dx * dx + dy * dy;
        if (dSq >= radSq || dSq < 1e-6) continue;
        const d = Math.sqrt(dSq);
        const q = 1 - d / rad;
        const pressure = ((a.density - this.restDensity) + (b.density - this.restDensity)) * 0.5 * this.stiffness;
        const nx = dx / d;
        const ny = dy / d;
        fx -= nx * pressure * q;
        fy -= ny * pressure * q;
        fx += (b.vx - a.vx) * this.viscosity * q * 12;
        fy += (b.vy - a.vy) * this.viscosity * q * 12;
      }
      a.vx += fx * h;
      a.vy += fy * h;
      a.x += a.vx * h;
      a.y += a.vy * h;

      if (a.x < -hw) { a.x = -hw; a.vx *= -0.4; }
      if (a.x > hw) { a.x = hw; a.vx *= -0.4; }
      if (a.y < -hh) { a.y = -hh; a.vy *= -0.4; }
      if (a.y > hh) { a.y = hh; a.vy *= -0.4; }
    }
    return this;
  }
}
