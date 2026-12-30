/**
 * Zero-dependency WebCodecs (`VideoEncoder` + `VideoFrame`) -> WebM exporter.
 *
 * Encodes canvas frames using hardware-accelerated browser WebCodecs and muxes
 * the resulting `EncodedVideoChunk` packets into a valid playable `.webm` Blob.
 */

export type WebCodecType = "vp8" | "vp9" | "av1";

export interface AudioMixSource {
  /** Decoded Web Audio buffer (from `AudioTrack.getAudioBuffer()`). */
  buffer: AudioBuffer;
  /** Volume multiplier `[0..1]`. */
  volume: number;
  /** Timeline start offset in seconds. */
  offsetSeconds: number;
  /** Skip mixing when muted. */
  muted: boolean;
}

export interface VideoExportOptions {
  /** Source WebGL2 `<canvas>` to capture frames from. */
  canvas: HTMLCanvasElement;
  /** Frames per second (e.g. `30`, `60`). */
  fps: number;
  /** Start time in seconds. */
  startTime: number;
  /** End time in seconds. */
  endTime: number;
  /** Preferred codec (defaults to `"vp9"` with automatic fallback to `"vp8"`). */
  codec?: WebCodecType;
  /** Target bitrate in bits per second (defaults to `8_000_000` = 8 Mbps). */
  bitrate?: number;
  /** Output filename (without or with `.webm`). */
  filename?: string;
  /** Optional native File System Access directory handle (saves directly to folder). */
  directoryHandle?: FileSystemDirectoryHandle | null;
  /** Optional audio sources mixed via `OfflineAudioContext` and encoded as Opus Track 2. */
  audioSources?: AudioMixSource[];
  /** Called before each frame capture so the studio can seek deterministically (may return a Promise for video decoding). */
  renderFrame: (timeSeconds: number) => void | Promise<void>;
  /** Optional progress callback `(frameIndex, totalFrames)`. */
  onProgress?: (frame: number, total: number) => void;
  /** Optional abort signal to cancel rendering cleanly. */
  signal?: AbortSignal;
}

export interface FrameSequenceExportOptions {
  /** Source WebGL2 `<canvas>` to capture PNG frames from. */
  canvas: HTMLCanvasElement;
  /** Frames per second (e.g. `30`, `60`). */
  fps: number;
  /** Start time in seconds. */
  startTime: number;
  /** End time in seconds. */
  endTime: number;
  /** Output filename prefix (defaults to `"frame"`). */
  prefix?: string;
  /** Target directory chosen via `pickExportDirectory()`. */
  directoryHandle: FileSystemDirectoryHandle;
  /** Called before each frame capture so the studio can seek deterministically (may return a Promise for video decoding). */
  renderFrame: (timeSeconds: number) => void | Promise<void>;
  /** Optional progress callback `(frameIndex, totalFrames)`. */
  onProgress?: (frame: number, total: number) => void;
  /** Optional abort signal to cancel rendering cleanly. */
  signal?: AbortSignal;
}

type DirectoryPickerWindow = Window & {
  showDirectoryPicker?: (opts?: { mode?: "read" | "readwrite" }) => Promise<FileSystemDirectoryHandle>;
};

/** Returns `true` when the browser supports the native File System Access API. */
export function isFileSystemAccessSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof (window as DirectoryPickerWindow).showDirectoryPicker === "function"
  );
}

/** Prompts the user to pick an export directory via the browser native File System Access API. */
export async function pickExportDirectory(): Promise<FileSystemDirectoryHandle> {
  const picker = (window as DirectoryPickerWindow).showDirectoryPicker;
  if (typeof picker !== "function") {
    throw new Error("File System Access API is not supported in this browser (try Chrome/Edge).");
  }
  return picker({ mode: "readwrite" });
}

/** Writes a `Blob` directly into `directoryHandle` as `filename`. */
export async function saveBlobToDirectory(
  directoryHandle: FileSystemDirectoryHandle,
  filename: string,
  blob: Blob,
): Promise<void> {
  const fileHandle = await directoryHandle.getFileHandle(filename, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(blob);
  await writable.close();
}

function canvasToPNGBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Failed to encode canvas frame to PNG."));
    }, "image/png");
  });
}

/**
 * Exports `[startTime, endTime]` as a numbered PNG image sequence
 * (`frame-00000.png`, `frame-00001.png`, ...) directly into `directoryHandle`.
 */
export async function exportFramesSequence(options: FrameSequenceExportOptions): Promise<number> {
  const {
    canvas,
    fps,
    startTime,
    endTime,
    prefix = "frame",
    directoryHandle,
    renderFrame,
    onProgress,
    signal,
  } = options;

  const startFrame = Math.max(0, Math.round(startTime * fps));
  const duration = Math.max(1 / fps, endTime - startTime);
  const totalFrames = Math.max(1, Math.round(duration * fps));
  const endFrame = startFrame + totalFrames;
  const padWidth = Math.max(5, String(endFrame).length);

  for (let i = 0; i < totalFrames; i++) {
    if (signal?.aborted) {
      throw new Error("Render aborted.");
    }
    const frameNumber = startFrame + i + 1;
    const t = (startFrame + i) / fps;
    await renderFrame(t);

    const blob = await canvasToPNGBlob(canvas);
    const filename = `${prefix}${String(frameNumber).padStart(padWidth, "0")}.png`;
    await saveBlobToDirectory(directoryHandle, filename, blob);

    onProgress?.(i + 1, totalFrames);
    if (i % 4 === 0) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  return totalFrames;
}

const CODEC_CANDIDATES: Record<WebCodecType, { webcodec: string; webmId: string }[]> = {
  vp9: [
    { webcodec: "vp09.00.51.08", webmId: "V_VP9" }, // Level 5.1 (up to 4K @ 60fps)
    { webcodec: "vp09.00.41.08", webmId: "V_VP9" }, // Level 4.1 (up to 1080p @ 60fps)
    { webcodec: "vp09.00.31.08", webmId: "V_VP9" }, // Level 3.1 (720p @ 60fps)
  ],
  av1: [
    { webcodec: "av01.0.09M.08", webmId: "V_AV1" }, // Level 4.1 (1080p @ 60fps)
    { webcodec: "av01.0.08M.08", webmId: "V_AV1" },
  ],
  vp8: [{ webcodec: "vp8", webmId: "V_VP8" }],
};

/** Returns `true` when the browser supports WebCodecs `VideoEncoder` + `VideoFrame`. */
export function isWebCodecsSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.VideoEncoder === "function" &&
    typeof window.VideoFrame === "function"
  );
}

// --- Minimal EBML / WebM Muxer (zero external dependencies) ---

function u8(bytes: number[]): Uint8Array {
  return new Uint8Array(bytes);
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  let len = 0;
  for (const p of parts) len += p.length;
  const out = new Uint8Array(len);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function encodeVint(value: number): Uint8Array {
  let length = 1;
  while (length < 8 && value >= Math.pow(2, 7 * length) - 1) length++;
  const out = new Uint8Array(length);
  for (let i = length - 1; i >= 0; i--) {
    out[i] = value & 0xff;
    value = Math.floor(value / 256);
  }
  out[0] |= 1 << (8 - length);
  return out;
}

function ebmlEl(id: number[], data: Uint8Array): Uint8Array {
  return concatBytes([u8(id), encodeVint(data.length), data]);
}

function ebmlUint(value: number): Uint8Array {
  if (value === 0) return u8([0]);
  const bytes: number[] = [];
  let v = Math.floor(value);
  while (v > 0) {
    bytes.unshift(v & 0xff);
    v = Math.floor(v / 256);
  }
  return u8(bytes);
}

function ebmlFloat64(value: number): Uint8Array {
  const buf = new ArrayBuffer(8);
  new DataView(buf).setFloat64(0, value, false);
  return new Uint8Array(buf);
}

function ebmlStr(str: string): Uint8Array {
  return new TextEncoder().encode(str);
}

interface MuxedChunk {
  track: 1 | 2;
  data: Uint8Array;
  timestampMs: number;
  keyframe: boolean;
}

/** Standard 19-byte RFC 7845 OpusHead header for Matroska/WebM CodecPrivate. */
function buildOpusHead(channels = 2, sampleRate = 48000, preSkip = 312): Uint8Array {
  const buf = new Uint8Array(19);
  const view = new DataView(buf.buffer);
  const magic = "OpusHead";
  for (let i = 0; i < magic.length; i++) buf[i] = magic.charCodeAt(i);
  buf[8] = 1; // version
  buf[9] = channels;
  view.setUint16(10, preSkip, true);
  view.setUint32(12, sampleRate, true);
  view.setInt16(16, 0, true);
  buf[18] = 0;
  return buf;
}

async function encodeMixedOpusChunks(
  sources: AudioMixSource[],
  startTime: number,
  durationSec: number,
  sampleRate = 48000,
): Promise<MuxedChunk[]> {
  const active = sources.filter((s) => !s.muted && s.volume > 0.001);
  if (
    active.length === 0 ||
    durationSec <= 0 ||
    typeof OfflineAudioContext === "undefined" ||
    typeof AudioEncoder === "undefined" ||
    typeof AudioData === "undefined"
  ) {
    return [];
  }

  try {
    const support = await AudioEncoder.isConfigSupported({
      codec: "opus",
      sampleRate,
      numberOfChannels: 2,
      bitrate: 128_000,
    });
    if (!support.supported) return [];
  } catch {
    return [];
  }

  const totalFrames = Math.max(1, Math.ceil(durationSec * sampleRate));
  const offline = new OfflineAudioContext(2, totalFrames, sampleRate);

  for (const s of active) {
    const src = offline.createBufferSource();
    src.buffer = s.buffer;
    const gain = offline.createGain();
    gain.gain.value = Math.max(0, Math.min(1, s.volume));
    src.connect(gain);
    gain.connect(offline.destination);

    const relOffset = s.offsetSeconds - startTime;
    if (relOffset >= 0) {
      src.start(relOffset, 0);
    } else {
      const bufStart = -relOffset;
      if (bufStart < s.buffer.duration) {
        src.start(0, bufStart);
      }
    }
  }

  const rendered = await offline.startRendering();
  const left = rendered.getChannelData(0);
  const right = rendered.numberOfChannels > 1 ? rendered.getChannelData(1) : left;

  const chunks: MuxedChunk[] = [];
  const encoder = new AudioEncoder({
    output: (chunk) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      chunks.push({
        track: 2,
        data,
        timestampMs: Math.round(chunk.timestamp / 1000),
        keyframe: true,
      });
    },
    error: () => {
      // Non-fatal: continue exporting video track
    },
  });

  encoder.configure({
    codec: "opus",
    sampleRate,
    numberOfChannels: 2,
    bitrate: 128_000,
  });

  const frameSize = 960; // 20ms at 48kHz
  for (let offset = 0; offset < rendered.length; offset += frameSize) {
    const count = Math.min(frameSize, rendered.length - offset);
    const planar = new Float32Array(count * 2);
    planar.set(left.subarray(offset, offset + count), 0);
    planar.set(right.subarray(offset, offset + count), count);
    const audioData = new AudioData({
      format: "f32-planar",
      sampleRate,
      numberOfFrames: count,
      numberOfChannels: 2,
      timestamp: Math.round((offset / sampleRate) * 1_000_000),
      data: planar,
    });
    encoder.encode(audioData);
    audioData.close();
  }

  await encoder.flush();
  encoder.close();
  return chunks;
}

function muxWebM(
  chunks: MuxedChunk[],
  width: number,
  height: number,
  durationMs: number,
  webmCodecId: string,
  hasAudio = false,
): Blob {
  // EBML Header
  const ebmlHeader = ebmlEl(
    [0x1a, 0x45, 0xdf, 0xa3],
    concatBytes([
      ebmlEl([0x42, 0x86], ebmlUint(1)), // EBMLVersion
      ebmlEl([0x42, 0xf7], ebmlUint(1)), // EBMLReadVersion
      ebmlEl([0x42, 0xf2], ebmlUint(4)), // EBMLMaxIDLength
      ebmlEl([0x42, 0xf3], ebmlUint(8)), // EBMLMaxSizeLength
      ebmlEl([0x42, 0x82], ebmlStr("webm")), // DocType
      ebmlEl([0x42, 0x87], ebmlUint(4)), // DocTypeVersion
      ebmlEl([0x42, 0x85], ebmlUint(2)), // DocTypeReadVersion
    ]),
  );

  // Segment Info
  const info = ebmlEl(
    [0x15, 0x49, 0xa9, 0x66],
    concatBytes([
      ebmlEl([0x2a, 0xd7, 0xb1], ebmlUint(1_000_000)), // TimestampScale = 1ms
      ebmlEl([0x44, 0x89], ebmlFloat64(Math.max(1, durationMs))), // Duration (ms)
      ebmlEl([0x4d, 0x80], ebmlStr("beast-canvas")), // MuxingApp
      ebmlEl([0x57, 0x41], ebmlStr("beast-canvas")), // WritingApp
    ]),
  );

  // Video Track
  const videoInfo = ebmlEl(
    [0xe0],
    concatBytes([
      ebmlEl([0xb0], ebmlUint(width)), // PixelWidth
      ebmlEl([0xba], ebmlUint(height)), // PixelHeight
    ]),
  );
  const videoTrackEntry = ebmlEl(
    [0xae],
    concatBytes([
      ebmlEl([0xd7], ebmlUint(1)), // TrackNumber
      ebmlEl([0x73, 0xc5], ebmlUint(1)), // TrackUID
      ebmlEl([0x83], ebmlUint(1)), // TrackType = video
      ebmlEl([0x9c], ebmlUint(0)), // FlagLacing = 0
      ebmlEl([0x86], ebmlStr(webmCodecId)), // CodecID
      videoInfo,
    ]),
  );

  const trackEntries: Uint8Array[] = [videoTrackEntry];
  if (hasAudio) {
    const audioInfo = ebmlEl(
      [0xe1],
      concatBytes([
        ebmlEl([0xb5], ebmlFloat64(48000)), // SamplingFrequency
        ebmlEl([0x9f], ebmlUint(2)), // Channels
      ]),
    );
    const audioTrackEntry = ebmlEl(
      [0xae],
      concatBytes([
        ebmlEl([0xd7], ebmlUint(2)), // TrackNumber = 2
        ebmlEl([0x73, 0xc5], ebmlUint(2)), // TrackUID = 2
        ebmlEl([0x83], ebmlUint(2)), // TrackType = audio
        ebmlEl([0x9c], ebmlUint(0)), // FlagLacing = 0
        ebmlEl([0x86], ebmlStr("A_OPUS")), // CodecID
        ebmlEl([0x63, 0xa2], buildOpusHead(2, 48000)), // CodecPrivate
        audioInfo,
      ]),
    );
    trackEntries.push(audioTrackEntry);
  }
  const tracks = ebmlEl([0x16, 0x54, 0xae, 0x6b], concatBytes(trackEntries));

  // Clusters (start a new cluster on every video keyframe or every 2000ms)
  const clusters: Uint8Array[] = [];
  let clusterBlocks: Uint8Array[] = [];
  let clusterStartMs = 0;

  const flushCluster = () => {
    if (clusterBlocks.length === 0) return;
    clusters.push(
      ebmlEl(
        [0x1f, 0x43, 0xb6, 0x75],
        concatBytes([ebmlEl([0xe7], ebmlUint(clusterStartMs)), ...clusterBlocks]),
      ),
    );
    clusterBlocks = [];
  };

  const sorted = [...chunks].sort((a, b) => a.timestampMs - b.timestampMs || a.track - b.track);
  for (const ch of sorted) {
    if (
      clusterBlocks.length > 0 &&
      ((ch.track === 1 && ch.keyframe) || ch.timestampMs - clusterStartMs >= 2000)
    ) {
      flushCluster();
    }
    if (clusterBlocks.length === 0) {
      clusterStartMs = ch.timestampMs;
    }
    const relTime = Math.max(-32768, Math.min(32767, Math.round(ch.timestampMs - clusterStartMs)));
    const header = u8([
      ch.track === 2 ? 0x82 : 0x81, // Track number 1 or 2 as VINT
      (relTime >> 8) & 0xff,
      relTime & 0xff,
      ch.keyframe ? 0x80 : 0x00,
    ]);
    clusterBlocks.push(ebmlEl([0xa3], concatBytes([header, ch.data])));
  }
  flushCluster();

  const segment = ebmlEl([0x18, 0x53, 0x80, 0x67], concatBytes([info, tracks, ...clusters]));
  const full = concatBytes([ebmlHeader, segment]);
  return new Blob([full.buffer as ArrayBuffer], { type: "video/webm" });
}

async function resolveSupportedCodec(
  preferred: WebCodecType,
  width: number,
  height: number,
  bitrate: number,
  fps: number,
): Promise<{ codec: WebCodecType; webcodec: string; webmId: string }> {
  const order: WebCodecType[] = [preferred, "vp9", "vp8", "av1"];
  const seen = new Set<WebCodecType>();

  for (const type of order) {
    if (seen.has(type)) continue;
    seen.add(type);
    for (const meta of CODEC_CANDIDATES[type]) {
      try {
        const support = await VideoEncoder.isConfigSupported({
          codec: meta.webcodec,
          width,
          height,
          bitrate,
          bitrateMode: "variable",
          latencyMode: "quality",
          framerate: fps,
        });
        if (support.supported) {
          return { codec: type, webcodec: meta.webcodec, webmId: meta.webmId };
        }
      } catch {
        // Try next codec level
      }
    }
  }
  throw new Error("No supported WebCodecs video encoder found for this resolution.");
}

/**
 * Encodes `[startTime, endTime]` from `canvas` using WebCodecs into a downloadable
 * `.webm` Blob and triggers a browser download.
 */
export async function exportVideoWebCodecs(options: VideoExportOptions): Promise<Blob> {
  if (!isWebCodecsSupported()) {
    throw new Error("WebCodecs is not supported in this browser (try Chrome/Edge).");
  }

  const {
    canvas,
    fps,
    startTime,
    endTime,
    codec = "vp9",
    bitrate = 24_000_000,
    filename = `beast-canvas-${Math.random().toString(36).slice(2, 8)}.webm`,
    directoryHandle,
    audioSources = [],
    renderFrame,
    onProgress,
    signal,
  } = options;

  // WebCodecs requires even pixel dimensions for YUV420 encoders
  const width = canvas.width - (canvas.width % 2);
  const height = canvas.height - (canvas.height % 2);
  const duration = Math.max(1 / fps, endTime - startTime);
  const totalFrames = Math.max(1, Math.round(duration * fps));
  const frameDurationUs = Math.round(1_000_000 / fps);

  const resolved = await resolveSupportedCodec(codec, width, height, bitrate, fps);
  const muxedChunks: MuxedChunk[] = [];
  let encoderError: Error | null = null;

  const encoder = new VideoEncoder({
    output: (chunk) => {
      const buf = new Uint8Array(chunk.byteLength);
      chunk.copyTo(buf);
      muxedChunks.push({
        track: 1,
        data: buf,
        timestampMs: Math.round(chunk.timestamp / 1000),
        keyframe: chunk.type === "key",
      });
    },
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });

  encoder.configure({
    codec: resolved.webcodec,
    width,
    height,
    bitrate,
    bitrateMode: "variable",
    latencyMode: "quality",
    framerate: fps,
  });

  const keyInterval = Math.max(1, Math.round(fps));

  try {
    for (let i = 0; i < totalFrames; i++) {
      if (signal?.aborted) {
        throw new Error("Render aborted.");
      }
      if (encoderError) throw encoderError;

      // Backpressure so the encoder queue never overflows or degrades quality
      while (encoder.encodeQueueSize > 6) {
        await new Promise((resolve) => setTimeout(resolve, 6));
        if (signal?.aborted) throw new Error("Render aborted.");
      }

      const t = startTime + i / fps;
      await renderFrame(t);

      const frame = new VideoFrame(canvas, {
        timestamp: i * frameDurationUs,
        duration: frameDurationUs,
        alpha: "discard",
      });
      encoder.encode(frame, { keyFrame: i % keyInterval === 0 });
      frame.close();

      onProgress?.(i + 1, totalFrames);

      // Yield briefly to keep UI responsive during long exports
      if (i % 2 === 0) {
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }

    await encoder.flush();
    if (encoderError) throw encoderError;
  } finally {
    if (encoder.state !== "closed") {
      encoder.close();
    }
  }

  const audioChunks = await encodeMixedOpusChunks(audioSources, startTime, duration);
  const allChunks = audioChunks.length > 0 ? [...muxedChunks, ...audioChunks] : muxedChunks;
  const blob = muxWebM(
    allChunks,
    width,
    height,
    duration * 1000,
    resolved.webmId,
    audioChunks.length > 0,
  );
  const outName = filename.endsWith(".webm") ? filename : `${filename}.webm`;
  if (directoryHandle) {
    await saveBlobToDirectory(directoryHandle, outName, blob);
    return blob;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = outName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return blob;
}
