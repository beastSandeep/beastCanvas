import { Renderer, RendererOptions } from "../renderer/Renderer";
import { WebGPURenderer } from "../renderer/WebGPURenderer";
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
      // In "auto" mode, silently fall back to WebGL2 if adapter/device creation fails
    }
  }

  const ctx = new GLContext(target, options.webgl2);
  const renderer = new Renderer(ctx, options.webgl2);
  return { kind: "webgl2", ctx, renderer };
}
