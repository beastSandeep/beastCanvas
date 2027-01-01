import { resolveBoxBounds, resolveSphereCollisions } from "./Collision";

export interface RigidBodyOptions {
  x?: number;
  y?: number;
  z?: number;
  vx?: number;
  vy?: number;
  vz?: number;
  radius?: number;
  mass?: number;
  restitution?: number;
  friction?: number;
  angularVelocity?: number;
  isStatic?: boolean;
}

/** Simple 2D/3D kinematic **RigidBody** with mass, velocity, restitution, friction, and spin. */
export class RigidBody {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  mass: number;
  restitution: number;
  friction: number;
  rotation = 0;
  angularVelocity: number;
  isStatic: boolean;

  /**
   * Creates a new `RigidBody`.
   *
   * **Options**
   * - `x?`
   * - `y?`
   * - `z?`
   * - `vx?`
   * - `vy?`
   * - `vz?`
   * - `radius?`
   * - `mass?`
   * - `restitution?`
   * - `friction?`
   * - `angularVelocity?`
   * - `isStatic?`
   */
  constructor(options: RigidBodyOptions = {}) {
    this.x = options.x ?? 0;
    this.y = options.y ?? 0;
    this.z = options.z ?? 0;
    this.vx = options.vx ?? 0;
    this.vy = options.vy ?? 0;
    this.vz = options.vz ?? 0;
    this.radius = options.radius ?? 24;
    this.mass = Math.max(0.01, options.mass ?? 1);
    this.restitution = options.restitution ?? 0.65;
    this.friction = options.friction ?? 0.06;
    this.angularVelocity = options.angularVelocity ?? 0;
    this.isStatic = options.isStatic ?? false;
  }

  applyImpulse(ix: number, iy: number, iz = 0): this {
    if (this.isStatic) return this;
    this.vx += ix / this.mass;
    this.vy += iy / this.mass;
    this.vz += iz / this.mass;
    return this;
  }
}

/** Container stepping multiple `RigidBody` objects with gravity, bounce, and sphere collisions. */
export class RigidBodyWorld {
  readonly bodies: RigidBody[] = [];
  gravity: [number, number, number] = [0, -480, 0];
  bounds: [number, number] | null = [600, 340];

  add(...bodies: RigidBody[]): this {
    this.bodies.push(...bodies);
    return this;
  }

  step(dt: number): this {
    const h = Math.max(0, Math.min(0.05, dt));
    if (h <= 0) return this;
    const [gx, gy, gz] = this.gravity;
    for (const b of this.bodies) {
      if (b.isStatic) continue;
      b.vx += gx * h;
      b.vy += gy * h;
      b.vz += gz * h;
      b.x += b.vx * h;
      b.y += b.vy * h;
      b.z += b.vz * h;
      b.rotation += b.angularVelocity * h;
      const f = Math.max(0, 1 - b.friction * h);
      b.vx *= f; b.vy *= f; b.vz *= f;
      if (this.bounds) {
        resolveBoxBounds(b, this.bounds[0], this.bounds[1], b.restitution, b.friction);
      }
    }
    resolveSphereCollisions(this.bodies, 0.65);
    return this;
  }
}
