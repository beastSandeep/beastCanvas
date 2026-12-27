/**
 * Minimal structural typings for WebGPU so Beast Canvas requires zero external
 * `@webgpu/types` dependency while staying strictly typed in every TypeScript project.
 */
export interface GPUCanvasContextLike {
  configure(config: {
    device: GPUDeviceLike;
    format: string;
    alphaMode?: "opaque" | "premultiplied";
  }): void;
  getCurrentTexture(): GPUTextureLike;
  unconfigure(): void;
}

export interface GPUTextureViewLike {
  readonly __brand?: "GPUTextureView";
}

export interface GPUTextureLike {
  createView(): GPUTextureViewLike;
  destroy(): void;
}

export interface GPUBufferLike {
  destroy(): void;
  mapAsync?(mode: number, offset?: number, size?: number): Promise<void>;
  getMappedRange?(offset?: number, size?: number): ArrayBuffer;
  unmap?(): void;
}

export interface GPUShaderModuleLike {
  readonly __brand?: "GPUShaderModule";
}

export interface GPUBindGroupLike {
  readonly __brand?: "GPUBindGroup";
}

export interface GPUComputePipelineLike {
  getBindGroupLayout(index: number): unknown;
}

export interface GPURenderPipelineLike {
  getBindGroupLayout(index: number): unknown;
}

export interface GPUComputePassEncoderLike {
  setPipeline(pipeline: GPUComputePipelineLike): void;
  setBindGroup(index: number, bindGroup: GPUBindGroupLike): void;
  dispatchWorkgroups(workgroupCountX: number, workgroupCountY?: number, workgroupCountZ?: number): void;
  end(): void;
}

export interface GPURenderPassEncoderLike {
  setPipeline(pipeline: GPURenderPipelineLike): void;
  setBindGroup(index: number, bindGroup: GPUBindGroupLike): void;
  setVertexBuffer(slot: number, buffer: GPUBufferLike): void;
  setIndexBuffer(buffer: GPUBufferLike, format: "uint16" | "uint32"): void;
  draw(vertexCount: number, instanceCount?: number, firstVertex?: number, firstInstance?: number): void;
  drawIndexed(indexCount: number, instanceCount?: number, firstIndex?: number, baseVertex?: number, firstInstance?: number): void;
  end(): void;
}

export interface GPUCommandEncoderLike {
  beginComputePass?(descriptor?: { label?: string }): GPUComputePassEncoderLike;
  copyBufferToBuffer?(
    source: GPUBufferLike,
    sourceOffset: number,
    destination: GPUBufferLike,
    destinationOffset: number,
    size: number,
  ): void;
  beginRenderPass(descriptor: {
    colorAttachments: Array<{
      view: GPUTextureViewLike;
      clearValue: { r: number; g: number; b: number; a: number };
      loadOp: "clear" | "load";
      storeOp: "store" | "discard";
    }>;
    depthStencilAttachment?: {
      view: GPUTextureViewLike;
      depthClearValue: number;
      depthLoadOp: "clear" | "load";
      depthStoreOp: "store" | "discard";
    };
  }): GPURenderPassEncoderLike;
  finish(): unknown;
}

export interface GPUQueueLike {
  submit(commandBuffers: unknown[]): void;
  writeBuffer(buffer: GPUBufferLike, bufferOffset: number, data: BufferSource): void;
}

export interface GPUDeviceLike {
  readonly queue: GPUQueueLike;
  readonly lost: Promise<{ reason: string; message: string }>;
  createBuffer(descriptor: { size: number; usage: number; mappedAtCreation?: boolean }): GPUBufferLike;
  createShaderModule(descriptor: { code: string }): GPUShaderModuleLike;
  createTexture(descriptor: {
    size: [number, number] | { width: number; height: number; depthOrArrayLayers?: number };
    format: string;
    usage: number;
  }): GPUTextureLike;
  createBindGroup(descriptor: {
    layout: unknown;
    entries: Array<{ binding: number; resource: { buffer: GPUBufferLike } }>;
  }): GPUBindGroupLike;
  createRenderPipeline(descriptor: Record<string, unknown>): GPURenderPipelineLike;
  createComputePipeline?(descriptor: Record<string, unknown>): GPUComputePipelineLike;
  createCommandEncoder(): GPUCommandEncoderLike;
  destroy(): void;
}

export interface GPUAdapterLike {
  requestDevice(): Promise<GPUDeviceLike>;
}

export interface GPUNavigatorLike {
  requestAdapter(options?: { powerPreference?: "high-performance" | "low-power" }): Promise<GPUAdapterLike | null>;
  getPreferredCanvasFormat(): string;
}

/** Standard WebGPU bit flags (avoids depending on global `GPUBufferUsage` / `GPUTextureUsage`). */
export const WebGPUBufferUsage = {
  MAP_READ: 0x0001,
  COPY_SRC: 0x0004,
  COPY_DST: 0x0008,
  INDEX: 0x0010,
  VERTEX: 0x0020,
  UNIFORM: 0x0040,
  STORAGE: 0x0080,
} as const;

export const WebGPUShaderStage = {
  VERTEX: 0x1,
  FRAGMENT: 0x2,
  COMPUTE: 0x4,
} as const;

export const WebGPUTextureUsage = {
  RENDER_ATTACHMENT: 0x0010,
} as const;

export interface WebGPUContextOptions {
  /** Device pixel ratio multiplier (defaults to `window.devicePixelRatio || 1`). */
  dpr?: number;
  /** Adapter power preference (defaults to `"high-performance"`). */
  powerPreference?: "high-performance" | "low-power";
  /** Swapchain alpha compositing mode (defaults to `"premultiplied"`). */
  alphaMode?: "opaque" | "premultiplied";
}

/** Returns `true` if the current browser/environment exposes the WebGPU API (`navigator.gpu`). */
export function isWebGPUSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof (navigator as Navigator & { gpu?: GPUNavigatorLike }).gpu !== "undefined"
  );
}

/**
 * Optional **WebGPU** device & swapchain context alongside `GLContext` (WebGL2).
 *
 * Use `WebGPUContext.create(canvas)` directly or `createBackend(canvas, { backend: "auto" })`
 * to automatically select WebGPU when available and fall back to WebGL2 otherwise.
 */
export class WebGPUContext {
  readonly backend = "webgpu" as const;
  readonly canvas: HTMLCanvasElement;
  readonly device: GPUDeviceLike;
  readonly context: GPUCanvasContextLike;
  readonly format: string;
  dpr: number;
  isLost = false;

  onDeviceLost?: (reason: string, message: string) => void;

  private depthTexture: GPUTextureLike | null = null;
  private depthW = 0;
  private depthH = 0;

  private constructor(
    canvas: HTMLCanvasElement,
    device: GPUDeviceLike,
    context: GPUCanvasContextLike,
    format: string,
    dpr: number,
  ) {
    this.canvas = canvas;
    this.device = device;
    this.context = context;
    this.format = format;
    this.dpr = dpr;

    void device.lost.then((info) => {
      this.isLost = true;
      this.onDeviceLost?.(info.reason, info.message);
    });
  }

  /** Requests a WebGPU adapter & device and configures the target `<canvas>`. */
  static async create(
    target: HTMLCanvasElement | string,
    options: WebGPUContextOptions = {},
  ): Promise<WebGPUContext> {
    if (!isWebGPUSupported()) {
      throw new Error("WebGPU is not supported in this browser");
    }
    const canvas =
      typeof target === "string"
        ? (document.querySelector(target) as HTMLCanvasElement | null)
        : target;
    if (!canvas) {
      throw new Error(`Canvas not found: ${String(target)}`);
    }

    const gpu = (navigator as Navigator & { gpu: GPUNavigatorLike }).gpu;
    const adapter = await gpu.requestAdapter(
      options.powerPreference ? { powerPreference: options.powerPreference } : undefined,
    );
    if (!adapter) {
      throw new Error("Failed to acquire a WebGPU adapter");
    }

    const device = await adapter.requestDevice();
    const context = canvas.getContext("webgpu") as unknown as GPUCanvasContextLike | null;
    if (!context) {
      device.destroy();
      throw new Error("Failed to acquire a WebGPU canvas context");
    }

    const format = gpu.getPreferredCanvasFormat();
    context.configure({
      device,
      format,
      alphaMode: options.alphaMode ?? "premultiplied",
    });

    const dpr = options.dpr ?? (typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1);
    return new WebGPUContext(canvas, device, context, format, dpr);
  }

  get width(): number {
    return this.canvas.width / this.dpr;
  }

  get height(): number {
    return this.canvas.height / this.dpr;
  }

  get pixelWidth(): number {
    return this.canvas.width;
  }

  get pixelHeight(): number {
    return this.canvas.height;
  }

  /** Resizes the GPU swapchain backing store and CSS size. */
  resize(width: number, height: number, dpr = this.dpr): void {
    this.dpr = dpr;
    const pw = Math.max(1, Math.round(width * dpr));
    const ph = Math.max(1, Math.round(height * dpr));
    this.canvas.width = pw;
    this.canvas.height = ph;
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.ensureDepthTexture(pw, ph);
  }

  /** Ensures a matching `depth24plus` texture exists for the current swapchain dimensions. */
  ensureDepthTexture(width = this.pixelWidth, height = this.pixelHeight): GPUTextureViewLike {
    const pw = Math.max(1, width);
    const ph = Math.max(1, height);
    if (!this.depthTexture || this.depthW !== pw || this.depthH !== ph) {
      this.depthTexture?.destroy();
      this.depthTexture = this.device.createTexture({
        size: { width: pw, height: ph },
        format: "depth24plus",
        usage: WebGPUTextureUsage.RENDER_ATTACHMENT,
      });
      this.depthW = pw;
      this.depthH = ph;
    }
    return this.depthTexture.createView();
  }

  /** Creates and uploads a GPU buffer with `data`. */
  createBuffer(data: Float32Array | Uint16Array | Uint32Array, usage: number): GPUBufferLike {
    const alignedSize = Math.max(4, Math.ceil(data.byteLength / 4) * 4);
    const buffer = this.device.createBuffer({
      size: alignedSize,
      usage: usage | WebGPUBufferUsage.COPY_DST,
    });
    this.device.queue.writeBuffer(buffer, 0, data as unknown as BufferSource);
    return buffer;
  }

  /** Releases the depth texture, unconfigures the swapchain, and destroys the WebGPU device. */
  dispose(): void {
    this.isLost = true;
    this.depthTexture?.destroy();
    this.depthTexture = null;
    try {
      this.context.unconfigure();
      this.device.destroy();
    } catch {
      // Ignore if already destroyed
    }
    this.canvas.width = 0;
    this.canvas.height = 0;
  }
}
