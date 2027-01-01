/**
 * Runtime diagnostics and crash-safety helper for Beast Canvas.
 *
 * Enable it from the Renderer:
 *   const renderer = new Renderer(ctx, { debug: true });
 *
 * When enabled, Debug will:
 *   - Check `gl.getError()` after every draw call and print readable error names
 *   - Catch exceptions thrown inside a shape's `draw()` without crashing the whole loop
 *   - Track per-frame stats (frame count, draw calls, shapes visited, frame time in ms)
 *   - Optionally show an on-screen error badge if a crash happens (opt-in via `showOverlay`)
 */

export interface DebugOptions {
  /** Whether debug logging and GL error checks are active (defaults to `false`). */
  enabled?: boolean;
  /** Render a small on-screen banner when an error occurs (defaults to `false`). */
  showOverlay?: boolean;
  /** Optional prefix shown in console logs (defaults to `"[beast-canvas]"`). */
  prefix?: string;
}

export interface FrameStats {
  frame: number;
  drawCalls: number;
  shapesVisited: number;
  skippedHidden: number;
  frameTimeMs: number;
  errors: number;
}

/** Converts numeric WebGL2 error codes into human-readable names. */
const GL_ERROR_NAMES: Record<number, string> = {
  0x0500: "INVALID_ENUM",
  0x0501: "INVALID_VALUE",
  0x0502: "INVALID_OPERATION",
  0x0505: "OUT_OF_MEMORY",
  0x0506: "INVALID_FRAMEBUFFER_OPERATION",
  0x9242: "CONTEXT_LOST_WEBGL",
};

export class Debug {
  enabled: boolean;
  showOverlay: boolean;
  prefix: string;

  /** Most recent error message captured by `error()` or `checkGLError()`. */
  lastError: string | null = null;

  private frame = 0;
  private drawCalls = 0;
  private shapesVisited = 0;
  private skippedHidden = 0;
  private errorsThisFrame = 0;
  private frameStartMs = 0;
  private lastStats: FrameStats = {
    frame: 0,
    drawCalls: 0,
    shapesVisited: 0,
    skippedHidden: 0,
    frameTimeMs: 0,
    errors: 0,
  };

  private overlayEl: HTMLDivElement | null = null;

  /**
   * Creates a new `Debug`.
   *
   * **Options**
   * - `enabled?`: Whether debug logging and GL error checks are active (defaults to `false`).
   * - `showOverlay?`: Render a small on-screen banner when an error occurs (defaults to `false`).
   * - `prefix?`: Optional prefix shown in console logs (defaults to `"[beast-canvas]"`).
   */
  constructor(options: DebugOptions = {}) {
    this.enabled = options.enabled ?? false;
    this.showOverlay = options.showOverlay ?? false;
    this.prefix = options.prefix ?? "[beast-canvas]";
  }

  /** Turns debugging on or off at runtime. */
  setEnabled(enabled: boolean): this {
    this.enabled = enabled;
    if (!enabled) {
      this.clearOverlay();
    }
    return this;
  }

  /** Marks the start of a rendered frame and resets per-frame counters. */
  beginFrame(): void {
    if (!this.enabled) return;
    this.frame++;
    this.drawCalls = 0;
    this.shapesVisited = 0;
    this.skippedHidden = 0;
    this.errorsThisFrame = 0;
    this.frameStartMs = performance.now();
  }

  /** Records a shape visited during scene traversal. */
  recordShape(visible: boolean): void {
    if (!this.enabled) return;
    this.shapesVisited++;
    if (!visible) this.skippedHidden++;
  }

  /** Records a draw call issued by a shape. */
  recordDrawCall(): void {
    if (!this.enabled) return;
    this.drawCalls++;
  }

  /** Finalizes frame timing and returns the latest FrameStats snapshot. */
  endFrame(): FrameStats {
    if (!this.enabled) return this.lastStats;
    this.lastStats = {
      frame: this.frame,
      drawCalls: this.drawCalls,
      shapesVisited: this.shapesVisited,
      skippedHidden: this.skippedHidden,
      frameTimeMs: performance.now() - this.frameStartMs,
      errors: this.errorsThisFrame,
    };
    return this.lastStats;
  }

  /** Returns stats from the most recently completed frame. */
  getStats(): FrameStats {
    return { ...this.lastStats };
  }

  /** Logs an informational message when debugging is enabled. */
  log(message: string, ...details: unknown[]): void {
    if (!this.enabled) return;
    console.log(`${this.prefix} ${message}`, ...details);
  }

  /** Logs a warning message when debugging is enabled. */
  warn(message: string, ...details: unknown[]): void {
    if (!this.enabled) return;
    console.warn(`${this.prefix} ${message}`, ...details);
  }

  /** Logs an error, stores `lastError`, and updates the optional on-screen overlay. */
  error(message: string, err?: unknown): void {
    this.errorsThisFrame++;
    const detail = err instanceof Error ? err.message : err !== undefined ? String(err) : "";
    this.lastError = detail ? `${message}: ${detail}` : message;
    console.error(`${this.prefix} ${this.lastError}`, err ?? "");
    if (this.enabled && this.showOverlay) {
      this.renderOverlay(this.lastError);
    }
  }

  /**
   * Drains the WebGL2 error queue and reports every pending error with `label` context.
   * Only runs when `this.enabled` is true (zero cost in production).
   */
  checkGLError(gl: WebGL2RenderingContext, label: string): boolean {
    if (!this.enabled) return false;
    let found = false;
    let code = gl.getError();
    while (code !== gl.NO_ERROR) {
      found = true;
      const name = GL_ERROR_NAMES[code] ?? `0x${code.toString(16)}`;
      this.error(`WebGL error in ${label} -> ${name}`);
      code = gl.getError();
    }
    return found;
  }

  /**
   * Runs a draw callback safely. When debugging is enabled, catches thrown exceptions
   * so one broken shape reports clearly instead of crashing the whole render loop.
   */
  runSafe(label: string, fn: () => void): void {
    if (!this.enabled) {
      fn();
      return;
    }
    try {
      fn();
    } catch (err) {
      this.error(`Crash in ${label}`, err);
    }
  }

  /** Removes the on-screen debug overlay if present. */
  clearOverlay(): void {
    if (this.overlayEl) {
      this.overlayEl.remove();
      this.overlayEl = null;
    }
  }

  private renderOverlay(text: string): void {
    if (typeof document === "undefined") return;
    if (!this.overlayEl) {
      const el = document.createElement("div");
      el.style.cssText =
        "position:fixed;top:12px;left:12px;max-width:480px;padding:10px 14px;" +
        "background:rgba(127,29,29,0.92);color:#fee2e2;border:1px solid #ef4444;" +
        "border-radius:8px;font:12px/1.4 ui-monospace,SFMono-Regular,monospace;" +
        "z-index:9999;white-space:pre-wrap;pointer-events:none;";
      document.body.appendChild(el);
      this.overlayEl = el;
    }
    this.overlayEl.textContent = `${this.prefix} ${text}`;
  }
}
