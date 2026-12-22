import { clamp01, Easing, EasingFn } from "../animation/easing";
import { ThreadGenerator } from "../animation/Thread";
import { SolidColorInput } from "../core/Color";
import { Circle } from "../shapes/2D/Circle";
import { Rect } from "../shapes/2D/Rect";
import { SceneView } from "./makeScene";

export type TransitionDirection = "left" | "right" | "up" | "down";
export type TransitionMode = "in" | "out";
export type TransitionKind =
  | "fade"
  | "slide"
  | "wipe"
  | "iris"
  | "flash"
  | "zoom"
  | "glitch"
  | "blur"
  | "pixelate";

export interface TransitionOptions {
  /** Duration in seconds. @default 0.65 */
  duration?: number;
  /** Transition direction (`"in"` reveals the scene, `"out"` hides it). @default "in" */
  mode?: TransitionMode;
  /** Curtain / flash color for overlay transitions. @default "#050811" */
  color?: SolidColorInput;
  /** Slide / wipe direction. @default "left" */
  direction?: TransitionDirection;
  /** Easing curve. @default Easing.easeInOutCubic */
  easing?: EasingFn;
  /** Stage width in world units for overlay curtains. @default 2600 */
  width?: number;
  /** Stage height in world units for overlay curtains. @default 1600 */
  height?: number;
}

function makeCurtain(color: SolidColorInput, width: number, height: number): Rect {
  return new Rect({
    name: "__transition_curtain__",
    width,
    height,
    z: 900,
    renderOrder: 9999,
    fill: color,
    opacity: 1,
  });
}

/** Sets/clears the active transition label on the scene so Studio UI can display it live. */
function markTransition(scene: SceneView, label: string | null): void {
  scene.scene.variables.set("__transition__", label ?? "");
}

/** Smoothly fades the scene in from or out to a solid color curtain. */
export function* fadeTransition(
  scene: SceneView,
  opts: TransitionOptions = {},
): ThreadGenerator {
  const duration = opts.duration ?? 0.65;
  const mode = opts.mode ?? "in";
  const ease = opts.easing ?? Easing.easeInOutCubic;
  const curtain = makeCurtain(
    opts.color ?? "#050811",
    opts.width ?? 2600,
    opts.height ?? 1600,
  );
  scene.add(curtain);
  markTransition(scene, `fade (${mode})`);
  let elapsed = 0;
  while (elapsed < duration) {
    const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
    curtain.opacity = mode === "in" ? 1 - p : p;
    elapsed += yield;
  }
  curtain.opacity = mode === "in" ? 0 : 1;
  if (mode === "in") scene.remove(curtain);
  markTransition(scene, null);
}

/** Slides a solid color curtain across the scene to reveal (`"in"`) or cover (`"out"`). */
export function* slideTransition(
  scene: SceneView,
  opts: TransitionOptions = {},
): ThreadGenerator {
  const duration = opts.duration ?? 0.65;
  const mode = opts.mode ?? "in";
  const dir = opts.direction ?? "left";
  const ease = opts.easing ?? Easing.easeInOutCubic;
  const w = opts.width ?? 2600;
  const h = opts.height ?? 1600;
  const curtain = makeCurtain(opts.color ?? "#050811", w, h);

  const dx = dir === "left" ? -w : dir === "right" ? w : 0;
  const dy = dir === "up" ? h : dir === "down" ? -h : 0;

  scene.add(curtain);
  let elapsed = 0;
  while (elapsed < duration) {
    const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
    const t = mode === "in" ? p : 1 - p;
    curtain.position.set(dx * t, dy * t, 900);
    elapsed += yield;
  }
  if (mode === "in") {
    scene.remove(curtain);
  } else {
    curtain.position.set(0, 0, 900);
  }
}

/** Linear edge wipe transition scaling a curtain from one side. */
export function* wipeTransition(
  scene: SceneView,
  opts: TransitionOptions = {},
): ThreadGenerator {
  const duration = opts.duration ?? 0.65;
  const mode = opts.mode ?? "in";
  const dir = opts.direction ?? "left";
  const ease = opts.easing ?? Easing.easeInOutCubic;
  const w = opts.width ?? 2600;
  const h = opts.height ?? 1600;
  const curtain = makeCurtain(opts.color ?? "#050811", w, h);

  scene.add(curtain);
  let elapsed = 0;
  while (elapsed < duration) {
    const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
    const k = mode === "in" ? 1 - p : p;
    if (dir === "left" || dir === "right") {
      curtain.scale.set(Math.max(0.0001, k), 1, 1);
      const sign = dir === "left" ? -1 : 1;
      curtain.position.set(sign * (1 - k) * w * 0.5, 0, 900);
    } else {
      curtain.scale.set(1, Math.max(0.0001, k), 1);
      const sign = dir === "up" ? 1 : -1;
      curtain.position.set(0, sign * (1 - k) * h * 0.5, 900);
    }
    elapsed += yield;
  }
  if (mode === "in") {
    scene.remove(curtain);
  }
}

/** Circular iris wipe transition opening (`"in"`) or closing (`"out"`) at the center. */
export function* irisTransition(
  scene: SceneView,
  opts: TransitionOptions = {},
): ThreadGenerator {
  const duration = opts.duration ?? 0.75;
  const mode = opts.mode ?? "in";
  const ease = opts.easing ?? Easing.easeInOutCubic;
  const maxR = Math.hypot(opts.width ?? 2200, opts.height ?? 1400) * 0.65;
  const ring = new Circle({
    name: "__transition_iris__",
    radius: maxR,
    z: 900,
    renderOrder: 9999,
    fill: opts.color ?? "#050811",
    opacity: 1,
  });
  scene.add(ring);
  let elapsed = 0;
  while (elapsed < duration) {
    const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
    const k = mode === "in" ? 1 - p : p;
    ring.scale.set(Math.max(0.0001, k), Math.max(0.0001, k), 1);
    elapsed += yield;
  }
  if (mode === "in") {
    scene.remove(ring);
  }
}

/** Quick cinema flash transition (peaks white/color brightness then settles). */
export function* flashTransition(
  scene: SceneView,
  opts: TransitionOptions = {},
): ThreadGenerator {
  const duration = opts.duration ?? 0.45;
  const ease = opts.easing ?? Easing.easeOutCubic;
  const flash = makeCurtain(
    opts.color ?? "#f8fafc",
    opts.width ?? 2600,
    opts.height ?? 1600,
  );
  scene.add(flash);
  let elapsed = 0;
  while (elapsed < duration) {
    const p = clamp01(elapsed / Math.max(1e-6, duration));
    flash.opacity = Math.sin(p * Math.PI) * (1 - ease(p) * 0.2);
    elapsed += yield;
  }
  scene.remove(flash);
}

/** Smooth camera-zoom + fade transition via `scene.camera` and `scene.effects`. */
export function* zoomTransition(
  scene: SceneView,
  opts: TransitionOptions = {},
): ThreadGenerator {
  const duration = opts.duration ?? 0.65;
  const mode = opts.mode ?? "in";
  const ease = opts.easing ?? Easing.easeInOutCubic;
  const baseZ = scene.camera.position.z();
  const baseBri = scene.effects.brightness();
  let elapsed = 0;
  while (elapsed < duration) {
    const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
    const k = mode === "in" ? 1 - p : p;
    scene.camera.position.z(baseZ - k * 320);
    scene.effects.brightness(baseBri * (1 - k * 0.85));
    elapsed += yield;
  }
  scene.camera.position.z(baseZ);
  scene.effects.brightness(baseBri);
}

/** Digital glitch + RGB shift + chromatic aberration transition cut. */
export function* glitchTransition(
  scene: SceneView,
  opts: TransitionOptions = {},
): ThreadGenerator {
  const duration = opts.duration ?? 0.55;
  const prevGlitch = scene.effects.glitch();
  const prevRgb = scene.effects.rgbShift();
  const prevChroma = scene.effects.chromatic();
  let elapsed = 0;
  while (elapsed < duration) {
    const p = clamp01(elapsed / Math.max(1e-6, duration));
    const wave = Math.sin(p * Math.PI);
    scene.effects.glitch(wave * 0.9);
    scene.effects.rgbShift(wave * 1.1);
    scene.effects.chromatic(wave * 1.2);
    elapsed += yield;
  }
  scene.effects.glitch(prevGlitch);
  scene.effects.rgbShift(prevRgb);
  scene.effects.chromatic(prevChroma);
}

/** Soft Gaussian blur + brightness fade transition. */
export function* blurTransition(
  scene: SceneView,
  opts: TransitionOptions = {},
): ThreadGenerator {
  const duration = opts.duration ?? 0.6;
  const mode = opts.mode ?? "in";
  const ease = opts.easing ?? Easing.easeInOutCubic;
  const prevBlur = scene.effects.blur();
  const prevBri = scene.effects.brightness();
  let elapsed = 0;
  while (elapsed < duration) {
    const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
    const k = mode === "in" ? 1 - p : p;
    scene.effects.blur(prevBlur + k * 0.85);
    scene.effects.brightness(prevBri * (1 - k * 0.75));
    elapsed += yield;
  }
  scene.effects.blur(prevBlur);
  scene.effects.brightness(prevBri);
}

/** Retro pixelate/mosaic block transition. */
export function* pixelateTransition(
  scene: SceneView,
  opts: TransitionOptions = {},
): ThreadGenerator {
  const duration = opts.duration ?? 0.6;
  const mode = opts.mode ?? "in";
  const ease = opts.easing ?? Easing.easeInOutCubic;
  const prevPix = scene.effects.pixelate();
  let elapsed = 0;
  while (elapsed < duration) {
    const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
    const k = mode === "in" ? 1 - p : p;
    scene.effects.pixelate(prevPix + k * 0.92);
    elapsed += yield;
  }
  scene.effects.pixelate(prevPix);
}

/** Dispatcher running any built-in scene transition by name. */
export function transition(
  kind: TransitionKind,
  scene: SceneView,
  opts: TransitionOptions = {},
): ThreadGenerator {
  const mode = opts.mode ?? "in";
  return (function* () {
    markTransition(scene, `${kind} (${mode})`);
    try {
      switch (kind) {
        case "slide":
          yield* slideTransition(scene, opts);
          break;
        case "wipe":
          yield* wipeTransition(scene, opts);
          break;
        case "iris":
          yield* irisTransition(scene, opts);
          break;
        case "flash":
          yield* flashTransition(scene, opts);
          break;
        case "zoom":
          yield* zoomTransition(scene, opts);
          break;
        case "glitch":
          yield* glitchTransition(scene, opts);
          break;
        case "blur":
          yield* blurTransition(scene, opts);
          break;
        case "pixelate":
          yield* pixelateTransition(scene, opts);
          break;
        case "fade":
        default:
          yield* fadeTransition(scene, opts);
          break;
      }
    } finally {
      markTransition(scene, null);
    }
  })();
}
