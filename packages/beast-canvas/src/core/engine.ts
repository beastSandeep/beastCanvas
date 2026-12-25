import { Renderer, RendererOptions } from "../renderer/Renderer";
import { WebGPURenderer } from "../renderer/WebGPURenderer";
import { Camera } from "../renderer/Camera";
import { Scene } from "../scene/Scene";
import { ActiveBackend, GraphicsBackend } from "../types";
import { GLContext, GLContextOptions } from "./GLContext";
import { isWebGPUSupported, WebGPUContext, WebGPUContextOptions } from "./WebGPUContext";

export interface BackendOptions {
  /** Backend preference: `"webgl2"` (default full-feature engine), `"webgpu"` (WGSL), or `"auto"` (WebGPU with WebGL2 fallback). */
  backend?: GraphicsBackend;
  webgl2?: GLContextOptions & RendererOptions;
  webgpu?: WebGPUContextOptions;
}

export type BackendInstance =
  | { kind: "webgl2"; ctx: GLContext; renderer: Renderer }
  | { kind: "webgpu"; ctx: WebGPUContext; renderer: WebGPURenderer };

/** Resolves a `GraphicsBackend` preference synchronously to `"webgl2"` or `"webgpu"`. */
export function resolveBackend(preference: GraphicsBackend = "webgl2"): ActiveBackend {
  if (preference === "webgpu") return "webgpu";
  if (preference === "auto") return isWebGPUSupported() ? "webgpu" : "webgl2";
  return "webgl2";
}

/**
 * Creates either a **WebGL2** or **WebGPU** rendering backend (or automatically selects
 * WebGPU with graceful WebGL2 fallback when `backend: "auto"`).
 */
export async function createBackend(
  target: HTMLCanvasElement | string,
  options: BackendOptions = {},
): Promise<BackendInstance> {
  const pref = options.backend ?? "webgl2";
  const wantGPU = pref === "webgpu" || (pref === "auto" && isWebGPUSupported());

  if (wantGPU) {
    try {
      const ctx = await WebGPUContext.create(target, options.webgpu);
      const renderer = new WebGPURenderer(ctx);
      return { kind: "webgpu", ctx, renderer };
    } catch (err) {
      if (pref === "webgpu") throw err;
    }
  }

  const ctx = new GLContext(target, options.webgl2);
  const renderer = new Renderer(ctx, options.webgl2);
  return { kind: "webgl2", ctx, renderer };
}

export interface EngineStats {
  backend: ActiveBackend;
  drawCalls: number;
  lastFrameMs: number;
  skippedShapes: number;
}

/** Minimal backend-agnostic surface shared by `GLContext` (WebGL2) and `WebGPUContext`. */
export interface RenderBackendContext {
  readonly canvas: HTMLCanvasElement;
  readonly width: number;
  readonly height: number;
  readonly pixelWidth: number;
  readonly pixelHeight: number;
  resize(width: number, height: number, dpr?: number): void;
  dispose(): void;
}

export interface CreateEngineOptions extends BackendOptions {
  /** Logical canvas width in CSS pixels. @default 800 */
  width?: number;
  /** Logical canvas height in CSS pixels. @default 600 */
  height?: number;
  /** Device pixel ratio override. */
  dpr?: number;
}

/**
 * Context-independent rendering engine interface.
 *
 * Your application & scene code interact only with `RenderEngine` — switching between
 * `"webgl2"`, `"webgpu"`, or `"auto"` never requires changing render calls, resizing,
 * stats inspection, or cleanup.
 */
export interface RenderEngine {
  /** The resolved active backend (`"webgl2"` or `"webgpu"`). */
  readonly backend: ActiveBackend;
  /** The target `<canvas>` element. */
  readonly canvas: HTMLCanvasElement;
  /** Logical CSS width. */
  readonly width: number;
  /** Logical CSS height. */
  readonly height: number;
  /** Physical backing-store width in device pixels. */
  readonly pixelWidth: number;
  /** Physical backing-store height in device pixels. */
  readonly pixelHeight: number;
  /** Resizes the active graphics surface and updates its viewport/swapchain. */
  resize(width: number, height: number, dpr?: number): void;
  /** Renders a `Scene` from `camera` using whichever backend is active. */
  render(scene: Scene, camera?: Camera, timeSeconds?: number, highQuality?: boolean): void;
  /** Returns backend-agnostic frame statistics. */
  getStats(): EngineStats;
  /** Releases GPU buffers, pipelines, framebuffers, and the underlying context/device. */
  dispose(): void;
}

/**
 * Creates a backend-agnostic `RenderEngine` (`"webgl2"`, `"webgpu"`, or `"auto"`).
 *
 * @example
 * ```ts
 * const engine = await createEngine("#canvas", { backend: "auto", width: 1280, height: 720 });
 * engine.render(scene, camera);
 * engine.resize(1920, 1080);
 * engine.dispose();
 * ```
 */
export async function createEngine(
  target: HTMLCanvasElement | string,
  options: CreateEngineOptions = {},
): Promise<RenderEngine> {
  const pref: GraphicsBackend = options.backend ?? "webgl2";
  const instance: BackendInstance = await createBackend(target, {
    ...options,
    backend: pref,
  });

  if (options.width !== undefined && options.height !== undefined) {
    instance.ctx.resize(options.width, options.height, options.dpr);
  }

  return {
    get backend(): ActiveBackend {
      return instance.kind;
    },
    get canvas(): HTMLCanvasElement {
      return instance.ctx.canvas;
    },
    get width(): number {
      return instance.ctx.width;
    },
    get height(): number {
      return instance.ctx.height;
    },
    get pixelWidth(): number {
      return instance.ctx.pixelWidth;
    },
    get pixelHeight(): number {
      return instance.ctx.pixelHeight;
    },
    resize(width: number, height: number, dpr?: number): void {
      instance.ctx.resize(width, height, dpr);
    },
    render(
      scene: Scene,
      camera = new Camera(),
      timeSeconds = performance.now() / 1000,
      highQuality = true,
    ): void {
      if (instance.kind === "webgpu") {
        instance.renderer.render(scene, camera);
      } else {
        instance.renderer.render(scene, camera, timeSeconds, highQuality);
      }
    },
    getStats(): EngineStats {
      if (instance.kind === "webgpu") {
        return {
          backend: "webgpu",
          drawCalls: instance.renderer.stats.drawCalls,
          lastFrameMs: instance.renderer.stats.lastFrameMs,
          skippedShapes: instance.renderer.stats.skippedShapes,
        };
      }
      const s = instance.renderer.debug.getStats();
      return {
        backend: "webgl2",
        drawCalls: s.drawCalls,
        lastFrameMs: s.frameTimeMs,
        skippedShapes: 0,
      };
    },
    dispose(): void {
      instance.renderer.dispose();
      instance.ctx.dispose();
    },
  };
}
