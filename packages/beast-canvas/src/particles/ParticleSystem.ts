import { Color } from "../core/Color";
import { GLContext } from "../core/GLContext";
import { Matrix4 } from "../core/math/Matrix";
import { Program } from "../core/Program";
import { VertexArray } from "../core/VertexArray";
import {
  GPUBindGroupLike,
  GPUBufferLike,
  GPUComputePipelineLike,
  GPURenderPipelineLike,
  isWebGPUSupported,
  WebGPUBufferUsage,
  WebGPUContext,
} from "../core/WebGPUContext";
import { createSeededRandom } from "../procedural/state";
import { Shape } from "../shapes/Shape";
import {
  FORCE_KIND_ID,
  ParticleBackendMode,
  ParticleEmitterShape,
  ParticleForceField,
  ParticleSystemOptions,
} from "./types";
import { MAX_GPU_FORCE_FIELDS, PARTICLE_COMPUTE_WGSL, PARTICLE_RENDER_WGSL } from "./wgsl";

const FLOATS_PER_PARTICLE = 16; // matches WGSL struct Particle (4 × vec4<f32>)

const GL_BILLBOARD_VERT = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aPosSize; // xyz = pos, w = size
layout(location = 2) in vec4 aColor;   // rgba

uniform mat4 uMVP;
uniform vec3 uCamRight;
uniform vec3 uCamUp;

out vec2 vUv;
out vec4 vColor;

void main() {
  vUv = aCorner;
  vColor = aColor;
  vec3 world = aPosSize.xyz + (uCamRight * aCorner.x + uCamUp * aCorner.y) * max(aPosSize.w, 1.0);
  gl_Position = uMVP * vec4(world, 1.0);
}
`;

const GL_BILLBOARD_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
in vec4 vColor;
uniform float uOpacity;

out vec4 fragColor;

void main() {
  float d = length(vUv);
  if (d > 1.0) discard;
  float glow = pow(1.0 - d, 2.2);
  float core = smoothstep(0.42, 0.0, d) * 0.7;
  float a = (glow + core) * vColor.a * uOpacity;
  vec3 rgb = mix(vColor.rgb, vec3(1.0), core * 0.52);
  fragColor = vec4(rgb * a, a);
}
`;

interface GLParticleGPU {
  program: Program;
  vao: VertexArray;
  posSizeBuf: WebGLBuffer;
  colorBuf: WebGLBuffer;
  capacity: number;
}

interface WebGPUParticleState {
  ctx: WebGPUContext;
  particleBuf: GPUBufferLike;
  simUniformBuf: GPUBufferLike;
  renderUniformBuf: GPUBufferLike;
  computePipeline: GPUComputePipelineLike;
  computeBindGroup: GPUBindGroupLike;
  renderPipeline: GPURenderPipelineLike;
  renderBindGroup: GPUBindGroupLike;
}

const glSharedProgramCache = new WeakMap<GLContext, Program>();

function getSharedGLProgram(ctx: GLContext): Program {
  let prog = glSharedProgramCache.get(ctx);
  if (!prog) {
    prog = ctx.program(GL_BILLBOARD_VERT, GL_BILLBOARD_FRAG);
    glSharedProgramCache.set(ctx, prog);
  }
  return prog;
}

/**
 * High-performance 3D particle system with:
 * - **WebGPU WGSL Compute Shader** path (`PARTICLE_COMPUTE_WGSL` + `PARTICLE_RENDER_WGSL`, zero CPU readback)
 * - **Automatic WebGL2 instanced additive billboard fallback** (1 draw call, identical force-field physics)
 *
 * Supports up to 16 dynamic `ParticleForceField`s (`attractor`, `repulsor`, `vortex`,
 * `turbulence`, `drag`, `gravity`, `wind`, `boxBounds`).
 */
export class ParticleSystem extends Shape {
  readonly count: number;
  readonly emitter: ParticleEmitterShape;
  readonly origin: [number, number, number];
  readonly emitterRadius: number;
  readonly initialSpeed: number;
  readonly lifeRange: [number, number];
  readonly sizeRange: [number, number];
  readonly maxSpeed: number;
  readonly seed: number;
  readonly forces: ParticleForceField[] = [];

  timeScale: number;
  autoStep: boolean;
  colorStart: [number, number, number, number];
  colorMid: [number, number, number, number];
  colorEnd: [number, number, number, number];

  private preferredBackend: ParticleBackendMode;
  private activeBackend: "webgpu" | "webgl2" = "webgl2";
  private data: Float32Array;
  private posSizePacked: Float32Array;
  private colorPacked: Float32Array;
  private simTime = 0;
  private simUniformData = new Float32Array(24 + MAX_GPU_FORCE_FIELDS * 12);
  private renderUniformData = new Float32Array(28);
  private mvp = new Matrix4();
  private tempForcePos: [number, number, number] = [0, 0, 0];
  private fPosX = new Float32Array(MAX_GPU_FORCE_FIELDS);
  private fPosY = new Float32Array(MAX_GPU_FORCE_FIELDS);
  private fPosZ = new Float32Array(MAX_GPU_FORCE_FIELDS);
  private renderDirty = true;

  private glState = new WeakMap<GLContext, GLParticleGPU>();
  private gpuState: WebGPUParticleState | null = null;
  private gpuBufferDirty = true;

  /**
   * Creates a new `ParticleSystem`.
   *
   * **Inherited from `types`**
   * - `count?`: Number of particles to simulate (WebGPU compute handles 10k–250k+ easily). Default: `4096`
   * - `emitter?`: Emitter shape used on initialization and respawn. Default: `"sphere"`
   * - `origin?`: Emitter center `[x, y, z]`. Default: `[0, 0, 0]`
   * - `emitterRadius?`: Emitter radius (or half-extents for `"box"`). Default: `260`
   * - `initialSpeed?`: Initial random speed spread. Default: `45`
   * - `lifeRange?`: Minimum/maximum particle lifetime in seconds. Default: `[2.2, 5.8]`
   * - `sizeRange?`: Minimum/maximum billboard size in world units. Default: `[2.5, 6.5]`
   * - `colorStart?`: Start color (slow / newborn particles). Default: `"#38bdf8"`
   * - `colorMid?`: Mid-life / medium-speed color. Default: `"#818cf8"`
   * - `colorEnd?`: Fast / peak-energy color. Default: `"#f472b6"`
   * - `timeScale?`: Global simulation time scale. Default: `1.0`
   * - `maxSpeed?`: Maximum particle speed clamp (prevents tunneling / explosions). Default: `650`
   * - `seed?`: Deterministic PRNG seed. Default: `1337`
   * - `backend?`: Preferred execution backend: `"auto"` (WebGPU compute when available, else WebGL2 instanced fallback). Default: `"auto"`
   * - `forces?`: Initial force fields applied to this particle system.
   * - `autoStep?`: Automatically advance simulation inside `draw()` using real frame time. Default: `false`
   * - `name?`: Optional debug name.
   * - `renderOrder?`: Optional draw order. Default: `5`
   */
  constructor(options: ParticleSystemOptions = {}) {
    super({
      name: options.name ?? "ParticleSystem",
      renderOrder: options.renderOrder ?? 5,
    });
    this.count = Math.max(1, Math.floor(options.count ?? 4096));
    this.emitter = options.emitter ?? "sphere";
    this.origin = options.origin ? [...options.origin] : [0, 0, 0];
    this.emitterRadius = options.emitterRadius ?? 260;
    this.initialSpeed = options.initialSpeed ?? 45;
    this.lifeRange = options.lifeRange ? [...options.lifeRange] : [2.2, 5.8];
    this.sizeRange = options.sizeRange ? [...options.sizeRange] : [2.5, 6.5];
    this.maxSpeed = options.maxSpeed ?? 650;
    this.seed = options.seed ?? 1337;
    this.timeScale = options.timeScale ?? 1.0;
    this.autoStep = options.autoStep ?? false;
    this.preferredBackend = options.backend ?? "auto";

    this.colorStart = Color.toRGBA(options.colorStart ?? "#38bdf8");
    this.colorMid = Color.toRGBA(options.colorMid ?? "#818cf8");
    this.colorEnd = Color.toRGBA(options.colorEnd ?? "#f472b6");

    if (options.forces) {
      for (const f of options.forces) this.forces.push(f);
    }

    this.data = new Float32Array(this.count * FLOATS_PER_PARTICLE);
    this.posSizePacked = new Float32Array(this.count * 4);
    this.colorPacked = new Float32Array(this.count * 4);
    this.reset();
  }

  /** Reports whether this instance is currently executing on WebGPU compute or WebGL2 instanced fallback. */
  getActiveBackend(): "webgpu" | "webgl2" {
    if (this.gpuState) return "webgpu";
    if (this.preferredBackend === "webgpu" && isWebGPUSupported()) return "webgpu";
    return this.activeBackend;
  }

  /** Returns `true` once `initWebGPU()` has succeeded and compute shaders are active. */
  hasWebGPU(): boolean {
    return this.gpuState !== null;
  }

  /** Current elapsed simulation time in seconds. */
  get time(): number {
    return this.simTime;
  }

  /** Appends a force field to this particle system. */
  addForce(field: ParticleForceField): this {
    if (!this.forces.includes(field)) {
      this.forces.push(field);
    }
    return this;
  }

  /** Removes a force field from this particle system. */
  removeForce(field: ParticleForceField): this {
    const idx = this.forces.indexOf(field);
    if (idx !== -1) this.forces.splice(idx, 1);
    return this;
  }

  /** Removes all force fields. */
  clearForces(): this {
    this.forces.length = 0;
    return this;
  }

  /** Deterministically re-initializes all particles from `seed`. */
  reset(): this {
    const rng = createSeededRandom(this.seed);
    const [minLife, maxLife] = this.lifeRange;
    const [minSize, maxSize] = this.sizeRange;
    this.simTime = 0;

    for (let i = 0; i < this.count; i++) {
      const base = i * FLOATS_PER_PARTICLE;
      const { x, y, z, dx, dy, dz } = this.sampleEmitter(rng);
      const speed = this.initialSpeed * (0.4 + rng() * 0.8);
      const life = minLife + rng() * Math.max(0.1, maxLife - minLife);
      const age = rng() * life;
      const size = minSize + rng() * Math.max(0.1, maxSize - minSize);
      const pSeed = rng() * 10000;

      this.data[base + 0] = this.origin[0] + x;
      this.data[base + 1] = this.origin[1] + y;
      this.data[base + 2] = this.origin[2] + z;
      this.data[base + 3] = age / life;

      this.data[base + 4] = dx * speed;
      this.data[base + 5] = dy * speed;
      this.data[base + 6] = dz * speed;
      this.data[base + 7] = speed;

      const fade = Math.sin((age / life) * Math.PI);
      this.data[base + 8] = this.colorStart[0];
      this.data[base + 9] = this.colorStart[1];
      this.data[base + 10] = this.colorStart[2];
      this.data[base + 11] = Math.min(1, fade * 1.15);

      this.data[base + 12] = age;
      this.data[base + 13] = life;
      this.data[base + 14] = size;
      this.data[base + 15] = pSeed;
    }

    this.renderDirty = true;
    this.gpuBufferDirty = true;
    return this;
  }

  private sampleEmitter(rng: () => number): {
    x: number;
    y: number;
    z: number;
    dx: number;
    dy: number;
    dz: number;
  } {
    const r = this.emitterRadius;
    if (this.emitter === "box") {
      const x = (rng() * 2 - 1) * r;
      const y = (rng() * 2 - 1) * r * 0.6;
      const z = (rng() * 2 - 1) * r * 0.6;
      const len = Math.hypot(x, y, z) || 1;
      return { x, y, z, dx: x / len, dy: y / len, dz: z / len };
    }
    if (this.emitter === "ring") {
      const a = rng() * Math.PI * 2;
      const rr = r * (0.85 + rng() * 0.3);
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      const dy = (rng() * 2 - 1) * 0.2;
      const len = Math.hypot(dx, dy, dz) || 1;
      return { x: dx * rr, y: (rng() * 2 - 1) * 18, z: dz * rr, dx: dx / len, dy: dy / len, dz: dz / len };
    }
    if (this.emitter === "point") {
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(2 * rng() - 1);
      const dx = Math.sin(phi) * Math.cos(theta);
      const dy = Math.sin(phi) * Math.sin(theta);
      const dz = Math.cos(phi);
      return { x: 0, y: 0, z: 0, dx, dy, dz };
    }
    // sphere (default)
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(2 * rng() - 1);
    const rad = r * Math.cbrt(rng());
    const dx = Math.sin(phi) * Math.cos(theta);
    const dy = Math.sin(phi) * Math.sin(theta);
    const dz = Math.cos(phi);
    return { x: dx * rad, y: dy * rad, z: dz * rad, dx, dy, dz };
  }

  /** Advances particle physics by `dt` seconds (dispatches WebGPU compute shader when initialized, else CPU fallback). */
  step(dt: number, elapsedTime?: number): this {
    const scaledDt = Math.max(0, Math.min(0.05, dt)) * this.timeScale;
    this.simTime = elapsedTime !== undefined ? elapsedTime : this.simTime + scaledDt;

    if (this.gpuState) {
      this.packSimUniforms(scaledDt, this.simTime);
      this.dispatchWebGPUCompute(this.gpuState);
      return this;
    }

    if (scaledDt <= 1e-6) return this;
    this.stepCPU(scaledDt, this.simTime);
    this.renderDirty = true;
    return this;
  }

  private packSimUniforms(dt: number, time: number): void {
    const u = this.simUniformData;
    const forceCount = Math.min(MAX_GPU_FORCE_FIELDS, this.forces.length);

    u[0] = dt;
    u[1] = time;
    u[2] = this.count;
    u[3] = forceCount;

    u[4] = this.origin[0];
    u[5] = this.origin[1];
    u[6] = this.origin[2];
    u[7] = this.emitterRadius;

    u[8] = this.initialSpeed;
    u[9] = this.maxSpeed;
    u[10] = this.lifeRange[0];
    u[11] = this.lifeRange[1];

    u.set(this.colorStart, 12);
    u.set(this.colorMid, 16);
    u.set(this.colorEnd, 20);

    let offset = 24;
    for (let i = 0; i < MAX_GPU_FORCE_FIELDS; i++) {
      if (i < forceCount) {
        const f = this.forces[i];
        const p = f.getWorldPosition(this.tempForcePos);
        u[offset + 0] = p[0];
        u[offset + 1] = p[1];
        u[offset + 2] = p[2];
        u[offset + 3] = f.radius;

        if (f.kind === "boxBounds") {
          u[offset + 4] = f.boxSize[0];
          u[offset + 5] = f.boxSize[1];
          u[offset + 6] = 0;
          u[offset + 7] = f.strength;
          u[offset + 8] = FORCE_KIND_ID[f.kind];
          u[offset + 9] = f.falloff;
          u[offset + 10] = f.enabled ? 1 : 0;
          u[offset + 11] = f.boxSize[2];
        } else {
          u[offset + 4] = f.direction[0];
          u[offset + 5] = f.direction[1];
          u[offset + 6] = f.direction[2];
          u[offset + 7] = f.strength;
          u[offset + 8] = FORCE_KIND_ID[f.kind];
          u[offset + 9] = f.falloff;
          u[offset + 10] = f.enabled ? 1 : 0;
          u[offset + 11] = 0;
        }
      } else {
        u.fill(0, offset, offset + 12);
      }
      offset += 12;
    }
  }

  /** Initializes real WebGPU compute & render pipelines when running on a WebGPU-capable device. */
  initWebGPU(gpuCtx: WebGPUContext): boolean {
    const dev = gpuCtx.device;
    if (!dev.createComputePipeline) return false;

    const particleBuf = dev.createBuffer({
      size: this.data.byteLength,
      usage: WebGPUBufferUsage.STORAGE | WebGPUBufferUsage.COPY_DST | WebGPUBufferUsage.COPY_SRC,
    });
    dev.queue.writeBuffer(particleBuf, 0, this.data as BufferSource);

    const simUniformBuf = dev.createBuffer({
      size: this.simUniformData.byteLength,
      usage: WebGPUBufferUsage.UNIFORM | WebGPUBufferUsage.COPY_DST,
    });
    const renderUniformBuf = dev.createBuffer({
      size: this.renderUniformData.byteLength,
      usage: WebGPUBufferUsage.UNIFORM | WebGPUBufferUsage.COPY_DST,
    });

    const computeModule = dev.createShaderModule({ code: PARTICLE_COMPUTE_WGSL });
    const computePipeline = dev.createComputePipeline({
      layout: "auto",
      compute: { module: computeModule, entryPoint: "cs_main" },
    });
    const computeBindGroup = dev.createBindGroup({
      layout: computePipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: particleBuf } },
        { binding: 1, resource: { buffer: simUniformBuf } },
      ],
    });

    const renderModule = dev.createShaderModule({ code: PARTICLE_RENDER_WGSL });
    const renderPipeline = dev.createRenderPipeline({
      layout: "auto",
      vertex: { module: renderModule, entryPoint: "vs_main" },
      fragment: {
        module: renderModule,
        entryPoint: "fs_main",
        targets: [
          {
            format: gpuCtx.format,
            blend: {
              color: { srcFactor: "src-alpha", dstFactor: "one", operation: "add" },
              alpha: { srcFactor: "one", dstFactor: "one", operation: "add" },
            },
          },
        ],
      },
      primitive: { topology: "triangle-list" },
      depthStencil: { format: "depth24plus", depthWriteEnabled: false, depthCompare: "less" },
    });
    const renderBindGroup = dev.createBindGroup({
      layout: renderPipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: particleBuf } },
        { binding: 1, resource: { buffer: renderUniformBuf } },
      ],
    });

    this.gpuState = {
      ctx: gpuCtx,
      particleBuf,
      simUniformBuf,
      renderUniformBuf,
      computePipeline,
      computeBindGroup,
      renderPipeline,
      renderBindGroup,
    };
    this.activeBackend = "webgpu";
    this.gpuBufferDirty = false;
    return true;
  }

  private dispatchWebGPUCompute(state: WebGPUParticleState): void {
    const dev = state.ctx.device;
    if (this.gpuBufferDirty) {
      dev.queue.writeBuffer(state.particleBuf, 0, this.data as BufferSource);
      this.gpuBufferDirty = false;
    }
    dev.queue.writeBuffer(state.simUniformBuf, 0, this.simUniformData as BufferSource);
    const enc = dev.createCommandEncoder();
    const pass = enc.beginComputePass?.({ label: "beast-canvas-particles" });
    if (!pass) return;
    pass.setPipeline(state.computePipeline);
    pass.setBindGroup(0, state.computeBindGroup);
    pass.dispatchWorkgroups(Math.ceil(this.count / 64));
    pass.end();
    dev.queue.submit([enc.finish()]);
  }

  /**
   * Renders particles directly from the GPU storage buffer onto a WebGPU canvas
   * (zero CPU readback). Call after `initWebGPU()` and `step()`.
   */
  renderWebGPU(viewProj: Matrix4, worldOpacity = this.opacity(), clearAlpha = 0): boolean {
    const state = this.gpuState;
    if (!state) return false;

    const dev = state.ctx.device;
    const vp = viewProj.elements;
    const rLen = Math.hypot(vp[0], vp[4], vp[8]) || 1;
    const uLen = Math.hypot(vp[1], vp[5], vp[9]) || 1;

    this.renderUniformData.set(vp, 0);
    this.renderUniformData[16] = vp[0] / rLen;
    this.renderUniformData[17] = vp[4] / rLen;
    this.renderUniformData[18] = vp[8] / rLen;
    this.renderUniformData[19] = 0;
    this.renderUniformData[20] = vp[1] / uLen;
    this.renderUniformData[21] = vp[5] / uLen;
    this.renderUniformData[22] = vp[9] / uLen;
    this.renderUniformData[23] = 0;
    this.renderUniformData[24] = worldOpacity;
    this.renderUniformData[25] = 0;
    this.renderUniformData[26] = 0;
    this.renderUniformData[27] = 0;

    dev.queue.writeBuffer(state.renderUniformBuf, 0, this.renderUniformData as BufferSource);

    const enc = dev.createCommandEncoder();
    const view = state.ctx.context.getCurrentTexture().createView();
    const pass = enc.beginRenderPass({
      colorAttachments: [
        {
          view,
          clearValue: { r: 0, g: 0, b: 0, a: clearAlpha },
          loadOp: "clear",
          storeOp: "store",
        },
      ],
      depthStencilAttachment: {
        view: state.ctx.ensureDepthTexture(),
        depthClearValue: 1,
        depthLoadOp: "clear",
        depthStoreOp: "store",
      },
    });
    pass.setPipeline(state.renderPipeline);
    pass.setBindGroup(0, state.renderBindGroup);
    pass.draw(6, this.count);
    pass.end();
    dev.queue.submit([enc.finish()]);
    return true;
  }

  private stepCPU(dt: number, t: number): void {
    const d = this.data;
    const forceCount = Math.min(MAX_GPU_FORCE_FIELDS, this.forces.length);
    const maxSpd = Math.max(this.maxSpeed, 1);
    const [cs0, cs1, cs2] = this.colorStart;
    const [cm0, cm1, cm2] = this.colorMid;
    const [ce0, ce1, ce2] = this.colorEnd;

    // Reuse pre-allocated force position buffers (zero per-frame GC allocation)
    const fPosX = this.fPosX;
    const fPosY = this.fPosY;
    const fPosZ = this.fPosZ;
    for (let fIdx = 0; fIdx < forceCount; fIdx++) {
      const p = this.forces[fIdx].getWorldPosition(this.tempForcePos);
      fPosX[fIdx] = p[0];
      fPosY[fIdx] = p[1];
      fPosZ[fIdx] = p[2];
    }

    for (let i = 0; i < this.count; i++) {
      const base = i * FLOATS_PER_PARTICLE;
      let px = d[base + 0];
      let py = d[base + 1];
      let pz = d[base + 2];
      let vx = d[base + 4];
      let vy = d[base + 5];
      let vz = d[base + 6];
      let age = d[base + 12] + dt;
      const life = Math.max(d[base + 13], 0.2);

      if (age >= life) {
        const rng = createSeededRandom(Math.floor(d[base + 15] + Math.floor(t * 7) * 19 + i));
        const s = this.sampleEmitter(rng);
        const spd = this.initialSpeed * (0.4 + rng() * 0.8);
        px = this.origin[0] + s.x;
        py = this.origin[1] + s.y;
        pz = this.origin[2] + s.z;
        vx = s.dx * spd;
        vy = s.dy * spd;
        vz = s.dz * spd;
        age = 0;
      }

      let ax = 0;
      let ay = 0;
      let az = 0;
      let dragSum = 0;

      for (let fIdx = 0; fIdx < forceCount; fIdx++) {
        const f = this.forces[fIdx];
        if (!f.enabled) continue;
        const dx = fPosX[fIdx] - px;
        const dy = fPosY[fIdx] - py;
        const dz = fPosZ[fIdx] - pz;
        const dist = Math.hypot(dx, dy, dz);
        let weight = 1;

        if (f.radius > 0 && f.kind !== "boxBounds") {
          if (dist >= f.radius) continue;
          weight = Math.pow(Math.max(0, 1 - dist / f.radius), Math.max(0.25, f.falloff));
        }

        const invD = 1 / Math.max(dist, 0.001);
        const nx = dx * invD;
        const ny = dy * invD;
        const nz = dz * invD;
        const str = f.strength * weight;

        switch (f.kind) {
          case "attractor":
            ax += nx * str;
            ay += ny * str;
            az += nz * str;
            break;
          case "repulsor":
            ax -= nx * str;
            ay -= ny * str;
            az -= nz * str;
            break;
          case "vortex": {
            const al = Math.hypot(f.direction[0], f.direction[1], f.direction[2]) || 1;
            const axn = f.direction[0] / al;
            const ayn = f.direction[1] / al;
            const azn = f.direction[2] / al;
            // cross(axis, -toCenter)
            const tx = ayn * -nz - azn * -ny;
            const ty = azn * -nx - axn * -nz;
            const tz = axn * -ny - ayn * -nx;
            const tl = Math.hypot(tx, ty, tz) || 1;
            ax += (tx / tl) * str;
            ay += (ty / tl) * str;
            az += (tz / tl) * str;
            break;
          }
          case "turbulence": {
            const sx = (px - fPosX[fIdx]) * 0.0045;
            const sy = (py - fPosY[fIdx]) * 0.0045;
            const sz = (pz - fPosZ[fIdx]) * 0.0045;
            ax += (Math.sin(sy * 2.1 + t * 1.15) - Math.cos(sz * 1.9 - t * 0.9)) * str;
            ay += (Math.sin(sz * 2.3 + t * 0.95) - Math.cos(sx * 1.8 + t * 1.05)) * str;
            az += (Math.sin(sx * 2.0 - t * 1.08) - Math.cos(sy * 2.2 + t * 0.85)) * str;
            break;
          }
          case "drag":
          case "friction":
            dragSum += str;
            break;
          case "gravity":
          case "wind": {
            const dl = Math.hypot(f.direction[0], f.direction[1], f.direction[2]) || 1;
            ax += (f.direction[0] / dl) * str;
            ay += (f.direction[1] / dl) * str;
            az += (f.direction[2] / dl) * str;
            break;
          }
          case "boxBounds": {
            const hx = Math.max(f.boxSize[0], 10);
            const hy = Math.max(f.boxSize[1], 10);
            const hz = Math.max(f.boxSize[2], 10);
            const rx = px - fPosX[fIdx];
            const ry = py - fPosY[fIdx];
            const rz = pz - fPosZ[fIdx];
            if (Math.abs(rx) > hx) { px = fPosX[fIdx] + Math.sign(rx) * hx; vx *= -0.65; }
            if (Math.abs(ry) > hy) { py = fPosY[fIdx] + Math.sign(ry) * hy; vy *= -0.65; }
            if (Math.abs(rz) > hz) { pz = fPosZ[fIdx] + Math.sign(rz) * hz; vz *= -0.65; }
            break;
          }
        }
      }

      vx += ax * dt;
      vy += ay * dt;
      vz += az * dt;

      if (dragSum > 0) {
        const damp = Math.max(0, 1 - dragSum * dt);
        vx *= damp;
        vy *= damp;
        vz *= damp;
      }

      let speed = Math.hypot(vx, vy, vz);
      if (speed > maxSpd) {
        const k = maxSpd / speed;
        vx *= k;
        vy *= k;
        vz *= k;
        speed = maxSpd;
      }

      px += vx * dt;
      py += vy * dt;
      pz += vz * dt;

      const sNorm = Math.min(1, speed / maxSpd);
      let r: number;
      let g: number;
      let b: number;
      if (sNorm <= 0.5) {
        const u = sNorm * 2;
        r = cs0 + (cm0 - cs0) * u;
        g = cs1 + (cm1 - cs1) * u;
        b = cs2 + (cm2 - cs2) * u;
      } else {
        const u = (sNorm - 0.5) * 2;
        r = cm0 + (ce0 - cm0) * u;
        g = cm1 + (ce1 - cm1) * u;
        b = cm2 + (ce2 - cm2) * u;
      }

      const lifeRatio = Math.min(1, age / life);
      const a = Math.min(1, Math.sin(lifeRatio * Math.PI) * 1.15);

      d[base + 0] = px;
      d[base + 1] = py;
      d[base + 2] = pz;
      d[base + 3] = lifeRatio;
      d[base + 4] = vx;
      d[base + 5] = vy;
      d[base + 6] = vz;
      d[base + 7] = speed;
      d[base + 8] = r;
      d[base + 9] = g;
      d[base + 10] = b;
      d[base + 11] = a;
      d[base + 12] = age;
    }
  }

  private packRenderArrays(): void {
    const d = this.data;
    const ps = this.posSizePacked;
    const col = this.colorPacked;
    for (let i = 0; i < this.count; i++) {
      const b = i * FLOATS_PER_PARTICLE;
      const o = i * 4;
      ps[o + 0] = d[b + 0];
      ps[o + 1] = d[b + 1];
      ps[o + 2] = d[b + 2];
      ps[o + 3] = d[b + 14];
      col[o + 0] = d[b + 8];
      col[o + 1] = d[b + 9];
      col[o + 2] = d[b + 10];
      col[o + 3] = d[b + 11];
    }
  }

  /** Returns a lightweight read-only snapshot of the first `maxCount` particles (for testing / HUD inspection). */
  getParticlesSnapshot(maxCount = 8): Array<{ x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number }> {
    const n = Math.min(maxCount, this.count);
    const out = [];
    for (let i = 0; i < n; i++) {
      const b = i * FLOATS_PER_PARTICLE;
      out.push({
        x: this.data[b + 0],
        y: this.data[b + 1],
        z: this.data[b + 2],
        vx: this.data[b + 4],
        vy: this.data[b + 5],
        vz: this.data[b + 6],
        age: this.data[b + 12],
        life: this.data[b + 13],
      });
    }
    return out;
  }

  private ensureGLState(ctx: GLContext): GLParticleGPU {
    let state = this.glState.get(ctx);
    if (state && state.capacity === this.count) return state;

    const gl = ctx.gl;
    const program = getSharedGLProgram(ctx);
    const cornerVbo = ctx.buffer(
      "vertex",
      new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]),
      "static",
    );
    const ibo = ctx.buffer("index", new Uint16Array([0, 1, 2, 0, 2, 3]), "static");
    const vao = ctx
      .vertexArray()
      .setAttribute(0, { buffer: cornerVbo, size: 2 })
      .setIndexBuffer(ibo);

    vao.bind();
    const posSizeBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, posSizeBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.posSizePacked, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(1, 1);

    const colorBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, colorBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.colorPacked, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(2, 1);

    state = { program, vao, posSizeBuf, colorBuf, capacity: this.count };
    this.glState.set(ctx, state);
    return state;
  }

  override draw(
    ctx: GLContext,
    model: Matrix4,
    viewProj: Matrix4,
    worldOpacity = this.opacity(),
  ): void {
    // When running on the live WebGPU compute canvas in Studio, skip the WebGL2 fallback draw
    if (this.gpuState) return;

    if (this.autoStep) {
      this.step(1 / 60);
    }

    // Only pack & upload render buffers once per visual frame (not on every scrub step)
    if (this.renderDirty) {
      this.packRenderArrays();
      this.renderDirty = false;
    }

    const gl = ctx.gl;
    const state = this.ensureGLState(ctx);
    this.mvp.set(viewProj).multiply(model);

    // Derive camera right/up vectors from viewProj transpose for view-aligned billboards
    const vp = viewProj.elements;
    const rLen = Math.hypot(vp[0], vp[4], vp[8]) || 1;
    const uLen = Math.hypot(vp[1], vp[5], vp[9]) || 1;

    gl.bindBuffer(gl.ARRAY_BUFFER, state.posSizeBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.posSizePacked);
    gl.bindBuffer(gl.ARRAY_BUFFER, state.colorBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.colorPacked);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);

    state.program.use();
    state.program.setUniforms({
      uMVP: this.mvp,
      uCamRight: [vp[0] / rLen, vp[4] / rLen, vp[8] / rLen],
      uCamUp: [vp[1] / uLen, vp[5] / uLen, vp[9] / uLen],
      uOpacity: worldOpacity,
    });

    state.vao.bind();
    gl.drawElementsInstanced(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0, this.count);

    gl.depthMask(true);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  dispose(): void {
    if (this.gpuState) {
      this.gpuState.particleBuf.destroy();
      this.gpuState.simUniformBuf.destroy();
      this.gpuState.renderUniformBuf.destroy();
      this.gpuState = null;
    }
  }
}
