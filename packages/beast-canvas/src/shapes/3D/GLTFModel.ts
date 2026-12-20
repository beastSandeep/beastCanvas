import { Color } from "../../core/Color";
import { Material } from "../../core/Material";
import { Group } from "../Group";
import { Mesh3D, MeshGeometry } from "./Mesh3D";

export interface GLTFLoadOptions {
  /** Debug name assigned to the root `Group` (defaults to `"GLTFModel"`). */
  name?: string;
  /** Uniform auto-normalization bounding size (defaults to `200`; `0` keeps raw scale). */
  size?: number;
}

interface GLTFJson {
  asset?: { version?: string };
  scene?: number;
  scenes?: Array<{ nodes?: number[] }>;
  nodes?: Array<{
    name?: string;
    mesh?: number;
    children?: number[];
    translation?: [number, number, number];
    rotation?: [number, number, number, number]; // quaternion [x,y,z,w]
    scale?: [number, number, number];
  }>;
  meshes?: Array<{
    name?: string;
    primitives: Array<{
      attributes: Record<string, number>;
      indices?: number;
      material?: number;
    }>;
  }>;
  accessors?: Array<{
    bufferView: number;
    byteOffset?: number;
    componentType: number;
    count: number;
    type: string;
  }>;
  bufferViews?: Array<{
    buffer: number;
    byteOffset?: number;
    byteLength: number;
    byteStride?: number;
  }>;
  buffers?: Array<{ uri?: string; byteLength: number }>;
  images?: Array<{ uri?: string; bufferView?: number; mimeType?: string }>;
  textures?: Array<{ source?: number }>;
  materials?: Array<{
    name?: string;
    pbrMetallicRoughness?: {
      baseColorFactor?: [number, number, number, number];
      baseColorTexture?: { index: number };
      metallicFactor?: number;
      roughnessFactor?: number;
      metallicRoughnessTexture?: { index: number };
    };
    normalTexture?: { index: number; scale?: number };
    occlusionTexture?: { index: number; strength?: number };
    emissiveFactor?: [number, number, number];
    emissiveTexture?: { index: number };
  }>;
}

const COMP_COUNT: Record<string, number> = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT4: 16,
};

function readAccessorFloats(
  gltf: GLTFJson,
  bins: ArrayBuffer[],
  accIdx: number,
): { data: number[]; count: number; comps: number } {
  const acc = gltf.accessors![accIdx];
  const bv = gltf.bufferViews![acc.bufferView];
  const bin = bins[bv.buffer];
  const comps = COMP_COUNT[acc.type] ?? 1;
  const baseOffset = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const dv = new DataView(bin);
  const compSize = acc.componentType === 5126 ? 4 : acc.componentType === 5125 ? 4 : acc.componentType === 5123 ? 2 : 1;
  const stride = bv.byteStride && bv.byteStride > 0 ? bv.byteStride : comps * compSize;
  const out: number[] = [];

  for (let i = 0; i < acc.count; i++) {
    for (let c = 0; c < comps; c++) {
      const off = baseOffset + i * stride + c * compSize;
      if (acc.componentType === 5126) out.push(dv.getFloat32(off, true));
      else if (acc.componentType === 5125) out.push(dv.getUint32(off, true));
      else if (acc.componentType === 5123) out.push(dv.getUint16(off, true));
      else out.push(dv.getUint8(off));
    }
  }
  return { data: out, count: acc.count, comps };
}

function quatToEulerDeg(q: [number, number, number, number]): [number, number, number] {
  const [x, y, z, w] = q;
  const sinr = 2 * (w * x + y * z);
  const cosr = 1 - 2 * (x * x + y * y);
  const rx = Math.atan2(sinr, cosr);

  const sinp = 2 * (w * y - z * x);
  const ry = Math.abs(sinp) >= 1 ? Math.sign(sinp) * (Math.PI / 2) : Math.asin(sinp);

  const siny = 2 * (w * z + x * y);
  const cosy = 1 - 2 * (y * y + z * z);
  const rz = Math.atan2(siny, cosy);

  const rad2deg = 180 / Math.PI;
  return [rx * rad2deg, ry * rad2deg, rz * rad2deg];
}

function buildWire32(tris: Uint32Array): Uint32Array<ArrayBuffer> {
  const seen = new Set<string>();
  const out: number[] = [];
  const push = (a: number, b: number) => {
    const k = a < b ? `${a}_${b}` : `${b}_${a}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push(a, b);
  };
  for (let i = 0; i + 2 < tris.length; i += 3) {
    push(tris[i], tris[i + 1]);
    push(tris[i + 1], tris[i + 2]);
    push(tris[i + 2], tris[i]);
  }
  return new Uint32Array(out);
}

/**
 * Parses a binary **`.glb`** (glTF 2.0) buffer synchronously into `{ gltf, bins }`.
 * Useful for unit testing or inspecting embedded glTF scenes before GPU upload.
 */
export function parseGLBContainer(buffer: ArrayBuffer): { gltf: GLTFJson; bins: ArrayBuffer[] } {
  const dv = new DataView(buffer);
  const magic = dv.getUint32(0, true);
  if (magic !== 0x46546c67) {
    throw new Error("Invalid GLB magic header (expected 'glTF').");
  }
  const version = dv.getUint32(4, true);
  if (version !== 2) {
    throw new Error(`Unsupported GLB version ${version} (expected 2).`);
  }

  let offset = 12;
  let gltf: GLTFJson | null = null;
  const bins: ArrayBuffer[] = [];

  while (offset + 8 <= buffer.byteLength) {
    const chunkLen = dv.getUint32(offset, true);
    const chunkType = dv.getUint32(offset + 4, true);
    offset += 8;
    const chunkBytes = buffer.slice(offset, offset + chunkLen);
    offset += chunkLen;

    if (chunkType === 0x4e4f534a) {
      // JSON chunk
      const text = new TextDecoder("utf-8").decode(chunkBytes);
      gltf = JSON.parse(text) as GLTFJson;
    } else if (chunkType === 0x004e4942) {
      // BIN chunk
      bins.push(chunkBytes);
    }
  }

  if (!gltf) throw new Error("GLB missing JSON chunk.");
  return { gltf, bins };
}

async function decodeImageBitmap(
  gltf: GLTFJson,
  bins: ArrayBuffer[],
  texIdx: number | undefined,
): Promise<ImageBitmap | null> {
  if (texIdx === undefined || typeof createImageBitmap !== "function") return null;
  const imgDef = gltf.images?.[gltf.textures?.[texIdx]?.source ?? -1];
  if (!imgDef) return null;
  if (imgDef.bufferView !== undefined) {
    const bv = gltf.bufferViews![imgDef.bufferView];
    const slice = bins[bv.buffer].slice(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength);
    const blob = new Blob([slice], { type: imgDef.mimeType ?? "image/png" });
    return createImageBitmap(blob);
  }
  return null;
}

/**
 * Builds a Beast Canvas `Group` hierarchy of `Mesh3D` + `Material` nodes from a parsed
 * glTF 2.0 document and binary buffers (static meshes, PBR textures, node hierarchy).
 */
export async function buildGLTFGroup(
  gltf: GLTFJson,
  bins: ArrayBuffer[],
  options: GLTFLoadOptions = {},
): Promise<Group> {
  const root = new Group({ name: options.name ?? "GLTFModel" });

  // Build Materials
  const materials: Material[] = [];
  for (const mDef of gltf.materials ?? []) {
    const pbr = mDef.pbrMetallicRoughness ?? {};
    const bc = pbr.baseColorFactor ?? [1, 1, 1, 1];
    const mat = new Material({
      name: mDef.name ?? "GLTFMaterial",
      color: Color.rgba(bc[0], bc[1], bc[2], bc[3]),
      metalness: pbr.metallicFactor ?? 1.0,
      roughness: pbr.roughnessFactor ?? 1.0,
      normalScale: mDef.normalTexture?.scale ?? 1.0,
      aoIntensity: mDef.occlusionTexture?.strength ?? 1.0,
      emissive: mDef.emissiveFactor
        ? Color.rgba(mDef.emissiveFactor[0], mDef.emissiveFactor[1], mDef.emissiveFactor[2], 1)
        : "#000000",
      albedoMap: await decodeImageBitmap(gltf, bins, pbr.baseColorTexture?.index),
      roughnessMap: await decodeImageBitmap(gltf, bins, pbr.metallicRoughnessTexture?.index),
      metalnessMap: await decodeImageBitmap(gltf, bins, pbr.metallicRoughnessTexture?.index),
      normalMap: await decodeImageBitmap(gltf, bins, mDef.normalTexture?.index),
      aoMap: await decodeImageBitmap(gltf, bins, mDef.occlusionTexture?.index),
      emissiveMap: await decodeImageBitmap(gltf, bins, mDef.emissiveTexture?.index),
    });
    materials.push(mat);
  }

  // Track global bounds for optional normalization
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  const buildMeshPrim = (prim: { attributes: Record<string, number>; indices?: number; material?: number }, label: string): Mesh3D | null => {
    if (prim.attributes.POSITION === undefined) return null;
    const pos = readAccessorFloats(gltf, bins, prim.attributes.POSITION);
    const nrm = prim.attributes.NORMAL !== undefined ? readAccessorFloats(gltf, bins, prim.attributes.NORMAL) : null;
    const uv = prim.attributes.TEXCOORD_0 !== undefined ? readAccessorFloats(gltf, bins, prim.attributes.TEXCOORD_0) : null;
    const count = pos.count;

    const interleaved = new Float32Array(count * 8);
    for (let i = 0; i < count; i++) {
      const px = pos.data[i * 3];
      const py = pos.data[i * 3 + 1];
      const pz = pos.data[i * 3 + 2];
      if (px < minX) minX = px;
      if (py < minY) minY = py;
      if (pz < minZ) minZ = pz;
      if (px > maxX) maxX = px;
      if (py > maxY) maxY = py;
      if (pz > maxZ) maxZ = pz;

      interleaved[i * 8] = px;
      interleaved[i * 8 + 1] = py;
      interleaved[i * 8 + 2] = pz;
      interleaved[i * 8 + 3] = nrm ? nrm.data[i * 3] : 0;
      interleaved[i * 8 + 4] = nrm ? nrm.data[i * 3 + 1] : 0;
      interleaved[i * 8 + 5] = nrm ? nrm.data[i * 3 + 2] : 1;
      interleaved[i * 8 + 6] = uv ? uv.data[i * 2] : 0.5;
      interleaved[i * 8 + 7] = uv ? uv.data[i * 2 + 1] : 0.5;
    }

    const triArr =
      prim.indices !== undefined
        ? new Uint32Array(readAccessorFloats(gltf, bins, prim.indices).data)
        : new Uint32Array(Array.from({ length: count }, (_, i) => i));

    // Auto-compute smooth normals when missing
    if (!nrm) {
      for (let i = 0; i + 2 < triArr.length; i += 3) {
        const i0 = triArr[i] * 8, i1 = triArr[i + 1] * 8, i2 = triArr[i + 2] * 8;
        const ax = interleaved[i1] - interleaved[i0], ay = interleaved[i1 + 1] - interleaved[i0 + 1], az = interleaved[i1 + 2] - interleaved[i0 + 2];
        const bx = interleaved[i2] - interleaved[i0], by = interleaved[i2 + 1] - interleaved[i0 + 1], bz = interleaved[i2 + 2] - interleaved[i0 + 2];
        const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        for (const k of [i0, i1, i2]) {
          interleaved[k + 3] += nx;
          interleaved[k + 4] += ny;
          interleaved[k + 5] += nz;
        }
      }
      for (let i = 0; i < count; i++) {
        const nx = interleaved[i * 8 + 3], ny = interleaved[i * 8 + 4], nz = interleaved[i * 8 + 5];
        const len = Math.hypot(nx, ny, nz) || 1;
        interleaved[i * 8 + 3] = nx / len;
        interleaved[i * 8 + 4] = ny / len;
        interleaved[i * 8 + 5] = nz / len;
      }
    }

    const geo: MeshGeometry = {
      vertices: interleaved,
      indices: triArr,
      wireIndices: buildWire32(triArr),
      rawDiameter: 1,
      triangleCount: triArr.length / 3,
      vertexCount: count,
    };

    const mat = prim.material !== undefined ? materials[prim.material] ?? null : null;
    return new Mesh3D(geo, {
      name: label,
      size: 0,
      center: false,
      material: mat,
      fill: "#ffffff",
    });
  };

  const buildNode = (nodeIdx: number): Group => {
    const nDef = gltf.nodes?.[nodeIdx];
    const g = new Group({ name: nDef?.name ?? `node_${nodeIdx}` });
    if (!nDef) return g;
    if (nDef.translation) g.position.set(nDef.translation[0], nDef.translation[1], nDef.translation[2]);
    if (nDef.rotation) {
      const [rx, ry, rz] = quatToEulerDeg(nDef.rotation);
      g.rotation.set(rx, ry, rz);
    }
    if (nDef.scale) g.scale.set(nDef.scale[0], nDef.scale[1], nDef.scale[2]);
    if (nDef.mesh !== undefined && gltf.meshes?.[nDef.mesh]) {
      const meshDef = gltf.meshes[nDef.mesh];
      meshDef.primitives.forEach((prim, pi) => {
        const m = buildMeshPrim(prim, `${meshDef.name ?? `mesh_${nDef.mesh}`}_${pi}`);
        if (m) g.add(m);
      });
    }
    for (const cIdx of nDef.children ?? []) {
      g.add(buildNode(cIdx));
    }
    return g;
  };

  const sceneDef = gltf.scenes?.[gltf.scene ?? 0];
  for (const nIdx of sceneDef?.nodes ?? []) {
    root.add(buildNode(nIdx));
  }

  const targetSize = options.size ?? 200;
  if (targetSize > 0 && Number.isFinite(minX)) {
    const diam = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 1e-4);
    const s = targetSize / diam;
    root.scale.set(s, s, s);
  }

  return root;
}

/** Loads a binary `.glb` model from an `ArrayBuffer`. */
export async function parseGLB(buffer: ArrayBuffer, options: GLTFLoadOptions = {}): Promise<Group> {
  const { gltf, bins } = parseGLBContainer(buffer);
  return buildGLTFGroup(gltf, bins, options);
}

/** Fetches and loads a `.glb` or `.gltf` (embedded data URI) 3D model from `url`. */
export async function loadGLTF(url: string, options: GLTFLoadOptions = {}): Promise<Group> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load glTF (${res.status}): ${url}`);
  if (url.toLowerCase().endsWith(".glb")) {
    return parseGLB(await res.arrayBuffer(), options);
  }
  const gltf = (await res.json()) as GLTFJson;
  const bins: ArrayBuffer[] = [];
  for (const b of gltf.buffers ?? []) {
    if (b.uri?.startsWith("data:")) {
      const b64 = b.uri.split(",")[1];
      const binStr = atob(b64);
      const bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
      bins.push(bytes.buffer);
    } else if (b.uri) {
      const base = url.slice(0, url.lastIndexOf("/") + 1);
      const r2 = await fetch(base + b.uri);
      bins.push(await r2.arrayBuffer());
    }
  }
  return buildGLTFGroup(gltf, bins, options);
}
