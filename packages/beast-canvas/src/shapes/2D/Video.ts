import { SignalProp } from "../../animation/signal";
import { Color } from "../../core/Color";
import { GLContext } from "../../core/GLContext";
import { Matrix4 } from "../../core/math/Matrix";
import { Program } from "../../core/Program";
import { VertexArray } from "../../core/VertexArray";
import { Shape, ShapeOptions } from "../Shape";
import type { MediaFit } from "./Img";

export type VideoSource = string | HTMLVideoElement | null;

export interface VideoOptions extends ShapeOptions {
  /** Video URL, `HTMLVideoElement`, or reactive getter. */
  src?: SignalProp<VideoSource>;
  /** Rendered width in pixels (auto-computed from video aspect ratio if omitted). */
  width?: SignalProp<number>;
  /** Rendered height in pixels (auto-computed from video aspect ratio if omitted). */
  height?: SignalProp<number>;
  /** Corner radius in pixels for SDF rounded clipping. @default 0 */
  radius?: SignalProp<number>;
  /** Scaling mode inside `[width, height]`. @default "contain" */
  fit?: MediaFit;
  /** Autoplay video on load (browsers allow autoplay when `muted: true`). @default true */
  playing?: boolean;
  /** Loop playback continuously. @default true */
  loop?: boolean;
  /** Mute audio track. @default true */
  muted?: boolean;
  /** Audio volume `[0..1]`. @default 1 */
  volume?: number;
  /** Playback speed multiplier. @default 1 */
  playbackRate?: number;
  /** Horizontal timeline offset in seconds (shifts when the video starts). @default 0 */
  offsetSeconds?: number;
  /** Trim-in timestamp in seconds (which part of the video file starts playing). @default 0 */
  startAt?: number;
  /** Stereo audio pan (`-1` = full left, `0` = center, `+1` = full right). @default 0 */
  pan?: number;
  /** Optional reactive timestamp (seconds) to scrub/sync video playback deterministically. */
  time?: SignalProp<number> | null;
  /** CORS mode used when loading string URLs. @default "anonymous" */
  crossOrigin?: string | null;
}

const VIDEO_VERT = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPosition;

uniform mat4 uMVP;
uniform vec2 uQuadSize;
uniform vec2 uSize;

out vec2 vLocalPos;
out vec2 vUv;

void main() {
  vLocalPos = aPosition * uQuadSize;
  vUv = vLocalPos / max(uSize, vec2(0.0001)) + 0.5;
  vUv.y = 1.0 - vUv.y;
  gl_Position = uMVP * vec4(vLocalPos, 0.0, 1.0);
}
`;

const VIDEO_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 vLocalPos;
in vec2 vUv;

uniform sampler2D uTex;
uniform vec2 uSize;
uniform vec2 uUVScale;
uniform float uRadius;
uniform float uLineWidth;
uniform vec4 uStroke;
uniform float uOpacity;
uniform int uHasTex;

out vec4 fragColor;

float sdRoundedBox(vec2 p, vec2 halfSize, float radius) {
  vec2 q = abs(p) - (halfSize - vec2(radius));
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
}

void main() {
  vec2 halfSize = uSize * 0.5;
  float r = clamp(uRadius, 0.0, min(halfSize.x, halfSize.y));
  float d = sdRoundedBox(vLocalPos, halfSize, r);
  float aa = max(0.5 * length(vec2(dFdx(d), dFdy(d))), 0.0001);

  float fillMask = 1.0 - smoothstep(-aa, aa, d);
  vec4 sampleCol = vec4(0.0);
  if (uHasTex == 1) {
    vec2 uv = (vUv - 0.5) * uUVScale + 0.5;
    if (uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0) {
      sampleCol = texture(uTex, uv);
    }
  }

  float fillA = sampleCol.a * fillMask;
  vec3 outRGB = sampleCol.rgb;
  float outA = fillA;

  if (uLineWidth > 0.0 && uStroke.a > 0.0) {
    float strokeMask = 1.0 - smoothstep(-aa, aa, abs(d) - uLineWidth * 0.5);
    float strokeA = uStroke.a * strokeMask;
    outA = strokeA + fillA * (1.0 - strokeA);
    outRGB = outA > 0.0001
      ? (uStroke.rgb * strokeA + sampleCol.rgb * fillA * (1.0 - strokeA)) / outA
      : vec3(0.0);
  }

  float finalAlpha = outA * uOpacity;
  if (finalAlpha <= 0.001) discard;
  fragColor = vec4(outRGB, finalAlpha);
}
`;

interface VideoGPU {
  program: Program;
  vao: VertexArray;
}

const videoCache = new WeakMap<GLContext, VideoGPU>();
// Reuse decoded HTMLVideoElements across Studio seeks/scene reloads so large MP4s stay instant
const videoElementCache = new Map<string, HTMLVideoElement>();

/** Pauses, unloads, and removes all cached `<video>` elements to free hardware decoder & GPU memory. */
export function clearVideoCache(): void {
  for (const video of videoElementCache.values()) {
    try {
      video.pause();
      video.removeAttribute("src");
      video.load();
    } catch {
      // Ignore media teardown errors
    }
  }
  videoElementCache.clear();
}

function getVideoGPU(ctx: GLContext): VideoGPU {
  let gpu = videoCache.get(ctx);
  if (gpu) return gpu;
  const vbo = ctx.buffer(
    "vertex",
    new Float32Array([-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5]),
    "static",
  );
  const ibo = ctx.buffer("index", new Uint16Array([0, 1, 2, 0, 2, 3]), "static");
  const vao = ctx
    .vertexArray()
    .setAttribute(0, { buffer: vbo, size: 2 })
    .setIndexBuffer(ibo);
  vao.unbind();
  gpu = { program: ctx.program(VIDEO_VERT, VIDEO_FRAG), vao };
  videoCache.set(ctx, gpu);
  return gpu;
}

function computeUVScale(
  boxW: number,
  boxH: number,
  mediaW: number,
  mediaH: number,
  fit: MediaFit,
): [number, number] {
  if (fit === "fill" || mediaW <= 0 || mediaH <= 0 || boxW <= 0 || boxH <= 0) {
    return [1, 1];
  }
  const boxAspect = boxW / boxH;
  const mediaAspect = mediaW / mediaH;
  if (fit === "cover") {
    return mediaAspect > boxAspect ? [boxAspect / mediaAspect, 1] : [1, mediaAspect / boxAspect];
  }
  return mediaAspect > boxAspect ? [1, mediaAspect / boxAspect] : [boxAspect / mediaAspect, 1];
}

/**
 * 2D WebGL2 HTML5 Video shape (`Video`) streaming frames into a WebGL2 texture
 * with SDF rounded corners, border strokes, `contain` / `cover` / `fill` scaling,
 * and optional reactive `time` scrubbing.
 */
export class Video extends Shape {
  private _src: SignalProp<VideoSource>;
  private _width: SignalProp<number> | null;
  private _height: SignalProp<number> | null;
  private _radius: SignalProp<number>;
  private _time: SignalProp<number> | null;
  fit: MediaFit;
  playing: boolean;
  loop: boolean;
  muted: boolean;
  volume: number;
  playbackRate: number;
  offsetSeconds: number;
  startAt: number;
  pan: number;
  crossOrigin: string | null;

  private activeSrc: VideoSource = null;
  private el: HTMLVideoElement | null = null;
  private _loaded = false;
  private loadPromise: Promise<void> = Promise.resolve();
  private texture: WebGLTexture | null = null;
  private texOwner: GLContext | null = null;
  private lastUploadedTime = -1;
  private mvp = new Matrix4();

  constructor(options: VideoOptions = {}) {
    super(options);
    this._src = options.src ?? null;
    this._width = options.width ?? null;
    this._height = options.height ?? null;
    this._radius = options.radius ?? 0;
    this._time = options.time ?? null;
    this.fit = options.fit ?? "contain";
    this.playing = options.playing ?? true;
    this.loop = options.loop ?? true;
    this.muted = options.muted ?? true;
    this.volume = options.volume ?? 1;
    this.playbackRate = options.playbackRate ?? 1;
    this.offsetSeconds = options.offsetSeconds ?? 0;
    this.startAt = Math.max(0, options.startAt ?? 0);
    this.pan = options.pan ?? 0;
    this.crossOrigin = options.crossOrigin === undefined ? "anonymous" : options.crossOrigin;
    this.syncSource();
  }

  get src(): VideoSource {
    return typeof this._src === "function" ? this._src() : this._src;
  }

  set src(value: SignalProp<VideoSource>) {
    this._src = value;
    this.syncSource();
  }

  get videoElement(): HTMLVideoElement | null {
    return this.el;
  }

  get duration(): number {
    return this.el && Number.isFinite(this.el.duration) ? this.el.duration : 0;
  }

  get currentTime(): number {
    return this.el ? this.el.currentTime : 0;
  }

  get loaded(): boolean {
    return this._loaded;
  }

  get width(): number {
    if (this._width !== null) {
      return typeof this._width === "function" ? this._width() : this._width;
    }
    if (this._height !== null && this.el && this.el.videoHeight > 0) {
      const h = typeof this._height === "function" ? this._height() : this._height;
      return h * (this.el.videoWidth / this.el.videoHeight);
    }
    return this.el?.videoWidth || 480;
  }

  set width(value: SignalProp<number>) {
    this._width = value;
  }

  get height(): number {
    if (this._height !== null) {
      return typeof this._height === "function" ? this._height() : this._height;
    }
    if (this._width !== null && this.el && this.el.videoWidth > 0) {
      const w = typeof this._width === "function" ? this._width() : this._width;
      return w * (this.el.videoHeight / this.el.videoWidth);
    }
    return this.el?.videoHeight || 270;
  }

  set height(value: SignalProp<number>) {
    this._height = value;
  }

  get radius(): number {
    return typeof this._radius === "function" ? this._radius() : this._radius;
  }

  set radius(value: SignalProp<number>) {
    this._radius = value;
  }

  play(): this {
    this.playing = true;
    this.el?.play().catch(() => {});
    return this;
  }

  pause(): this {
    this.playing = false;
    this.el?.pause();
    return this;
  }

  seek(seconds: number): this {
    if (!this.el) return this;
    const adjusted = Math.max(0, this.startAt + seconds - this.offsetSeconds);
    const clamped = this.duration > 0 ? Math.min(this.duration, adjusted) : adjusted;
    if (Math.abs(this.el.currentTime - clamped) > 0.04) {
      this.el.currentTime = clamped;
    }
    return this;
  }

  /** Sets video audio volume (`0..1`) and syncs immediately to the underlying element. */
  setVolume(v: number): this {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.el) this.el.volume = this.volume;
    return this;
  }

  /** Mutes or unmutes the video's audio track. */
  setMuted(muted: boolean): this {
    this.muted = muted;
    if (this.el) this.el.muted = muted;
    return this;
  }

  /** Seeks the video and resolves once the target frame has finished decoding (for exports). */
  seekFrame(timelineSeconds: number): Promise<void> {
    const v = this.el;
    if (!v) return Promise.resolve();
    const localTime = Math.max(0, timelineSeconds - this.offsetSeconds);
    const playableLen = Math.max(0.01, this.duration - this.startAt);
    const rawTarget = this.startAt + localTime;
    const target =
      this.loop && this.duration > 0 ? this.startAt + (localTime % playableLen) : rawTarget;
    const clamped = this.duration > 0 ? Math.min(this.duration, Math.max(0, target)) : Math.max(0, target);
    if (Math.abs(v.currentTime - clamped) <= 0.015 && v.readyState >= 2) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(done, 1500);
      v.addEventListener("seeked", done, { once: true });
      v.currentTime = clamped;
    });
  }

  /** Resolves once the video has decoded at least its first frame. */
  whenLoaded(): Promise<void> {
    this.syncSource();
    return this.loadPromise;
  }

  protected override getHalfSize(): [number, number] {
    return [this.width * 0.5, this.height * 0.5];
  }

  private syncSource(): void {
    const next = this.src;
    if (next === this.activeSrc) return;
    this.activeSrc = next;
    this._loaded = false;

    if (!next) {
      this.el?.pause();
      this.el = null;
      this.loadPromise = Promise.resolve();
      return;
    }

    let video: HTMLVideoElement;
    if (typeof next === "string") {
      if (typeof document === "undefined") {
        this.loadPromise = Promise.resolve();
        return;
      }
      const cached = videoElementCache.get(next);
      if (cached) {
        video = cached;
      } else {
        video = document.createElement("video");
        video.playsInline = true;
        video.preload = "auto";
        if (this.crossOrigin && /^https?:\/\//i.test(next) && !next.startsWith(location.origin)) {
          video.crossOrigin = this.crossOrigin;
        }
        video.src = next;
        videoElementCache.set(next, video);
      }
    } else {
      video = next;
    }

    video.loop = this.loop;
    video.muted = this.muted;
    video.volume = Math.max(0, Math.min(1, this.volume));
    video.playbackRate = this.playbackRate;
    this.el = video;

    this.loadPromise = new Promise<void>((resolve) => {
      if (video.readyState >= 2) {
        this._loaded = true;
        resolve();
        return;
      }
      const onReady = () => {
        this._loaded = true;
        resolve();
      };
      video.addEventListener("loadeddata", onReady, { once: true });
      video.addEventListener("error", () => resolve(), { once: true });
    });

    if (this.playing && this._time === null) {
      video.play().catch(() => {});
    }
  }

  /** Routes the video & its audio cleanly for Studio timeline sync (`playing` / `currentTime`). */
  syncWithTimeline(timelineSeconds: number, isPlaying: boolean): void {
    const v = this.el;
    if (!v) return;
    const localTime = timelineSeconds - this.offsetSeconds;
    v.muted = this.muted;
    v.volume = Math.max(0, Math.min(1, this.volume));
    v.playbackRate = this.playbackRate;

    if (localTime < 0 || (this.duration > 0 && this.startAt + localTime > this.duration && !this.loop)) {
      if (!v.paused) v.pause();
      return;
    }
    const playableLen = Math.max(0.01, this.duration - this.startAt);
    const rawTarget = this.startAt + localTime;
    const target =
      this.loop && this.duration > 0 ? this.startAt + (localTime % playableLen) : rawTarget;
    if (Math.abs(v.currentTime - target) > (isPlaying ? 0.25 : 0.04)) {
      v.currentTime = Math.max(0, this.duration > 0 ? Math.min(this.duration, target) : target);
    }
    if (isPlaying && v.paused && this._loaded) {
      this.playing = true;
      v.play().catch(() => {});
    } else if (!isPlaying && !v.paused) {
      this.playing = false;
      v.pause();
    }
  }

  private syncPlayback(): void {
    const v = this.el;
    if (!v) return;
    v.loop = this.loop;
    v.muted = this.muted;
    v.volume = Math.max(0, Math.min(1, this.volume));
    v.playbackRate = this.playbackRate;

    if (this._time !== null) {
      const target = typeof this._time === "function" ? this._time() : this._time;
      this.seek(target);
      if (!v.paused) v.pause();
    } else if (this.playing && v.paused && this._loaded) {
      v.play().catch(() => {});
    } else if (!this.playing && !v.paused) {
      v.pause();
    }
  }

  private ensureTexture(ctx: GLContext): boolean {
    this.syncSource();
    this.syncPlayback();
    const v = this.el;
    if (!v || v.readyState < 2) return false;

    const gl = ctx.gl;
    const isNewTex = !this.texture || this.texOwner !== ctx;
    if (isNewTex) {
      this.texture = gl.createTexture();
      this.texOwner = ctx;
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    // Skip expensive ~8MB 1080p texImage2D uploads when the decoded frame timestamp hasn't changed
    if (!isNewTex && Math.abs(v.currentTime - this.lastUploadedTime) < 1e-4 && v.paused) {
      return true;
    }
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, v);
    this.lastUploadedTime = v.currentTime;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return true;
  }

  override draw(
    ctx: GLContext,
    model: Matrix4,
    viewProj: Matrix4,
    worldOpacity = this.opacity(),
  ): void {
    const hasTex = this.ensureTexture(ctx);
    if (!hasTex && this.strokeWidth <= 0) return;
    const w = this.width;
    const h = this.height;
    const mw = this.el?.videoWidth || w;
    const mh = this.el?.videoHeight || h;
    const { program, vao } = getVideoGPU(ctx);
    const gl = ctx.gl;
    const pad = Math.max(this.strokeWidth, 0) + 4;
    this.mvp.set(viewProj).multiply(model);

    program.use();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, hasTex && this.texture ? this.texture : null);
    program.setUniforms({
      uMVP: this.mvp,
      uQuadSize: [w + pad, h + pad],
      uSize: [w, h],
      uUVScale: computeUVScale(w, h, mw, mh, this.fit),
      uRadius: this.radius,
      uLineWidth: this.strokeWidth,
      uStroke: Color.toRGBA(this.stroke()),
      uOpacity: worldOpacity,
      uTex: 0,
      uHasTex: hasTex ? 1 : 0,
    });
    vao.bind();
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
  }
}
