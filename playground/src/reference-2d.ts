/**
 * Beast Canvas — 3D WebGL2 Drawing Reference (Single-File Blueprint)
 *
 * Key ideas demonstrated in this file:
 *   1. Color, Gradients (Linear & Radial), and shared types
 *   2. Thin WebGL2 Wrapper: GLContext (state cache), GLBuffer, VertexArray (VAO),
 *      Program (shader compile + uniform introspection), and MSAAFramebuffer (hardware MSAA)
 *   3. 3D Transform & Camera ("perspective" | "orthographic" projection control)
 *   4. Shared GPU resources (unit quad VAO, lit cube VAO, SDF & shader-art programs)
 *   5. 3D-ready Shapes: Rect, Circle, Line, GridFloor, ShaderPlane, Triangle, Cube
 *   6. Multi-pass Renderer3D (Pass 0 backdrop, Pass 1 opaque, Pass 2 transparent + MSAA resolve)
 *   7. Example scene setup
 */

import { Matrix4 } from "beast-canvas";

// ============================================================================
// 1. Types, Color Parsing & Gradients
// ============================================================================

/** 2D coordinate tuple [x, y]. */
export type Vec2 = [number, number];
/** 3D coordinate tuple [x, y, z]. */
export type Vec3 = [number, number, number];
/** Normalized RGBA color [0..1, 0..1, 0..1, 0..1] expected by WebGL uniforms. */
export type RGBA = [number, number, number, number];
/** Flexible user color input: float/byte tuple or hex string. */
export type ColorInput = RGBA | [number, number, number] | string;

/** Single color stop along a gradient (offset 0 = start, 1 = end). */
export interface GradientStop {
  offset: number;
  color: ColorInput;
}

/** Maximum color stops uploaded to the fragment shader uniform arrays. */
export const MAX_GRADIENT_STOPS = 8;

/**
 * Base class for GPU-evaluated gradients.
 * Instead of generating a texture per gradient, stops are packed into small
 * uniform arrays (`uGradColors[8]` and `uGradOffsets[8]`) and evaluated per pixel.
 */
export abstract class Gradient {
  abstract readonly type: "linear" | "radial";
  readonly stops: Array<{ offset: number; color: RGBA }>;

  constructor(stops: GradientStop[]) {
    if (stops.length === 0) {
      throw new Error("Gradient requires at least 1 stop");
    }
    // Clamp offsets to [0..1], convert colors to normalized RGBA, and sort ascending
    this.stops = stops
      .slice(0, MAX_GRADIENT_STOPS)
      .map((s) => ({
        offset: Math.max(0, Math.min(1, s.offset)),
        color: parseColor(s.color),
      }))
      .sort((a, b) => a.offset - b.offset);
  }

  /** Used by Renderer3D to decide whether this shape needs Pass 2 alpha blending. */
  hasTransparency(): boolean {
    return this.stops.some((s) => s.color[3] < 1);
  }

  /** Packs gradient stop data into flat typed arrays ready for gl.uniform*fv(). */
  toUniforms(): Record<string, UniformValue> {
    const colors = new Float32Array(MAX_GRADIENT_STOPS * 4);
    const offsets = new Float32Array(MAX_GRADIENT_STOPS);

    for (let i = 0; i < this.stops.length; i++) {
      const { color, offset } = this.stops[i];
      colors[i * 4] = color[0];
      colors[i * 4 + 1] = color[1];
      colors[i * 4 + 2] = color[2];
      colors[i * 4 + 3] = color[3];
      offsets[i] = offset;
    }

    return {
      uGradStopCount: this.stops.length,
      uGradColors: colors,
      uGradOffsets: offsets,
    };
  }
}

export interface LinearGradientOptions {
  /** Start point in normalized shape space [-0.5 .. 0.5] (ignored if `angle` is set). */
  from?: Vec2;
  /** End point in normalized shape space [-0.5 .. 0.5] (ignored if `angle` is set). */
  to?: Vec2;
  /** Direction in degrees (0 = left-to-right, 90 = bottom-to-top). */
  angle?: number;
  stops: GradientStop[];
}

/** Linear color gradient evaluated in normalized [-0.5 .. 0.5] shape coordinates. */
export class LinearGradient extends Gradient {
  readonly type = "linear" as const;
  readonly from: Vec2;
  readonly to: Vec2;

  constructor(options: LinearGradientOptions) {
    super(options.stops);
    if (options.angle !== undefined) {
      // Convert angle to a segment spanning [-0.5 .. 0.5] across the shape
      const rad = (options.angle * Math.PI) / 180;
      const dx = Math.cos(rad) * 0.5;
      const dy = Math.sin(rad) * 0.5;
      this.from = [-dx, -dy];
      this.to = [dx, dy];
    } else {
      this.from = options.from ?? [-0.5, 0];
      this.to = options.to ?? [0.5, 0];
    }
  }

  override toUniforms(): Record<string, UniformValue> {
    return {
      ...super.toUniforms(),
      uGradType: 1,
      uGradFrom: this.from,
      uGradTo: this.to,
      uGradRadius: 0.5,
    };
  }
}

export interface RadialGradientOptions {
  /** Center in normalized shape space [-0.5 .. 0.5]. */
  center?: Vec2;
  /** Radius in normalized shape space (0.5 reaches the shape edge). */
  radius?: number;
  stops: GradientStop[];
}

/** Radial color gradient evaluated from `center` outward to `radius`. */
export class RadialGradient extends Gradient {
  readonly type = "radial" as const;
  readonly center: Vec2;
  readonly radius: number;

  constructor(options: RadialGradientOptions) {
    super(options.stops);
    this.center = options.center ?? [0, 0];
    this.radius = options.radius ?? 0.5;
  }

  override toUniforms(): Record<string, UniformValue> {
    return {
      ...super.toUniforms(),
      uGradType: 2,
      uGradFrom: this.center,
      uGradTo: this.center,
      uGradRadius: this.radius,
    };
  }
}

/** Shapes accept either a solid color or a Gradient in `fill`. */
export type FillStyle = ColorInput | Gradient;

/** Converts a solid RGBA or Gradient into shader uniform values. */
function fillToUniforms(fill: RGBA | Gradient): Record<string, UniformValue> {
  if (fill instanceof Gradient) {
    return fill.toUniforms();
  }
  return {
    uGradType: 0,
    uFill: fill,
  };
}

/**
 * Normalizes any supported ColorInput into WebGL [0..1] RGBA floats.
 * Accepts: "#rgb", "#rrggbb", "#rrggbbaa", [0..1] floats, or [0..255] bytes.
 */
export function parseColor(input: ColorInput): RGBA {
  if (typeof input === "string") {
    const hex = input.replace("#", "").trim();
    if (hex.length === 3) {
      const r = parseInt(hex[0] + hex[0], 16) / 255;
      const g = parseInt(hex[1] + hex[1], 16) / 255;
      const b = parseInt(hex[2] + hex[2], 16) / 255;
      return [r, g, b, 1];
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16) / 255;
      const g = parseInt(hex.slice(2, 4), 16) / 255;
      const b = parseInt(hex.slice(4, 6), 16) / 255;
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
      return [r, g, b, a];
    }
    throw new Error(`Invalid hex color: ${input}`);
  }

  const [r, g, b, a = 1] = input;
  // Auto-detect 0..255 byte tuples when any channel exceeds 1.0
  const is255 = r > 1 || g > 1 || b > 1 || a > 1;
  if (is255) {
    const alpha = input.length === 4 ? a / 255 : 1;
    return [r / 255, g / 255, b / 255, alpha];
  }
  return [r, g, b, a];
}

// ============================================================================
// 2. Thin WebGL2 Wrapper (Context, Buffers, VAO, Program, MSAA Framebuffer)
// ============================================================================

export type BufferTarget = "vertex" | "index" | "uniform";
export type BufferUsage = "static" | "dynamic" | "stream";
export type BlendMode = "none" | "alpha" | "additive";
export type CullMode = "none" | "back" | "front";
export type UniformValue = number | boolean | Float32Array | number[] | Matrix4;

export interface GLContextOptions extends WebGLContextAttributes {
  /** Device pixel ratio multiplier (defaults to window.devicePixelRatio). */
  dpr?: number;
}

/**
 * Owns the WebGL2RenderingContext, tracks canvas/viewport size, and caches
 * active GPU state slots so redundant driver calls are skipped.
 */
export class GLContext {
  readonly gl: WebGL2RenderingContext;
  readonly canvas: HTMLCanvasElement;
  dpr: number;

  // Cached GPU state slots — prevents redundant gl.* state changes
  private activeProgram: WebGLProgram | null = null;
  private activeVao: WebGLVertexArrayObject | null = null;
  private activeFramebuffer: WebGLFramebuffer | null = null;
  private activeBlend: BlendMode | null = null;
  private activeDepthTest: boolean | null = null;
  private activeDepthWrite: boolean | null = null;
  private activeCull: CullMode | null = null;

  constructor(target: HTMLCanvasElement | string, options: GLContextOptions = {}) {
    const canvas =
      typeof target === "string"
        ? (document.querySelector(target) as HTMLCanvasElement | null)
        : target;

    if (!canvas) {
      throw new Error(`Canvas not found: ${String(target)}`);
    }

    const { dpr = window.devicePixelRatio || 1, ...contextAttrs } = options;
    const gl = canvas.getContext("webgl2", {
      antialias: true,
      alpha: true,
      depth: true,
      ...contextAttrs,
    });

    if (!gl) {
      throw new Error("WebGL2 is not supported in this browser");
    }

    this.canvas = canvas;
    this.gl = gl;
    this.dpr = dpr;
  }

  /** Logical CSS width (used for Camera projection). */
  get width(): number {
    return this.canvas.width / this.dpr;
  }

  /** Logical CSS height (used for Camera projection). */
  get height(): number {
    return this.canvas.height / this.dpr;
  }

  /** Physical backing-store width in device pixels (used for Framebuffers & gl.viewport). */
  get pixelWidth(): number {
    return this.canvas.width;
  }

  /** Physical backing-store height in device pixels. */
  get pixelHeight(): number {
    return this.canvas.height;
  }

  /** Resizes both the GPU backing store (scaled by DPR) and CSS layout size. */
  resize(width: number, height: number, dpr = this.dpr): void {
    this.dpr = dpr;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  /** Clears color and depth buffers of the currently bound framebuffer. */
  clear(color: RGBA = [0, 0, 0, 1]): void {
    const gl = this.gl;
    // Depth writes MUST be enabled for gl.clear(DEPTH_BUFFER_BIT) to actually clear depth
    this.setDepthWrite(true);
    gl.clearColor(color[0], color[1], color[2], color[3]);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }

  /** Binds a shader program if it is not already bound. */
  useProgram(program: WebGLProgram | null): void {
    if (this.activeProgram !== program) {
      this.gl.useProgram(program);
      this.activeProgram = program;
    }
  }

  /** Binds a Vertex Array Object if it is not already bound. */
  bindVAO(vao: WebGLVertexArrayObject | null): void {
    if (this.activeVao !== vao) {
      this.gl.bindVertexArray(vao);
      this.activeVao = vao;
    }
  }

  /** Binds a Framebuffer (`null` targets the default canvas backbuffer). */
  bindFramebuffer(fbo: WebGLFramebuffer | null): void {
    if (this.activeFramebuffer !== fbo) {
      this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, fbo);
      this.activeFramebuffer = fbo;
    }
  }

  /** Invalidates cached FBO tracking after raw READ/DRAW_FRAMEBUFFER blits. */
  syncFramebuffer(fbo: WebGLFramebuffer | null): void {
    this.activeFramebuffer = fbo;
  }

  /** Configures alpha / additive blending in the GPU state machine. */
  setBlend(mode: BlendMode): void {
    if (this.activeBlend === mode) return;
    const gl = this.gl;
    this.activeBlend = mode;

    if (mode === "none") {
      gl.disable(gl.BLEND);
      return;
    }

    gl.enable(gl.BLEND);
    if (mode === "alpha") {
      // Standard straight-alpha color blend while preserving clean destination alpha
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    } else if (mode === "additive") {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    }
  }

  /** Enables or disables Z-buffer depth comparison. */
  setDepthTest(enabled: boolean): void {
    if (this.activeDepthTest === enabled) return;
    this.activeDepthTest = enabled;
    if (enabled) {
      this.gl.enable(this.gl.DEPTH_TEST);
    } else {
      this.gl.disable(this.gl.DEPTH_TEST);
    }
  }

  /** Enables or disables writing fragment depth values into the depth buffer. */
  setDepthWrite(enabled: boolean): void {
    if (this.activeDepthWrite === enabled) return;
    this.activeDepthWrite = enabled;
    this.gl.depthMask(enabled);
  }

  /** Configures triangle face culling ("none" keeps back faces visible when rotating in 3D). */
  setCullFace(mode: CullMode): void {
    if (this.activeCull === mode) return;
    const gl = this.gl;
    this.activeCull = mode;

    if (mode === "none") {
      gl.disable(gl.CULL_FACE);
      return;
    }
    gl.enable(gl.CULL_FACE);
    gl.cullFace(mode === "back" ? gl.BACK : gl.FRONT);
  }

  // --- Resource Factory Helpers ---

  buffer(target: BufferTarget, data?: BufferSource, usage: BufferUsage = "static"): GLBuffer {
    const buf = new GLBuffer(this, target);
    if (data) buf.setData(data, usage);
    return buf;
  }

  vertexArray(): VertexArray {
    return new VertexArray(this);
  }

  program(vertexSource: string, fragmentSource: string): Program {
    return new Program(this, vertexSource, fragmentSource);
  }

  msaaFramebuffer(samples = 4): MSAAFramebuffer {
    return new MSAAFramebuffer(this, samples);
  }
}

/**
 * Wraps a GPU WebGLBuffer (VBO for vertices, EBO/IBO for indices, or UBO for uniform blocks).
 */
export class GLBuffer {
  readonly handle: WebGLBuffer;
  readonly glTarget: GLenum;
  byteLength = 0;

  constructor(
    private ctx: GLContext,
    target: BufferTarget,
  ) {
    const gl = ctx.gl;
    const handle = gl.createBuffer();
    if (!handle) throw new Error("Failed to create WebGLBuffer");

    this.handle = handle;
    this.glTarget =
      target === "index"
        ? gl.ELEMENT_ARRAY_BUFFER
        : target === "uniform"
          ? gl.UNIFORM_BUFFER
          : gl.ARRAY_BUFFER;
  }

  bind(): void {
    this.ctx.gl.bindBuffer(this.glTarget, this.handle);
  }

  /** Allocates GPU VRAM and copies `data` from CPU RAM into this buffer. */
  setData(data: BufferSource, usage: BufferUsage = "static"): void {
    const gl = this.ctx.gl;
    const glUsage =
      usage === "dynamic" ? gl.DYNAMIC_DRAW : usage === "stream" ? gl.STREAM_DRAW : gl.STATIC_DRAW;

    this.bind();
    gl.bufferData(this.glTarget, data, glUsage);
    this.byteLength = data.byteLength;
  }

  /** Updates a slice of an already-allocated GPU buffer without reallocating VRAM. */
  setSubData(data: BufferSource, dstByteOffset = 0): void {
    this.bind();
    this.ctx.gl.bufferSubData(this.glTarget, dstByteOffset, data);
  }

  /** Explicitly frees GPU VRAM (JS GC does not release WebGLBuffer memory). */
  dispose(): void {
    this.ctx.gl.deleteBuffer(this.handle);
  }
}

/** Describes how a vertex attribute reads bytes from a GLBuffer. */
export interface AttributeLayout {
  buffer: GLBuffer;
  /** Number of components per vertex (1..4, e.g. 3 for vec3). */
  size: number;
  type?: GLenum;
  normalized?: boolean;
  /** Total bytes between consecutive vertices (0 = tightly packed). */
  stride?: number;
  /** Byte offset of this attribute within each vertex. */
  offset?: number;
  /** Set > 0 for instanced attributes (advance once per N instances). */
  divisor?: number;
}

/**
 * Wraps a WebGLVertexArrayObject (VAO) — the GPU "wiring blueprint" storing
 * attribute layouts and the attached index buffer.
 */
export class VertexArray {
  readonly handle: WebGLVertexArrayObject;
  hasIndexBuffer = false;

  constructor(private ctx: GLContext) {
    const vao = ctx.gl.createVertexArray();
    if (!vao) throw new Error("Failed to create WebGLVertexArrayObject");
    this.handle = vao;
  }

  bind(): void {
    this.ctx.bindVAO(this.handle);
  }

  unbind(): void {
    this.ctx.bindVAO(null);
  }

  /** Binds `layout.buffer` to `ARRAY_BUFFER` and records the pointer inside this VAO. */
  setAttribute(location: number, layout: AttributeLayout): this {
    const gl = this.ctx.gl;
    this.bind();
    layout.buffer.bind();
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(
      location,
      layout.size,
      layout.type ?? gl.FLOAT,
      layout.normalized ?? false,
      layout.stride ?? 0,
      layout.offset ?? 0,
    );
    if (layout.divisor && layout.divisor > 0) {
      gl.vertexAttribDivisor(location, layout.divisor);
    }
    return this;
  }

  /**
   * Attaches an index buffer (`ELEMENT_ARRAY_BUFFER`).
   * IMPORTANT: The VAO MUST be bound first so WebGL2 saves this index buffer inside the VAO.
   */
  setIndexBuffer(buffer: GLBuffer): this {
    this.bind();
    buffer.bind();
    this.hasIndexBuffer = true;
    return this;
  }

  dispose(): void {
    this.ctx.gl.deleteVertexArray(this.handle);
  }
}

interface UniformEntry {
  location: WebGLUniformLocation;
  type: GLenum;
}

/**
 * Compiles Vertex + Fragment shaders, links them into a WebGLProgram, frees intermediate
 * WebGLShader handles, and introspects active uniforms for type-safe `setUniforms()`.
 */
export class Program {
  readonly handle: WebGLProgram;
  private uniforms = new Map<string, UniformEntry>();
  private attributes = new Map<string, number>();

  constructor(
    private ctx: GLContext,
    vertexSource: string,
    fragmentSource: string,
  ) {
    const gl = ctx.gl;
    const vs = this.compileShader(gl.VERTEX_SHADER, vertexSource);
    const fs = this.compileShader(gl.FRAGMENT_SHADER, fragmentSource);

    const program = gl.createProgram();
    if (!program) throw new Error("Failed to create WebGLProgram");

    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);

    // Detach and delete intermediate shader objects right after linking to avoid GPU leaks
    gl.detachShader(program, vs);
    gl.detachShader(program, fs);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error(`Program link failed:\n${log}`);
    }

    this.handle = program;
    this.introspect();
  }

  use(): void {
    this.ctx.useProgram(this.handle);
  }

  getAttributeLocation(name: string): number {
    return this.attributes.get(name) ?? -1;
  }

  /**
   * Uploads a uniform value using its introspected GLSL type.
   * Silently no-ops if the uniform was stripped by the GLSL compiler.
   */
  setUniform(name: string, value: UniformValue): this {
    const entry = this.uniforms.get(name);
    if (!entry) return this;

    this.use();
    const gl = this.ctx.gl;
    const loc = entry.location;
    const raw = value instanceof Matrix4 ? value.elements : value;

    switch (entry.type) {
      case gl.FLOAT:
        // Handle both scalar floats and float[] array uniforms (e.g. uGradOffsets[8])
        if (typeof raw === "number") {
          gl.uniform1f(loc, raw);
        } else {
          gl.uniform1fv(loc, raw as Float32List);
        }
        break;
      case gl.INT:
      case gl.BOOL:
      case gl.SAMPLER_2D:
        gl.uniform1i(loc, typeof raw === "boolean" ? (raw ? 1 : 0) : Number(raw));
        break;
      case gl.FLOAT_VEC2:
        gl.uniform2fv(loc, raw as Float32List);
        break;
      case gl.FLOAT_VEC3:
        gl.uniform3fv(loc, raw as Float32List);
        break;
      case gl.FLOAT_VEC4:
        gl.uniform4fv(loc, raw as Float32List);
        break;
      case gl.FLOAT_MAT4:
        gl.uniformMatrix4fv(loc, false, raw as Float32List);
        break;
      default:
        throw new Error(`Unsupported uniform type ${entry.type} for "${name}"`);
    }

    return this;
  }

  setUniforms(values: Record<string, UniformValue>): this {
    for (const [name, value] of Object.entries(values)) {
      this.setUniform(name, value);
    }
    return this;
  }

  dispose(): void {
    this.ctx.gl.deleteProgram(this.handle);
  }

  private compileShader(type: GLenum, source: string): WebGLShader {
    const gl = this.ctx.gl;
    const shader = gl.createShader(type);
    if (!shader) throw new Error("Failed to create WebGLShader");

    gl.shaderSource(shader, source.trimStart());
    gl.compileShader(shader);

    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      const label = type === gl.VERTEX_SHADER ? "Vertex" : "Fragment";
      throw new Error(`${label} shader compile failed:\n${log}`);
    }

    return shader;
  }

  /** Caches every active attribute and uniform location/type once at link time. */
  private introspect(): void {
    const gl = this.ctx.gl;

    const attrCount = gl.getProgramParameter(this.handle, gl.ACTIVE_ATTRIBUTES) as number;
    for (let i = 0; i < attrCount; i++) {
      const info = gl.getActiveAttrib(this.handle, i);
      if (!info) continue;
      this.attributes.set(info.name, gl.getAttribLocation(this.handle, info.name));
    }

    const uniCount = gl.getProgramParameter(this.handle, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < uniCount; i++) {
      const info = gl.getActiveUniform(this.handle, i);
      if (!info) continue;
      const loc = gl.getUniformLocation(this.handle, info.name);
      if (loc) {
        // WebGL2 reports array uniforms as "name[0]" — strip "[0]" for clean lookup
        const cleanName = info.name.endsWith("[0]") ? info.name.slice(0, -3) : info.name;
        this.uniforms.set(cleanName, { location: loc, type: info.type });
      }
    }
  }
}

/**
 * Hardware Multisample Anti-Aliasing (MSAA) Framebuffer pipeline for WebGL2.
 *
 * Why two FBOs?
 *   1. `msaaFbo`: Uses multisample renderbuffers (`renderbufferStorageMultisample`)
 *      so hardware averages N sub-samples per pixel along mesh edges (Cube, Triangle).
 *   2. `resolveFbo`: Single-sample `RGBA8` texture target. Calling `gl.blitFramebuffer`
 *      from `msaaFbo` -> `resolveFbo` avoids WebGL2 spec errors that occur when blitting
 *      multisampled FBOs directly into a browser's default canvas backbuffer, and gives
 *      you a resolved `colorTexture` ready for screen presentation or post-processing.
 */
export class MSAAFramebuffer {
  readonly samples: number;
  readonly resolveTexture: WebGLTexture;

  private msaaFbo: WebGLFramebuffer | null = null;
  private msaaColorRbo: WebGLRenderbuffer | null = null;
  private msaaDepthRbo: WebGLRenderbuffer | null = null;

  private resolveFbo: WebGLFramebuffer;
  private resolveDepthRbo: WebGLRenderbuffer | null = null;

  private pixelWidth = 0;
  private pixelHeight = 0;

  constructor(
    private ctx: GLContext,
    requestedSamples = 4,
  ) {
    const gl = ctx.gl;
    // Query GPU hardware limit (usually 4 or 8 on desktop, 4 on mobile)
    const maxSamples = gl.getParameter(gl.MAX_SAMPLES) as number;
    this.samples = requestedSamples > 1 ? Math.min(requestedSamples, maxSamples) : 0;

    const resolveFbo = gl.createFramebuffer();
    const resolveTex = gl.createTexture();
    if (!resolveFbo || !resolveTex) {
      throw new Error("Failed to create resolve framebuffer/texture");
    }
    this.resolveFbo = resolveFbo;
    this.resolveTexture = resolveTex;

    // Configure the resolved single-sample color texture (NEAREST = exact 1:1 pixel copy, no blur)
    gl.bindTexture(gl.TEXTURE_2D, this.resolveTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D, null);

    if (this.samples > 1) {
      this.msaaFbo = gl.createFramebuffer();
      this.msaaColorRbo = gl.createRenderbuffer();
      this.msaaDepthRbo = gl.createRenderbuffer();
    } else {
      this.resolveDepthRbo = gl.createRenderbuffer();
    }
  }

  /** Allocates or resizes renderbuffers/textures to match the canvas backing-store pixels. */
  ensureSize(width: number, height: number): void {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    if (this.pixelWidth === w && this.pixelHeight === h) return;

    this.pixelWidth = w;
    this.pixelHeight = h;
    const gl = this.ctx.gl;

    // Resize single-sample resolve texture attachment
    gl.bindTexture(gl.TEXTURE_2D, this.resolveTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindTexture(gl.TEXTURE_2D, null);

    this.ctx.bindFramebuffer(this.resolveFbo);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      this.resolveTexture,
      0,
    );

    if (this.samples > 1 && this.msaaFbo && this.msaaColorRbo && this.msaaDepthRbo) {
      // Allocate multisampled color + depth storage on the GPU
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.msaaColorRbo);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, gl.RGBA8, w, h);

      gl.bindRenderbuffer(gl.RENDERBUFFER, this.msaaDepthRbo);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, gl.DEPTH_COMPONENT24, w, h);

      this.ctx.bindFramebuffer(this.msaaFbo);
      gl.framebufferRenderbuffer(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.RENDERBUFFER,
        this.msaaColorRbo,
      );
      gl.framebufferRenderbuffer(
        gl.FRAMEBUFFER,
        gl.DEPTH_ATTACHMENT,
        gl.RENDERBUFFER,
        this.msaaDepthRbo,
      );
      this.assertComplete("MSAA");
    } else if (this.resolveDepthRbo) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.resolveDepthRbo);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(
        gl.FRAMEBUFFER,
        gl.DEPTH_ATTACHMENT,
        gl.RENDERBUFFER,
        this.resolveDepthRbo,
      );
      this.assertComplete("Single-sample");
    }

    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    this.ctx.bindFramebuffer(null);
  }

  /** Binds the render target so all subsequent draw calls render into this FBO. */
  bindForRendering(): void {
    const target = this.samples > 1 ? this.msaaFbo : this.resolveFbo;
    this.ctx.bindFramebuffer(target);
    this.ctx.gl.viewport(0, 0, this.pixelWidth, this.pixelHeight);
  }

  /**
   * Resolves multisampled samples down into `resolveTexture` via `gl.blitFramebuffer`.
   * After calling this, `this.resolveTexture` contains the crisp anti-aliased image.
   */
  resolve(): void {
    if (this.samples <= 1 || !this.msaaFbo) return;
    const gl = this.ctx.gl;

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.msaaFbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.resolveFbo);
    gl.blitFramebuffer(
      0,
      0,
      this.pixelWidth,
      this.pixelHeight,
      0,
      0,
      this.pixelWidth,
      this.pixelHeight,
      gl.COLOR_BUFFER_BIT,
      gl.NEAREST,
    );

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    this.ctx.syncFramebuffer(null);
  }

  /** Frees all GPU renderbuffers, textures, and framebuffer handles. */
  dispose(): void {
    const gl = this.ctx.gl;
    if (this.msaaFbo) gl.deleteFramebuffer(this.msaaFbo);
    if (this.msaaColorRbo) gl.deleteRenderbuffer(this.msaaColorRbo);
    if (this.msaaDepthRbo) gl.deleteRenderbuffer(this.msaaDepthRbo);
    if (this.resolveDepthRbo) gl.deleteRenderbuffer(this.resolveDepthRbo);
    gl.deleteFramebuffer(this.resolveFbo);
    gl.deleteTexture(this.resolveTexture);
  }

  private assertComplete(label: string): void {
    const gl = this.ctx.gl;
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error(`${label} Framebuffer incomplete (status: 0x${status.toString(16)})`);
    }
  }
}

// ============================================================================
// 3. Transform3D & Camera (Perspective / Orthographic Projection Control)
// ============================================================================

/**
 * 3D local transform for any shape.
 * All rotations start at 0 so shapes face straight toward the camera on the XY plane.
 */
export class Transform3D {
  x = 0;
  y = 0;
  z = 0;

  // Euler angles in degrees (matches Matrix4.rotate)
  rotationX = 0;
  rotationY = 0;
  rotationZ = 0;

  scaleX = 1;
  scaleY = 1;
  scaleZ = 1;

  private matrix = new Matrix4();

  /**
   * Composes Model = T * Rz * Ry * Rx * S.
   * Because Matrix4 post-multiplies, vertices are scaled first, rotated, then translated.
   */
  getMatrix(): Matrix4 {
    return this.matrix
      .setIdentity()
      .translate(this.x, this.y, this.z)
      .rotate(this.rotationZ, 0, 0, 1)
      .rotate(this.rotationY, 0, 1, 0)
      .rotate(this.rotationX, 1, 0, 0)
      .scale(this.scaleX, this.scaleY, this.scaleZ);
  }
}

export type ProjectionMode = "perspective" | "orthographic";

export interface CameraOptions {
  projection?: ProjectionMode;
  x?: number;
  y?: number;
  z?: number;
  rotationX?: number;
  rotationY?: number;
  rotationZ?: number;
  fov?: number;
  near?: number;
  far?: number;
  zoom?: number;
  orthoNear?: number;
  orthoFar?: number;
  target?: Vec3 | null;
}

/**
 * 3D Camera with switchable Perspective / Orthographic projection and optional lookAt target.
 * Starts at (0, 0, z) looking straight down -Z.
 */
export class Camera {
  projection: ProjectionMode;

  x: number;
  y: number;
  z: number;
  rotationX: number;
  rotationY: number;
  rotationZ: number;

  // Perspective parameters
  fov: number;
  near: number;
  far: number;

  // Orthographic parameters
  zoom: number;
  orthoNear: number;
  orthoFar: number;

  target: Vec3 | null;
  up: Vec3 = [0, 1, 0];

  private projectionMatrix = new Matrix4();
  private viewMatrix = new Matrix4();
  private viewProjMatrix = new Matrix4();

  constructor(options: CameraOptions = {}) {
    this.projection = options.projection ?? "perspective";
    this.fov = options.fov ?? 45;
    this.near = options.near ?? 0.1;
    this.far = options.far ?? 5000;
    this.zoom = options.zoom ?? 1;
    this.orthoNear = options.orthoNear ?? -5000;
    this.orthoFar = options.orthoFar ?? 5000;

    this.x = options.x ?? 0;
    this.y = options.y ?? 0;
    this.z = options.z ?? 724.264;
    this.rotationX = options.rotationX ?? 0;
    this.rotationY = options.rotationY ?? 0;
    this.rotationZ = options.rotationZ ?? 0;
    this.target = options.target ?? null;
  }

  /**
   * Sets `camera.z` so that at z = 0 in perspective mode, 1 world unit equals 1 CSS pixel.
   * Formula: z = (viewportHeight / 2) / tan(fov / 2).
   */
  fitViewportHeight(viewportHeight: number): this {
    const halfFovRad = ((this.fov * Math.PI) / 180) * 0.5;
    this.z = (viewportHeight * 0.5) / Math.tan(halfFovRad);
    return this;
  }

  setProjection(mode: ProjectionMode): this {
    this.projection = mode;
    return this;
  }

  setPerspective(fov = this.fov, near = this.near, far = this.far): this {
    this.projection = "perspective";
    this.fov = fov;
    this.near = near;
    this.far = far;
    return this;
  }

  setOrthographic(zoom = this.zoom, near = this.orthoNear, far = this.orthoFar): this {
    this.projection = "orthographic";
    this.zoom = zoom;
    this.orthoNear = near;
    this.orthoFar = far;
    return this;
  }

  /** Aims the camera at a 3D world point (overrides Euler rotation). */
  lookAt(x: number, y: number, z: number): this {
    this.target = [x, y, z];
    return this;
  }

  /** Reverts to free Euler rotation aiming straight down -Z when rotations are 0. */
  clearLookAt(): this {
    this.target = null;
    return this;
  }

  getProjectionMatrix(viewportWidth: number, viewportHeight: number): Matrix4 {
    if (this.projection === "orthographic") {
      const z = Math.max(this.zoom, 0.0001);
      const halfW = (viewportWidth * 0.5) / z;
      const halfH = (viewportHeight * 0.5) / z;
      return this.projectionMatrix.setOrtho(
        -halfW,
        halfW,
        -halfH,
        halfH,
        this.orthoNear,
        this.orthoFar,
      );
    }

    const aspect = viewportWidth / Math.max(viewportHeight, 1);
    return this.projectionMatrix.setPerspective(this.fov, aspect, this.near, this.far);
  }

  getViewMatrix(): Matrix4 {
    if (this.target) {
      return this.viewMatrix.setLookAt(
        this.x,
        this.y,
        this.z,
        this.target[0],
        this.target[1],
        this.target[2],
        this.up[0],
        this.up[1],
        this.up[2],
      );
    }

    // View matrix is the inverse of the camera's world transform
    return this.viewMatrix
      .setIdentity()
      .rotate(-this.rotationX, 1, 0, 0)
      .rotate(-this.rotationY, 0, 1, 0)
      .rotate(-this.rotationZ, 0, 0, 1)
      .translate(-this.x, -this.y, -this.z);
  }

  getViewProjection(viewportWidth: number, viewportHeight: number): Matrix4 {
    const proj = this.getProjectionMatrix(viewportWidth, viewportHeight);
    const view = this.getViewMatrix();
    return this.viewProjMatrix.set(proj).multiply(view);
  }
}

// ============================================================================
// 4. Shared GPU Resources & Shaders (Compiled & Uploaded Once Per GLContext)
// ============================================================================

/** Shared GLSL gradient evaluator included by SDF, Mesh, and Cube fragment shaders. */
const GRADIENT_GLSL = `
  uniform int uGradType;       // 0 = solid uFill, 1 = linear, 2 = radial
  uniform int uGradStopCount;
  uniform vec2 uGradFrom;
  uniform vec2 uGradTo;
  uniform float uGradRadius;
  uniform vec4 uGradColors[${MAX_GRADIENT_STOPS}];
  uniform float uGradOffsets[${MAX_GRADIENT_STOPS}];
  uniform vec4 uFill;

  vec4 evalFill(vec2 uv) {
    if (uGradType == 0 || uGradStopCount <= 0) {
      return uFill;
    }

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
        float localT = clamp((t - prevOff) / span, 0.0, 1.0);
        col = mix(uGradColors[i - 1], uGradColors[i], localT);
      }
    }
    return col;
  }
`;

/** Vertex shader shared by built-in and custom `ShaderPlane` instances. */
const SHADER_PLANE_VS = `#version 300 es
  layout(location = 0) in vec2 aPosition;
  uniform int uScreenSpace;
  uniform mat4 uMVP;
  uniform vec2 uSize;
  out vec2 vUV;

  void main() {
    vUV = aPosition + 0.5;
    if (uScreenSpace == 1) {
      // Fullscreen NDC quad [-1..1] ignores camera & transform
      gl_Position = vec4(aPosition * 2.0, 0.0, 1.0);
    } else {
      gl_Position = uMVP * vec4(aPosition * uSize, 0.0, 1.0);
    }
  }
`;

/**
 * Holds static GPU VAOs and compiled shader programs once per GLContext so
 * creating 1,000 shapes allocates zero duplicate shaders or quad buffers.
 */
class SharedResources {
  private static cache = new WeakMap<GLContext, SharedResources>();

  readonly quadVao: VertexArray;
  readonly cubeVao: VertexArray;
  readonly sdfProgram: Program;
  readonly meshProgram: Program;
  readonly cubeProgram: Program;
  readonly gridProgram: Program;
  readonly shaderArtProgram: Program;
  readonly presentProgram: Program;

  private constructor(ctx: GLContext) {
    // 1. Shared indexed unit XY quad [-0.5 .. 0.5] (4 vertices -> 6 indices)
    const quadVbo = ctx.buffer(
      "vertex",
      new Float32Array([-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5]),
    );
    const quadIbo = ctx.buffer("index", new Uint16Array([0, 1, 2, 0, 2, 3]));
    this.quadVao = ctx
      .vertexArray()
      .setAttribute(0, { buffer: quadVbo, size: 2 })
      .setIndexBuffer(quadIbo);

    // 2. Shared indexed unit Cube [-0.5 .. 0.5]^3: 24 vertices (pos3 + normal3 + uv2), 36 indices.
    //    24 vertices (4 per face) preserves sharp per-face normals and 0..1 face UVs.
    const cubeVertices = new Float32Array([
      // Front (+Z)
      -0.5, -0.5, 0.5, 0, 0, 1, 0, 0, 0.5, -0.5, 0.5, 0, 0, 1, 1, 0, 0.5, 0.5, 0.5, 0, 0, 1, 1, 1,
      -0.5, 0.5, 0.5, 0, 0, 1, 0, 1,
      // Back (-Z)
      0.5, -0.5, -0.5, 0, 0, -1, 0, 0, -0.5, -0.5, -0.5, 0, 0, -1, 1, 0, -0.5, 0.5, -0.5, 0, 0, -1,
      1, 1, 0.5, 0.5, -0.5, 0, 0, -1, 0, 1,
      // Top (+Y)
      -0.5, 0.5, 0.5, 0, 1, 0, 0, 0, 0.5, 0.5, 0.5, 0, 1, 0, 1, 0, 0.5, 0.5, -0.5, 0, 1, 0, 1, 1,
      -0.5, 0.5, -0.5, 0, 1, 0, 0, 1,
      // Bottom (-Y)
      -0.5, -0.5, -0.5, 0, -1, 0, 0, 0, 0.5, -0.5, -0.5, 0, -1, 0, 1, 0, 0.5, -0.5, 0.5, 0, -1, 0,
      1, 1, -0.5, -0.5, 0.5, 0, -1, 0, 0, 1,
      // Right (+X)
      0.5, -0.5, 0.5, 1, 0, 0, 0, 0, 0.5, -0.5, -0.5, 1, 0, 0, 1, 0, 0.5, 0.5, -0.5, 1, 0, 0, 1, 1,
      0.5, 0.5, 0.5, 1, 0, 0, 0, 1,
      // Left (-X)
      -0.5, -0.5, -0.5, -1, 0, 0, 0, 0, -0.5, -0.5, 0.5, -1, 0, 0, 1, 0, -0.5, 0.5, 0.5, -1, 0, 0,
      1, 1, -0.5, 0.5, -0.5, -1, 0, 0, 0, 1,
    ]);
    const cubeIndices = new Uint16Array([
      0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 8, 10, 11, 12, 13, 14, 12, 14, 15, 16, 17, 18,
      16, 18, 19, 20, 21, 22, 20, 22, 23,
    ]);
    const cubeVbo = ctx.buffer("vertex", cubeVertices);
    const cubeIbo = ctx.buffer("index", cubeIndices);
    const stride = 8 * 4; // 8 floats per vertex * 4 bytes per float = 32 bytes
    this.cubeVao = ctx
      .vertexArray()
      .setAttribute(0, { buffer: cubeVbo, size: 3, stride, offset: 0 })
      .setAttribute(1, { buffer: cubeVbo, size: 3, stride, offset: 3 * 4 })
      .setAttribute(2, { buffer: cubeVbo, size: 2, stride, offset: 6 * 4 })
      .setIndexBuffer(cubeIbo);

    // 3. Unified SDF program (Rect, Circle, Line) with fwidth screen-space anti-aliasing
    this.sdfProgram = ctx.program(
      `#version 300 es
      layout(location = 0) in vec2 aPosition;
      uniform mat4 uMVP;
      uniform vec2 uQuadSize;
      out vec2 vLocalPos;

      void main() {
        vLocalPos = aPosition * uQuadSize;
        gl_Position = uMVP * vec4(vLocalPos, 0.0, 1.0);
      }`,
      `#version 300 es
      precision highp float;

      in vec2 vLocalPos;
      uniform int uShapeType;   // 0 = Rect, 1 = Circle, 2 = Line
      uniform vec2 uSize;
      uniform float uRadius;
      uniform float uLineWidth;
      uniform vec2 uLineA;
      uniform vec2 uLineB;
      uniform vec4 uStroke;
      uniform float uOpacity;
      out vec4 fragColor;

      ${GRADIENT_GLSL}

      float sdRoundedBox(vec2 p, vec2 halfSize, float r) {
        float maxR = min(halfSize.x, halfSize.y);
        r = clamp(r, 0.0, maxR);
        vec2 q = abs(p) - halfSize + r;
        return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
      }

      float sdCircle(vec2 p, float r) {
        return length(p) - r;
      }

      float sdSegment(vec2 p, vec2 a, vec2 b, float thickness) {
        vec2 pa = p - a;
        vec2 ba = b - a;
        float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
        return length(pa - ba * h) - thickness * 0.5;
      }

      void main() {
        float d = 0.0;
        if (uShapeType == 0) {
          d = sdRoundedBox(vLocalPos, uSize * 0.5, uRadius);
        } else if (uShapeType == 1) {
          d = sdCircle(vLocalPos, uRadius);
        } else {
          d = sdSegment(vLocalPos, uLineA, uLineB, uLineWidth);
        }

        // Rotation-invariant Euclidean 1px screen-space AA half-width
        float aa = max(0.5 * length(vec2(dFdx(d), dFdy(d))), 0.0001);

        if (uShapeType == 2) {
          float mask = 1.0 - smoothstep(-aa, aa, d);
          float alpha = uStroke.a * mask * uOpacity;
          if (alpha <= 0.001) discard;
          fragColor = vec4(uStroke.rgb, alpha);
          return;
        }

        vec2 gradUV = vLocalPos / max(uSize, vec2(0.0001));
        vec4 fillSample = evalFill(gradUV);
        float fillMask = 1.0 - smoothstep(-aa, aa, d);
        float fillA = fillSample.a * fillMask;
        vec4 col = vec4(fillSample.rgb, fillA);

        if (uLineWidth > 0.0 && uStroke.a > 0.0) {
          // Centered stroke straddling d = 0 with Porter-Duff "stroke OVER fill"
          // (avoids bleeding the fill color into the outer anti-aliased stroke edge)
          float strokeDist = abs(d) - (uLineWidth * 0.5);
          float strokeMask = 1.0 - smoothstep(-aa, aa, strokeDist);
          float strokeA = uStroke.a * strokeMask;
          float outA = strokeA + fillA * (1.0 - strokeA);
          vec3 outRGB = outA > 0.0001
            ? (uStroke.rgb * strokeA + fillSample.rgb * fillA * (1.0 - strokeA)) / outA
            : vec3(0.0);
          col = vec4(outRGB, outA);
        }

        float finalAlpha = col.a * uOpacity;
        if (finalAlpha <= 0.001) discard;
        fragColor = vec4(col.rgb, finalAlpha);
      }`,
    );

    // 4. Mesh program (Triangle and custom vertex meshes, with barycentric edge stroke)
    this.meshProgram = ctx.program(
      `#version 300 es
      layout(location = 0) in vec3 aPosition;
      layout(location = 1) in vec2 aUV;
      layout(location = 2) in vec3 aBary;
      uniform mat4 uMVP;
      out vec2 vUV;
      out vec3 vBary;
      void main() {
        vUV = aUV;
        vBary = aBary;
        gl_Position = uMVP * vec4(aPosition, 1.0);
      }`,
      `#version 300 es
      precision highp float;
      in vec2 vUV;
      in vec3 vBary;
      uniform vec4 uStroke;
      uniform float uLineWidth;
      uniform float uOpacity;
      out vec4 fragColor;
      ${GRADIENT_GLSL}
      void main() {
        vec4 fillSample = evalFill(vUV);
        vec3 outRGB = fillSample.rgb;
        float outA = fillSample.a;

        if (uLineWidth > 0.0 && uStroke.a > 0.0) {
          vec3 fw = vec3(
            max(length(vec2(dFdx(vBary.x), dFdy(vBary.x))), 0.0001),
            max(length(vec2(dFdx(vBary.y), dFdy(vBary.y))), 0.0001),
            max(length(vec2(dFdx(vBary.z), dFdy(vBary.z))), 0.0001)
          );
          vec3 edgePx = vBary / fw;
          float d = min(min(edgePx.x, edgePx.y), edgePx.z);
          float strokeMask = 1.0 - smoothstep(uLineWidth - 0.5, uLineWidth + 0.5, d);
          float strokeA = uStroke.a * strokeMask;
          outA = strokeA + fillSample.a * (1.0 - strokeA);
          outRGB = outA > 0.0001
            ? (uStroke.rgb * strokeA + fillSample.rgb * fillSample.a * (1.0 - strokeA)) / outA
            : vec3(0.0);
        }

        float finalAlpha = outA * uOpacity;
        if (finalAlpha <= 0.001) discard;
        fragColor = vec4(outRGB, finalAlpha);
      }`,
    );

    // 5. Lit 3D Cube program with gradient fill and anti-aliased edge highlights
    this.cubeProgram = ctx.program(
      `#version 300 es
      layout(location = 0) in vec3 aPosition;
      layout(location = 1) in vec3 aNormal;
      layout(location = 2) in vec2 aUV;

      uniform mat4 uMVP;
      uniform mat4 uNormalMatrix;
      uniform vec3 uDimensions;

      out vec3 vNormal;
      out vec2 vUV;

      void main() {
        vNormal = normalize(mat3(uNormalMatrix) * aNormal);
        vUV = aUV;
        gl_Position = uMVP * vec4(aPosition * uDimensions, 1.0);
      }`,
      `#version 300 es
      precision highp float;

      in vec3 vNormal;
      in vec2 vUV;

      uniform vec4 uStroke;
      uniform float uEdgeWidth;
      uniform float uOpacity;

      out vec4 fragColor;

      ${GRADIENT_GLSL}

      void main() {
        vec3 n = normalize(vNormal);
        vec3 lightDir = normalize(vec3(0.45, 0.75, 0.9));
        float diffuse = max(dot(n, lightDir), 0.0);
        float shade = 0.42 + 0.58 * diffuse;

        vec4 fillSample = evalFill(vUV - 0.5);
        vec3 baseColor = fillSample.rgb * shade;
        float alpha = fillSample.a;

        if (uEdgeWidth > 0.0 && uStroke.a > 0.0) {
          // Euclidean pixel-space derivative prevents 1.414x stroke swelling at 45deg angles
          vec2 fw = vec2(
            max(length(vec2(dFdx(vUV.x), dFdy(vUV.x))), 0.0001),
            max(length(vec2(dFdx(vUV.y), dFdy(vUV.y))), 0.0001)
          );
          vec2 edgePx = min(vUV, 1.0 - vUV) / fw;
          float d = min(edgePx.x, edgePx.y);
          float edgeMask = 1.0 - smoothstep(uEdgeWidth - 0.5, uEdgeWidth + 0.5, d);
          float edgeA = uStroke.a * edgeMask;
          baseColor = mix(baseColor, uStroke.rgb, edgeA);
          alpha = max(alpha, edgeA);
        }

        float finalAlpha = alpha * uOpacity;
        if (finalAlpha <= 0.001) discard;
        fragColor = vec4(baseColor, finalAlpha);
      }`,
    );

    // 6. Procedural anti-aliased 3D GridFloor program (lies on XZ plane)
    this.gridProgram = ctx.program(
      `#version 300 es
      layout(location = 0) in vec2 aPosition;
      uniform mat4 uMVP;
      uniform float uGridSize;
      out vec2 vWorldXZ;

      void main() {
        vWorldXZ = aPosition * uGridSize;
        gl_Position = uMVP * vec4(vWorldXZ.x, 0.0, vWorldXZ.y, 1.0);
      }`,
      `#version 300 es
      precision highp float;

      in vec2 vWorldXZ;
      uniform float uCellSize;
      uniform float uMajorEvery;
      uniform float uFadeRadius;
      uniform vec4 uMinorColor;
      uniform vec4 uMajorColor;
      uniform vec4 uAxisXColor;
      uniform vec4 uAxisZColor;
      uniform float uOpacity;

      out vec4 fragColor;

      // Moire-free anti-aliased grid factor (fades cleanly before Nyquist aliasing / ghost lines)
      float gridFactor(vec2 coord, float spacing, float thickness) {
        vec2 p = coord / spacing;
        vec2 fw = max(fwidth(p), vec2(0.0001));
        vec2 distToLine = abs(fract(p - 0.5) - 0.5);
        vec2 halfWidth = 0.5 * thickness * fw;
        vec2 lines = 1.0 - smoothstep(halfWidth - 0.5 * fw, halfWidth + 0.5 * fw, distToLine);
        // Fade out sub-pixel cells smoothly before Nyquist aliasing causes moire / ghost bands
        float antiMoire = 1.0 - smoothstep(0.2, 0.5, max(fw.x, fw.y));
        return max(lines.x, lines.y) * antiMoire;
      }

      void main() {
        float minor = gridFactor(vWorldXZ, uCellSize, 1.0);
        float major = gridFactor(vWorldXZ, uCellSize * uMajorEvery, 1.4);

        // Modulate alpha only (never multiply rgb by coverage, which causes dark ghost halos)
        vec4 col = vec4(uMinorColor.rgb, uMinorColor.a * minor);
        if (major > 0.0) {
          float ma = uMajorColor.a * major;
          col = vec4(mix(col.rgb, uMajorColor.rgb, ma), max(col.a, ma));
        }

        // Highlight world X and Z axes
        vec2 axisFW = max(fwidth(vWorldXZ), vec2(0.0001));
        float zAxis = (1.0 - smoothstep(0.8, 2.0, abs(vWorldXZ.x) / axisFW.x)) * (1.0 - smoothstep(10.0, 40.0, axisFW.x));
        float xAxis = (1.0 - smoothstep(0.8, 2.0, abs(vWorldXZ.y) / axisFW.y)) * (1.0 - smoothstep(10.0, 40.0, axisFW.y));
        if (zAxis > 0.0) {
          float za = uAxisZColor.a * zAxis;
          col = vec4(mix(col.rgb, uAxisZColor.rgb, za), max(col.a, za));
        }
        if (xAxis > 0.0) {
          float xa = uAxisXColor.a * xAxis;
          col = vec4(mix(col.rgb, uAxisXColor.rgb, xa), max(col.a, xa));
        }

        float dist = length(vWorldXZ);
        float fade = 1.0 - smoothstep(uFadeRadius * 0.45, uFadeRadius, dist);
        float alpha = col.a * fade * uOpacity;
        if (alpha <= 0.001) discard;

        fragColor = vec4(col.rgb, alpha);
      }`,
    );

    // 7. Procedural Shader Art Background Plane program (3D or screen-space)
    this.shaderArtProgram = ctx.program(
      SHADER_PLANE_VS,
      `#version 300 es
      precision highp float;

      in vec2 vUV;
      uniform float uTime;
      uniform float uPatternScale;
      uniform vec2 uResolution;
      uniform vec4 uColorA;
      uniform vec4 uColorB;
      uniform vec4 uColorC;
      uniform float uOpacity;
      out vec4 fragColor;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float val = 0.0;
        float amp = 0.5;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 4; i++) {
          val += amp * noise(p);
          p = rot * p * 2.03;
          amp *= 0.5;
        }
        return val;
      }

      void main() {
        float aspect = uResolution.x / max(uResolution.y, 1.0);
        vec2 p = (vUV - 0.5) * vec2(aspect, 1.0) * uPatternScale;

        float q = fbm(p + vec2(uTime * 0.12, -uTime * 0.08));
        float r = fbm(p + 2.2 * vec2(q) + vec2(-uTime * 0.09, uTime * 0.14));

        vec3 col = mix(uColorA.rgb, uColorB.rgb, smoothstep(0.15, 0.85, q));
        col = mix(col, uColorC.rgb, smoothstep(0.35, 0.9, r) * 0.75);

        float vig = 1.0 - smoothstep(0.35, 0.95, length(vUV - 0.5));
        col *= 0.72 + 0.28 * vig;

        fragColor = vec4(col, uOpacity);
      }`,
    );

    // 8. Fullscreen texture copy shader used to present the MSAA-resolved FBO texture to screen
    this.presentProgram = ctx.program(
      `#version 300 es
      layout(location = 0) in vec2 aPosition;
      out vec2 vUV;
      void main() {
        vUV = aPosition + 0.5;
        gl_Position = vec4(aPosition * 2.0, 0.0, 1.0);
      }`,
      `#version 300 es
      precision highp float;
      in vec2 vUV;
      uniform sampler2D uTexture;
      out vec4 fragColor;
      void main() {
        fragColor = texture(uTexture, vUV);
      }`,
    );
  }

  static for(ctx: GLContext): SharedResources {
    let res = this.cache.get(ctx);
    if (!res) {
      res = new SharedResources(ctx);
      this.cache.set(ctx, res);
    }
    return res;
  }
}

// ============================================================================
// 5. 3D Shapes (Flat on XY by default, rotatable on X/Y/Z)
// ============================================================================

export interface ShapeOptions {
  x?: number;
  y?: number;
  z?: number;
  rotationX?: number;
  rotationY?: number;
  rotationZ?: number;
  /** Shorthand alias for `rotationZ`. */
  rotation?: number;
  scale?: number | Vec3;
  fill?: FillStyle;
  stroke?: ColorInput;
  lineWidth?: number;
  opacity?: number;
  visible?: boolean;
}

export abstract class Shape {
  readonly transform = new Transform3D();
  fill: RGBA | Gradient;
  stroke: RGBA;
  lineWidth: number;
  opacity: number;
  visible: boolean;

  constructor(options: ShapeOptions = {}) {
    this.transform.x = options.x ?? 0;
    this.transform.y = options.y ?? 0;
    this.transform.z = options.z ?? 0;
    this.transform.rotationX = options.rotationX ?? 0;
    this.transform.rotationY = options.rotationY ?? 0;
    this.transform.rotationZ = options.rotationZ ?? options.rotation ?? 0;

    if (typeof options.scale === "number") {
      this.transform.scaleX = options.scale;
      this.transform.scaleY = options.scale;
      this.transform.scaleZ = options.scale;
    } else if (options.scale) {
      this.transform.scaleX = options.scale[0];
      this.transform.scaleY = options.scale[1];
      this.transform.scaleZ = options.scale[2];
    }

    this.fill =
      options.fill instanceof Gradient ? options.fill : parseColor(options.fill ?? [1, 1, 1, 1]);
    this.stroke = options.stroke ? parseColor(options.stroke) : [0, 0, 0, 0];
    this.lineWidth = options.lineWidth ?? 0;
    this.opacity = options.opacity ?? 1;
    this.visible = options.visible ?? true;
  }

  /** Determines whether Renderer3D draws this shape in Pass 1 (opaque) or Pass 2 (alpha-sorted). */
  isTransparent(): boolean {
    const fillHasAlpha =
      this.fill instanceof Gradient ? this.fill.hasTransparency() : this.fill[3] < 1;
    return this.opacity < 1 || fillHasAlpha || (this.lineWidth > 0 && this.stroke[3] < 1);
  }

  abstract draw(ctx: GLContext, model: Matrix4, viewProj: Matrix4): void;
}

export interface RectOptions extends ShapeOptions {
  width?: number;
  height?: number;
  radius?: number;
}

/** SDF-based rounded rectangle with fill/gradient, border stroke, and crisp fwidth AA. */
export class Rect extends Shape {
  width: number;
  height: number;
  radius: number;
  private mvp = new Matrix4();

  constructor(options: RectOptions = {}) {
    super(options);
    this.width = options.width ?? 100;
    this.height = options.height ?? 100;
    this.radius = options.radius ?? 0;
  }

  draw(ctx: GLContext, model: Matrix4, viewProj: Matrix4): void {
    const res = SharedResources.for(ctx);
    const pad = this.lineWidth + 4; // Expand quad bounds slightly so outer stroke/AA isn't clipped
    this.mvp.set(viewProj).multiply(model);

    res.sdfProgram.use();
    res.sdfProgram.setUniforms({
      uMVP: this.mvp,
      uShapeType: 0,
      uQuadSize: [this.width + pad, this.height + pad],
      uSize: [this.width, this.height],
      uRadius: this.radius,
      uLineWidth: this.lineWidth,
      uStroke: this.stroke,
      uOpacity: this.opacity,
      ...fillToUniforms(this.fill),
    });
    res.quadVao.bind();
    ctx.gl.drawElements(ctx.gl.TRIANGLES, 6, ctx.gl.UNSIGNED_SHORT, 0);
  }
}

export interface CircleOptions extends ShapeOptions {
  radius?: number;
}

/** SDF-based circle with fill/gradient, border stroke, and crisp fwidth AA. */
export class Circle extends Shape {
  radius: number;
  private mvp = new Matrix4();

  constructor(options: CircleOptions = {}) {
    super(options);
    this.radius = options.radius ?? 50;
  }

  draw(ctx: GLContext, model: Matrix4, viewProj: Matrix4): void {
    const res = SharedResources.for(ctx);
    const quadSize = this.radius * 2 + this.lineWidth + 4;
    this.mvp.set(viewProj).multiply(model);

    res.sdfProgram.use();
    res.sdfProgram.setUniforms({
      uMVP: this.mvp,
      uShapeType: 1,
      uQuadSize: [quadSize, quadSize],
      uSize: [this.radius * 2, this.radius * 2],
      uRadius: this.radius,
      uLineWidth: this.lineWidth,
      uStroke: this.stroke,
      uOpacity: this.opacity,
      ...fillToUniforms(this.fill),
    });
    res.quadVao.bind();
    ctx.gl.drawElements(ctx.gl.TRIANGLES, 6, ctx.gl.UNSIGNED_SHORT, 0);
  }
}

export interface LineOptions extends ShapeOptions {
  from?: Vec2;
  to?: Vec2;
}

/** SDF capsule line segment from `from` to `to` with rounded caps and configurable thickness. */
export class Line extends Shape {
  from: Vec2;
  to: Vec2;
  private mvp = new Matrix4();

  constructor(options: LineOptions = {}) {
    super({
      ...options,
      stroke:
        options.stroke ??
        (options.fill instanceof Gradient ? "#ffffff" : options.fill) ??
        "#ffffff",
      lineWidth: options.lineWidth ?? 4,
    });
    this.from = options.from ?? [-50, 0];
    this.to = options.to ?? [50, 0];
  }

  draw(ctx: GLContext, model: Matrix4, viewProj: Matrix4): void {
    const res = SharedResources.for(ctx);
    const minX = Math.min(this.from[0], this.to[0]);
    const maxX = Math.max(this.from[0], this.to[0]);
    const minY = Math.min(this.from[1], this.to[1]);
    const maxY = Math.max(this.from[1], this.to[1]);

    // Center the quad at the midpoint between `from` and `to`
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const pad = this.lineWidth + 4;

    this.mvp.set(viewProj).multiply(model).translate(cx, cy, 0);

    res.sdfProgram.use();
    res.sdfProgram.setUniforms({
      uMVP: this.mvp,
      uShapeType: 2,
      uQuadSize: [maxX - minX + pad, maxY - minY + pad],
      uLineWidth: this.lineWidth,
      uLineA: [this.from[0] - cx, this.from[1] - cy],
      uLineB: [this.to[0] - cx, this.to[1] - cy],
      uStroke: this.stroke,
      uOpacity: this.opacity,
    });
    res.quadVao.bind();
    ctx.gl.drawElements(ctx.gl.TRIANGLES, 6, ctx.gl.UNSIGNED_SHORT, 0);
  }
}

export interface TriangleOptions extends ShapeOptions {
  width?: number;
  height?: number;
}

/** Mesh-based triangle (whose geometric edges benefit directly from MSAAFramebuffer). */
export class Triangle extends Shape {
  width: number;
  height: number;
  private vaoCache = new WeakMap<GLContext, VertexArray>();
  private mvp = new Matrix4();

  constructor(options: TriangleOptions = {}) {
    super(options);
    this.width = options.width ?? 100;
    this.height = options.height ?? 100;
  }

  draw(ctx: GLContext, model: Matrix4, viewProj: Matrix4): void {
    let vao = this.vaoCache.get(ctx);
    if (!vao) {
      const hw = this.width * 0.5;
      const hh = this.height * 0.5;
      // Interleaved: position (3) + uv (2) + barycentric (3) = 8 floats per vertex
      const vbo = ctx.buffer(
        "vertex",
        new Float32Array([
          -hw, -hh, 0, -0.5, -0.5, 1, 0, 0,
           hw, -hh, 0,  0.5, -0.5, 0, 1, 0,
            0,  hh, 0,  0.0,  0.5, 0, 0, 1,
        ]),
      );
      const stride = 8 * 4;
      vao = ctx
        .vertexArray()
        .setAttribute(0, { buffer: vbo, size: 3, stride, offset: 0 })
        .setAttribute(1, { buffer: vbo, size: 2, stride, offset: 3 * 4 })
        .setAttribute(2, { buffer: vbo, size: 3, stride, offset: 5 * 4 });
      this.vaoCache.set(ctx, vao);
    }

    const res = SharedResources.for(ctx);
    this.mvp.set(viewProj).multiply(model);
    res.meshProgram.use();
    res.meshProgram.setUniforms({
      uMVP: this.mvp,
      uStroke: this.stroke,
      uLineWidth: this.lineWidth,
      uOpacity: this.opacity,
      ...fillToUniforms(this.fill),
    });
    vao.bind();
    ctx.gl.drawArrays(ctx.gl.TRIANGLES, 0, 3);
  }
}

export interface CubeOptions extends ShapeOptions {
  width?: number;
  height?: number;
  depth?: number;
  size?: number;
}

/** 3D Cube / Box with directional lighting, gradient fill, and anti-aliased edge outline. */
export class Cube extends Shape {
  width: number;
  height: number;
  depth: number;
  private mvp = new Matrix4();
  private normalMatrix = new Matrix4();

  constructor(options: CubeOptions = {}) {
    super({
      ...options,
      stroke: options.stroke ?? "#ffffff",
      lineWidth: options.lineWidth ?? 1.5,
    });
    this.width = options.width ?? options.size ?? 120;
    this.height = options.height ?? options.size ?? 120;
    this.depth = options.depth ?? options.size ?? 120;
  }

  draw(ctx: GLContext, model: Matrix4, viewProj: Matrix4): void {
    const res = SharedResources.for(ctx);
    this.mvp.set(viewProj).multiply(model);
    // Normal matrix = transpose(inverse(model)) keeps lighting valid under non-uniform scaling
    this.normalMatrix.setInverseOf(model).transpose();

    res.cubeProgram.use();
    res.cubeProgram.setUniforms({
      uMVP: this.mvp,
      uNormalMatrix: this.normalMatrix,
      uDimensions: [this.width, this.height, this.depth],
      uStroke: this.stroke,
      uEdgeWidth: this.lineWidth,
      uOpacity: this.opacity,
      ...fillToUniforms(this.fill),
    });
    res.cubeVao.bind();
    ctx.gl.drawElements(ctx.gl.TRIANGLES, 36, ctx.gl.UNSIGNED_SHORT, 0);
  }
}

export interface GridFloorOptions extends ShapeOptions {
  size?: number;
  cellSize?: number;
  majorEvery?: number;
  fadeRadius?: number;
  minorColor?: ColorInput;
  majorColor?: ColorInput;
  axisXColor?: ColorInput;
  axisZColor?: ColorInput;
}

/** Procedural anti-aliased 3D grid floor lying on the XZ plane in local space. */
export class GridFloor extends Shape {
  size: number;
  cellSize: number;
  majorEvery: number;
  fadeRadius: number;
  minorColor: RGBA;
  majorColor: RGBA;
  axisXColor: RGBA;
  axisZColor: RGBA;
  private mvp = new Matrix4();

  constructor(options: GridFloorOptions = {}) {
    super(options);
    this.size = options.size ?? 2400;
    this.cellSize = options.cellSize ?? 50;
    this.majorEvery = options.majorEvery ?? 4;
    this.fadeRadius = options.fadeRadius ?? this.size * 0.48;
    this.minorColor = parseColor(options.minorColor ?? [148, 163, 184, 55]);
    this.majorColor = parseColor(options.majorColor ?? [148, 163, 184, 120]);
    this.axisXColor = parseColor(options.axisXColor ?? "#ef4444");
    this.axisZColor = parseColor(options.axisZColor ?? "#3b82f6");
  }

  override isTransparent(): boolean {
    return true;
  }

  draw(ctx: GLContext, model: Matrix4, viewProj: Matrix4): void {
    const res = SharedResources.for(ctx);
    this.mvp.set(viewProj).multiply(model);

    res.gridProgram.use();
    res.gridProgram.setUniforms({
      uMVP: this.mvp,
      uGridSize: this.size,
      uCellSize: this.cellSize,
      uMajorEvery: this.majorEvery,
      uFadeRadius: this.fadeRadius,
      uMinorColor: this.minorColor,
      uMajorColor: this.majorColor,
      uAxisXColor: this.axisXColor,
      uAxisZColor: this.axisZColor,
      uOpacity: this.opacity,
    });
    res.quadVao.bind();
    ctx.gl.drawElements(ctx.gl.TRIANGLES, 6, ctx.gl.UNSIGNED_SHORT, 0);
  }
}

export interface ShaderPlaneOptions extends ShapeOptions {
  width?: number;
  height?: number;
  /** When true, renders behind all 3D shapes as a fullscreen viewport backdrop. */
  screenSpace?: boolean;
  time?: number;
  patternScale?: number;
  colorA?: ColorInput;
  colorB?: ColorInput;
  colorC?: ColorInput;
  /** Optional custom fragment shader (receives `in vec2 vUV`, `uTime`, `uResolution`, `uOpacity`). */
  fragment?: string;
  uniforms?: Record<string, UniformValue>;
}

/**
 * Background / Shader Art Plane: works either as a 3D plane or a fullscreen backdrop.
 */
export class ShaderPlane extends Shape {
  width: number;
  height: number;
  screenSpace: boolean;
  time: number;
  patternScale: number;
  colorA: RGBA;
  colorB: RGBA;
  colorC: RGBA;
  fragment?: string;
  uniforms: Record<string, UniformValue>;

  private customPrograms = new WeakMap<GLContext, Program>();
  private mvp = new Matrix4();

  constructor(options: ShaderPlaneOptions = {}) {
    super(options);
    this.width = options.width ?? 1920;
    this.height = options.height ?? 1080;
    this.screenSpace = options.screenSpace ?? false;
    this.time = options.time ?? 1.5;
    this.patternScale = options.patternScale ?? 2.6;
    this.colorA = parseColor(options.colorA ?? "#090d1a");
    this.colorB = parseColor(options.colorB ?? "#1e1b4b");
    this.colorC = parseColor(options.colorC ?? "#0ea5e9");
    this.fragment = options.fragment;
    this.uniforms = options.uniforms ?? {};
  }

  override isTransparent(): boolean {
    return this.opacity < 1;
  }

  private getProgram(ctx: GLContext): Program {
    if (!this.fragment) {
      return SharedResources.for(ctx).shaderArtProgram;
    }
    let prog = this.customPrograms.get(ctx);
    if (!prog) {
      prog = ctx.program(SHADER_PLANE_VS, this.fragment);
      this.customPrograms.set(ctx, prog);
    }
    return prog;
  }

  draw(ctx: GLContext, model: Matrix4, viewProj: Matrix4): void {
    const res = SharedResources.for(ctx);
    const prog = this.getProgram(ctx);
    this.mvp.set(viewProj).multiply(model);

    prog.use();
    prog.setUniforms({
      uScreenSpace: this.screenSpace ? 1 : 0,
      uMVP: this.mvp,
      uSize: [this.width, this.height],
      uResolution: this.screenSpace ? [ctx.width, ctx.height] : [this.width, this.height],
      uTime: this.time,
      uPatternScale: this.patternScale,
      uColorA: this.colorA,
      uColorB: this.colorB,
      uColorC: this.colorC,
      uOpacity: this.opacity,
      ...this.uniforms,
    });
    res.quadVao.bind();
    ctx.gl.drawElements(ctx.gl.TRIANGLES, 6, ctx.gl.UNSIGNED_SHORT, 0);
  }
}

// ============================================================================
// 6. Scene & Renderer3D (3-Pass Pipeline + Optional Hardware MSAA Framebuffer)
// ============================================================================

export class Scene {
  readonly shapes: Shape[] = [];
  background: RGBA = [0.06, 0.07, 0.1, 1];

  add(...shapes: Shape[]): this {
    this.shapes.push(...shapes);
    return this;
  }

  remove(shape: Shape): this {
    const idx = this.shapes.indexOf(shape);
    if (idx !== -1) this.shapes.splice(idx, 1);
    return this;
  }
}

export interface Renderer3DOptions {
  /** Hardware MSAA samples inside the offscreen framebuffer (0 = draw directly to canvas). */
  msaaSamples?: number;
}

export class Renderer3D {
  private msaaFbo: MSAAFramebuffer | null;

  constructor(
    private ctx: GLContext,
    options: Renderer3DOptions = {},
  ) {
    const samples = options.msaaSamples ?? 4;
    this.msaaFbo = samples > 0 ? ctx.msaaFramebuffer(samples) : null;
  }

  render(scene: Scene, camera = new Camera()): void {
    // 1. Bind offscreen MSAA framebuffer (or draw straight to default canvas if disabled)
    if (this.msaaFbo) {
      this.msaaFbo.ensureSize(this.ctx.pixelWidth, this.ctx.pixelHeight);
      this.msaaFbo.bindForRendering();
    } else {
      this.ctx.bindFramebuffer(null);
      this.ctx.gl.viewport(0, 0, this.ctx.pixelWidth, this.ctx.pixelHeight);
    }

    this.ctx.setBlend("alpha");
    this.ctx.setCullFace("none");
    this.ctx.clear(scene.background);

    const view = camera.getViewMatrix();
    const viewProj = camera.getViewProjection(this.ctx.width, this.ctx.height);

    const entries = scene.shapes
      .filter((s) => s.visible && s.opacity > 0)
      .map((shape) => {
        const model = shape.transform.getMatrix();
        const ve = view.elements;
        const me = model.elements;
        // View-space Z of shape origin (more negative = farther from camera)
        const viewZ = ve[2] * me[12] + ve[6] * me[13] + ve[10] * me[14] + ve[14];
        const isBackdrop = shape instanceof ShaderPlane && shape.screenSpace;
        return {
          shape,
          model,
          viewZ,
          isBackdrop,
          transparent: shape.isTransparent(),
        };
      });

    // Pass 0: Screen-space backdrop planes (always behind everything, depth off)
    this.ctx.setDepthTest(false);
    this.ctx.setDepthWrite(false);
    for (const item of entries) {
      if (item.isBackdrop) {
        item.shape.draw(this.ctx, item.model, viewProj);
      }
    }

    // Pass 1: Opaque 3D objects (depth test & depth writes ON)
    this.ctx.setDepthTest(true);
    this.ctx.setDepthWrite(true);
    for (const item of entries) {
      if (!item.isBackdrop && !item.transparent) {
        item.shape.draw(this.ctx, item.model, viewProj);
      }
    }

    // Pass 2: Transparent / SDF / Grid objects (sorted back-to-front, depth writes OFF)
    this.ctx.setDepthWrite(false);
    const transparent = entries
      .filter((e) => !e.isBackdrop && e.transparent)
      .sort((a, b) => a.viewZ - b.viewZ);
    for (const item of transparent) {
      item.shape.draw(this.ctx, item.model, viewProj);
    }
    this.ctx.setDepthWrite(true);

    // 2. Resolve MSAA samples -> single-sample texture, then present onto the canvas
    if (this.msaaFbo) {
      this.msaaFbo.resolve();
      this.presentToCanvas(this.msaaFbo.resolveTexture);
    }
  }

  /** Draws the resolved anti-aliased FBO texture onto the default canvas backbuffer. */
  private presentToCanvas(texture: WebGLTexture): void {
    const gl = this.ctx.gl;
    const res = SharedResources.for(this.ctx);

    this.ctx.bindFramebuffer(null);
    gl.viewport(0, 0, this.ctx.pixelWidth, this.ctx.pixelHeight);
    this.ctx.setDepthTest(false);
    this.ctx.setDepthWrite(false);
    this.ctx.setBlend("none"); // Straight copy from resolved FBO texture to canvas

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);

    res.presentProgram.use();
    res.presentProgram.setUniform("uTexture", 0);
    res.quadVao.bind();
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);

    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  dispose(): void {
    this.msaaFbo?.dispose();
  }
}

// ============================================================================
// 7. Example Usage
// ============================================================================

export function run3DDrawingReference(): void {
  const ctx = new GLContext("#beast-canvas");
  ctx.resize(1920, 1080);

  const scene = new Scene();

  // Camera starts looking straight down -Z; supports "perspective" | "orthographic"
  const camera = new Camera({ projection: "perspective", fov: 45 });
  camera.fitViewportHeight(ctx.height);

  const backdrop = new ShaderPlane({
    screenSpace: true,
    time: 2.2,
    patternScale: 2.8,
    colorA: "#070b14",
    colorB: "#1e1b4b",
    colorC: "#0284c7",
  });

  const floor = new GridFloor({
    y: -240,
    size: 5000,
    cellSize: 50,
    majorEvery: 10,
  });

  const cube = new Cube({
    x: 0,
    y: 0,
    z: 0,
    size: 130,
    rotationY: 45,
    fill: new LinearGradient({
      angle: 135,
      stops: [
        { offset: 0, color: "#3b82f6" },
        { offset: 0.5, color: "#8b5cf6" },
        { offset: 1, color: "#ec4899" },
      ],
    }),
    stroke: "#bfdbfe",
    lineWidth: 1.8,
  });

  const card = new Rect({
    x: -230,
    y: 40,
    z: -40,
    width: 180,
    height: 120,
    radius: 20,
    rotationZ: -8,
    fill: new LinearGradient({
      angle: 45,
      stops: [
        { offset: 0, color: "#06b6d4" },
        { offset: 1, color: "#10b981" },
      ],
    }),
    stroke: "#a7f3d0",
    lineWidth: 3,
  });

  const badge = new Circle({
    x: 230,
    y: 60,
    z: 40,
    radius: 56,
    fill: new RadialGradient({
      center: [-0.15, 0.15],
      radius: 0.65,
      stops: [
        { offset: 0, color: "#fde047" },
        { offset: 1, color: [244, 63, 94, 225] },
      ],
    }),
    stroke: "#ffffff",
    lineWidth: 4,
  });

  const tri = new Triangle({
    x: 0,
    y: -140,
    z: -30,
    width: 120,
    height: 95,
    rotationZ: 12,
    fill: "#22c55e",
    opacity: 0.9,
  });

  const connector = new Line({
    from: [-230, 40],
    to: [230, 60],
    z: -10,
    stroke: "#facc15",
    lineWidth: 5,
  });

  scene.add(floor, card, cube, badge, tri, connector);

  // Uses 4x hardware MSAA framebuffer -> resolve texture -> screen present
  const renderer = new Renderer3D(ctx, { msaaSamples: 4 });

  // Simple requestAnimationFrame loop: mutate shape/camera properties and redraw
  let lastTime = performance.now();
  let elapsed = 0;

  function tick(now: number): void {
    const dt = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;
    elapsed += dt;

    backdrop.time = elapsed;
    cube.transform.rotationY += 45 * dt;
    cube.transform.rotationX = Math.sin(elapsed) * 20;
    card.transform.y = 40 + Math.sin(elapsed * 2) * 25;
    badge.radius = 56 + Math.sin(elapsed * 3) * 8;

    camera.x = Math.sin(elapsed * 0.5) * 220;
    camera.y = 120;
    camera.lookAt(0, 0, 0);

    renderer.render(scene, camera);
    requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);
}

if (typeof document !== "undefined" && document.getElementById("beast-canvas")) {
  run3DDrawingReference();
}
