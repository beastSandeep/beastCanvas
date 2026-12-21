import type { MeshGeometry } from "./Mesh3D";

export type DeformAxis = "x" | "y" | "z";

export interface CustomMeshInput {
  /** Flat vertex positions `[x0, y0, z0, x1, y1, z1, ...]`. */
  positions: ArrayLike<number>;
  /** Optional flat vertex normals `[nx0, ny0, nz0, ...]` (auto-computed smoothly when omitted). */
  normals?: ArrayLike<number>;
  /** Optional flat UV coordinates `[u0, v0, ...]` (defaults to `(0, 0)`). */
  uvs?: ArrayLike<number>;
  /** Optional triangle indices (defaults to sequential `0, 1, 2, ...`). */
  indices?: ArrayLike<number>;
}

/** Deep-clones a `MeshGeometry` so modifiers can leave the original mesh untouched. */
export function cloneGeometry(geom: MeshGeometry): MeshGeometry {
  return {
    vertices: new Float32Array(geom.vertices.slice()) as Float32Array<ArrayBuffer>,
    indices: new Uint32Array(geom.indices.slice()) as Uint32Array<ArrayBuffer>,
    wireIndices: new Uint32Array(geom.wireIndices.slice()) as Uint32Array<ArrayBuffer>,
    rawDiameter: geom.rawDiameter,
    triangleCount: geom.triangleCount,
    vertexCount: geom.vertexCount,
  };
}

function buildWireframe(indices: Uint32Array): Uint32Array<ArrayBuffer> {
  const seen = new Set<string>();
  const wire: number[] = [];
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const tri = [indices[i], indices[i + 1], indices[i + 2]];
    for (let e = 0; e < 3; e++) {
      const a = tri[e];
      const b = tri[(e + 1) % 3];
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      if (!seen.has(key)) {
        seen.add(key);
        wire.push(a, b);
      }
    }
  }
  return new Uint32Array(wire) as Uint32Array<ArrayBuffer>;
}

/** Recomputes smooth area-weighted vertex normals in-place for any `MeshGeometry`. */
export function recomputeNormals(geom: MeshGeometry): MeshGeometry {
  const v = geom.vertices;
  const idx = geom.indices;
  for (let i = 0; i < geom.vertexCount; i++) {
    v[i * 8 + 3] = 0;
    v[i * 8 + 4] = 0;
    v[i * 8 + 5] = 0;
  }

  for (let i = 0; i + 2 < idx.length; i += 3) {
    const a = idx[i] * 8;
    const b = idx[i + 1] * 8;
    const c = idx[i + 2] * 8;
    const e1x = v[b] - v[a];
    const e1y = v[b + 1] - v[a + 1];
    const e1z = v[b + 2] - v[a + 2];
    const e2x = v[c] - v[a];
    const e2y = v[c + 1] - v[a + 1];
    const e2z = v[c + 2] - v[a + 2];
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    for (const base of [a, b, c]) {
      v[base + 3] += nx;
      v[base + 4] += ny;
      v[base + 5] += nz;
    }
  }

  for (let i = 0; i < geom.vertexCount; i++) {
    const base = i * 8;
    const nx = v[base + 3];
    const ny = v[base + 4];
    const nz = v[base + 5];
    const len = Math.hypot(nx, ny, nz) || 1;
    v[base + 3] = nx / len;
    v[base + 4] = ny / len;
    v[base + 5] = nz / len;
  }
  return geom;
}

/**
 * Builds a complete `MeshGeometry` from raw vertex arrays (`positions`, optional `normals`,
 * `uvs`, and `indices`) for direct use with `new Mesh3D(geometry, options)`.
 */
export function createCustomGeometry(input: CustomMeshInput): MeshGeometry {
  const vertexCount = Math.floor(input.positions.length / 3);
  const vertices = new Float32Array(vertexCount * 8) as Float32Array<ArrayBuffer>;

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  for (let i = 0; i < vertexCount; i++) {
    const px = input.positions[i * 3];
    const py = input.positions[i * 3 + 1];
    const pz = input.positions[i * 3 + 2];
    if (px < minX) minX = px; if (px > maxX) maxX = px;
    if (py < minY) minY = py; if (py > maxY) maxY = py;
    if (pz < minZ) minZ = pz; if (pz > maxZ) maxZ = pz;

    const base = i * 8;
    vertices[base] = px;
    vertices[base + 1] = py;
    vertices[base + 2] = pz;
    vertices[base + 3] = input.normals ? input.normals[i * 3] ?? 0 : 0;
    vertices[base + 4] = input.normals ? input.normals[i * 3 + 1] ?? 1 : 0;
    vertices[base + 5] = input.normals ? input.normals[i * 3 + 2] ?? 0 : 0;
    vertices[base + 6] = input.uvs ? input.uvs[i * 2] ?? 0 : 0;
    vertices[base + 7] = input.uvs ? input.uvs[i * 2 + 1] ?? 0 : 0;
  }

  const indices = input.indices
    ? (new Uint32Array(Array.from(input.indices)) as Uint32Array<ArrayBuffer>)
    : (new Uint32Array(vertexCount) as Uint32Array<ArrayBuffer>);
  if (!input.indices) {
    for (let i = 0; i < vertexCount; i++) indices[i] = i;
  }

  const rawDiameter = Math.max(
    1e-4,
    Math.hypot(maxX - minX, maxY - minY, maxZ - minZ),
  );

  const geom: MeshGeometry = {
    vertices,
    indices,
    wireIndices: buildWireframe(indices),
    rawDiameter,
    triangleCount: Math.floor(indices.length / 3),
    vertexCount,
  };

  if (!input.normals) recomputeNormals(geom);
  return geom;
}

/** Bends a mesh smoothly into an arc along `axis` (default `"x"`). */
export function bendMesh(geom: MeshGeometry, angleDeg: number, axis: DeformAxis = "x"): MeshGeometry {
  const out = cloneGeometry(geom);
  if (Math.abs(angleDeg) < 0.01) return out;
  const v = out.vertices;
  const rad = (angleDeg * Math.PI) / 180;
  const span = Math.max(1e-4, out.rawDiameter);
  const k = rad / span;

  for (let i = 0; i < out.vertexCount; i++) {
    const b = i * 8;
    const x = v[b];
    const y = v[b + 1];
    const z = v[b + 2];
    if (axis === "x") {
      const theta = x * k;
      const r = 1 / k - y;
      v[b] = Math.sin(theta) * r;
      v[b + 1] = 1 / k - Math.cos(theta) * r;
    } else if (axis === "y") {
      const theta = y * k;
      const r = 1 / k - x;
      v[b] = 1 / k - Math.cos(theta) * r;
      v[b + 1] = Math.sin(theta) * r;
    } else {
      const theta = z * k;
      const r = 1 / k - y;
      v[b + 2] = Math.sin(theta) * r;
      v[b + 1] = 1 / k - Math.cos(theta) * r;
    }
  }
  return recomputeNormals(out);
}

/** Shears vertices linearly along X and Z proportional to height Y. */
export function shearMesh(geom: MeshGeometry, amountX: number, amountZ = 0): MeshGeometry {
  const out = cloneGeometry(geom);
  const v = out.vertices;
  for (let i = 0; i < out.vertexCount; i++) {
    const b = i * 8;
    const y = v[b + 1];
    v[b] += y * amountX;
    v[b + 2] += y * amountZ;
  }
  return recomputeNormals(out);
}

/** Twists a mesh helically around `axis` (default `"y"`). */
export function twistMesh(geom: MeshGeometry, angleDeg: number, axis: DeformAxis = "y"): MeshGeometry {
  const out = cloneGeometry(geom);
  const v = out.vertices;
  const rad = (angleDeg * Math.PI) / 180;
  const invSpan = 1 / Math.max(1e-4, out.rawDiameter);
  for (let i = 0; i < out.vertexCount; i++) {
    const b = i * 8;
    const x = v[b];
    const y = v[b + 1];
    const z = v[b + 2];
    const coord = axis === "x" ? x : axis === "y" ? y : z;
    const a = coord * invSpan * rad;
    const c = Math.cos(a);
    const s = Math.sin(a);
    if (axis === "y") {
      v[b] = x * c - z * s;
      v[b + 2] = x * s + z * c;
    } else if (axis === "x") {
      v[b + 1] = y * c - z * s;
      v[b + 2] = y * s + z * c;
    } else {
      v[b] = x * c - y * s;
      v[b + 1] = x * s + y * c;
    }
  }
  return recomputeNormals(out);
}

/** Tapers a mesh linearly along `axis` (`factor` = scale delta from bottom to top). */
export function taperMesh(geom: MeshGeometry, factor: number, axis: DeformAxis = "y"): MeshGeometry {
  const out = cloneGeometry(geom);
  const v = out.vertices;
  const invSpan = 1 / Math.max(1e-4, out.rawDiameter);
  for (let i = 0; i < out.vertexCount; i++) {
    const b = i * 8;
    const coord = axis === "x" ? v[b] : axis === "y" ? v[b + 1] : v[b + 2];
    const s = Math.max(0.05, 1 + coord * invSpan * factor);
    if (axis === "y") {
      v[b] *= s;
      v[b + 2] *= s;
    } else if (axis === "x") {
      v[b + 1] *= s;
      v[b + 2] *= s;
    } else {
      v[b] *= s;
      v[b + 1] *= s;
    }
  }
  return recomputeNormals(out);
}

/** Applies a sinusoidal wave displacement along Y (great for flags, water, ribbons). */
export function waveMesh(
  geom: MeshGeometry,
  amplitude: number,
  frequency = 3,
  phase = 0,
): MeshGeometry {
  const out = cloneGeometry(geom);
  const v = out.vertices;
  const invSpan = (Math.PI * 2) / Math.max(1e-4, out.rawDiameter);
  for (let i = 0; i < out.vertexCount; i++) {
    const b = i * 8;
    v[b + 1] += Math.sin(v[b] * invSpan * frequency + phase) * amplitude;
  }
  return recomputeNormals(out);
}

/** Inflates or pinches a mesh radially from the origin (`strength > 0` bulges outward). */
export function bulgeMesh(geom: MeshGeometry, strength: number, radius = 0): MeshGeometry {
  const out = cloneGeometry(geom);
  const v = out.vertices;
  const maxR = radius > 0 ? radius : out.rawDiameter * 0.6;
  for (let i = 0; i < out.vertexCount; i++) {
    const b = i * 8;
    const x = v[b];
    const y = v[b + 1];
    const z = v[b + 2];
    const dist = Math.hypot(x, y, z) || 1e-4;
    const falloff = Math.max(0, 1 - dist / maxR);
    const scale = 1 + strength * falloff * falloff;
    v[b] = x * scale;
    v[b + 1] = y * scale;
    v[b + 2] = z * scale;
  }
  return recomputeNormals(out);
}
