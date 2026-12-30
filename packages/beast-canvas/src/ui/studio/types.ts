import type { TimeEventRecord, TimeEventTracker } from "../../animation/timeEvents";
import type { SolidColorInput } from "../../core/Color";
import type { GLContextOptions } from "../../core/GLContext";
import type { SceneDefinition } from "../../scene/makeScene";
import type { ProjectionMode } from "../../types";
import type { AudioTrack } from "../AudioTrack";

export interface StudioSceneEntry {
  name?: string;
  scene: SceneDefinition;
}

export type StudioSceneInput = SceneDefinition | StudioSceneEntry;

export interface StudioOptions extends GLContextOptions {
  /** Container element or selector where the Studio UI mounts (defaults to `document.body`). */
  container?: HTMLElement | string;
  /** Existing `<canvas>` element or selector (a new canvas is created inside Studio if omitted). */
  canvas?: HTMLCanvasElement | string;
  /** Scenes to load in playback order. */
  scenes: StudioSceneInput[];
  /** Canvas logical width (defaults to `800`). */
  width?: number;
  /** Canvas logical height (defaults to `600`). */
  height?: number;
  /** Default editor stage background color behind the canvas (defaults to `#0b1120`). */
  background?: SolidColorInput;
  /** Preview resolution multiplier (e.g. `0.5` for half-res fast preview, `1` for native). */
  previewScale?: number;
  /** Offscreen MSAA Framebuffer sample count (`0` = off, `2`/`4`/`8` = MSAA FBO). */
  msaaSamples?: number;
  /** Initial camera projection mode (defaults to `"perspective"`). */
  projection?: ProjectionMode;
  /** Initial perspective FOV in degrees (defaults to `45`). */
  fov?: number;
  /** Initial playback FPS (defaults to `60`). */
  fps?: number;
  /** Enable runtime WebGL2 `Debug` checks (defaults to `true`). */
  debug?: boolean;
  /** Show an on-screen error overlay if a draw call crashes (defaults to `true`). */
  showDebugOverlay?: boolean;
  /** Auto-start playback on mount (defaults to `false`). */
  autoPlay?: boolean;
  /** Loop playback across all scenes (defaults to `true`). */
  loop?: boolean;
  /** Optional audio track(s) displayed as waveform lanes & synced to playback. */
  audio?: StudioAudioInput | StudioAudioInput[];
  /** Initial audio volume in `[0..1]` when passing a single URL string (defaults to `0.85`). */
  audioVolume?: number;
  /** Studio header title (defaults to `"Beast Canvas"`). */
  title?: string;
  /** Max seconds to dry-measure a scene generator for timeline length (defaults to `120`). */
  maxMeasureSeconds?: number;
}

export interface StudioAudioConfig {
  /** Audio URL or pre-loaded `AudioTrack` instance. */
  src: string | AudioTrack;
  /** Optional display label shown on the timeline lane. */
  name?: string;
  /** Initial volume in `[0..1]`. @default 0.85 */
  volume?: number;
  /** Horizontal timeline offset in seconds (can be positive or negative). @default 0 */
  offsetSeconds?: number;
  /** Start muted. @default false */
  muted?: boolean;
}

export type StudioAudioInput = string | AudioTrack | StudioAudioConfig;

export interface StudioHandle {
  play(): void;
  pause(): void;
  restart(): void;
  seek(timeSeconds: number): void;
  /** Hot-reloads a single scene in-place without recreating Studio or GPU contexts. */
  replaceScene(nameOrIndex: number | string, definition: SceneDefinition): void;
  destroy(): void;
}

export type SidebarTab =
  | "video"
  | "camera"
  | "hierarchy"
  | "inspector"
  | "generator"
  | "curves"
  | "effects"
  | "debug"
  | "shortcuts";

export interface NormalizedScene {
  name: string;
  definition: SceneDefinition;
  duration: number;
  startTime: number;
  endTime: number;
  color: string;
  tracker: TimeEventTracker;
  events: TimeEventRecord[];
}

export const SCENE_COLORS = [
  "#4ec9ff",
  "#a78bfa",
  "#34d399",
  "#f472b6",
  "#fbbf24",
  "#60a5fa",
  "#fb7185",
  "#2dd4bf",
];
