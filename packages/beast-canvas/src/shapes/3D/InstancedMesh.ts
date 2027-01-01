import { createNumberSignal, NumberSignal } from "../../animation/signal";
import { Color, SolidColorInput } from "../../core/Color";
import { GLContext } from "../../core/GLContext";
import { Material, MATERIAL_GLSL } from "../../core/Material";
import { Matrix4 } from "../../core/math/Matrix";
import { Program } from "../../core/Program";
import { VertexArray } from "../../core/VertexArray";
import { GLBuffer } from "../../buffer/GLBuffer";
import {
  getLightUniforms,
  LIGHTING_GLSL,
  resolveViewMode,
} from "../../renderer/Lighting";
import { Shape, ShapeOptions } from "../Shape";
import { MeshGeometry } from "./Mesh3D";

export interface InstancedMeshOptions extends ShapeOptions {
  /** Number of instances to allocate (max capacity). */
  count: number;
  /** Geometry source (`"cube"`, `"sphere"`, or any custom `MeshGeometry`). */
  geometry?: "cube" | "sphere" | MeshGeometry;
  /** Specular shininess exponent (defaults to `48`). */
  shininess?: number;
}

const INST_VERT = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUV;
layout(location = 3) in vec4 aInstCol0;
layout(location = 4) in vec4 aInstCol1;
layout(location = 5) in vec4 aInstCol2;
layout(location = 6) in vec4 aInstCol3;
layout(location = 7) in vec4 aInstColor;

uniform mat4 uViewProj;
uniform mat4 uParentModel;

out vec3 vNormal;
out vec3 vWorldPos;
out vec2 vUV;
out vec4 vColor;

void main() {
  mat4 instMat = mat4(aInstCol0, aInstCol1, aInstCol2, aInstCol3);
  mat4 model = uParentModel * instMat;
  vec4 world = model * vec4(aPosition, 1.0);
  vWorldPos = world.xyz;
  vNormal = normalize(mat3(model) * aNormal);
  vUV = aUV;
  vColor = aInstColor;
  gl_Position = uViewProj * world;
  gl_PointSize = 4.0;
}
`;

const INST_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec3 vNormal;
in vec3 vWorldPos;
in vec2 vUV;
in vec4 vColor;

uniform float uOpacity;
uniform float uShininess;

${LIGHTING_GLSL}
${MATERIAL_GLSL}

out vec4 fragColor;

void main() {
  if (uViewMode == 1 || uViewMode == 2) {
    fragColor = vec4(uViewMode == 2 ? vec3(0.35, 0.92, 1.0) : mix(vColor.rgb, vec3(1.0), 0.3), uOpacity * vColor.a);
    return;
  }
  vec4 shaded = shadeWithMaterial(vColor, vWorldPos, vNormal, vUV, uShininess);
  float finalAlpha = shaded.a * uOpacity;
  if (finalAlpha <= 0.001) discard;
  fragColor = vec4(shaded.rgb, finalAlpha);
}
`;

function buildUnitCube(): MeshGeometry {
  const s = 0.5;
  const v: number[] = [
    // Front
    -s, -s, s, 0, 0, 1, 0, 0,  s, -s, s, 0, 0, 1, 1, 0,  s, s, s, 0, 0, 1, 1, 1, -s, s, s, 0, 0, 1, 0, 1,
    // Back
     s, -s, -s, 0, 0, -1, 0, 0, -s, -s, -s, 0, 0, -1, 1, 0, -s, s, -s, 0, 0, -1, 1, 1,  s, s, -s, 0, 0, -1, 0, 1,
    // Top
    -s, s, s, 0, 1, 0, 0, 0,  s, s, s, 0, 1, 0, 1, 0,  s, s, -s, 0, 1, 0, 1, 1, -s, s, -s, 0, 1, 0, 0, 1,
    // Bottom
    -s, -s, -s, 0, -1, 0, 0, 0,  s, -s, -s, 0, -1, 0, 1, 0,  s, -s, s, 0, -1, 0, 1, 1, -s, -s, s, 0, -1, 0, 0, 1,
    // Right
     s, -s, s, 1, 0, 0, 0, 0,  s, -s, -s, 1, 0, 0, 1, 0,  s, s, -s, 1, 0, 0, 1, 1,  s, s, s, 1, 0, 0, 0, 1,
    // Left
    -s, -s, -s, -1, 0, 0, 0, 0, -s, -s, s, -1, 0, 0, 1, 0, -s, s, s, -1, 0, 0, 1, 1, -s, s, -s, -1, 0, 0, 0, 1,
  ];
  const tris = new Uint32Array([
    0, 1, 2, 0, 2, 3,   4, 5, 6, 4, 6, 7,   8, 9, 10, 8, 10, 11,
    12, 13, 14, 12, 14, 15,  16, 17, 18, 16, 18, 19,  20, 21, 22, 20, 22, 23,
  ]);
  const wire: number[] = [];
  for (let f = 0; f < 6; f++) {
    const b = f * 4;
    wire.push(b, b + 1, b + 1, b + 2, b + 2, b + 3, b + 3, b);
  }
  return {
    vertices: new Float32Array(v),
    indices: tris,
    wireIndices: new Uint32Array(wire),
    rawDiameter: 1,
    triangleCount: 12,
    vertexCount: 24,
  };
}

function buildUnitSphere(seg = 16, rng = 12): MeshGeometry {
  const verts: number[] = [];
  const tris: number[] = [];
  for (let r = 0; r <= rng; r++) {
    const v = r / rng;
    const phi = v * Math.PI;
    for (let s = 0; s <= seg; s++) {
      const u = s / seg;
      const th = u * Math.PI * 2;
      const x = Math.cos(th) * Math.sin(phi);
      const y = Math.cos(phi);
      const z = Math.sin(th) * Math.sin(phi);
      verts.push(x * 0.5, y * 0.5, z * 0.5, x, y, z, u, v);
    }
  }
  const row = seg + 1;
  for (let r = 0; r < rng; r++) {
    for (let s = 0; s < seg; s++) {
      const a = r * row + s;
      const b = a + row;
      tris.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const wire: number[] = [];
  for (let r = 0; r < rng; r++) {
    for (let s = 0; s < seg; s++) {
      const a = r * row + s;
      wire.push(a, a + 1, a, a + row);
    }
  }
  return {
    vertices: new Float32Array(verts),
    indices: new Uint32Array(tris),
    wireIndices: new Uint32Array(wire),
    rawDiameter: 1,
    triangleCount: tris.length / 3,
    vertexCount: verts.length / 8,
  };
}

interface InstGPU {
  program: Program;
  vao: VertexArray;
  wireVao: VertexArray;
  matBuf: GLBuffer;
  colBuf: GLBuffer;
}

/**
 * Renders thousands of 3D mesh instances in a **single WebGL2 instanced draw call**
 * with real Blinn-Phong lighting, PCF shadows, IBL reflections, and all view modes.
 *
 * @example
 * ```ts
 * const swarm = new InstancedMesh({ count: 400, geometry: "cube" });
 * for (let i = 0; i < 400; i++) {
 *   swarm.setTransformAt(i, { x: Math.cos(i) * 260, y: (i % 10) * 18 - 90, z: Math.sin(i) * 260, sx: 14, sy: 14, sz: 14 });
 *   swarm.setColorAt(i, Color.lerp("#38bdf8", "#f472b6", i / 400));
 * }
 * swarm.commit();
 * scene.add(swarm);
 * ```
 */
export class InstancedMesh extends Shape {
  readonly count: number;
  readonly geometry: MeshGeometry;
  readonly shininess: NumberSignal<this>;

  private matrices: Float32Array<ArrayBuffer>;
  private colors: Float32Array<ArrayBuffer>;
  private dirty = true;
  private tempMat = new Matrix4();
  private gpu: InstGPU | null = null;
  private gpuOwner: GLContext | null = null;

  /**
   * Creates a new `InstancedMesh`.
   *
   * **Options**
   * - `count`: Number of instances to allocate (max capacity).
   * - `geometry?`: Geometry source (`"cube"`, `"sphere"`, or any custom `MeshGeometry`).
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
  constructor(options: InstancedMeshOptions) {
    super(options);
    this.count = Math.max(1, Math.round(options.count));
    this.shininess = createNumberSignal<this>(options.shininess ?? 48, this);

    if (!options.geometry || options.geometry === "cube") {
      this.geometry = buildUnitCube();
    } else if (options.geometry === "sphere") {
      this.geometry = buildUnitSphere();
    } else {
      this.geometry = options.geometry;
    }

    this.matrices = new Float32Array(this.count * 16);
    this.colors = new Float32Array(this.count * 4);
    for (let i = 0; i < this.count; i++) {
      this.matrices[i * 16] = 1;
      this.matrices[i * 16 + 5] = 1;
      this.matrices[i * 16 + 10] = 1;
      this.matrices[i * 16 + 15] = 1;
      this.colors[i * 4] = 1;
      this.colors[i * 4 + 1] = 1;
      this.colors[i * 4 + 2] = 1;
      this.colors[i * 4 + 3] = 1;
    }
  }

  /** Sets the 4×4 local transform matrix for instance `index`. */
  setMatrixAt(index: number, mat: Matrix4): this {
    if (index < 0 || index >= this.count) return this;
    this.matrices.set(mat.elements, index * 16);
    this.dirty = true;
    return this;
  }

  /** Convenience helper setting position/rotation(deg)/scale for instance `index`. */
  setTransformAt(
    index: number,
    t: {
      x?: number;
      y?: number;
      z?: number;
      rx?: number;
      ry?: number;
      rz?: number;
      sx?: number;
      sy?: number;
      sz?: number;
    },
  ): this {
    if (index < 0 || index >= this.count) return this;
    this.tempMat.setIdentity();
    this.tempMat.translate(t.x ?? 0, t.y ?? 0, t.z ?? 0);
    if (t.rz) this.tempMat.rotate(t.rz, 0, 0, 1);
    if (t.ry) this.tempMat.rotate(t.ry, 0, 1, 0);
    if (t.rx) this.tempMat.rotate(t.rx, 1, 0, 0);
    this.tempMat.scale(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1);
    return this.setMatrixAt(index, this.tempMat);
  }

  /** Sets the RGBA color for instance `index`. */
  setColorAt(index: number, color: SolidColorInput): this {
    if (index < 0 || index >= this.count) return this;
    const rgba = Color.toRGBA(color);
    this.colors[index * 4] = rgba[0];
    this.colors[index * 4 + 1] = rgba[1];
    this.colors[index * 4 + 2] = rgba[2];
    this.colors[index * 4 + 3] = rgba[3];
    this.dirty = true;
    return this;
  }

  /** Marks instance buffers dirty so the next `draw()` uploads changes to the GPU. */
  commit(): this {
    this.dirty = true;
    return this;
  }

  override isOpaque(worldOpacity = this.opacity()): boolean {
    return worldOpacity >= 1;
  }

  private ensureGPU(ctx: GLContext): InstGPU {
    if (this.gpu && this.gpuOwner === ctx) return this.gpu;
    const stride = 8 * 4;
    const vbo = ctx.buffer("vertex", this.geometry.vertices, "static");
    const ibo = ctx.buffer("index", this.geometry.indices, "static");
    const wireIbo = ctx.buffer("index", this.geometry.wireIndices, "static");
    const matBuf = ctx.buffer("vertex", this.matrices, "dynamic");
    const colBuf = ctx.buffer("vertex", this.colors, "dynamic");

    const buildVao = (indexBuf: GLBuffer) => {
      const vao = ctx
        .vertexArray()
        .setAttribute(0, { buffer: vbo, size: 3, stride, offset: 0 })
        .setAttribute(1, { buffer: vbo, size: 3, stride, offset: 3 * 4 })
        .setAttribute(2, { buffer: vbo, size: 2, stride, offset: 6 * 4 })
        .setAttribute(3, { buffer: matBuf, size: 4, stride: 64, offset: 0, divisor: 1 })
        .setAttribute(4, { buffer: matBuf, size: 4, stride: 64, offset: 16, divisor: 1 })
        .setAttribute(5, { buffer: matBuf, size: 4, stride: 64, offset: 32, divisor: 1 })
        .setAttribute(6, { buffer: matBuf, size: 4, stride: 64, offset: 48, divisor: 1 })
        .setAttribute(7, { buffer: colBuf, size: 4, stride: 16, offset: 0, divisor: 1 })
        .setIndexBuffer(indexBuf);
      vao.unbind();
      return vao;
    };

    this.gpu = {
      program: ctx.program(INST_VERT, INST_FRAG),
      vao: buildVao(ibo),
      wireVao: buildVao(wireIbo),
      matBuf,
      colBuf,
    };
    this.gpuOwner = ctx;
    this.dirty = false;
    return this.gpu;
  }

  override draw(
    ctx: GLContext,
    model: Matrix4,
    viewProj: Matrix4,
    worldOpacity = this.opacity(),
  ): void {
    const gpu = this.ensureGPU(ctx);
    if (this.dirty) {
      gpu.matBuf.setSubData(this.matrices, 0);
      gpu.colBuf.setSubData(this.colors, 0);
      this.dirty = false;
    }

    const mode = resolveViewMode(ctx, this.viewMode);
    const gl = ctx.gl;
    gpu.program.use();
    gpu.program.setUniforms({
      uViewProj: viewProj,
      uParentModel: model,
      uOpacity: worldOpacity,
      uShininess: this.shininess(),
      ...getLightUniforms(ctx, this.viewMode),
      ...(this.material ? this.material.bind(ctx, gpu.program) : Material.emptyUniforms()),
    });

    if (mode === "wireframe") {
      gpu.wireVao.bind();
      gl.drawElementsInstanced(gl.LINES, this.geometry.wireIndices.length, gl.UNSIGNED_INT, 0, this.count);
    } else if (mode === "vertex") {
      gpu.vao.bind();
      gl.drawArraysInstanced(gl.POINTS, 0, this.geometry.vertexCount, this.count);
    } else if (mode === "solid-wire") {
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1, 1);
      gpu.vao.bind();
      gl.drawElementsInstanced(gl.TRIANGLES, this.geometry.indices.length, gl.UNSIGNED_INT, 0, this.count);
      gl.disable(gl.POLYGON_OFFSET_FILL);

      gpu.program.setUniform("uViewMode", 1);
      gpu.wireVao.bind();
      gl.drawElementsInstanced(gl.LINES, this.geometry.wireIndices.length, gl.UNSIGNED_INT, 0, this.count);
    } else {
      gpu.vao.bind();
      gl.drawElementsInstanced(gl.TRIANGLES, this.geometry.indices.length, gl.UNSIGNED_INT, 0, this.count);
    }
  }
}
