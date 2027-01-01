import { createSeededRandom } from "../procedural/state";

export interface Boid {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

export interface FlockingOptions {
  /** Number of boids in the flock/swarm. @default 80 */
  count?: number;
  /** Initial spawn spread radius. @default 260 */
  spread?: number;
  /** Perception neighborhood radius. @default 95 */
  perceptionRadius?: number;
  /** Minimum desired distance for separation. @default 34 */
  separationRadius?: number;
  /** Separation steering weight. @default 1.5 */
  separationWeight?: number;
  /** Alignment steering weight. @default 1.0 */
  alignmentWeight?: number;
  /** Cohesion steering weight. @default 0.9 */
  cohesionWeight?: number;
  /** Optional target seek weight (`0` = free flocking). @default 0.35 */
  targetWeight?: number;
  /** Maximum boid speed. @default 220 */
  maxSpeed?: number;
  /** Deterministic PRNG seed. @default 1337 */
  seed?: number;
}

/**
 * Deterministic **Flocking / Swarming** (Reynolds Boids) solver supporting
 * separation, alignment, cohesion, and optional moving target seeking.
 */
export class FlockingSystem {
  readonly boids: Boid[] = [];
  perceptionRadius: number;
  separationRadius: number;
  separationWeight: number;
  alignmentWeight: number;
  cohesionWeight: number;
  targetWeight: number;
  maxSpeed: number;
  target: [number, number, number] | null = null;
  private readonly seed: number;
  private readonly spread: number;
  private readonly count: number;

  /**
   * Creates a new `FlockingSystem`.
   *
   * **Options**
   * - `count?`: Number of boids in the flock/swarm. Default: `80`
   * - `spread?`: Initial spawn spread radius. Default: `260`
   * - `perceptionRadius?`: Perception neighborhood radius. Default: `95`
   * - `separationRadius?`: Minimum desired distance for separation. Default: `34`
   * - `separationWeight?`: Separation steering weight. Default: `1.5`
   * - `alignmentWeight?`: Alignment steering weight. Default: `1.0`
   * - `cohesionWeight?`: Cohesion steering weight. Default: `0.9`
   * - `targetWeight?`: Optional target seek weight (`0` = free flocking). Default: `0.35`
   * - `maxSpeed?`: Maximum boid speed. Default: `220`
   * - `seed?`: Deterministic PRNG seed. Default: `1337`
   */
  constructor(options: FlockingOptions = {}) {
    this.count = Math.max(2, Math.round(options.count ?? 80));
    this.spread = options.spread ?? 260;
    this.perceptionRadius = options.perceptionRadius ?? 95;
    this.separationRadius = options.separationRadius ?? 34;
    this.separationWeight = options.separationWeight ?? 1.5;
    this.alignmentWeight = options.alignmentWeight ?? 1.0;
    this.cohesionWeight = options.cohesionWeight ?? 0.9;
    this.targetWeight = options.targetWeight ?? 0.35;
    this.maxSpeed = options.maxSpeed ?? 220;
    this.seed = options.seed ?? 1337;
    this.reset();
  }

  reset(): this {
    this.boids.length = 0;
    const rng = createSeededRandom(this.seed);
    for (let i = 0; i < this.count; i++) {
      const a = rng() * Math.PI * 2;
      const r = this.spread * Math.sqrt(rng());
      this.boids.push({
        x: Math.cos(a) * r,
        y: Math.sin(a) * r,
        z: (rng() - 0.5) * this.spread * 0.5,
        vx: (rng() - 0.5) * this.maxSpeed * 0.7,
        vy: (rng() - 0.5) * this.maxSpeed * 0.7,
        vz: (rng() - 0.5) * this.maxSpeed * 0.3,
      });
    }
    return this;
  }

  setTarget(x: number, y: number, z = 0): this {
    this.target = [x, y, z];
    return this;
  }

  step(dt: number): this {
    const safeDt = Math.max(0, Math.min(0.05, dt));
    if (safeDt <= 0) return this;
    const n = this.boids.length;
    const pSq = this.perceptionRadius * this.perceptionRadius;
    const sSq = this.separationRadius * this.separationRadius;

    for (let i = 0; i < n; i++) {
      const b = this.boids[i];
      let sepX = 0, sepY = 0, sepZ = 0, sepN = 0;
      let aliX = 0, aliY = 0, aliZ = 0, aliN = 0;
      let cohX = 0, cohY = 0, cohZ = 0, cohN = 0;

      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const o = this.boids[j];
        const dx = o.x - b.x;
        const dy = o.y - b.y;
        const dz = o.z - b.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq > pSq || dSq < 1e-6) continue;

        aliX += o.vx; aliY += o.vy; aliZ += o.vz; aliN++;
        cohX += o.x; cohY += o.y; cohZ += o.z; cohN++;

        if (dSq < sSq) {
          const inv = 1 / Math.sqrt(dSq);
          sepX -= dx * inv;
          sepY -= dy * inv;
          sepZ -= dz * inv;
          sepN++;
        }
      }

      let ax = 0, ay = 0, az = 0;
      if (sepN > 0) {
        ax += (sepX / sepN) * this.separationWeight * 160;
        ay += (sepY / sepN) * this.separationWeight * 160;
        az += (sepZ / sepN) * this.separationWeight * 160;
      }
      if (aliN > 0) {
        ax += (aliX / aliN - b.vx) * this.alignmentWeight * 2.2;
        ay += (aliY / aliN - b.vy) * this.alignmentWeight * 2.2;
        az += (aliZ / aliN - b.vz) * this.alignmentWeight * 2.2;
      }
      if (cohN > 0) {
        ax += (cohX / cohN - b.x) * this.cohesionWeight * 1.4;
        ay += (cohY / cohN - b.y) * this.cohesionWeight * 1.4;
        az += (cohZ / cohN - b.z) * this.cohesionWeight * 1.4;
      }
      if (this.target) {
        ax += (this.target[0] - b.x) * this.targetWeight * 1.8;
        ay += (this.target[1] - b.y) * this.targetWeight * 1.8;
        az += (this.target[2] - b.z) * this.targetWeight * 1.8;
      }

      b.vx += ax * safeDt;
      b.vy += ay * safeDt;
      b.vz += az * safeDt;
      const spd = Math.hypot(b.vx, b.vy, b.vz);
      if (spd > this.maxSpeed) {
        const k = this.maxSpeed / spd;
        b.vx *= k; b.vy *= k; b.vz *= k;
      }
      b.x += b.vx * safeDt;
      b.y += b.vy * safeDt;
      b.z += b.vz * safeDt;
    }
    return this;
  }
}
