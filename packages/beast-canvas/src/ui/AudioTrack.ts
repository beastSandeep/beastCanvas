/**
 * Zero-dependency Web Audio API track helper providing:
 * - Audio decoding (`mp3`, `wav`, `ogg`, `m4a`)
 * - Peak waveform extraction for timeline rendering
 * - Real-time playback synced to Studio `play()` / `pause()` / `seek()`
 */
export class AudioTrack {
  private ctx: AudioContext | null = null;
  private buffer: AudioBuffer | null = null;
  private source: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;

  name = "";
  volume = 0.85;
  muted = false;
  offsetSeconds = 0;
  peaks: Float32Array = new Float32Array(0);
  private playing = false;

  get duration(): number {
    return this.buffer?.duration ?? 0;
  }

  get loaded(): boolean {
    return this.buffer !== null;
  }

  /** Returns the decoded `AudioBuffer` for offline WebM/Opus export mixing. */
  getAudioBuffer(): AudioBuffer | null {
    return this.buffer;
  }

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.gain = this.ctx.createGain();
      this.gain.gain.value = this.muted ? 0 : this.volume;
      this.gain.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  /** Decodes an audio file from an `ArrayBuffer` and computes waveform peaks. */
  async loadArrayBuffer(data: ArrayBuffer, name = "audio", buckets = 1024): Promise<void> {
    this.stop();
    const ctx = this.ensureContext();
    this.buffer = await ctx.decodeAudioData(data.slice(0));
    this.name = name;
    this.peaks = computePeaks(this.buffer, buckets);
  }

  /** Fetches and decodes an audio file from a URL. */
  async loadURL(url: string, buckets = 1024): Promise<void> {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to load audio (${res.status}): ${url}`);
    const name = url.split("/").pop() ?? "audio";
    await this.loadArrayBuffer(await res.arrayBuffer(), name, buckets);
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.gain) this.gain.gain.value = this.muted ? 0 : this.volume;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.gain) this.gain.gain.value = muted ? 0 : this.volume;
  }

  /** Starts audio playback aligned to `timelineSeconds`. */
  play(timelineSeconds: number): void {
    if (!this.buffer) return;
    this.stop();
    const ctx = this.ensureContext();
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {
        // Ignore autoplay rejection until user interaction
      });
    }
    const startAt = timelineSeconds - this.offsetSeconds;
    if (startAt >= this.buffer.duration) return;

    const src = ctx.createBufferSource();
    src.buffer = this.buffer;
    src.connect(this.gain!);
    const when = startAt < 0 ? ctx.currentTime + -startAt : ctx.currentTime;
    const bufOffset = Math.max(0, startAt);
    src.start(when, bufOffset);
    this.source = src;
    this.playing = true;
  }

  /** Stops playback cleanly. */
  stop(): void {
    if (this.source) {
      try {
        this.source.stop();
      } catch {
        // Ignore if already stopped
      }
      this.source.disconnect();
      this.source = null;
    }
    this.playing = false;
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  /** Clears the loaded audio buffer and waveform peaks. */
  clear(): void {
    this.stop();
    this.buffer = null;
    this.name = "";
    this.peaks = new Float32Array(0);
  }

  /** Stops playback, frees decoded buffers, and closes the underlying `AudioContext`. */
  dispose(): void {
    this.clear();
    if (this.gain) {
      this.gain.disconnect();
      this.gain = null;
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {
        // Ignore if already closed
      });
      this.ctx = null;
    }
  }

  /** Renders a crisp mirrored waveform inside a 2D `<canvas>` context. */
  drawWaveform(
    c2d: CanvasRenderingContext2D,
    width: number,
    height: number,
    color = "#38bdf8",
  ): void {
    c2d.clearRect(0, 0, width, height);
    if (this.peaks.length === 0) return;
    const midY = height * 0.5;
    const maxAmp = height * 0.44;
    const step = width / this.peaks.length;
    c2d.fillStyle = color;
    for (let i = 0; i < this.peaks.length; i++) {
      const h = Math.max(1, this.peaks[i] * maxAmp);
      c2d.fillRect(i * step, midY - h, Math.max(1, step * 0.8), h * 2);
    }
  }
}

function computePeaks(buffer: AudioBuffer, buckets: number): Float32Array {
  const out = new Float32Array(buckets);
  const chan = buffer.getChannelData(0);
  const blockSize = Math.max(1, Math.floor(chan.length / buckets));
  let globalMax = 0.0001;
  for (let i = 0; i < buckets; i++) {
    let peak = 0;
    const start = i * blockSize;
    const end = Math.min(chan.length, start + blockSize);
    for (let j = start; j < end; j++) {
      const abs = Math.abs(chan[j]);
      if (abs > peak) peak = abs;
    }
    out[i] = peak;
    if (peak > globalMax) globalMax = peak;
  }
  for (let i = 0; i < buckets; i++) {
    out[i] /= globalMax;
  }
  return out;
}
