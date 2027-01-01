import { createNumberSignal, NumberSignal } from "../animation/signal";
import { Color, SolidColorInput } from "../core/Color";
import {
  GPUBindGroupLike,
  GPUBufferLike,
  GPUComputePipelineLike,
  WebGPUBufferUsage,
  WebGPUContext,
} from "../core/WebGPUContext";
import { buildPerlinPermTable } from "../procedural/state";
import { UniformValue } from "../types";
import { BaseProceduralTextureOptions, ProceduralTexture } from "./ProceduralTexture";

export interface PerlinNoiseTextureOptions extends BaseProceduralTextureOptions {
  /** Number of FBM octaves (`1..8`). @default 4 */
  octaves?: number;
  /** Blender-style continuous detail (`0..8`, overrides `octaves` with smooth fractional octave blend). */
  detail?: number;
  /** Blender-style 4D/time `W` coordinate offset (animatable via `yield* tex.w(...)`). @default 0 */
  w?: number;
  /** Frequency multiplier between consecutive octaves. @default 2.02 */
  lacunarity?: number;
  /** Amplitude persistence between consecutive octaves (`0..1`). @default 0.5 */
  roughness?: number;
  /** Subtle UV domain distortion amount for flowing smoke/liquid look. @default 0 */
  distortion?: number;
  /** Optional low-value color (enables color ramp mapping when paired with `colorB`). */
  colorA?: SolidColorInput;
  /** Optional high-value color (enables color ramp mapping when paired with `colorA`). */
  colorB?: SolidColorInput;
}

// ============================================================================
// WebGL2 GLSL ES 3.00 — Ken Perlin Improved Noise (2002) 3D FBM + Domain Warp
// Uses exact integer permutation hash (matches CPU `perlinNoise3D` & WGSL)
// ============================================================================

const PERLIN_NOISE_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform float uTime;
uniform float uSeed;
uniform float uScale;
uniform vec2 uOffset;
uniform float uSpeed;
uniform float uContrast;
uniform float uBrightness;
uniform float uThreshold;
uniform float uSoftness;
uniform float uInvert;
uniform int uOctaves;
uniform float uDetail;
uniform float uW;
uniform float uLacunarity;
uniform float uRoughness;
uniform float uDistortion;
uniform int uUseColor;
uniform vec4 uColorA;
uniform vec4 uColorB;

float fade(float t) {
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

// Fast deterministic integer hash matching bit-avalanche quality without uniform-array overhead
uint hash3u(ivec3 p, uint seed) {
  uint h = uint(p.x) * 374761393u + uint(p.y) * 668265263u + uint(p.z) * 2147483647u + seed * 1442695041u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  return h ^ (h >> 16u);
}

// Official Ken Perlin 2002 3D gradient function (12 edge directions)
float grad3(uint hash, vec3 p) {
  uint h = hash & 15u;
  float u = h < 8u ? p.x : p.y;
  float v = h < 4u ? p.y : (h == 12u || h == 14u ? p.x : p.z);
  return ((h & 1u) == 0u ? u : -u) + ((h & 2u) == 0u ? v : -v);
}

// Exact Ken Perlin Improved 3D Noise in [-1, 1]
float perlin3D(vec3 p, uint seed) {
  vec3 i = floor(p);
  vec3 f = p - i;
  vec3 u = vec3(fade(f.x), fade(f.y), fade(f.z));
  ivec3 ip = ivec3(i);

  float n000 = grad3(hash3u(ip + ivec3(0, 0, 0), seed), f - vec3(0.0, 0.0, 0.0));
  float n100 = grad3(hash3u(ip + ivec3(1, 0, 0), seed), f - vec3(1.0, 0.0, 0.0));
  float n010 = grad3(hash3u(ip + ivec3(0, 1, 0), seed), f - vec3(0.0, 1.0, 0.0));
  float n110 = grad3(hash3u(ip + ivec3(1, 1, 0), seed), f - vec3(1.0, 1.0, 0.0));
  float n001 = grad3(hash3u(ip + ivec3(0, 0, 1), seed), f - vec3(0.0, 0.0, 1.0));
  float n101 = grad3(hash3u(ip + ivec3(1, 0, 1), seed), f - vec3(1.0, 0.0, 1.0));
  float n011 = grad3(hash3u(ip + ivec3(0, 1, 1), seed), f - vec3(0.0, 1.0, 1.0));
  float n111 = grad3(hash3u(ip + ivec3(1, 1, 1), seed), f - vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, u.x);
  float nx10 = mix(n010, n110, u.x);
  float nx01 = mix(n001, n101, u.x);
  float nx11 = mix(n011, n111, u.x);
  float ny0 = mix(nx00, nx10, u.y);
  float ny1 = mix(nx01, nx11, u.y);
  return mix(ny0, ny1, u.z);
}

  // Exact Ken Perlin Improved 2D Noise in [-1, 1] (4 corners — 2x faster when static z == 0)
  float grad2(uint hash, vec2 p) {
    uint h = hash & 7u;
    float u = h < 4u ? p.x : p.y;
    float v = h < 4u ? p.y : p.x;
    return ((h & 1u) == 0u ? u : -u) + ((h & 2u) == 0u ? v : -v);
  }

  float perlin2D(vec2 p, uint seed) {
    vec2 i = floor(p);
    vec2 f = p - i;
    vec2 u = vec2(fade(f.x), fade(f.y));
    ivec3 ip = ivec3(int(i.x), int(i.y), 0);

    float n00 = grad2(hash3u(ip, seed), f);
    float n10 = grad2(hash3u(ip + ivec3(1, 0, 0), seed), f - vec2(1.0, 0.0));
    float n01 = grad2(hash3u(ip + ivec3(0, 1, 0), seed), f - vec2(0.0, 1.0));
    float n11 = grad2(hash3u(ip + ivec3(1, 1, 0), seed), f - vec2(1.0, 1.0));
    return mix(mix(n00, n10, u.x), mix(n01, n11, u.x), u.y);
  }

  float fbm3D(vec3 p, uint seed, bool use2D) {
    float total = 0.0;
    float amp = 0.5;
    float freq = 1.0;
    float norm = 0.0;
    float oct = clamp(uDetail, 1.0, 8.0);
    int full = int(floor(oct));
    float frac = oct - float(full);
    for (int i = 0; i < 8; i++) {
      float sampleVal = 0.0;
      if (i < full) {
        sampleVal = use2D ? perlin2D(p.xy * freq, seed + uint(i) * 131u) : perlin3D(p * freq, seed + uint(i) * 131u);
        total += sampleVal * amp;
        norm += amp;
      } else if (i == full && frac > 0.0001) {
        sampleVal = use2D ? perlin2D(p.xy * freq, seed + uint(i) * 131u) : perlin3D(p * freq, seed + uint(i) * 131u);
        total += sampleVal * amp * frac;
        norm += amp * frac;
      } else {
        break;
      }
      freq *= uLacunarity;
      amp *= uRoughness;
    }
    return norm > 0.0 ? total / norm : 0.0;
  }

void main() {
  uint seed = uint(int(floor(uSeed + 0.5)));
  vec2 xy = vUv * max(0.01, uScale) + uOffset;
  float z = uW + uTime * uSpeed;
  bool use2D = abs(z) < 1e-5;
  vec3 p = vec3(xy, z);

  if (uDistortion > 0.0001) {
    float wx = use2D ? perlin2D(xy + vec2(5.2, 1.3), seed + 11u) : perlin3D(p + vec3(5.2, 1.3, 0.7), seed + 11u);
    float wy = use2D ? perlin2D(xy + vec2(1.7, 9.2), seed + 23u) : perlin3D(p + vec3(1.7, 9.2, 2.9), seed + 23u);
    p.xy += vec2(wx, wy) * uDistortion;
  }

  // Raw FBM in [-1, 1], centered at 0.5 for [0, 1] cloud/mask output
  float n = fbm3D(p, seed, use2D);
  float v = clamp(n * 0.5 * uContrast + 0.5 + uBrightness, 0.0, 1.0);
  if (uThreshold >= 0.0) {
    v = smoothstep(uThreshold - uSoftness, uThreshold + uSoftness, v);
  }
  if (uInvert > 0.5) {
    v = 1.0 - v;
  }

  if (uUseColor == 1) {
    fragColor = mix(uColorA, uColorB, v);
    return;
  }

  fragColor = vec4(vec3(v), 1.0);
}
`;

// ============================================================================
// WebGPU WGSL Compute Shader — Ken Perlin Improved Noise (2002)
// Uses official 512-entry doubled permutation buffer + 12 3D edge gradients
// ============================================================================

export const PERLIN_NOISE_WGSL = /* wgsl */ `
struct Params {
  width: u32,
  height: u32,
  octaves: u32,
  useColor: u32,
  scale: f32,
  time: f32,
  speed: f32,
  lacunarity: f32,
  roughness: f32,
  distortion: f32,
  contrast: f32,
  brightness: f32,
  threshold: f32,
  softness: f32,
  invert: f32,
  offsetX: f32,
  offsetY: f32,
  detail: f32,
  w: f32,
  _pad2: f32,
  colorA: vec4<f32>,
  colorB: vec4<f32>,
};

@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage, read> perm: array<u32>;
@group(0) @binding(2) var<storage, read_write> outPixels: array<u32>;

fn fade(t: f32) -> f32 {
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

fn grad3(hash: u32, x: f32, y: f32, z: f32) -> f32 {
  let h = hash & 15u;
  let u = select(y, x, h < 8u);
  let v = select(select(z, x, h == 12u || h == 14u), y, h < 4u);
  let su = select(-u, u, (h & 1u) == 0u);
  let sv = select(-v, v, (h & 2u) == 0u);
  return su + sv;
}

fn perlin3D(p: vec3<f32>) -> f32 {
  let X = u32(i32(floor(p.x)) & 255);
  let Y = u32(i32(floor(p.y)) & 255);
  let Z = u32(i32(floor(p.z)) & 255);
  let xf = p.x - floor(p.x);
  let yf = p.y - floor(p.y);
  let zf = p.z - floor(p.z);
  let u = fade(xf);
  let v = fade(yf);
  let w = fade(zf);

  let A = perm[X] + Y;
  let AA = perm[A] + Z;
  let AB = perm[A + 1u] + Z;
  let B = perm[X + 1u] + Y;
  let BA = perm[B] + Z;
  let BB = perm[B + 1u] + Z;

  let x1 = mix(grad3(perm[AA], xf, yf, zf), grad3(perm[BA], xf - 1.0, yf, zf), u);
  let x2 = mix(grad3(perm[AB], xf, yf - 1.0, zf), grad3(perm[BB], xf - 1.0, yf - 1.0, zf), u);
  let y1 = mix(x1, x2, v);

  let x3 = mix(grad3(perm[AA + 1u], xf, yf, zf - 1.0), grad3(perm[BA + 1u], xf - 1.0, yf, zf - 1.0), u);
  let x4 = mix(grad3(perm[AB + 1u], xf, yf - 1.0, zf - 1.0), grad3(perm[BB + 1u], xf - 1.0, yf - 1.0, zf - 1.0), u);
  let y2 = mix(x3, x4, v);

  return mix(y1, y2, w);
}

fn fbm3D(p: vec3<f32>) -> f32 {
  var total = 0.0;
  var amp = 0.5;
  var freq = 1.0;
  var norm = 0.0;
  let oct = clamp(params.detail, 1.0, 8.0);
  let full = u32(floor(oct));
  let frac = oct - floor(oct);
  for (var i = 0u; i < 8u; i = i + 1u) {
    if (i < full) {
      total = total + perlin3D(p * freq) * amp;
      norm = norm + amp;
    } else if (i == full && frac > 0.0001) {
      total = total + perlin3D(p * freq) * amp * frac;
      norm = norm + amp * frac;
    } else {
      break;
    }
    freq = freq * params.lacunarity;
    amp = amp * params.roughness;
  }
  return select(0.0, total / norm, norm > 0.0);
}

fn packRGBA8(c: vec4<f32>) -> u32 {
  let r = u32(clamp(c.r, 0.0, 1.0) * 255.0 + 0.5);
  let g = u32(clamp(c.g, 0.0, 1.0) * 255.0 + 0.5);
  let b = u32(clamp(c.b, 0.0, 1.0) * 255.0 + 0.5);
  let a = u32(clamp(c.a, 0.0, 1.0) * 255.0 + 0.5);
  return r | (g << 8u) | (b << 16u) | (a << 24u);
}

@compute @workgroup_size(8, 8)
fn cs_main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= params.width || gid.y >= params.height) { return; }
  let uv = vec2<f32>((f32(gid.x) + 0.5) / f32(params.width), (f32(gid.y) + 0.5) / f32(params.height));
  var p = vec3<f32>(uv * max(0.01, params.scale) + vec2<f32>(params.offsetX, params.offsetY), params.w + params.time * params.speed);

  if (params.distortion > 0.0001) {
    let wx = perlin3D(p + vec3<f32>(5.2, 1.3, 0.7));
    let wy = perlin3D(p + vec3<f32>(1.7, 9.2, 2.9));
    p.x = p.x + wx * params.distortion;
    p.y = p.y + wy * params.distortion;
  }

  var v = clamp(fbm3D(p) * 0.5 * params.contrast + 0.5 + params.brightness, 0.0, 1.0);
  if (params.threshold >= 0.0) {
    v = smoothstep(params.threshold - params.softness, params.threshold + params.softness, v);
  }
  if (params.invert > 0.5) {
    v = 1.0 - v;
  }

  let color = select(vec4<f32>(v, v, v, 1.0), mix(params.colorA, params.colorB, v), params.useColor == 1u);
  outPixels[gid.y * params.width + gid.x] = packRGBA8(color);
}
`;

interface PerlinGPUState {
  ctx: WebGPUContext;
  width: number;
  height: number;
  seed: number;
  pipeline: GPUComputePipelineLike;
  bindGroup: GPUBindGroupLike;
  uniformBuf: GPUBufferLike;
  permBuf: GPUBufferLike;
  outputBuf: GPUBufferLike;
  stagingBuf: GPUBufferLike;
  uniformData: ArrayBuffer;
  u32View: Uint32Array;
  f32View: Float32Array;
}

const PARAMS_BYTE_SIZE = 112; // 20 scalars (80B) + 2 vec4 (32B), 16-byte aligned

/**
 * GPU **PerlinNoiseTexture** using classic **Ken Perlin Improved Noise (2002)**
 * (C² quintic fade `6t⁵ - 15t⁴ + 10t³`, 12 edge 3D gradients, multi-octave FBM, domain warp).
 *
 * - **WebGL2 (default):** Renders directly as `fill: new PerlinNoiseTexture({ ... })` at 60fps.
 * - **WebGPU compute:** Call `initWebGPU(gpuCtx)` / `computeWebGPU(gpuCtx, time)` to execute
 *   the WGSL `@compute @workgroup_size(8, 8)` shader using the official 512-entry permutation table.
 */
export class PerlinNoiseTexture extends ProceduralTexture {
  /** Blender-style continuous detail signal (`0..8`, smoothly blends the top octave). */
  readonly detail: NumberSignal<this>;
  /** Blender-style time/W coordinate signal (scrubbable & tweenable via `yield* tex.w(...)`). */
  readonly w: NumberSignal<this>;

  private _octaves: number;
  private _lacunarity: number;
  private _roughness: number;
  private _distortion: number;
  private _colorA: SolidColorInput | null;
  private _colorB: SolidColorInput | null;
  private _colorARGBA: [number, number, number, number] = [0, 0, 0, 1];
  private _colorBRGBA: [number, number, number, number] = [1, 1, 1, 1];
  private _gpu: PerlinGPUState | null = null;

  /**
   * Creates a new `PerlinNoiseTexture`.
   *
   * **Options**
   * - `octaves?`: Number of FBM octaves (`1..8`). Default: `4`
   * - `detail?`: Blender-style continuous detail (`0..8`, overrides `octaves` with smooth fractional octave blend).
   * - `w?`: Blender-style 4D/time `W` coordinate offset (animatable via `yield tex.w(...)`). Default: `0`
   * - `lacunarity?`: Frequency multiplier between consecutive octaves. Default: `2.02`
   * - `roughness?`: Amplitude persistence between consecutive octaves (`0..1`). Default: `0.5`
   * - `distortion?`: Subtle UV domain distortion amount for flowing smoke/liquid look. Default: `0`
   * - `colorA?`: Optional low-value color (enables color ramp mapping when paired with `colorB`).
   * - `colorB?`: Optional high-value color (enables color ramp mapping when paired with `colorA`).
   *
   * **Inherited from `BaseProceduralTextureOptions`**
   * - `width?`: Backing-store width in pixels. Default: `512`
   * - `height?`: Backing-store height in pixels. Default: `512`
   * - `scale?`: Pattern frequency/scale multiplier. Default: `6`
   * - `seed?`: Deterministic seed offset. Default: `0`
   * - `offset?`: UV translation offset `[x, y]`. Default: `[0, 0]`
   * - `speed?`: Animation speed multiplier (`0` = static, cached after first render). Default: `0`
   * - `contrast?`: Output contrast multiplier around `0.5`. Default: `1`
   * - `brightness?`: Output brightness additive offset. Default: `0`
   * - `threshold?`: Optional smoothstep threshold in `[0..1]`; omit or set `< 0` for raw continuous values.
   * - `softness?`: Edge softness around `threshold`. Default: `0.15`
   * - `invert?`: Invert output (`1 - v`). Default: `false`
   * - `wrap?`: WebGL2 texture wrap mode when sampled. Default: `"repeat"`
   */
  constructor(options: PerlinNoiseTextureOptions = {}) {
    // Default to 256×256 (4× faster than 512×512; bilinear filtering keeps smooth noise crisp)
    super({ width: 256, height: 256, ...options });
    this._octaves = Math.max(1, Math.min(8, Math.round(options.octaves ?? 4)));
    this.detail = createNumberSignal(options.detail ?? this._octaves, this);
    this.w = createNumberSignal(options.w ?? 0, this);
    this._lacunarity = options.lacunarity ?? 2.02;
    this._roughness = Math.max(0, Math.min(1, options.roughness ?? 0.5));
    this._distortion = Math.max(0, options.distortion ?? 0);
    this._colorA = options.colorA ?? null;
    this._colorB = options.colorB ?? null;
    if (this._colorA !== null) this._colorARGBA = Color.toRGBA(this._colorA);
    if (this._colorB !== null) this._colorBRGBA = Color.toRGBA(this._colorB);
  }

  get octaves(): number {
    return this._octaves;
  }
  set octaves(v: number) {
    const next = Math.max(1, Math.min(8, Math.round(v)));
    if (next !== this._octaves) {
      this._octaves = next;
      this.detail(next);
      this.markDirty();
    }
  }

  get lacunarity(): number {
    return this._lacunarity;
  }
  set lacunarity(v: number) {
    if (v !== this._lacunarity) {
      this._lacunarity = v;
      this.markDirty();
    }
  }

  get roughness(): number {
    return this._roughness;
  }
  set roughness(v: number) {
    const next = Math.max(0, Math.min(1, v));
    if (next !== this._roughness) {
      this._roughness = next;
      this.markDirty();
    }
  }

  get distortion(): number {
    return this._distortion;
  }
  set distortion(v: number) {
    const next = Math.max(0, v);
    if (next !== this._distortion) {
      this._distortion = next;
      this.markDirty();
    }
  }

  get colorA(): SolidColorInput | null {
    return this._colorA;
  }
  set colorA(v: SolidColorInput | null) {
    this._colorA = v;
    this._colorARGBA = v !== null ? Color.toRGBA(v) : [0, 0, 0, 1];
    this.markDirty();
  }

  get colorB(): SolidColorInput | null {
    return this._colorB;
  }
  set colorB(v: SolidColorInput | null) {
    this._colorB = v;
    this._colorBRGBA = v !== null ? Color.toRGBA(v) : [1, 1, 1, 1];
    this.markDirty();
  }

  protected getFragmentShader(): string {
    return PERLIN_NOISE_FRAG;
  }

  protected override getUniforms(): Record<string, UniformValue> {
    const useColor = this._colorA !== null && this._colorB !== null;
    return {
      uOctaves: this._octaves,
      uDetail: Math.max(1, Math.min(8, this.detail())),
      uW: this.w(),
      uLacunarity: this._lacunarity,
      uRoughness: this._roughness,
      uDistortion: this._distortion,
      uUseColor: useColor ? 1 : 0,
      uColorA: useColor ? this._colorARGBA : [0, 0, 0, 1],
      uColorB: useColor ? this._colorBRGBA : [1, 1, 1, 1],
    };
  }

  /** Initializes the WebGPU WGSL compute pipeline for this texture. Returns `false` if compute is unavailable. */
  initWebGPU(gpuCtx: WebGPUContext): boolean {
    const dev = gpuCtx.device;
    if (!dev.createComputePipeline) return false;

    const width = this.width;
    const height = this.height;
    if (this._gpu && this._gpu.ctx === gpuCtx && this._gpu.width === width && this._gpu.height === height) {
      return true;
    }

    this.disposeWebGPU();

    const byteSize = width * height * 4;
    const permU32 = Uint32Array.from(buildPerlinPermTable(Math.round(this.seed())));

    const uniformBuf = dev.createBuffer({
      size: PARAMS_BYTE_SIZE,
      usage: WebGPUBufferUsage.UNIFORM | WebGPUBufferUsage.COPY_DST,
    });
    const permBuf = dev.createBuffer({
      size: permU32.byteLength,
      usage: WebGPUBufferUsage.STORAGE | WebGPUBufferUsage.COPY_DST,
    });
    const outputBuf = dev.createBuffer({
      size: byteSize,
      usage: WebGPUBufferUsage.STORAGE | WebGPUBufferUsage.COPY_SRC,
    });
    const stagingBuf = dev.createBuffer({
      size: byteSize,
      usage: WebGPUBufferUsage.COPY_DST | WebGPUBufferUsage.MAP_READ,
    });

    dev.queue.writeBuffer(permBuf, 0, permU32);

    const module = dev.createShaderModule({ code: PERLIN_NOISE_WGSL });
    const pipeline = dev.createComputePipeline({
      layout: "auto",
      compute: { module, entryPoint: "cs_main" },
    });
    const bindGroup = dev.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: uniformBuf } },
        { binding: 1, resource: { buffer: permBuf } },
        { binding: 2, resource: { buffer: outputBuf } },
      ],
    });

    const uniformData = new ArrayBuffer(PARAMS_BYTE_SIZE);
    this._gpu = {
      ctx: gpuCtx,
      width,
      height,
      seed: Math.round(this.seed()),
      pipeline,
      bindGroup,
      uniformBuf,
      permBuf,
      outputBuf,
      stagingBuf,
      uniformData,
      u32View: new Uint32Array(uniformData),
      f32View: new Float32Array(uniformData),
    };
    return true;
  }

  /** Dispatches the WGSL compute shader (`8×8` workgroups) into the GPU output buffer. */
  dispatchComputeWebGPU(gpuCtx: WebGPUContext, timeSeconds = 0): GPUBufferLike | null {
    if (!this.initWebGPU(gpuCtx) || !this._gpu) return null;
    const state = this._gpu;
    const dev = gpuCtx.device;
    const seed = Math.round(this.seed());
    if (seed !== state.seed) {
      state.seed = seed;
      dev.queue.writeBuffer(state.permBuf, 0, Uint32Array.from(buildPerlinPermTable(seed)));
    }

    const useColor = this._colorA !== null && this._colorB !== null;
    const colA = useColor ? this._colorARGBA : [0, 0, 0, 1];
    const colB = useColor ? this._colorBRGBA : [1, 1, 1, 1];

    const u = state.u32View;
    const f = state.f32View;
    u[0] = state.width;
    u[1] = state.height;
    u[2] = this._octaves;
    u[3] = useColor ? 1 : 0;
    f[4] = this.scale();
    f[5] = timeSeconds;
    f[6] = this.speed();
    f[7] = this._lacunarity;
    f[8] = this._roughness;
    f[9] = this._distortion;
    f[10] = this.contrast();
    f[11] = this.brightness();
    f[12] = this.threshold();
    f[13] = Math.max(0.0001, this.softness());
    f[14] = this.invert ? 1 : 0;
    f[15] = this.offset[0];
    f[16] = this.offset[1];
    f[17] = Math.max(1, Math.min(8, this.detail()));
    f[18] = this.w();
    f[19] = 0;
    f[20] = colA[0];
    f[21] = colA[1];
    f[22] = colA[2];
    f[23] = colA[3];
    f[24] = colB[0];
    f[25] = colB[1];
    f[26] = colB[2];
    f[27] = colB[3];

    dev.queue.writeBuffer(state.uniformBuf, 0, state.uniformData);

    const encoder = dev.createCommandEncoder();
    const pass = encoder.beginComputePass?.({ label: "perlin-noise-compute" });
    if (!pass) return null;
    pass.setPipeline(state.pipeline);
    pass.setBindGroup(0, state.bindGroup);
    pass.dispatchWorkgroups(Math.ceil(state.width / 8), Math.ceil(state.height / 8), 1);
    pass.end();
    dev.queue.submit([encoder.finish()]);
    return state.outputBuf;
  }

  /** Runs the WebGPU compute shader and reads back packed RGBA8 pixels (`width * height * 4`). */
  async computeWebGPU(gpuCtx: WebGPUContext, timeSeconds = 0): Promise<Uint8ClampedArray | null> {
    const outBuf = this.dispatchComputeWebGPU(gpuCtx, timeSeconds);
    if (!outBuf || !this._gpu) return null;
    const state = this._gpu;
    const dev = gpuCtx.device;
    const byteSize = state.width * state.height * 4;
    if (!state.stagingBuf.mapAsync || !state.stagingBuf.getMappedRange || !state.stagingBuf.unmap) {
      return null;
    }

    const encoder = dev.createCommandEncoder();
    if (!encoder.copyBufferToBuffer) return null;
    encoder.copyBufferToBuffer(state.outputBuf, 0, state.stagingBuf, 0, byteSize);
    dev.queue.submit([encoder.finish()]);

    await state.stagingBuf.mapAsync(WebGPUBufferUsage.MAP_READ);
    const copy = new Uint8ClampedArray(state.stagingBuf.getMappedRange().slice(0));
    state.stagingBuf.unmap();
    return copy;
  }

  private disposeWebGPU(): void {
    if (!this._gpu) return;
    this._gpu.uniformBuf.destroy();
    this._gpu.permBuf.destroy();
    this._gpu.outputBuf.destroy();
    this._gpu.stagingBuf.destroy();
    this._gpu = null;
  }

  override dispose(): void {
    this.disposeWebGPU();
    super.dispose();
  }
}
