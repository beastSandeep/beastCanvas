import { Color, SolidColorInput } from "../core/Color";
import { Matrix4 } from "../core/math/Matrix";
import {
  GPUBufferLike,
  GPURenderPipelineLike,
  WebGPUBufferUsage,
  WebGPUContext,
} from "../core/WebGPUContext";
import { Scene } from "../scene/Scene";
import { Circle } from "../shapes/2D/Circle";
import { Rect } from "../shapes/2D/Rect";
import { Triangle } from "../shapes/2D/Triangle";
import { Cube } from "../shapes/3D/Cube";
import { Mesh3D } from "../shapes/3D/Mesh3D";
import { Shape } from "../shapes/Shape";
import { Camera } from "./Camera";

const SHAPE2D_WGSL = /* wgsl */ `
struct Uniforms {
  mvp: mat4x4<f32>,
  size: vec4<f32>,   // xy = size/radius, z = cornerRadius, w = kind (0=rect, 1=circle, 2=triangle)
  fill: vec4<f32>,
  stroke: vec4<f32>, // xyz = color, w = lineWidth
  extra: vec4<f32>,  // x = opacity
};

@group(0) @binding(0) var<uniform> u: Uniforms;

struct VSOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) localPos: vec2<f32>,
};

@vertex
fn vs_main(@location(0) aPos: vec2<f32>) -> VSOut {
  var out: VSOut;
  let local = aPos * u.size.xy;
  out.localPos = local;
  out.pos = u.mvp * vec4<f32>(local, 0.0, 1.0);
  return out;
}

fn sdRoundedBox(p: vec2<f32>, halfSize: vec2<f32>, r: f32) -> f32 {
  let q = abs(p) - (halfSize - vec2<f32>(r));
  return length(max(q, vec2<f32>(0.0))) + min(max(q.x, q.y), 0.0) - r;
}

@fragment
fn fs_main(in: VSOut) -> @location(0) vec4<f32> {
  var d: f32 = 0.0;
  let kind = u.size.w;
  if (kind < 0.5) {
    let hs = u.size.xy * 0.5;
    let r = clamp(u.size.z, 0.0, min(hs.x, hs.y));
    d = sdRoundedBox(in.localPos, hs, r);
  } else if (kind < 1.5) {
    d = length(in.localPos) - u.size.x * 0.5;
  } else {
    d = -1.0;
  }

  let aa = max(fwidth(d) * 0.75, 0.001);
  let fillMask = 1.0 - smoothstep(-aa, aa, d);
  let lw = u.stroke.w;
  var col = u.fill.rgb;
  var alpha = u.fill.a * fillMask;

  if (lw > 0.0 && kind < 1.5) {
    let strokeMask = 1.0 - smoothstep(-aa, aa, abs(d) - lw * 0.5);
    let sa = strokeMask;
    let outA = sa + alpha * (1.0 - sa);
    if (outA > 0.0001) {
      col = (u.stroke.rgb * sa + col * alpha * (1.0 - sa)) / outA;
    }
    alpha = outA;
  }

  alpha = alpha * u.extra.x;
  if (alpha <= 0.001) {
    discard;
  }
  return vec4<f32>(col * alpha, alpha);
}
`;

const MESH3D_WGSL = /* wgsl */ `
struct Uniforms {
  mvp: mat4x4<f32>,
  model: mat4x4<f32>,
  fill: vec4<f32>,
  extra: vec4<f32>, // x = opacity
};

@group(0) @binding(0) var<uniform> u: Uniforms;

struct VSOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) normal: vec3<f32>,
};

@vertex
fn vs_main(@location(0) aPos: vec3<f32>, @location(1) aNorm: vec3<f32>) -> VSOut {
  var out: VSOut;
  let m3 = mat3x3<f32>(u.model[0].xyz, u.model[1].xyz, u.model[2].xyz);
  out.normal = normalize(m3 * aNorm);
  out.pos = u.mvp * vec4<f32>(aPos, 1.0);
  return out;
}

@fragment
fn fs_main(in: VSOut) -> @location(0) vec4<f32> {
  let n = normalize(in.normal);
  let lightDir = normalize(vec3<f32>(0.55, 0.72, 0.65));
  let viewDir = vec3<f32>(0.0, 0.0, 1.0);
  let diff = max(dot(n, lightDir), 0.0);
  let halfVec = normalize(lightDir + viewDir);
  let spec = pow(max(dot(n, halfVec), 0.0), 42.0) * 0.45;
  let col = u.fill.rgb * (0.28 + diff * 0.85) + vec3<f32>(spec);
  let a = u.fill.a * u.extra.x;
  return vec4<f32>(col * a, a);
}
`;

const CUBE_VERTS = new Float32Array([
  // Front (+Z)
  -0.5, -0.5, 0.5, 0, 0, 1, 0.5, -0.5, 0.5, 0, 0, 1, 0.5, 0.5, 0.5, 0, 0, 1, -0.5, 0.5, 0.5, 0, 0, 1,
  // Back (-Z)
  0.5, -0.5, -0.5, 0, 0, -1, -0.5, -0.5, -0.5, 0, 0, -1, -0.5, 0.5, -0.5, 0, 0, -1, 0.5, 0.5, -0.5, 0, 0, -1,
  // Right (+X)
  0.5, -0.5, 0.5, 1, 0, 0, 0.5, -0.5, -0.5, 1, 0, 0, 0.5, 0.5, -0.5, 1, 0, 0, 0.5, 0.5, 0.5, 1, 0, 0,
  // Left (-X)
  -0.5, -0.5, -0.5, -1, 0, 0, -0.5, -0.5, 0.5, -1, 0, 0, -0.5, 0.5, 0.5, -1, 0, 0, -0.5, 0.5, -0.5, -1, 0, 0,
  // Top (+Y)
  -0.5, 0.5, 0.5, 0, 1, 0, 0.5, 0.5, 0.5, 0, 1, 0, 0.5, 0.5, -0.5, 0, 1, 0, -0.5, 0.5, -0.5, 0, 1, 0,
  // Bottom (-Y)
  -0.5, -0.5, -0.5, 0, -1, 0, 0.5, -0.5, -0.5, 0, -1, 0, 0.5, -0.5, 0.5, 0, -1, 0, -0.5, -0.5, 0.5, 0, -1, 0,
]);

const CUBE_INDICES = new Uint16Array([
  0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 8, 10, 11,
  12, 13, 14, 12, 14, 15, 16, 17, 18, 16, 18, 19, 20, 21, 22, 20, 22, 23,
]);

export interface WebGPURenderStats {
  backend: "webgpu";
  drawCalls: number;
  skippedShapes: number;
  lastFrameMs: number;
}

/**
 * Native **WebGPU / WGSL** scene renderer supporting `Rect`, `Circle`, `Triangle`,
 * `Cube`, and `Mesh3D` with hardware depth testing and Blinn-Phong lighting.
 *
 * Designed as an optional modern backend alongside the full WebGL2 `Renderer`.
 */
export class WebGPURenderer {
  readonly stats: WebGPURenderStats = {
    backend: "webgpu",
    drawCalls: 0,
    skippedShapes: 0,
    lastFrameMs: 0,
  };

  private shape2dPipeline: GPURenderPipelineLike;
  private mesh3dPipeline: GPURenderPipelineLike;
  private quadVBO: GPUBufferLike;
  private triVBO: GPUBufferLike;
  private cubeVBO: GPUBufferLike;
  private cubeIBO: GPUBufferLike;
  private meshCache = new WeakMap<Mesh3D, { vbo: GPUBufferLike; ibo: GPUBufferLike; count: number; geomRef: object }>();
  private uniformScratch = new Float32Array(44);
  private mvp = new Matrix4();

  constructor(private ctx: WebGPUContext) {
    const dev = ctx.device;
    const shape2dMod = dev.createShaderModule({ code: SHAPE2D_WGSL });
    const mesh3dMod = dev.createShaderModule({ code: MESH3D_WGSL });

    const alphaBlend = {
      color: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
      alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
    };

    this.shape2dPipeline = dev.createRenderPipeline({
      layout: "auto",
      vertex: {
        module: shape2dMod,
        entryPoint: "vs_main",
        buffers: [{ arrayStride: 8, attributes: [{ shaderLocation: 0, offset: 0, format: "float32x2" }] }],
      },
      fragment: {
        module: shape2dMod,
        entryPoint: "fs_main",
        targets: [{ format: ctx.format, blend: alphaBlend }],
      },
      primitive: { topology: "triangle-strip" },
      depthStencil: { format: "depth24plus", depthWriteEnabled: false, depthCompare: "less-equal" },
    });

    this.mesh3dPipeline = dev.createRenderPipeline({
      layout: "auto",
      vertex: {
        module: mesh3dMod,
        entryPoint: "vs_main",
        buffers: [
          {
            arrayStride: 24,
            attributes: [
              { shaderLocation: 0, offset: 0, format: "float32x3" },
              { shaderLocation: 1, offset: 12, format: "float32x3" },
            ],
          },
        ],
      },
      fragment: {
        module: mesh3dMod,
        entryPoint: "fs_main",
        targets: [{ format: ctx.format, blend: alphaBlend }],
      },
      primitive: { topology: "triangle-list", cullMode: "none" },
      depthStencil: { format: "depth24plus", depthWriteEnabled: true, depthCompare: "less-equal" },
    });

    this.quadVBO = ctx.createBuffer(
      new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]),
      WebGPUBufferUsage.VERTEX,
    );
    this.triVBO = ctx.createBuffer(
      new Float32Array([0, 0.5, -0.5, -0.5, 0.5, -0.5, 0, 0.5]),
      WebGPUBufferUsage.VERTEX,
    );
    this.cubeVBO = ctx.createBuffer(CUBE_VERTS, WebGPUBufferUsage.VERTEX);
    this.cubeIBO = ctx.createBuffer(CUBE_INDICES, WebGPUBufferUsage.INDEX);
  }

  private uploadMesh(mesh: Mesh3D): { vbo: GPUBufferLike; ibo: GPUBufferLike; count: number } {
    const existing = this.meshCache.get(mesh);
    if (existing && existing.geomRef === mesh.geometry) return existing;

    const g = mesh.geometry;
    const packed = new Float32Array(g.vertexCount * 6);
    for (let i = 0; i < g.vertexCount; i++) {
      const s = i * 8;
      const d = i * 6;
      packed[d] = g.vertices[s];
      packed[d + 1] = g.vertices[s + 1];
      packed[d + 2] = g.vertices[s + 2];
      packed[d + 3] = g.vertices[s + 3];
      packed[d + 4] = g.vertices[s + 4];
      packed[d + 5] = g.vertices[s + 5];
    }
    if (existing) {
      existing.vbo.destroy();
      existing.ibo.destroy();
    }
    const entry = {
      vbo: this.ctx.createBuffer(packed, WebGPUBufferUsage.VERTEX),
      ibo: this.ctx.createBuffer(g.indices, WebGPUBufferUsage.INDEX),
      count: g.indices.length,
      geomRef: g,
    };
    this.meshCache.set(mesh, entry);
    return entry;
  }

  /** Renders a `Scene` through the native WebGPU pipeline. */
  render(scene: Scene, camera = new Camera()): void {
    if (this.ctx.isLost) return;
    const t0 = performance.now();
    this.stats.drawCalls = 0;
    this.stats.skippedShapes = 0;

    const bg = typeof scene.background === "string"
      ? Color.toRGBA(scene.background)
      : scene.background;
    const viewProj = camera.getViewProjection(this.ctx.width, this.ctx.height);

    const items: Array<{ shape: Shape; world: Matrix4; opacity: number }> = [];
    const collect = (node: Shape, parent: Matrix4 | null, parentOpacity: number) => {
      node.syncReactiveProps();
      if (!node.visible) return;
      const opacity = parentOpacity * node.opacity();
      if (opacity <= 0.001) return;
      const local = node.getMatrix();
      const world = parent ? new Matrix4(parent).multiply(local) : new Matrix4(local);
      items.push({ shape: node, world, opacity });
      for (const child of node.children) collect(child, world, opacity);
    };
    for (const s of scene.shapes) collect(s, null, 1);

    const depthView = this.ctx.ensureDepthTexture();
    const encoder = this.ctx.device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: this.ctx.context.getCurrentTexture().createView(),
          clearValue: { r: bg[0], g: bg[1], b: bg[2], a: bg[3] },
          loadOp: "clear",
          storeOp: "store",
        },
      ],
      depthStencilAttachment: {
        view: depthView,
        depthClearValue: 1.0,
        depthLoadOp: "clear",
        depthStoreOp: "store",
      },
    });

    const tempUniforms: GPUBufferLike[] = [];
    const makeUniformBG = (pipeline: GPURenderPipelineLike, byteLen: number) => {
      const buf = this.ctx.createBuffer(
        this.uniformScratch.subarray(0, byteLen / 4),
        WebGPUBufferUsage.UNIFORM,
      );
      tempUniforms.push(buf);
      return this.ctx.device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [{ binding: 0, resource: { buffer: buf } }],
      });
    };

    for (const item of items) {
      const s = item.shape;
      this.mvp.set(viewProj).multiply(item.world);

      if (s instanceof Cube) {
        const fill = Color.toRGBA(s.fill() as SolidColorInput);
        const u = this.uniformScratch;
        const m = new Matrix4(this.mvp).scale(s.width, s.height, s.depth);
        u.set(m.elements, 0);
        const modelScaled = new Matrix4(item.world).scale(s.width, s.height, s.depth);
        u.set(modelScaled.elements, 16);
        u.set(fill, 32);
        u[36] = item.opacity;
        pass.setPipeline(this.mesh3dPipeline);
        pass.setBindGroup(0, makeUniformBG(this.mesh3dPipeline, 40 * 4));
        pass.setVertexBuffer(0, this.cubeVBO);
        pass.setIndexBuffer(this.cubeIBO, "uint16");
        pass.drawIndexed(CUBE_INDICES.length);
        this.stats.drawCalls++;
      } else if (s instanceof Mesh3D) {
        const fill = Color.toRGBA(s.fill() as SolidColorInput);
        const u = this.uniformScratch;
        u.set(this.mvp.elements, 0);
        u.set(item.world.elements, 16);
        u.set(fill, 32);
        u[36] = item.opacity;
        const gpuMesh = this.uploadMesh(s);
        pass.setPipeline(this.mesh3dPipeline);
        pass.setBindGroup(0, makeUniformBG(this.mesh3dPipeline, 40 * 4));
        pass.setVertexBuffer(0, gpuMesh.vbo);
        pass.setIndexBuffer(gpuMesh.ibo, "uint32");
        pass.drawIndexed(gpuMesh.count);
        this.stats.drawCalls++;
      } else if (s instanceof Rect) {
        const fill = Color.toRGBA(s.fill() as SolidColorInput);
        const stroke = Color.toRGBA(s.stroke());
        const u = this.uniformScratch;
        u.set(this.mvp.elements, 0);
        u[16] = s.width();
        u[17] = s.height();
        u[18] = s.radius();
        u[19] = 0;
        u.set(fill, 20);
        u[24] = stroke[0];
        u[25] = stroke[1];
        u[26] = stroke[2];
        u[27] = s.lineWidth;
        u[28] = item.opacity;
        pass.setPipeline(this.shape2dPipeline);
        pass.setBindGroup(0, makeUniformBG(this.shape2dPipeline, 32 * 4));
        pass.setVertexBuffer(0, this.quadVBO);
        pass.draw(4);
        this.stats.drawCalls++;
      } else if (s instanceof Circle) {
        const fill = Color.toRGBA(s.fill() as SolidColorInput);
        const stroke = Color.toRGBA(s.stroke());
        const d = s.radius() * 2;
        const u = this.uniformScratch;
        u.set(this.mvp.elements, 0);
        u[16] = d;
        u[17] = d;
        u[18] = s.radius();
        u[19] = 1;
        u.set(fill, 20);
        u[24] = stroke[0];
        u[25] = stroke[1];
        u[26] = stroke[2];
        u[27] = s.lineWidth;
        u[28] = item.opacity;
        pass.setPipeline(this.shape2dPipeline);
        pass.setBindGroup(0, makeUniformBG(this.shape2dPipeline, 32 * 4));
        pass.setVertexBuffer(0, this.quadVBO);
        pass.draw(4);
        this.stats.drawCalls++;
      } else if (s instanceof Triangle) {
        const fill = Color.toRGBA(s.fill() as SolidColorInput);
        const stroke = Color.toRGBA(s.stroke());
        const u = this.uniformScratch;
        u.set(this.mvp.elements, 0);
        u[16] = s.width();
        u[17] = s.height();
        u[18] = s.radius();
        u[19] = 2;
        u.set(fill, 20);
        u[24] = stroke[0];
        u[25] = stroke[1];
        u[26] = stroke[2];
        u[27] = s.lineWidth;
        u[28] = item.opacity;
        pass.setPipeline(this.shape2dPipeline);
        pass.setBindGroup(0, makeUniformBG(this.shape2dPipeline, 32 * 4));
        pass.setVertexBuffer(0, this.triVBO);
        pass.draw(4);
        this.stats.drawCalls++;
      } else {
        this.stats.skippedShapes++;
      }
    }

    pass.end();
    this.ctx.device.queue.submit([encoder.finish()]);
    for (const b of tempUniforms) b.destroy();
    this.stats.lastFrameMs = performance.now() - t0;
  }

  /** Destroys shared WebGPU geometry buffers. */
  dispose(): void {
    this.quadVBO.destroy();
    this.triVBO.destroy();
    this.cubeVBO.destroy();
    this.cubeIBO.destroy();
  }
}
