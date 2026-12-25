export interface CollisionBody {
  x: number;
  y: number;
  z?: number;
  vx?: number;
  vy?: number;
  vz?: number;
  radius: number;
  mass?: number;
}

/**
 * Separates overlapping 2D circles and optionally bounces their velocities.
 * Returns the number of collision pairs resolved.
 */
export function resolveCircleCollisions(
  bodies: CollisionBody[],
  restitution = 0.7,
): number {
  let hits = 0;
  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i];
    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const minDist = a.radius + b.radius;
      const distSq = dx * dx + dy * dy;
      if (distSq >= minDist * minDist) continue;

      const dist = Math.sqrt(distSq) || 0.0001;
      const nx = dx / dist;
      const ny = dy / dist;
      const overlap = minDist - dist;
      const ma = a.mass ?? 1;
      const mb = b.mass ?? 1;
      const invTotal = 1 / (ma + mb);

      a.x -= nx * overlap * (mb * invTotal);
      a.y -= ny * overlap * (mb * invTotal);
      b.x += nx * overlap * (ma * invTotal);
      b.y += ny * overlap * (ma * invTotal);

      if (a.vx !== undefined && a.vy !== undefined && b.vx !== undefined && b.vy !== undefined) {
        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const vn = rvx * nx + rvy * ny;
        if (vn < 0) {
          const impulse = (-(1 + restitution) * vn) / (1 / ma + 1 / mb);
          a.vx -= (impulse / ma) * nx;
          a.vy -= (impulse / ma) * ny;
          b.vx += (impulse / mb) * nx;
          b.vy += (impulse / mb) * ny;
        }
      }
      hits++;
    }
  }
  return hits;
}

/** Separates overlapping 3D spheres and applies elastic impulse if velocities exist. */
export function resolveSphereCollisions(
  bodies: CollisionBody[],
  restitution = 0.65,
): number {
  let hits = 0;
  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i];
    const az = a.z ?? 0;
    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j];
      const bz = b.z ?? 0;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dz = bz - az;
      const minDist = a.radius + b.radius;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq >= minDist * minDist) continue;

      const dist = Math.sqrt(distSq) || 0.0001;
      const nx = dx / dist;
      const ny = dy / dist;
      const nz = dz / dist;
      const overlap = minDist - dist;
      const ma = a.mass ?? 1;
      const mb = b.mass ?? 1;
      const invTotal = 1 / (ma + mb);

      a.x -= nx * overlap * (mb * invTotal);
      a.y -= ny * overlap * (mb * invTotal);
      a.z = az - nz * overlap * (mb * invTotal);
      b.x += nx * overlap * (ma * invTotal);
      b.y += ny * overlap * (ma * invTotal);
      b.z = bz + nz * overlap * (ma * invTotal);

      if (
        a.vx !== undefined && a.vy !== undefined && a.vz !== undefined &&
        b.vx !== undefined && b.vy !== undefined && b.vz !== undefined
      ) {
        const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny + (b.vz - a.vz) * nz;
        if (vn < 0) {
          const impulse = (-(1 + restitution) * vn) / (1 / ma + 1 / mb);
          a.vx -= (impulse / ma) * nx;
          a.vy -= (impulse / ma) * ny;
          a.vz -= (impulse / ma) * nz;
          b.vx += (impulse / mb) * nx;
          b.vy += (impulse / mb) * ny;
          b.vz += (impulse / mb) * nz;
        }
      }
      hits++;
    }
  }
  return hits;
}

/** Clamps a body inside centered axis-aligned box half-extents with bounce & friction. */
export function resolveBoxBounds(
  body: CollisionBody,
  halfW: number,
  halfH: number,
  restitution = 0.7,
  friction = 0.08,
): void {
  const r = body.radius;
  if (body.x - r < -halfW) {
    body.x = -halfW + r;
    if (body.vx !== undefined) body.vx = Math.abs(body.vx) * restitution;
    if (body.vy !== undefined) body.vy *= 1 - friction;
  } else if (body.x + r > halfW) {
    body.x = halfW - r;
    if (body.vx !== undefined) body.vx = -Math.abs(body.vx) * restitution;
    if (body.vy !== undefined) body.vy *= 1 - friction;
  }
  if (body.y - r < -halfH) {
    body.y = -halfH + r;
    if (body.vy !== undefined) body.vy = Math.abs(body.vy) * restitution;
    if (body.vx !== undefined) body.vx *= 1 - friction;
  } else if (body.y + r > halfH) {
    body.y = halfH - r;
    if (body.vy !== undefined) body.vy = -Math.abs(body.vy) * restitution;
    if (body.vx !== undefined) body.vx *= 1 - friction;
  }
}
