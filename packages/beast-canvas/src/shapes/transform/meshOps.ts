import { cloneGeometry, createCustomGeometry, DeformAxis, recomputeNormals } from "../3D/deform";
import type { MeshGeometry } from "../3D/Mesh3D";
import { createSeededRandom } from "../../procedural/state";

/**
 * Midpoint triangle subdivision (`levels` passes, each splitting 1 triangle into 4).
 * Makes bending, twisting, and wave deformation much smoother.
 */
export function subdivideMesh(geom: MeshGeometry, levels = 1): MeshGeometry {
  let current = cloneGeometry(geom);
  const passes = Math.max(0, Math.min(3, Math.round(levels)));
  for (let p = 0; p < passes; p++) {
    const v = current.vertices;
    const idx = current.indices;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const midCache = new Map<string, number>();

    for (let i = 0; i < current.vertexCount; i++) {
      const b = i * 8;
      positions.push(v[b], v[b + 1], v[b + 2]);
      uvs.push(v[b + 6], v[b + 7]);
    }

    const getMid = (a: number, b: number): number => {
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      const hit = midCache.get(key);
      if (hit !== undefined) return hit;
      const ba = a * 8;
      const bb = b * 8;
      const id = positions.length / 3;
      positions.push((v[ba] + v[bb]) * 0.5, (v[ba + 1] + v[bb + 1]) * 0.5, (v[ba + 2] + v[bb + 2]) * 0.5);
      uvs.push((v[ba + 6] + v[bb + 6]) * 0.5, (v[ba + 7] + v[bb + 7]) * 0.5);
      midCache.set(key, id);
      return id;
    };

    for (let i = 0; i + 2 < idx.length; i += 3) {
      const a = idx[i];
      const b = idx[i + 1];
      const c = idx[i + 2];
      const ab = getMid(a, b);
      const bc = getMid(b, c);
      const ca = getMid(c, a);
      indices.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
    }

    current = createCustomGeometry({ positions, uvs, indices });
  }
  return current;
}

/**
 * Extrudes a 2D closed polygon `[x, y][]` into a watertight 3D `MeshGeometry` centered on Z.
 */
export function extrudePolygon(
  points: Array<[number, number]>,
  depth = 60,
): MeshGeometry {
  const n = points.length;
  if (n < 3) {
    return createCustomGeometry({ positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] });
  }
  const hz = depth * 0.5;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Front cap center (0) & back cap center (1)
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < n; i++) {
    cx += points[i][0];
    cy += points[i][1];
  }
  cx /= n;
  cy /= n;
  positions.push(cx, cy, hz, cx, cy, -hz);
  uvs.push(0.5, 0.5, 0.5, 0.5);

  const frontStart = 2;
  const backStart = 2 + n;
  for (let i = 0; i < n; i++) {
    positions.push(points[i][0], points[i][1], hz);
    uvs.push(i / n, 1);
  }
  for (let i = 0; i < n; i++) {
    positions.push(points[i][0], points[i][1], -hz);
    uvs.push(i / n, 0);
  }

  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    // Front face
    indices.push(0, frontStart + i, frontStart + next);
    // Back face
    indices.push(1, backStart + next, backStart + i);
    // Side quad
    const f0 = frontStart + i;
    const f1 = frontStart + next;
    const b0 = backStart + i;
    const b1 = backStart + next;
    indices.push(f0, b0, f1, f1, b0, b1);
  }

  return createCustomGeometry({ positions, uvs, indices });
}

/** Linearly morphs vertex positions & UVs between two matching `MeshGeometry` buffers. */
export function morphGeometry(
  geomA: MeshGeometry,
  geomB: MeshGeometry,
  t: number,
): MeshGeometry {
  const out = cloneGeometry(geomA);
  const va = geomA.vertices;
  const vb = geomB.vertices;
  const vo = out.vertices;
  const count = Math.min(geomA.vertexCount, geomB.vertexCount);
  for (let i = 0; i < count; i++) {
    const b = i * 8;
    vo[b] = va[b] + (vb[b] - va[b]) * t;
    vo[b + 1] = va[b + 1] + (vb[b + 1] - va[b + 1]) * t;
    vo[b + 2] = va[b + 2] + (vb[b + 2] - va[b + 2]) * t;
    vo[b + 6] = va[b + 6] + (vb[b + 6] - va[b + 6]) * t;
    vo[b + 7] = va[b + 7] + (vb[b + 7] - va[b + 7]) * t;
  }
  return recomputeNormals(out);
}

/** Weighted blendshape combination of multiple matching `MeshGeometry` targets. */
export function blendGeometry(
  geoms: readonly MeshGeometry[],
  weights: readonly number[],
): MeshGeometry {
  if (geoms.length === 0) {
    return createCustomGeometry({ positions: [], indices: [] });
  }
  const base = cloneGeometry(geoms[0]);
  const out = base.vertices;
  let wSum = 0;
  for (let k = 0; k < geoms.length; k++) wSum += weights[k] ?? 0;
  const inv = wSum > 1e-6 ? 1 / wSum : 1;

  for (let i = 0; i < base.vertexCount; i++) {
    const b = i * 8;
    let x = 0, y = 0, z = 0;
    for (let k = 0; k < geoms.length; k++) {
      const w = (weights[k] ?? 0) * inv;
      const g = geoms[k];
      if (i < g.vertexCount) {
        x += g.vertices[b] * w;
        y += g.vertices[b + 1] * w;
        z += g.vertices[b + 2] * w;
      }
    }
    out[b] = x;
    out[b + 1] = y;
    out[b + 2] = z;
  }
  return recomputeNormals(base);
}

/** Merges multiple `MeshGeometry` objects into a single draw-call buffer. */
export function mergeGeometries(geoms: readonly MeshGeometry[]): MeshGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vertexOffset = 0;

  for (const g of geoms) {
    const v = g.vertices;
    for (let i = 0; i < g.vertexCount; i++) {
      const b = i * 8;
      positions.push(v[b], v[b + 1], v[b + 2]);
      uvs.push(v[b + 6], v[b + 7]);
    }
    for (let i = 0; i < g.indices.length; i++) {
      indices.push(g.indices[i] + vertexOffset);
    }
    vertexOffset += g.vertexCount;
  }
  return createCustomGeometry({ positions, uvs, indices });
}

/** Splits a `MeshGeometry` into two halves (`negative`, `positive`) by triangle centroid on `axis`. */
export function splitGeometry(
  geom: MeshGeometry,
  axis: DeformAxis = "x",
  value = 0,
): [MeshGeometry, MeshGeometry] {
  const axisOff = axis === "x" ? 0 : axis === "y" ? 1 : 2;
  const v = geom.vertices;
  const idx = geom.indices;

  const negPos: number[] = [];
  const negUv: number[] = [];
  const negIdx: number[] = [];
  const posPos: number[] = [];
  const posUv: number[] = [];
  const posIdx: number[] = [];

  for (let i = 0; i + 2 < idx.length; i += 3) {
    const a = idx[i] * 8;
    const b = idx[i + 1] * 8;
    const c = idx[i + 2] * 8;
    const centroid = (v[a + axisOff] + v[b + axisOff] + v[c + axisOff]) / 3;
    const targetP = centroid < value ? negPos : posPos;
    const targetU = centroid < value ? negUv : posUv;
    const targetI = centroid < value ? negIdx : posIdx;
    const base = targetP.length / 3;
    for (const o of [a, b, c]) {
      targetP.push(v[o], v[o + 1], v[o + 2]);
      targetU.push(v[o + 6], v[o + 7]);
    }
    targetI.push(base, base + 1, base + 2);
  }

  return [
    createCustomGeometry({ positions: negPos, uvs: negUv, indices: negIdx }),
    createCustomGeometry({ positions: posPos, uvs: posUv, indices: posIdx }),
  ];
}

/** Inflates or shrinks vertices along their smooth normals (`distance > 0` expands outward). */
export function offsetGeometry(geom: MeshGeometry, distance = 12): MeshGeometry {
  const out = cloneGeometry(geom);
  const v = out.vertices;
  for (let i = 0; i < out.vertexCount; i++) {
    const b = i * 8;
    v[b] += v[b + 3] * distance;
    v[b + 1] += v[b + 4] * distance;
    v[b + 2] += v[b + 5] * distance;
  }
  return recomputeNormals(out);
}

/** Detaches every triangle and explodes fragments outward along face normals with deterministic scatter. */
export function fragmentMesh(
  geom: MeshGeometry,
  amount = 40,
  seed = 1337,
): MeshGeometry {
  const rng = createSeededRandom(seed);
  const v = geom.vertices;
  const idx = geom.indices;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i + 2 < idx.length; i += 3) {
    const a = idx[i] * 8;
    const b = idx[i + 1] * 8;
    const c = idx[i + 2] * 8;
    const e1x = v[b] - v[a], e1y = v[b + 1] - v[a + 1], e1z = v[b + 2] - v[a + 2];
    const e2x = v[c] - v[a], e2y = v[c + 1] - v[a + 1], e2z = v[c + 2] - v[a + 2];
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;

    const jitter = 0.65 + rng() * 0.7;
    const dist = amount * jitter;
    const base = positions.length / 3;
    for (const o of [a, b, c]) {
      positions.push(v[o] + nx * dist, v[o + 1] + ny * dist, v[o + 2] + nz * dist);
      uvs.push(v[o + 6], v[o + 7]);
    }
    indices.push(base, base + 1, base + 2);
  }

  return createCustomGeometry({ positions, uvs, indices });
}
