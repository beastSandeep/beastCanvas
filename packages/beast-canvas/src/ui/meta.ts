/**
 * Motion Canvas-style `.meta` state persistence for Beast Canvas Studio.
 *
 * Stores project/scene settings and `waitUntil()` event offsets as clean JSON
 * matching Motion Canvas's `*.meta` files:
 * - Automatically persists to `localStorage` so edits survive page refreshes.
 * - Can export (`<project>.meta`) and import `.meta` JSON files directly alongside scenes.
 */

import type { WebCodecType } from "./VideoExporter";

export interface SceneMetaData {
  /** Draggable `waitUntil(eventName)` offsets in seconds. */
  timeEvents: Record<string, number>;
}

export interface AudioTrackMetaData {
  volume: number;
  muted: boolean;
  offsetSeconds: number;
}

export type AntiAliasingMode = "off" | "msaa-2" | "msaa-4" | "msaa-8" | "fxaa" | "ssaa-2x";

export interface StudioMetaData {
  version: number;
  shared: {
    background: string;
    size: [number, number];
    range: [number | null, number | null];
  };
  preview: {
    fps: number;
    scale: number;
  };
  rendering: {
    fps: number;
    scale: number;
    codec: WebCodecType;
    bitrateMbps: number;
  };
  hud: {
    visible: boolean;
    grid: boolean;
    safeArea: boolean;
    nulls?: boolean;
    objects?: boolean;
    axes?: boolean;
  };
  webgl: {
    msaaSamples: number;
    viewAA?: AntiAliasingMode;
    renderAA?: AntiAliasingMode;
    depthTest: boolean;
    alphaBlend: boolean;
    cullFace: boolean;
  };
  timeline?: {
    zoom: number;
    height?: number;
  };
  audio?: Record<string, AudioTrackMetaData>;
  effects?: Record<string, number>;
  effectsByScene?: Record<string, Record<string, number>>;
  effectsEnabled?: { viewport: boolean; render: boolean; pause?: boolean };
  scenes: Record<string, SceneMetaData>;
}

const META_PREFIX = "beast-canvas:meta:";

export function createDefaultMeta(
  background: string,
  width: number,
  height: number,
  fps: number,
  scale: number,
): StudioMetaData {
  return {
    version: 1,
    shared: {
      background,
      size: [width, height],
      range: [null, null],
    },
    preview: {
      fps,
      scale,
    },
    rendering: {
      fps,
      scale: 1,
      codec: "vp9",
      bitrateMbps: 24,
    },
    hud: {
      visible: true,
      grid: false,
      safeArea: false,
      nulls: true,
      objects: false,
      axes: false,
    },
    webgl: {
      msaaSamples: 0,
      viewAA: "fxaa",
      renderAA: "ssaa-2x",
      depthTest: true,
      alphaBlend: true,
      cullFace: false,
    },
    timeline: {
      zoom: 1,
      height: 152,
    },
    audio: {},
    effects: {},
    effectsByScene: {},
    effectsEnabled: { viewport: true, render: true },
    scenes: {},
  };
}

function metaKey(projectName: string): string {
  return `${META_PREFIX}${projectName.toLowerCase().replace(/\s+/g, "-")}`;
}

/** Loads saved `.meta` state from `localStorage`, returning `null` if none exists. */
export function loadMetaFromStorage(projectName: string): Partial<StudioMetaData> | null {
  try {
    const raw = localStorage.getItem(metaKey(projectName));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Partial<StudioMetaData>) : null;
  } catch {
    return null;
  }
}

/** Persists `.meta` state to `localStorage`. */
export function saveMetaToStorage(projectName: string, meta: StudioMetaData): void {
  try {
    localStorage.setItem(metaKey(projectName), JSON.stringify(meta, null, 2));
  } catch {
    // Ignore storage quota errors
  }
}

let diskSaveTimer: number | null = null;

/** Saves `.meta` JSON directly to disk via the Vite dev-server plugin (if active). */
export function syncMetaToDisk(projectName: string, meta: StudioMetaData): void {
  if (typeof fetch !== "function") return;
  if (diskSaveTimer !== null) window.clearTimeout(diskSaveTimer);
  diskSaveTimer = window.setTimeout(() => {
    diskSaveTimer = null;
    const key = encodeURIComponent(projectName);
    fetch(`/__beast_meta?name=${key}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(meta),
    }).catch(() => {
      // Silently ignored when running without the Vite dev plugin
    });
  }, 200);
}

/** Loads `.meta` JSON from disk via the Vite dev-server plugin (returns `null` if unavailable). */
export async function loadMetaFromDisk(
  projectName: string,
): Promise<Partial<StudioMetaData> | null> {
  if (typeof fetch !== "function") return null;
  try {
    const key = encodeURIComponent(projectName);
    const res = await fetch(`/__beast_meta?name=${key}`);
    if (!res.ok) return null;
    const parsed = (await res.json()) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as Partial<StudioMetaData>) : null;
  } catch {
    return null;
  }
}

/** Triggers a download of `<projectName>.meta` JSON (can be committed beside scenes). */
export function downloadMetaFile(projectName: string, meta: StudioMetaData): void {
  const filename = `${projectName.toLowerCase().replace(/\s+/g, "-")}.meta`;
  const blob = new Blob([JSON.stringify(meta, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Opens a file picker to load a `.meta` JSON file. */
export function importMetaFile(): Promise<Partial<StudioMetaData>> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".meta,.json";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        reject(new Error("No file selected."));
        return;
      }
      try {
        const text = await file.text();
        const parsed = JSON.parse(text) as unknown;
        if (!parsed || typeof parsed !== "object") {
          throw new Error("Invalid .meta file format.");
        }
        resolve(parsed as Partial<StudioMetaData>);
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    };
    input.click();
  });
}
