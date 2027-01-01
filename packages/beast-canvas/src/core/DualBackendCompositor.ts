import { isWebGPUSupported, WebGPUContext, WebGPUContextOptions } from "./WebGPUContext";

export interface DualBackendCompositorOptions {
  /** Logical width in CSS pixels. @default 1280 */
  width?: number;
  /** Logical height in CSS pixels. @default 720 */
  height?: number;
  /** Device pixel ratio multiplier. @default window.devicePixelRatio || 1 */
  dpr?: number;
  /** Attempt to initialize a secondary WebGPU canvas alongside WebGL2 when supported. @default true */
  enableWebGPU?: boolean;
  /** Optional WebGPU context options. */
  webgpu?: WebGPUContextOptions;
}

/**
 * Dual-backend presentation compositor:
 *
 * - Owns a hidden **WebGL2 canvas** (`webgl2Canvas`) for standard 2D/3D/Glass/PostProcess scenes.
 * - Optionally owns a hidden **WebGPU canvas** (`webgpuCanvas`) for WGSL compute shaders
 *   (e.g. `ParticleSystem` running zero-readback GPU particles).
 * - Composites both layers (plus optional 2D HUD overlays) onto an offscreen buffer and
 *   atomically presents each frame onto a single visible **`bitmaprenderer` canvas**
 *   that handles all user mouse and keyboard input.
 */
export class DualBackendCompositor {
  /** Single visible presentation canvas backed by `bitmaprenderer` (receives all mouse/keyboard input). */
  readonly displayCanvas: HTMLCanvasElement;
  readonly bitmapCtx: ImageBitmapRenderingContext | null;
  /** Offscreen/hidden WebGL2 rendering canvas. */
  readonly webgl2Canvas: HTMLCanvasElement;
  /** Optional offscreen/hidden WebGPU rendering canvas (`null` if unsupported or disabled). */
  webgpuCanvas: HTMLCanvasElement | null = null;
  webgpuCtx: WebGPUContext | null = null;

  private compositeCanvas: OffscreenCanvas | HTMLCanvasElement;
  private compositeCtx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null;
  private logicalW: number;
  private logicalH: number;
  private dpr: number;

  /**
   * Creates a new `DualBackendCompositor`.
   *
   * **Options**
   * - `width?`: Logical width in CSS pixels. Default: `1280`
   * - `height?`: Logical height in CSS pixels. Default: `720`
   * - `dpr?`: Device pixel ratio multiplier. Default: `window.devicePixelRatio || 1`
   * - `enableWebGPU?`: Attempt to initialize a secondary WebGPU canvas alongside WebGL2 when supported. Default: `true`
   * - `webgpu?`: Optional WebGPU context options.
   */
  constructor(options: DualBackendCompositorOptions = {}) {
    this.logicalW = Math.max(1, Math.round(options.width ?? 1280));
    this.logicalH = Math.max(1, Math.round(options.height ?? 720));
    this.dpr = Math.max(1, Math.min(2, options.dpr ?? (typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1)));

    this.displayCanvas = document.createElement("canvas");
    this.displayCanvas.className = "bc-compositor-display";
    this.displayCanvas.tabIndex = 0;
    this.bitmapCtx = this.displayCanvas.getContext("bitmaprenderer");

    this.webgl2Canvas = document.createElement("canvas");

    if (typeof OffscreenCanvas !== "undefined") {
      const oc = new OffscreenCanvas(1, 1);
      this.compositeCanvas = oc;
      this.compositeCtx = oc.getContext("2d");
    } else {
      const el = document.createElement("canvas");
      this.compositeCanvas = el;
      this.compositeCtx = el.getContext("2d");
    }

    this.resize(this.logicalW, this.logicalH, this.dpr);
  }

  /** Lazily initializes the secondary WebGPU backend canvas when supported by the browser. */
  async initWebGPU(options?: WebGPUContextOptions): Promise<WebGPUContext | null> {
    if (this.webgpuCtx) return this.webgpuCtx;
    if (!isWebGPUSupported()) return null;

    const gpuCanvas = document.createElement("canvas");
    const pw = Math.max(1, Math.round(this.logicalW * this.dpr));
    const ph = Math.max(1, Math.round(this.logicalH * this.dpr));
    gpuCanvas.width = pw;
    gpuCanvas.height = ph;

    try {
      const ctx = await WebGPUContext.create(gpuCanvas, {
        dpr: this.dpr,
        alphaMode: "premultiplied",
        ...options,
      });
      this.webgpuCanvas = gpuCanvas;
      this.webgpuCtx = ctx;
      return ctx;
    } catch {
      return null;
    }
  }

  /** Reports active rendering backends backing this compositor. */
  getActiveBackends(): { webgl2: true; webgpu: boolean } {
    return { webgl2: true, webgpu: this.webgpuCtx !== null };
  }

  /** Resizes the display `bitmaprenderer` canvas and both backend canvases atomically. */
  resize(width: number, height: number, dpr = this.dpr): void {
    this.logicalW = Math.max(1, Math.round(width));
    this.logicalH = Math.max(1, Math.round(height));
    this.dpr = Math.max(1, Math.min(2, dpr));
    const pw = Math.max(1, Math.round(this.logicalW * this.dpr));
    const ph = Math.max(1, Math.round(this.logicalH * this.dpr));

    this.displayCanvas.width = pw;
    this.displayCanvas.height = ph;
    this.webgl2Canvas.width = pw;
    this.webgl2Canvas.height = ph;
    this.compositeCanvas.width = pw;
    this.compositeCanvas.height = ph;
    if (this.webgpuCanvas) {
      this.webgpuCanvas.width = pw;
      this.webgpuCanvas.height = ph;
    }
    this.webgpuCtx?.resize(this.logicalW, this.logicalH);
  }

  /**
   * Composites WebGL2 + WebGPU (when active) + optional 2D HUD callback onto the single
   * visible `bitmaprenderer` presentation canvas via `transferFromImageBitmap()`.
   */
  present(drawOverlay?: (ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D, w: number, h: number) => void): void {
    const c2d = this.compositeCtx;
    if (!c2d) return;

    const pw = this.compositeCanvas.width;
    const ph = this.compositeCanvas.height;
    c2d.setTransform(1, 0, 0, 1, 0, 0);
    c2d.globalCompositeOperation = "source-over";
    c2d.clearRect(0, 0, pw, ph);

    // Layer 1: WebGL2 base scene
    if (this.webgl2Canvas.width > 0 && this.webgl2Canvas.height > 0) {
      c2d.drawImage(this.webgl2Canvas, 0, 0, pw, ph);
    }

    // Layer 2: WebGPU transparent compute/additive layer
    if (this.webgpuCanvas && this.webgpuCtx) {
      c2d.globalCompositeOperation = "lighter";
      c2d.drawImage(this.webgpuCanvas, 0, 0, pw, ph);
      c2d.globalCompositeOperation = "source-over";
    }

    // Layer 3: Optional HUD / gizmo overlay in logical CSS coordinates
    if (drawOverlay) {
      c2d.save();
      c2d.scale(this.dpr, this.dpr);
      drawOverlay(c2d, this.logicalW, this.logicalH);
      c2d.restore();
    }

    if (this.bitmapCtx && "transferToImageBitmap" in this.compositeCanvas) {
      const bmp = (this.compositeCanvas as OffscreenCanvas).transferToImageBitmap();
      this.bitmapCtx.transferFromImageBitmap(bmp);
    }
  }

  /** Releases WebGPU resources and clears canvas backing stores. */
  dispose(): void {
    this.webgpuCtx?.dispose();
    this.webgpuCtx = null;
    this.webgpuCanvas = null;
    this.displayCanvas.width = 0;
    this.displayCanvas.height = 0;
    this.webgl2Canvas.width = 0;
    this.webgl2Canvas.height = 0;
    this.compositeCanvas.width = 0;
    this.compositeCanvas.height = 0;
  }
}
