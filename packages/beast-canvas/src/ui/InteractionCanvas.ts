/**
 * Interactive hit-target registered while drawing the `bitmaprenderer` overlay.
 * Keeping drawing and hit-testing in one pass guarantees they never drift out of sync.
 */
export interface InteractionHandle {
  id: string;
  cursor: string;
  hitTest: (sx: number, sy: number) => boolean;
  onDrag: (wx: number, wy: number, startWx: number, startWy: number, ev: PointerEvent) => string | void;
}

/**
 * Dedicated second `<canvas>` powered by **`ImageBitmapRenderingContext` (`"bitmaprenderer"`)**
 * layered directly over the primary WebGL2 drawing canvas.
 *
 * - Draws projected bounding boxes, selection outlines, Bezier handles, and the Edit Mode
 *   transform gizmo onto an offscreen 2D buffer (`OffscreenCanvas` with `<canvas>` fallback).
 * - Atomically swaps each frame onto the visible interaction canvas using
 *   `ctx.transferFromImageBitmap(...)` — zero DOM thrashing, zero SVG churn, and clean
 *   separation so PNG/video/GIF exports capture pure WebGL2 pixels from Canvas 1.
 */
export class InteractionCanvas {
  readonly canvas: HTMLCanvasElement;
  readonly bitmapCtx: ImageBitmapRenderingContext | null;
  private offscreen: OffscreenCanvas | HTMLCanvasElement;
  private drawCtx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null;
  private logicalW = 1;
  private logicalH = 1;
  private scale = 1;
  private hasContent = false;
  private _handles: InteractionHandle[] = [];

  constructor() {
    this.canvas = document.createElement("canvas");
    this.canvas.className = "mc-interaction-canvas";
    this.canvas.setAttribute("aria-label", "Beast Canvas Interaction Overlay");
    this.bitmapCtx = this.canvas.getContext("bitmaprenderer");

    if (typeof OffscreenCanvas !== "undefined") {
      const oc = new OffscreenCanvas(1, 1);
      this.offscreen = oc;
      this.drawCtx = oc.getContext("2d");
    } else {
      const el = document.createElement("canvas");
      el.width = 1;
      el.height = 1;
      this.offscreen = el;
      this.drawCtx = el.getContext("2d");
    }
  }

  get handles(): readonly InteractionHandle[] {
    return this._handles;
  }

  /** Resizes the backing store and offscreen buffer to match the WebGL2 canvas dimensions. */
  resize(logicalWidth: number, logicalHeight: number, dpr = window.devicePixelRatio || 1): void {
    const w = Math.max(1, Math.round(logicalWidth));
    const h = Math.max(1, Math.round(logicalHeight));
    const s = Math.max(1, Math.min(2, dpr));
    if (w === this.logicalW && h === this.logicalH && s === this.scale) return;
    this.logicalW = w;
    this.logicalH = h;
    this.scale = s;
    const pw = Math.max(1, Math.round(w * s));
    const ph = Math.max(1, Math.round(h * s));
    this.canvas.width = pw;
    this.canvas.height = ph;
    this.offscreen.width = pw;
    this.offscreen.height = ph;
  }

  /**
   * Renders an interaction frame offscreen and swaps it into the `bitmaprenderer` canvas.
   * Returns the registered hit-test handles for the current frame.
   */
  present(
    logicalWidth: number,
    logicalHeight: number,
    draw: (
      c2d: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D,
      width: number,
      height: number,
      registerHandle: (handle: InteractionHandle) => void,
    ) => void,
  ): void {
    this.resize(logicalWidth, logicalHeight);
    const c2d = this.drawCtx;
    if (!c2d) return;

    const nextHandles: InteractionHandle[] = [];
    const pw = this.offscreen.width;
    const ph = this.offscreen.height;

    c2d.setTransform(1, 0, 0, 1, 0, 0);
    c2d.clearRect(0, 0, pw, ph);
    c2d.scale(this.scale, this.scale);
    draw(c2d, this.logicalW, this.logicalH, (h) => nextHandles.push(h));
    this._handles = nextHandles;
    this.hasContent = true;

    this.flush();
  }

  /** Clears the interaction canvas and empties all active hit-test handles. */
  clear(): void {
    this._handles = [];
    if (!this.hasContent) return;
    this.hasContent = false;
    const c2d = this.drawCtx;
    if (!c2d) return;
    c2d.setTransform(1, 0, 0, 1, 0, 0);
    c2d.clearRect(0, 0, this.offscreen.width, this.offscreen.height);
    this.flush();
  }

  /** Finds the topmost interactive handle containing overlay pixel `(sx, sy)`. */
  hitTestHandle(sx: number, sy: number): InteractionHandle | null {
    for (let i = this._handles.length - 1; i >= 0; i--) {
      if (this._handles[i].hitTest(sx, sy)) return this._handles[i];
    }
    return null;
  }

  private flush(): void {
    const bmCtx = this.bitmapCtx;
    if (!bmCtx) return;

    if (typeof OffscreenCanvas !== "undefined" && this.offscreen instanceof OffscreenCanvas) {
      const bitmap = this.offscreen.transferToImageBitmap();
      bmCtx.transferFromImageBitmap(bitmap);
    } else if (typeof createImageBitmap === "function" && this.offscreen instanceof HTMLCanvasElement) {
      void createImageBitmap(this.offscreen).then((bitmap) => {
        if (this.bitmapCtx === bmCtx) {
          bmCtx.transferFromImageBitmap(bitmap);
        } else {
          bitmap.close();
        }
      });
    }
  }

  /** Releases overlay resources and backing canvas memory. */
  dispose(): void {
    this._handles = [];
    this.canvas.width = 0;
    this.canvas.height = 0;
    this.offscreen.width = 0;
    this.offscreen.height = 0;
    this.drawCtx = null;
    this.canvas.remove();
  }
}
