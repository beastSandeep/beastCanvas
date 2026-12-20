/**
 * Zero-dependency pure-JS animated **GIF89a** encoder (256-color quantized palette + LZW).
 * Ideal for fast README/docs/social loops without needing FFmpeg.
 */

export interface GIFEncodeFrame {
  /** RGBA pixel data (`width * height * 4` bytes). */
  rgba: Uint8ClampedArray | Uint8Array;
  /** Frame delay in milliseconds. */
  delayMs: number;
}

/**
 * Encodes an array of RGBA frames into a looping animated `GIF89a` `Uint8Array`.
 * Uses a clean 6×6×6 RGB web-safe color cube (216 colors + transparent slot) so
 * encoding is fast, deterministic, and zero-dependency.
 */
export function encodeGIF(
  width: number,
  height: number,
  frames: GIFEncodeFrame[],
  loop = true,
): Uint8Array<ArrayBuffer> {
  const out: number[] = [];
  const pushStr = (s: string) => {
    for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
  };
  const pushU16 = (v: number) => {
    out.push(v & 0xff, (v >> 8) & 0xff);
  };

  // Header
  pushStr("GIF89a");

  // Logical Screen Descriptor (256-color global palette: flag = 0xF7)
  pushU16(width);
  pushU16(height);
  out.push(0xf7, 0x00, 0x00);

  // Global Color Table (6x6x6 = 216 RGB cube + 40 grayscale slots = 256)
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 6; g++) {
      for (let b = 0; b < 6; b++) {
        out.push(Math.round((r * 255) / 5), Math.round((g * 255) / 5), Math.round((b * 255) / 5));
      }
    }
  }
  for (let i = 0; i < 40; i++) {
    const v = Math.round((i * 255) / 39);
    out.push(v, v, v);
  }

  // NETSCAPE 2.0 loop extension
  if (loop) {
    out.push(0x21, 0xff, 0x0b);
    pushStr("NETSCAPE2.0");
    out.push(0x03, 0x01, 0x00, 0x00, 0x00);
  }

  const pixelCount = width * height;
  const indexed = new Uint8Array(pixelCount);

  for (const frame of frames) {
    const delayCs = Math.max(2, Math.round(frame.delayMs / 10));
    // Graphic Control Extension
    out.push(0x21, 0xf9, 0x04, 0x04);
    pushU16(delayCs);
    out.push(0x00, 0x00);

    // Image Descriptor
    out.push(0x2c);
    pushU16(0);
    pushU16(0);
    pushU16(width);
    pushU16(height);
    out.push(0x00);

    // Map RGBA pixels to 6×6×6 cube palette indices (0..215)
    const rgba = frame.rgba;
    for (let i = 0; i < pixelCount; i++) {
      const r = rgba[i * 4];
      const g = rgba[i * 4 + 1];
      const b = rgba[i * 4 + 2];
      const ri = Math.min(5, Math.round((r * 5) / 255));
      const gi = Math.min(5, Math.round((g * 5) / 255));
      const bi = Math.min(5, Math.round((b * 5) / 255));
      indexed[i] = ri * 36 + gi * 6 + bi;
    }

    // LZW compress with minCodeSize = 8
    const lzw = lzwEncode(indexed, 8);
    out.push(8); // LZW minimum code size
    for (let i = 0; i < lzw.length; i += 255) {
      const len = Math.min(255, lzw.length - i);
      out.push(len);
      for (let j = 0; j < len; j++) out.push(lzw[i + j]);
    }
    out.push(0x00); // Block terminator
  }

  // GIF Trailer
  out.push(0x3b);
  return new Uint8Array(out);
}

function lzwEncode(pixels: Uint8Array, minCodeSize: number): number[] {
  const clearCode = 1 << minCodeSize;
  const endCode = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let nextCode = endCode + 1;
  let dict = new Map<number, number>();

  const bytes: number[] = [];
  let bitBuf = 0;
  let bitCount = 0;

  const emit = (code: number) => {
    bitBuf |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      bytes.push(bitBuf & 0xff);
      bitBuf >>= 8;
      bitCount -= 8;
    }
  };

  emit(clearCode);
  let prefix = pixels[0] ?? 0;

  for (let i = 1; i < pixels.length; i++) {
    const k = pixels[i];
    const key = (prefix << 8) | k;
    const hit = dict.get(key);
    if (hit !== undefined) {
      prefix = hit;
    } else {
      emit(prefix);
      if (nextCode < 4096) {
        dict.set(key, nextCode++);
        if (nextCode > 1 << codeSize && codeSize < 12) {
          codeSize++;
        }
      } else {
        emit(clearCode);
        dict = new Map();
        codeSize = minCodeSize + 1;
        nextCode = endCode + 1;
      }
      prefix = k;
    }
  }

  emit(prefix);
  emit(endCode);
  if (bitCount > 0) bytes.push(bitBuf & 0xff);
  return bytes;
}

export interface GIFExportOptions {
  canvas: HTMLCanvasElement;
  fps: number;
  startTime: number;
  endTime: number;
  maxWidth?: number;
  renderFrame: (timeSeconds: number) => void;
  onProgress?: (frame: number, total: number) => void;
  signal?: AbortSignal;
}

/** Captures `[startTime, endTime]` from `canvas` and returns an animated `image/gif` `Blob`. */
export async function exportGIFBlob(options: GIFExportOptions): Promise<Blob> {
  const { canvas, fps, startTime, endTime, maxWidth = 640, renderFrame, onProgress, signal } = options;
  const scale = Math.min(1, maxWidth / Math.max(1, canvas.width));
  const w = Math.max(16, Math.round(canvas.width * scale));
  const h = Math.max(16, Math.round(canvas.height * scale));
  const off = document.createElement("canvas");
  off.width = w;
  off.height = h;
  const c2d = off.getContext("2d", { willReadFrequently: true });
  if (!c2d) throw new Error("Failed to acquire 2D context for GIF export.");

  const duration = Math.max(1 / fps, endTime - startTime);
  const total = Math.max(1, Math.round(duration * fps));
  const delayMs = 1000 / fps;
  const frames: GIFEncodeFrame[] = [];

  for (let i = 0; i < total; i++) {
    if (signal?.aborted) throw new Error("GIF export aborted.");
    renderFrame(startTime + i / fps);
    c2d.clearRect(0, 0, w, h);
    c2d.drawImage(canvas, 0, 0, w, h);
    const img = c2d.getImageData(0, 0, w, h);
    frames.push({ rgba: new Uint8Array(img.data), delayMs });
    onProgress?.(i + 1, total);
    if (i % 2 === 0) await new Promise((r) => setTimeout(r, 0));
  }

  return new Blob([encodeGIF(w, h, frames, true)], { type: "image/gif" });
}
