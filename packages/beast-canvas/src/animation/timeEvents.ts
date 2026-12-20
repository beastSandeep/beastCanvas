import { ThreadGenerator } from "./Thread";

export interface TimeEventRecord {
  /** Event name passed to `waitUntil(name)`. */
  name: string;
  /** Time (seconds from scene start) when `waitUntil(name)` was first reached. */
  initialTime: number;
  /** Extra wait duration (seconds) after `initialTime`, editable by dragging in Studio. */
  offset: number;
}

/**
 * Lightweight per-scene registry tracking `waitUntil(eventName)` markers
 * and their draggable timeline offsets (matching Motion Canvas `TimeEvents`).
 */
export class TimeEventTracker {
  private offsets = new Map<string, number>();
  private records = new Map<string, TimeEventRecord>();
  private currentTime = 0;

  constructor(initialOffsets?: Record<string, number>) {
    if (initialOffsets) {
      for (const [k, v] of Object.entries(initialOffsets)) {
        if (Number.isFinite(v) && v >= 0) this.offsets.set(k, v);
      }
    }
  }

  /** Resets recorded event timestamps before starting/re-seeking a scene pass. */
  reset(): void {
    this.records.clear();
    this.currentTime = 0;
  }

  /** Advances the tracker's internal scene clock. */
  advance(dt: number): void {
    this.currentTime += dt;
  }

  /** Reads the configured wait duration offset for `name` (defaults to `0`). */
  getOffset(name: string): number {
    return this.offsets.get(name) ?? 0;
  }

  /** Sets a new wait duration offset for `name` (called when dragging a marker). */
  setOffset(name: string, seconds: number): void {
    this.offsets.set(name, Math.max(0, seconds));
  }

  /** Returns all offsets as a plain object for persistence. */
  exportOffsets(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [k, v] of this.offsets.entries()) out[k] = v;
    return out;
  }

  /** Registers an event hit at the current scene clock and returns its wait offset. */
  register(name: string): number {
    const offset = this.getOffset(name);
    if (!this.records.has(name)) {
      this.records.set(name, {
        name,
        initialTime: this.currentTime,
        offset,
      });
    }
    return offset;
  }

  /** Returns all events encountered during the last scene pass. */
  getEvents(): TimeEventRecord[] {
    return Array.from(this.records.values());
  }
}

let activeTracker: TimeEventTracker | null = null;

/** Binds the active `TimeEventTracker` for the currently stepping scene. */
export function setActiveTimeEventTracker(tracker: TimeEventTracker | null): void {
  activeTracker = tracker;
}

/**
 * Motion Canvas-style named timeline event:
 * ```ts
 * yield* animationOne();
 * yield* waitUntil("event");
 * yield* animationTwo();
 * ```
 * Registers `"event"` on the timeline so you can drag its marker to adjust timing.
 */
export function* waitUntil(eventName: string): ThreadGenerator {
  const duration = activeTracker ? activeTracker.register(eventName) : 0;
  let elapsed = 0;
  while (elapsed < duration) {
    elapsed += yield;
  }
}
