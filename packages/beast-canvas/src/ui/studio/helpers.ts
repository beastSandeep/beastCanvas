import { Thread } from "../../animation/Thread";
import {
  setActiveTimeEventTracker,
  TimeEventRecord,
  TimeEventTracker,
} from "../../animation/timeEvents";
import { Camera } from "../../renderer/Camera";
import { createSceneView, SceneDefinition } from "../../scene/makeScene";
import { Scene } from "../../scene/Scene";
import type { Shape } from "../../shapes/Shape";
import type { StudioSceneEntry, StudioSceneInput } from "./types";

export function isNormalizedEntry(input: StudioSceneInput): input is StudioSceneEntry {
  return "scene" in input && typeof input.scene === "object" && "run" in input.scene;
}

/**
 * Dry-runs a scene generator up to `maxSeconds` to compute its timeline duration and events.
 * Emits a warning if the generator hits `maxSeconds` without an explicit `duration`.
 */
export function measureScene(
  definition: SceneDefinition,
  fps: number,
  maxSeconds: number,
  tracker: TimeEventTracker,
): { duration: number; events: TimeEventRecord[] } {
  tracker.reset();
  setActiveTimeEventTracker(tracker);
  const probeScene = new Scene();
  const probeCamera = new Camera();
  const probeView = createSceneView(probeScene, probeCamera);
  const thread = new Thread(definition.run(probeView));
  const dt = 1 / Math.max(1, fps);
  const maxSteps = Math.ceil(maxSeconds / dt);
  let steps = 0;

  while (steps < maxSteps && thread.step(dt)) {
    tracker.advance(dt);
    steps++;
  }
  setActiveTimeEventTracker(null);
  if (steps >= maxSteps && definition.duration === undefined) {
    console.warn(
      `[Beast Canvas] Scene "${definition.name ?? "unnamed"}" reached maxMeasureSeconds (${maxSeconds}s). ` +
        `Pass a higher maxMeasureSeconds in createStudio({ maxMeasureSeconds: ... }) if this animation is longer.`,
    );
  }
  const measured = Math.max(dt, steps * dt);
  return {
    duration:
      definition.duration !== undefined && definition.duration > 0 ? definition.duration : measured,
    events: tracker.getEvents(),
  };
}

export function formatTime(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = s - mins * 60;
  return `${String(mins).padStart(2, "0")}:${rem.toFixed(2).padStart(5, "0")}`;
}

export function resolveContainer(container?: HTMLElement | string): HTMLElement {
  if (!container) return document.body;
  if (typeof container === "string") {
    const el = document.querySelector<HTMLElement>(container);
    if (!el) throw new Error(`Studio container not found: "${container}"`);
    return el;
  }
  return container;
}

export function getShapeNumericProps(shape: Shape): { key: string; label: string; step: number }[] {
  const rec = shape as unknown as Record<string, unknown>;
  const candidates: { key: string; label: string; step: number }[] = [
    { key: "width", label: "Width", step: 1 },
    { key: "height", label: "Height", step: 1 },
    { key: "depth", label: "Depth", step: 1 },
    { key: "radius", label: "Radius", step: 1 },
    { key: "strokeWidth", label: "Line W", step: 0.5 },
  ];
  return candidates.filter((c) => typeof rec[c.key] === "number");
}
