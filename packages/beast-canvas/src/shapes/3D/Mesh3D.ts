import { createNumberSignal, NumberSignal } from "../../animation/signal";
import { GLBuffer } from "../../buffer/GLBuffer";
import { Color, MAX_GRADIENT_STOPS } from "../../core/Color";
import { GLContext } from "../../core/GLContext";
import { Material, MATERIAL_GLSL } from "../../core/Material";
import { Matrix4 } from "../../core/math/Matrix";
import { Program } from "../../core/Program";
import { VertexArray } from "../../core/VertexArray";
import {
  getLightUniforms,
  LIGHTING_GLSL,
  resolveViewMode,
} from "../../renderer/Lighting";
import { Shape, ShapeOptions } from "../Shape";
import {
  bendMesh,
  bulgeMesh,
  DeformAxis,
  shearMesh,
  taperMesh,
  twistMesh,
  waveMesh,
} from "./deform";
import {
  fragmentMesh,
  morphGeometry,
  offsetGeometry,
  splitGeometry,
  subdivideMesh,
} from "../transform/meshOps";

export interface MeshGeometry {
  /** Interleaved vertices: `[px, py, pz, nx, ny, nz, u, v, ...]`. */
  vertices: Float32Array<ArrayBuffer>;
  /** Triangle indices (`Uint32Array` supports meshes with > 65k vertices). */
  indices: Uint32Array<ArrayBuffer>;
  /** Deduplicated wireframe edge indices for `gl.LINES`. */
  wireIndices: Uint32Array<ArrayBuffer>;
  /** Original bounding diameter before normalization. */
  rawDiameter: number;
  /** Triangle count. */
  triangleCount: number;
  /** Vertex count. */
  vertexCount: number;
}

export interface Mesh3DOptions extends ShapeOptions {
  /** Normalized bounding size in world units (defaults to `180`; pass `0` to keep raw scale). */
  size?: number;
  /** Center the loaded mesh around `(0, 0, 0)` (defaults to `true`). */
  center?: boolean;
  /** Specular shininess exponent (defaults to `48`). */
  shininess?: number;
}

const MESH_VERT = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUV;

uniform mat4 uMVP;
uniform mat4 uModel;
uniform mat4 uNormalMatrix;

out vec3 vNormal;
out vec3 vWorldPos;
out vec2 vUV;

void main() {
  vec4 localPos = vec4(aPosition, 1.0);
  vWorldPos = (uModel * localPos).xyz;
  vNormal = normalize(mat3(uNormalMatrix) * aNormal);
  vUV = aUV;
  gl_Position = uMVP * localPos;
  gl_PointSize = 4.5;
}
`;

const MESH_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec3 vNormal;
in vec3 vWorldPos;
in vec2 vUV;

uniform float uOpacity;
uniform float uShininess;
uniform int uGradType;
uniform int uGradStopCount;
uniform vec2 uGradFrom;
uniform vec2 uGradTo;
uniform float uGradRadius;
uniform vec4 uGradColors[${MAX_GRADIENT_STOPS}];
uniform float uGradOffsets[${MAX_GRADIENT_STOPS}];
uniform vec4 uFill;

${LIGHTING_GLSL}
${MATERIAL_GLSL}

out vec4 fragColor;

vec4 evalFill(vec2 uv) {
  if (uGradType == 0 || uGradStopCount <= 0) return uFill;
  float t = 0.0;
  if (uGradType == 1) {
    vec2 dir = uGradTo - uGradFrom;
    float lenSq = dot(dir, dir);
    t = lenSq > 1e-6 ? clamp(dot(uv - uGradFrom, dir) / lenSq, 0.0, 1.0) : 0.0;
  } else {
    t = clamp(length(uv - uGradFrom) / max(uGradRadius, 1e-6), 0.0, 1.0);
  }
  vec4 col = uGradColors[0];
  for (int i = 1; i < ${MAX_GRADIENT_STOPS}; i++) {
    if (i >= uGradStopCount) break;
    float prevOff = uGradOffsets[i - 1];
    float currOff = uGradOffsets[i];
    if (t >= prevOff) {
      float span = max(currOff - prevOff, 1e-5);
      col = mix(uGradColors[i - 1], uGradColors[i], clamp((t - prevOff) / span, 0.0, 1.0));
    }
  }
  return col;
}

void main() {
  if (uViewMode == 1 || uViewMode == 2) {
    vec4 f = evalFill(vUV - 0.5);
    fragColor = vec4(uViewMode == 2 ? vec3(0.35, 0.92, 1.0) : mix(f.rgb, vec3(1.0), 0.35), uOpacity);
    return;
  }
  vec4 fillSample = evalFill(vUV - 0.5);
  vec4 shaded = shadeWithMaterial(fillSample, vWorldPos, vNormal, vUV, uShininess);
  float finalAlpha = shaded.a * uOpacity;
  if (finalAlpha <= 0.001) discard;
  fragColor = vec4(shaded.rgb, finalAlpha);
}
`;

function buildWireIndices32(tris: Uint32Array): Uint32Array<ArrayBuffer> {
  const seen = new Set<string>();
  const out: number[] = [];
  const pushEdge = (a: number, b: number) => {
    const k = a < b ? `${a}_${b}` : `${b}_${a}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push(a, b);
  };
  for (let i = 0; i + 2 < tris.length; i += 3) {
    const a = tris[i];
    const b = tris[i + 1];
    const c = tris[i + 2];
    pushEdge(a, b);
    pushEdge(b, c);
    pushEdge(c, a);
  }
  return new Uint32Array(out);
}

function finalizeGeometry(
  rawVerts: number[],
  tris: number[],
  hasNormals: boolean,
  targetSize: number,
  center: boolean,
): MeshGeometry {
  const vertCount = rawVerts.length / 8;
  const verts = new Float32Array(rawVerts);
  const triArr = new Uint32Array(tris);

  // Compute bounding box
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < vertCount; i++) {
    const x = verts[i * 8];
    const y = verts[i * 8 + 1];
    const z = verts[i * 8 + 2];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }

  const cx = center && Number.isFinite(minX) ? (minX + maxX) * 0.5 : 0;
  const cy = center && Number.isFinite(minY) ? (minY + maxY) * 0.5 : 0;
  const cz = center && Number.isFinite(minZ) ? (minZ + maxZ) * 0.5 : 0;
  const rawDiameter = Number.isFinite(minX)
    ? Math.max(maxX - minX, maxY - minY, maxZ - minZ, 1e-4)
    : 1;
  const scale = targetSize > 0 ? targetSize / rawDiameter : 1;

  for (let i = 0; i < vertCount; i++) {
    verts[i * 8] = (verts[i * 8] - cx) * scale;
    verts[i * 8 + 1] = (verts[i * 8 + 1] - cy) * scale;
    verts[i * 8 + 2] = (verts[i * 8 + 2] - cz) * scale;
  }

  // Generate smooth area-weighted vertex normals if not supplied by file
  if (!hasNormals) {
    for (let i = 0; i < vertCount; i++) {
      verts[i * 8 + 3] = 0;
      verts[i * 8 + 4] = 0;
      verts[i * 8 + 5] = 0;
    }
    for (let i = 0; i + 2 < triArr.length; i += 3) {
      const i0 = triArr[i] * 8;
      const i1 = triArr[i + 1] * 8;
      const i2 = triArr[i + 2] * 8;
      const ax = verts[i1] - verts[i0];
      const ay = verts[i1 + 1] - verts[i0 + 1];
      const az = verts[i1 + 2] - verts[i0 + 2];
      const bx = verts[i2] - verts[i0];
      const by = verts[i2 + 1] - verts[i0 + 1];
      const bz = verts[i2 + 2] - verts[i0 + 2];
      const nx = ay * bz - az * by;
      const ny = az * bx - ax * bz;
      const nz = ax * by - ay * bx;
      for (const idx of [i0, i1, i2]) {
        verts[idx + 3] += nx;
        verts[idx + 4] += ny;
        verts[idx + 5] += nz;
      }
    }
    for (let i = 0; i < vertCount; i++) {
      const nx = verts[i * 8 + 3];
      const ny = verts[i * 8 + 4];
      const nz = verts[i * 8 + 5];
      const len = Math.hypot(nx, ny, nz) || 1;
      verts[i * 8 + 3] = nx / len;
      verts[i * 8 + 4] = ny / len;
      verts[i * 8 + 5] = nz / len;
    }
  }

  return {
    vertices: verts,
    indices: triArr,
    wireIndices: buildWireIndices32(triArr),
    rawDiameter,
    triangleCount: triArr.length / 3,
    vertexCount: vertCount,
  };
}

/**
 * Parses a standard Wavefront `.OBJ` text file into a normalized `MeshGeometry`.
 * Supports `v`, `vt`, `vn`, `f` (triangles, quads, n-gons), and negative indices.
 */
export function parseOBJ(
  source: string,
  options: { size?: number; center?: boolean } = {},
): MeshGeometry {
  const pos: number[] = [];
  const uvs: number[] = [];
  const nrm: number[] = [];
  const verts: number[] = [];
  const tris: number[] = [];
  const cache = new Map<string, number>();
  let hasNormals = false;

  const resolveIdx = (raw: string | undefined, count: number): number => {
    if (!raw) return -1;
    const n = parseInt(raw, 10);
    if (!Number.isFinite(n) || n === 0) return -1;
    return n > 0 ? n - 1 : count + n;
  };

  const lines = source.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const parts = line.split(/\s+/);
    const cmd = parts[0];

    if (cmd === "v" && parts.length >= 4) {
      pos.push(parseFloat(parts[1]), parseFloat(parts[2]), parseFloat(parts[3]));
    } else if (cmd === "vt" && parts.length >= 3) {
      uvs.push(parseFloat(parts[1]), parseFloat(parts[2]));
    } else if (cmd === "vn" && parts.length >= 4) {
      nrm.push(parseFloat(parts[1]), parseFloat(parts[2]), parseFloat(parts[3]));
    } else if (cmd === "f" && parts.length >= 4) {
      const faceVerts: number[] = [];
      for (let i = 1; i < parts.length; i++) {
        const token = parts[i];
        let idx = cache.get(token);
        if (idx === undefined) {
          const [viRaw, vtiRaw, vniRaw] = token.split("/");
          const vi = resolveIdx(viRaw, pos.length / 3);
          const vti = resolveIdx(vtiRaw, uvs.length / 2);
          const vni = resolveIdx(vniRaw, nrm.length / 3);
          const px = vi >= 0 ? pos[vi * 3] : 0;
          const py = vi >= 0 ? pos[vi * 3 + 1] : 0;
          const pz = vi >= 0 ? pos[vi * 3 + 2] : 0;
          const u = vti >= 0 ? uvs[vti * 2] : 0.5;
          const v = vti >= 0 ? uvs[vti * 2 + 1] : 0.5;
          let nx = 0, ny = 0, nz = 1;
          if (vni >= 0) {
            hasNormals = true;
            nx = nrm[vni * 3];
            ny = nrm[vni * 3 + 1];
            nz = nrm[vni * 3 + 2];
          }
          idx = verts.length / 8;
          verts.push(px, py, pz, nx, ny, nz, u, v);
          cache.set(token, idx);
        }
        faceVerts.push(idx);
      }
      // Fan-triangulate triangles, quads, and arbitrary convex n-gons
      for (let i = 1; i + 1 < faceVerts.length; i++) {
        tris.push(faceVerts[0], faceVerts[i], faceVerts[i + 1]);
      }
    }
  }

  return finalizeGeometry(verts, tris, hasNormals, options.size ?? 180, options.center ?? true);
}

/**
 * Parses a standard `.STL` file (automatically detects Binary vs ASCII STL).
 */
export function parseSTL(
  input: ArrayBuffer | string,
  options: { size?: number; center?: boolean } = {},
): MeshGeometry {
  const verts: number[] = [];
  const tris: number[] = [];

  if (typeof input === "string" || isAsciiSTL(input)) {
    const text =
      typeof input === "string" ? input : new TextDecoder("utf-8").decode(input);
    const facetRegex =
      /facet\s+normal\s+([-\d.eE+]+)\s+([-\d.eE+]+)\s+([-\d.eE+]+)[\s\S]*?outer\s+loop([\s\S]*?)endloop/g;
    const vertRegex = /vertex\s+([-\d.eE+]+)\s+([-\d.eE+]+)\s+([-\d.eE+]+)/g;
    let m: RegExpExecArray | null;
    while ((m = facetRegex.exec(text)) !== null) {
      const nx = parseFloat(m[1]);
      const ny = parseFloat(m[2]);
      const nz = parseFloat(m[3]);
      vertRegex.lastIndex = 0;
      const base = verts.length / 8;
      let count = 0;
      let vm: RegExpExecArray | null;
      while ((vm = vertRegex.exec(m[4])) !== null && count < 3) {
        verts.push(
          parseFloat(vm[1]),
          parseFloat(vm[2]),
          parseFloat(vm[3]),
          nx,
          ny,
          nz,
          0.5,
          0.5,
        );
        count++;
      }
      if (count === 3) tris.push(base, base + 1, base + 2);
    }
    return finalizeGeometry(verts, tris, true, options.size ?? 180, options.center ?? true);
  }

  // Binary STL
  const view = new DataView(input);
  const triCount = view.getUint32(80, true);
  let offset = 84;
  for (let i = 0; i < triCount && offset + 50 <= input.byteLength; i++) {
    const nx = view.getFloat32(offset, true);
    const ny = view.getFloat32(offset + 4, true);
    const nz = view.getFloat32(offset + 8, true);
    offset += 12;
    const base = verts.length / 8;
    for (let v = 0; v < 3; v++) {
      const px = view.getFloat32(offset, true);
      const py = view.getFloat32(offset + 4, true);
      const pz = view.getFloat32(offset + 8, true);
      offset += 12;
      verts.push(px, py, pz, nx, ny, nz, 0.5, 0.5);
    }
    offset += 2; // attribute byte count
    tris.push(base, base + 1, base + 2);
  }

  return finalizeGeometry(verts, tris, true, options.size ?? 180, options.center ?? true);
}

function isAsciiSTL(buf: ArrayBuffer): boolean {
  if (buf.byteLength < 84) return true;
  const view = new DataView(buf);
  const triCount = view.getUint32(80, true);
  if (84 + triCount * 50 === buf.byteLength) return false;
  const head = new TextDecoder("ascii").decode(buf.slice(0, Math.min(80, buf.byteLength)));
  return head.trimStart().startsWith("solid");
}

interface MeshGPU {
  program: Program;
  vbo: GLBuffer;
  ibo: GLBuffer;
  wireIbo: GLBuffer;
  vao: VertexArray;
  wireVao: VertexArray;
}

/**
 * Custom 3D Mesh shape supporting standard `.OBJ` and `.STL` model formats,
 * full multi-light Blinn-Phong shading, gradients, and `Solid` / `Wireframe` /
 * `Vertex` / `Normals` view modes (both global and per-object).
 *
 * @example
 * ```ts
 * const ship = await Mesh3D.loadOBJ("/models/ship.obj", { size: 220, fill: "#cbd5e1" });
 * scene.add(ship);
 * ```
 */
export class Mesh3D extends Shape {
  geometry: MeshGeometry;
  readonly size: NumberSignal<this>;
  readonly shininess: NumberSignal<this>;

  private mvp = new Matrix4();
  private normalMatrix = new Matrix4();
  private gpu: MeshGPU | null = null;
  private gpuOwner: GLContext | null = null;
  private geomDirty = false;

  /**
   * Creates a new `Mesh3D`.
   *
   * **Options**
   * - `size?`: Normalized bounding size in world units (defaults to `180`; pass `0` to keep raw scale).
   * - `center?`: Center the loaded mesh around `(0, 0, 0)` (defaults to `true`).
   * - `shininess?`: Specular shininess exponent (defaults to `48`).
   *
   * **Inherited from `ShapeOptions`**
   * - `blendMode?`: Composite blend mode used when drawing this shape. Default: `"normal"`
   * - `composite?`: Alias for `blendMode` matching Canvas2D `globalCompositeOperation` terminology.
   * - `fillTexture?`: Optional 2D surface texture (`Textures.marble()`, canvas, or image) applied to `Rect`, `Circle`, or `Txt`.
   * - `fillTextureRepeat?`: Optional UV repeat tiling `[rx, ry]` for `fillTexture`. Default: `[1, 1]`
   * - `mask?`: Optional mask texture or shape whose alpha/luminance clips this shape via WebGL2 FBO masking.
   * - `maskChannel?`: Which channel to sample from `mask` (defaults to `"alpha"` for `Shape` and `"luma"` for textures).
   * - `invertMask?`: When `true`, cuts a hole using the mask instead of clipping inside it. Default: `false`
   * - `shaders?`: Custom GLSL fragment shader string or `{ fragment, uniforms }` applied to this shape.
   * - `viewMode?`: Per-object 3D view mode override (`null` inherits global `renderer.viewMode`). - `"solid"` — Blinn-Phong lit shading - `"solid-wire"` — shaded solid + crisp wireframe overlay - `"wireframe"` — edge mesh only (quad-only on `Cube` & `Cylinder`) - `"vertex"` — vertex point cloud - `"normals"` — RGB surface normal debug view
   * - `material?`: Optional 3D `Material` holding PBR/Phong texture maps (`albedoMap`, `normalMap`, `roughnessMap`, `metalnessMap`, `aoMap`, `emissiveMap`, `specularMap`, `alphaMap`).
   * - `fill?`: Solid color (`"#38bdf8"`, `"rgb(56,189,248)"`), `Color.linear(...)`, `Color.radial(...)`, a `ProceduralTexture` / `Texture2D`, or reactive getter `() => Color.lerp(...)`.
   * - `stroke?`: Border / outline color or reactive getter `() => ...`.
   * - `strokeWidth?`: Outline stroke width in pixels. Default: `0`
   *
   * **Inherited from `NodeOptions`**
   * - `name?`: Human-readable label shown in Scene Graph, `BBox` overlay, and `Debug` logs.
   * - `position?`: Optional position shorthand (`[x, y?, z?]`, `{ x, y?, z? }`, `Vector2`/`Vector3`) or reactive getter `() => ...`.
   * - `polar?`: Optional polar/spherical coordinate initializer (`{ r, tX/theta/t, tY/phi, center }`), backed by `position`.
   * - `x?`: World/local X coordinate (px) or reactive getter `() => ...`. Default: `0`
   * - `y?`: World/local Y coordinate (px, +Y is up) or reactive getter `() => ...`. Default: `0`
   * - `z?`: World/local Z coordinate (+Z is toward camera) or reactive getter `() => ...`. Default: `0`
   * - `rotationX?`: Rotation around the X axis in degrees. Default: `0`
   * - `rotationY?`: Rotation around the Y axis in degrees. Default: `0`
   * - `rotationZ?`: Rotation around the Z axis in degrees (CW positive) or reactive getter `() => ...`. Default: `0`
   * - `rotation?`: Shorthand alias for `rotationZ` in degrees or reactive getter `() => ...`. Default: `0`
   * - `scale?`: Uniform scale multiplier, `[sx, sy?, sz?]`, `{ x, y?, z? }`, or 3D `Vector3`. Default: `1`
   * - `pivot?`: Local pivot (`[px, py?, pz?]`, uniform `number`, `{ x, y?, z? }`, or `Vector3`) around which rotation and scaling occur. Default: `(0, 0, 0)`
   * - `opacity?`: Opacity in `[0, 1]` or reactive getter `() => ...`. Multiplies down to all child nodes. Default: `1`
   * - `visible?`: Toggle visibility without removing from the scene graph (supports reactive `() => boolean`). Default: `true`
   * - `renderOrder?`: Draw order bias in the transparent pass (lower draws earlier, e.g. `-1`). Default: `0`
   * - `grow?`: CSS `flex-grow` weight when placed inside a `Layout` or `Group({ layout: true })`. Default: `0`
   * - `margin?`: CSS margin shorthand (`all`, `[v, h]`, or `[top, right, bottom, left]`) inside a flex layout. Default: `0`
   */
  constructor(geometry: MeshGeometry, options: Mesh3DOptions = {}) {
    super({
      ...options,
      fill: options.fill ?? "#cbd5e1",
    });
    this.geometry = geometry;
    this.size = createNumberSignal<this>(options.size ?? 180, this);
    this.shininess = createNumberSignal<this>(options.shininess ?? 48, this);
  }

  /** Replaces this mesh's vertex/index geometry in-place (zero shader recompilation for live deformers). */
  setGeometry(geometry: MeshGeometry): this {
    this.geometry = geometry;
    this.geomDirty = true;
    return this;
  }

  /** Subdivides this mesh's triangles in-place for smoother bends, twists, and waves. */
  subdivide(levels = 1): this {
    return this.setGeometry(subdivideMesh(this.geometry, levels));
  }

  /** Morphs this mesh smoothly toward `target` geometry (`t ∈ [0, 1]`). */
  morphTo(target: MeshGeometry | Mesh3D, t: number): this {
    const tgt = target instanceof Mesh3D ? target.geometry : target;
    return this.setGeometry(morphGeometry(this.geometry, tgt, t));
  }

  /** Inflates or shrinks vertices along smooth normals. */
  offset(distance = 12): this {
    return this.setGeometry(offsetGeometry(this.geometry, distance));
  }

  /** Detaches & explodes triangles outward along face normals with deterministic scatter. */
  fragment(amount = 40, seed = 1337): this {
    return this.setGeometry(fragmentMesh(this.geometry, amount, seed));
  }

  /** Bends this mesh smoothly along `axis`. */
  bend(angleDeg: number, axis: DeformAxis = "x"): this {
    return this.setGeometry(bendMesh(this.geometry, angleDeg, axis));
  }

  /** Twists this mesh smoothly around `axis`. */
  twist(angleDeg: number, axis: DeformAxis = "y"): this {
    return this.setGeometry(twistMesh(this.geometry, angleDeg, axis));
  }

  /** Shears this mesh along X/Z. */
  shear(amountX: number, amountZ = 0): this {
    return this.setGeometry(shearMesh(this.geometry, amountX, amountZ));
  }

  /** Tapers this mesh linearly along `axis`. */
  taper(factor: number, axis: DeformAxis = "y"): this {
    return this.setGeometry(taperMesh(this.geometry, factor, axis));
  }

  /** Applies sinusoidal wave displacement. */
  wave(amplitude: number, frequency = 3, phase = 0): this {
    return this.setGeometry(waveMesh(this.geometry, amplitude, frequency, phase));
  }

  /** Bulges or pinches vertices radially from origin. */
  bulge(strength: number, radius = 0): this {
    return this.setGeometry(bulgeMesh(this.geometry, strength, radius));
  }

  /** Splits this mesh into two new `Mesh3D` halves along `axis` at `value`. */
  split(axis: DeformAxis = "x", value = 0): [Mesh3D, Mesh3D] {
    const [a, b] = splitGeometry(this.geometry, axis, value);
    return [new Mesh3D(a, { size: 0, fill: this.fill() }), new Mesh3D(b, { size: 0, fill: this.fill() })];
  }

  /** Creates a `Mesh3D` synchronously from Wavefront `.OBJ` text. */
  static fromOBJ(source: string, options: Mesh3DOptions = {}): Mesh3D {
    return new Mesh3D(parseOBJ(source, options), options);
  }

  /** Fetches and parses a Wavefront `.OBJ` file from `url`. */
  static async loadOBJ(url: string, options: Mesh3DOptions = {}): Promise<Mesh3D> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to load OBJ (${res.status}): ${url}`);
    const text = await res.text();
    return Mesh3D.fromOBJ(text, options);
  }

  /** Creates a `Mesh3D` synchronously from ASCII or Binary `.STL` data. */
  static fromSTL(source: ArrayBuffer | string, options: Mesh3DOptions = {}): Mesh3D {
    return new Mesh3D(parseSTL(source, options), options);
  }

  /** Fetches and parses an `.STL` file (ASCII or Binary) from `url`. */
  static async loadSTL(url: string, options: Mesh3DOptions = {}): Promise<Mesh3D> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to load STL (${res.status}): ${url}`);
    const buf = await res.arrayBuffer();
    return Mesh3D.fromSTL(buf, options);
  }

  override isOpaque(worldOpacity = this.opacity()): boolean {
    if (worldOpacity < 1) return false;
    return !Color.hasAlpha(this.fill());
  }

  private ensureGPU(ctx: GLContext): MeshGPU {
    if (this.gpu && this.gpuOwner === ctx) {
      if (this.geomDirty) {
        this.gpu.vbo.setData(this.geometry.vertices, "dynamic");
        this.gpu.ibo.setData(this.geometry.indices, "dynamic");
        this.gpu.wireIbo.setData(this.geometry.wireIndices, "dynamic");
        this.geomDirty = false;
      }
      return this.gpu;
    }
    const stride = 8 * 4;
    const vbo = ctx.buffer("vertex", this.geometry.vertices, "dynamic");
    const ibo = ctx.buffer("index", this.geometry.indices, "dynamic");
    const wireIbo = ctx.buffer("index", this.geometry.wireIndices, "dynamic");

    const vao = ctx
      .vertexArray()
      .setAttribute(0, { buffer: vbo, size: 3, stride, offset: 0 })
      .setAttribute(1, { buffer: vbo, size: 3, stride, offset: 3 * 4 })
      .setAttribute(2, { buffer: vbo, size: 2, stride, offset: 6 * 4 })
      .setIndexBuffer(ibo);
    vao.unbind();

    const wireVao = ctx
      .vertexArray()
      .setAttribute(0, { buffer: vbo, size: 3, stride, offset: 0 })
      .setAttribute(1, { buffer: vbo, size: 3, stride, offset: 3 * 4 })
      .setAttribute(2, { buffer: vbo, size: 2, stride, offset: 6 * 4 })
      .setIndexBuffer(wireIbo);
    wireVao.unbind();

    this.gpu = { program: ctx.program(MESH_VERT, MESH_FRAG), vbo, ibo, wireIbo, vao, wireVao };
    this.gpuOwner = ctx;
    this.geomDirty = false;
    return this.gpu;
  }

  draw(
    ctx: GLContext,
    model: Matrix4,
    viewProj: Matrix4,
    worldOpacity = this.opacity(),
  ): void {
    const gpu = this.ensureGPU(ctx);
    const mode = resolveViewMode(ctx, this.viewMode);
    this.mvp.set(viewProj).multiply(model);
    this.normalMatrix.setInverseOf(model).transpose();

    gpu.program.use();
    gpu.program.setUniforms({
      uMVP: this.mvp,
      uModel: model,
      uNormalMatrix: this.normalMatrix,
      uOpacity: worldOpacity,
      uShininess: this.shininess(),
      ...Color.toFillUniforms(this.fill()),
      ...getLightUniforms(ctx, this.viewMode),
      ...(this.material ? this.material.bind(ctx, gpu.program) : Material.emptyUniforms()),
    });

    const gl = ctx.gl;
    if (mode === "wireframe") {
      gpu.wireVao.bind();
      gl.drawElements(gl.LINES, this.geometry.wireIndices.length, gl.UNSIGNED_INT, 0);
    } else if (mode === "vertex") {
      gpu.vao.bind();
      gl.drawArrays(gl.POINTS, 0, this.geometry.vertexCount);
    } else if (mode === "solid-wire") {
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1, 1);
      gpu.vao.bind();
      gl.drawElements(gl.TRIANGLES, this.geometry.indices.length, gl.UNSIGNED_INT, 0);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gpu.program.setUniform("uViewMode", 1);
      gpu.wireVao.bind();
      gl.drawElements(gl.LINES, this.geometry.wireIndices.length, gl.UNSIGNED_INT, 0);
    } else {
      gpu.vao.bind();
      gl.drawElements(gl.TRIANGLES, this.geometry.indices.length, gl.UNSIGNED_INT, 0);
    }
  }
}
