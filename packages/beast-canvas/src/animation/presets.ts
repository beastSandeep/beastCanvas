import { Color, SolidColorInput } from "../core/Color";
import { toVec2, Vec2Like } from "../core/vecLike";
import { seededNoise2D } from "../procedural/state";
import { Shape } from "../shapes/Shape";
import { Txt } from "../shapes/2D/Txt";
import { clamp01, Easing, EasingFn, lerp } from "./easing";
import { EasingInput, Interpolation } from "./Interpolation";
import { markDaemon, ThreadGenerator } from "./Thread";

export type SlideDirection = "left" | "right" | "top" | "bottom";

/**
 * Plug-and-play global animation presets for any `Shape` (and `Txt`).
 *
 * Works seamlessly with both:
 * - `yield* popIn(card)` (sequential)
 * - `yield  fadeIn(title)` (parallel)
 */

// --- Opacity Presets ---

export function* fadeIn(
  shape: Shape,
  duration = 0.5,
  ease: EasingFn = Easing.easeOutCubic,
): ThreadGenerator {
  const from = 0;
  shape.opacity(0);
  let elapsed = 0;
  while (elapsed < duration) {
    shape.opacity(lerp(from, 1, ease(clamp01(elapsed / duration))));
    elapsed += yield;
  }
  shape.opacity(1);
}

export function* fadeOut(
  shape: Shape,
  duration = 0.5,
  ease: EasingFn = Easing.easeInCubic,
): ThreadGenerator {
  const from = shape.opacity();
  let elapsed = 0;
  while (elapsed < duration) {
    shape.opacity(lerp(from, 0, ease(clamp01(elapsed / duration))));
    elapsed += yield;
  }
  shape.opacity(0);
}

// --- Scale / Pop Presets ---

export function* popIn(
  shape: Shape,
  duration = 0.55,
  ease: EasingFn = Easing.easeOutBack,
): ThreadGenerator {
  const targetX = shape.scale.x() || 1;
  const targetY = shape.scale.y() || 1;
  const targetZ = shape.scale.z() || 1;
  shape.opacity(0);
  shape.scale.x(0);
  shape.scale.y(0);
  shape.scale.z(0);

  let elapsed = 0;
  while (elapsed < duration) {
    const raw = clamp01(elapsed / duration);
    const p = ease(raw);
    shape.scale.x(targetX * p);
    shape.scale.y(targetY * p);
    shape.scale.z(targetZ * p);
    shape.opacity(clamp01(raw * 2.2));
    elapsed += yield;
  }
  shape.scale.x(targetX);
  shape.scale.y(targetY);
  shape.scale.z(targetZ);
  shape.opacity(1);
}

export function* popOut(
  shape: Shape,
  duration = 0.45,
  ease: EasingFn = Easing.easeInCubic,
): ThreadGenerator {
  const startX = shape.scale.x();
  const startY = shape.scale.y();
  const startZ = shape.scale.z();
  let elapsed = 0;
  while (elapsed < duration) {
    const raw = clamp01(elapsed / duration);
    const p = 1 - ease(raw);
    shape.scale.x(Math.max(0, startX * p));
    shape.scale.y(Math.max(0, startY * p));
    shape.scale.z(Math.max(0, startZ * p));
    shape.opacity(1 - raw);
    elapsed += yield;
  }
  shape.scale.x(0);
  shape.scale.y(0);
  shape.scale.z(0);
  shape.opacity(0);
}

export function* pulse(
  shape: Shape,
  scaleFactor = 1.18,
  duration = 0.5,
): ThreadGenerator {
  const baseX = shape.scale.x();
  const baseY = shape.scale.y();
  const baseZ = shape.scale.z();
  let elapsed = 0;
  while (elapsed < duration) {
    const wave = Math.sin(clamp01(elapsed / duration) * Math.PI);
    const factor = 1 + (scaleFactor - 1) * wave;
    shape.scale.x(baseX * factor);
    shape.scale.y(baseY * factor);
    shape.scale.z(baseZ * factor);
    elapsed += yield;
  }
  shape.scale.x(baseX);
  shape.scale.y(baseY);
  shape.scale.z(baseZ);
}

// --- Motion Presets ---

export function* slideIn(
  shape: Shape,
  direction: SlideDirection = "left",
  distance = 160,
  duration = 0.6,
  ease: EasingFn = Easing.easeOutCubic,
): ThreadGenerator {
  const targetX = shape.position.x();
  const targetY = shape.position.y();
  const startX = targetX + (direction === "left" ? -distance : direction === "right" ? distance : 0);
  const startY = targetY + (direction === "top" ? distance : direction === "bottom" ? -distance : 0);

  shape.opacity(0);
  shape.position.x(startX);
  shape.position.y(startY);

  let elapsed = 0;
  while (elapsed < duration) {
    const raw = clamp01(elapsed / duration);
    const p = ease(raw);
    shape.position.x(lerp(startX, targetX, p));
    shape.position.y(lerp(startY, targetY, p));
    shape.opacity(clamp01(raw * 1.8));
    elapsed += yield;
  }
  shape.position.x(targetX);
  shape.position.y(targetY);
  shape.opacity(1);
}

export function* slideOut(
  shape: Shape,
  direction: SlideDirection = "right",
  distance = 160,
  duration = 0.5,
  ease: EasingFn = Easing.easeInCubic,
): ThreadGenerator {
  const startX = shape.position.x();
  const startY = shape.position.y();
  const targetX = startX + (direction === "left" ? -distance : direction === "right" ? distance : 0);
  const targetY = startY + (direction === "top" ? distance : direction === "bottom" ? -distance : 0);

  let elapsed = 0;
  while (elapsed < duration) {
    const raw = clamp01(elapsed / duration);
    const p = ease(raw);
    shape.position.x(lerp(startX, targetX, p));
    shape.position.y(lerp(startY, targetY, p));
    shape.opacity(1 - raw);
    elapsed += yield;
  }
  shape.position.x(targetX);
  shape.position.y(targetY);
  shape.opacity(0);
}

export function* bounce(
  shape: Shape,
  height = 50,
  duration = 0.65,
): ThreadGenerator {
  const baseY = shape.position.y();
  let elapsed = 0;
  while (elapsed < duration) {
    const raw = clamp01(elapsed / duration);
    const decay = 1 - raw;
    const wave = Math.abs(Math.sin(raw * Math.PI * 2));
    shape.position.y(baseY + wave * height * decay);
    elapsed += yield;
  }
  shape.position.y(baseY);
}

export function* shake(
  shape: Shape,
  intensity = 10,
  duration = 0.4,
): ThreadGenerator {
  const baseX = shape.position.x();
  let elapsed = 0;
  while (elapsed < duration) {
    const raw = clamp01(elapsed / duration);
    const decay = 1 - raw;
    shape.position.x(baseX + Math.sin(raw * Math.PI * 8) * intensity * decay);
    elapsed += yield;
  }
  shape.position.x(baseX);
}

export function* spin(
  shape: Shape,
  degrees = 360,
  duration = 1.0,
  axis: "x" | "y" | "z" = "z",
  ease: EasingFn = Easing.easeInOutCubic,
): ThreadGenerator {
  const sig = axis === "x" ? shape.rotation.x : axis === "y" ? shape.rotation.y : shape.rotation.z;
  const from = sig();
  let elapsed = 0;
  while (elapsed < duration) {
    sig(lerp(from, from + degrees, ease(clamp01(elapsed / duration))));
    elapsed += yield;
  }
  sig(from + degrees);
}

// --- Text-Specific Presets ---

/** Reveals `fullText` one character at a time on a `Txt` shape. */
export function* typewriter(
  txt: Txt,
  fullText: string,
  duration = 1.2,
): ThreadGenerator {
  let elapsed = 0;
  while (elapsed < duration) {
    const count = Math.floor(clamp01(elapsed / duration) * fullText.length);
    txt.text(fullText.slice(0, count));
    elapsed += yield;
  }
  txt.text(fullText);
}

/** Animates a numeric counter on a `Txt` shape from `from` to `to`. */
export function* countTo(
  txt: Txt,
  from: number,
  to: number,
  duration = 1.2,
  format: (value: number) => string = (v) => v.toFixed(0),
  ease: EasingFn = Easing.easeOutCubic,
): ThreadGenerator {
  let elapsed = 0;
  while (elapsed < duration) {
    const val = lerp(from, to, ease(clamp01(elapsed / duration)));
    txt.text(format(val));
    elapsed += yield;
  }
  txt.text(format(to));
}

// --- Manim-Style Text & Shape Animations ---

/**
 * Manim-style staggered **`Write`** animation for `Txt`.
 * Each letter starts with a slight left-to-right offset:
 * - `0% → 70%`: traces that letter's outline stroke progressively
 * - `70% → 100%`: fades that letter's stroke out while bringing its fill in smoothly
 *   — without waiting for the rest of the word to finish!
 */
export function* write(
  txt: Txt,
  fullText?: string,
  duration = 1.4,
  ease: EasingFn = Easing.easeInOutCubic,
): ThreadGenerator {
  const target = fullText ?? txt.text();
  const origStroke = txt.stroke();
  const origLineWidth = txt.strokeWidth();
  const origOpacity = txt.opacity() || 1;
  const hasVisibleStroke = Color.toRGBA(origStroke)[3] > 0.01;
  const activeLineWidth =
    origLineWidth > 0 ? origLineWidth : Math.max(0.9, Math.min(2.2, txt.fontSize() * 0.016));

  txt.text(target);
  txt.stroke(hasVisibleStroke ? origStroke : (txt.fill() as SolidColorInput));
  txt.strokeWidth(activeLineWidth);
  txt.fillOpacity = 1;
  txt.strokeProgress = 1;
  txt.writeProgress = 0;
  txt.opacity(origOpacity);

  let elapsed = 0;
  while (elapsed < duration) {
    const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
    txt.writeProgress = p;
    elapsed += yield;
  }

  txt.text(target);
  txt.stroke(origStroke);
  txt.strokeWidth(origLineWidth);
  txt.fillOpacity = 1;
  txt.strokeProgress = 1;
  txt.writeProgress = 1;
  txt.opacity(origOpacity);
}

/**
 * Manim-style **`Unwrite`** animation — erases text smoothly right-to-left.
 */
export function* unwrite(
  txt: Txt,
  duration = 0.85,
  ease: EasingFn = Easing.easeInOutCubic,
): ThreadGenerator {
  const full = txt.text();
  const len = Math.max(1, full.length);
  const origOpacity = txt.opacity();

  let elapsed = 0;
  while (elapsed < duration) {
    const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
    const keep = Math.max(0, Math.floor((1 - p) * len));
    txt.text(full.slice(0, keep));
    txt.opacity(origOpacity * (1 - p * 0.25));
    elapsed += yield;
  }

  txt.text("");
  txt.opacity(origOpacity);
}

/**
 * Manim-style **`DrawBorderThenFill`** for any `Shape` (including `Txt`).
 * First reveals the outline stroke, then fades the fill opacity in smoothly.
 */
export function* drawBorderThenFill(
  shape: Shape,
  duration = 1.2,
  strokeColor?: SolidColorInput,
): ThreadGenerator {
  if (shape instanceof Txt) {
    const origStroke = shape.stroke();
    const origLineWidth = shape.strokeWidth();
    const origOpacity = shape.opacity() || 1;
    const hasVisibleStroke = Color.toRGBA(origStroke)[3] > 0.01;
    const activeLineWidth =
      origLineWidth > 0 ? origLineWidth : Math.max(0.9, Math.min(2.2, shape.fontSize() * 0.016));

    shape.stroke(strokeColor ?? (hasVisibleStroke ? origStroke : (shape.fill() as SolidColorInput)));
    shape.strokeWidth(activeLineWidth);
    shape.fillOpacity = 0;
    shape.strokeProgress = 0;
    shape.opacity(origOpacity);

    const split = duration * 0.62;
    let elapsed = 0;
    while (elapsed < duration) {
      if (elapsed < split) {
        const p = Easing.easeOutCubic(clamp01(elapsed / Math.max(1e-6, split)));
        shape.strokeProgress = p;
        shape.fillOpacity = 0;
      } else {
        const p = Easing.easeInOutCubic(
          clamp01((elapsed - split) / Math.max(1e-6, duration - split)),
        );
        shape.strokeProgress = 1;
        shape.fillOpacity = p;
        shape.strokeWidth(lerp(activeLineWidth, origLineWidth, p));
      }
      elapsed += yield;
    }

    shape.stroke(origStroke);
    shape.strokeWidth(origLineWidth);
    shape.fillOpacity = 1;
    shape.strokeProgress = 1;
    shape.opacity(origOpacity);
    return;
  }

  const origStroke = shape.stroke();
  const origLineWidth = shape.strokeWidth();
  const origOpacity = shape.opacity() || 1;
  const activeStroke = strokeColor ?? (shape.fill() as SolidColorInput);

  shape.stroke(activeStroke);
  shape.strokeWidth(Math.max(3, origLineWidth));
  shape.opacity(0);

  const split = duration * 0.55;
  let elapsed = 0;
  while (elapsed < duration) {
    if (elapsed < split) {
      const p = Easing.easeOutCubic(clamp01(elapsed / Math.max(1e-6, split)));
      shape.opacity(origOpacity * p * 0.55);
      shape.strokeWidth(lerp(0.5, Math.max(3, origLineWidth), p));
    } else {
      const p = Easing.easeInOutCubic(clamp01((elapsed - split) / Math.max(1e-6, duration - split)));
      shape.opacity(lerp(origOpacity * 0.55, origOpacity, p));
      shape.strokeWidth(lerp(Math.max(3, origLineWidth), origLineWidth, p));
    }
    elapsed += yield;
  }

  shape.stroke(origStroke);
  shape.strokeWidth(origLineWidth);
  shape.opacity(origOpacity);
}

/**
 * Manim-style **`Indicate`** — briefly scales up and flashes a highlight color.
 */
export function* indicate(
  shape: Shape,
  highlightColor: SolidColorInput = "#fde047",
  scaleFactor = 1.18,
  duration = 0.65,
): ThreadGenerator {
  const origFill = shape.fill();
  const origSx = shape.scale.x();
  const origSy = shape.scale.y();
  const isSolid = !(typeof origFill === "object" && origFill !== null && "stops" in origFill);

  let elapsed = 0;
  while (elapsed < duration) {
    const wave = Math.sin(clamp01(elapsed / Math.max(1e-6, duration)) * Math.PI);
    const s = 1 + (scaleFactor - 1) * wave;
    shape.scale.x(origSx * s);
    shape.scale.y(origSy * s);
    if (isSolid) {
      shape.fill(Color.lerp(origFill as SolidColorInput, highlightColor, wave));
    }
    elapsed += yield;
  }

  shape.scale.x(origSx);
  shape.scale.y(origSy);
  shape.fill(origFill);
}

/**
 * Manim-style **`ApplyWave`** — sends a gentle vertical sine wave across glyphs.
 * Pair with `const glyphs = title.split();`.
 */
export function* waveGlyphs(
  glyphs: Shape[],
  height = 22,
  duration = 0.9,
): ThreadGenerator {
  const baseYs = glyphs.map((g) => g.position.y());
  const n = Math.max(1, glyphs.length);
  let elapsed = 0;

  while (elapsed < duration) {
    const t = clamp01(elapsed / Math.max(1e-6, duration));
    for (let i = 0; i < n; i++) {
      const local = clamp01(t * 1.6 - (i / n) * 0.6);
      const wave = Math.sin(local * Math.PI);
      glyphs[i].position.y(baseYs[i] + wave * height);
    }
    elapsed += yield;
  }

  for (let i = 0; i < n; i++) {
    glyphs[i].position.y(baseYs[i]);
  }
}

// --- Additional Pre-built Animations ---

/** Cinematic horizontal flip entrance around the Y axis. */
export function* flipIn(
  shape: Shape,
  duration = 0.7,
  axis: "x" | "y" = "y",
): ThreadGenerator {
  const rot = axis === "x" ? shape.rotation.x : shape.rotation.y;
  const start = rot() - 90;
  shape.opacity(0);
  let elapsed = 0;
  while (elapsed < duration) {
    const p = Easing.easeOutBack(clamp01(elapsed / Math.max(1e-6, duration)));
    rot(lerp(start, 0, p));
    shape.opacity(clamp01(p * 1.6));
    elapsed += yield;
  }
  rot(0);
  shape.opacity(1);
}

/** Cinematic flip exit around the X or Y axis. */
export function* flipOut(
  shape: Shape,
  duration = 0.55,
  axis: "x" | "y" = "y",
): ThreadGenerator {
  const rot = axis === "x" ? shape.rotation.x : shape.rotation.y;
  const start = rot();
  let elapsed = 0;
  while (elapsed < duration) {
    const p = Easing.easeInCubic(clamp01(elapsed / Math.max(1e-6, duration)));
    rot(lerp(start, start + 90, p));
    shape.opacity(1 - p);
    elapsed += yield;
  }
  shape.opacity(0);
}

/** Smooth scale-up zoom entrance (`0.4 → 1`). */
export function* zoomIn(shape: Shape, duration = 0.6): ThreadGenerator {
  shape.opacity(0);
  let elapsed = 0;
  while (elapsed < duration) {
    const p = Easing.easeOutCubic(clamp01(elapsed / Math.max(1e-6, duration)));
    const s = lerp(0.4, 1, p);
    shape.scale.set(s, s, s);
    shape.opacity(p);
    elapsed += yield;
  }
  shape.scale.set(1, 1, 1);
  shape.opacity(1);
}

/** Smooth scale-up zoom exit (`1 → 1.45`). */
export function* zoomOut(shape: Shape, duration = 0.5): ThreadGenerator {
  const sx = shape.scale.x();
  const sy = shape.scale.y();
  const sz = shape.scale.z();
  let elapsed = 0;
  while (elapsed < duration) {
    const p = Easing.easeInCubic(clamp01(elapsed / Math.max(1e-6, duration)));
    const s = lerp(1, 1.45, p);
    shape.scale.set(sx * s, sy * s, sz * s);
    shape.opacity(1 - p);
    elapsed += yield;
  }
  shape.opacity(0);
}

/** Crisp upward slide + fade entrance. */
export function* revealUp(shape: Shape, distance = 60, duration = 0.65): ThreadGenerator {
  const targetY = shape.position.y();
  shape.opacity(0);
  let elapsed = 0;
  while (elapsed < duration) {
    const p = Easing.easeOutCubic(clamp01(elapsed / Math.max(1e-6, duration)));
    shape.position.y(lerp(targetY - distance, targetY, p));
    shape.opacity(p);
    elapsed += yield;
  }
  shape.position.y(targetY);
  shape.opacity(1);
}

/** Crisp downward slide + fade entrance. */
export function* revealDown(shape: Shape, distance = 60, duration = 0.65): ThreadGenerator {
  const targetY = shape.position.y();
  shape.opacity(0);
  let elapsed = 0;
  while (elapsed < duration) {
    const p = Easing.easeOutCubic(clamp01(elapsed / Math.max(1e-6, duration)));
    shape.position.y(lerp(targetY + distance, targetY, p));
    shape.opacity(p);
    elapsed += yield;
  }
  shape.position.y(targetY);
  shape.opacity(1);
}

/** Snappy elastic pop entrance on all 3 axes. */
export function* elasticPop(shape: Shape, duration = 0.85): ThreadGenerator {
  shape.opacity(0);
  let elapsed = 0;
  while (elapsed < duration) {
    const raw = clamp01(elapsed / Math.max(1e-6, duration));
    const s = Math.max(0.01, Easing.easeOutElastic(raw));
    shape.scale.set(s, s, s);
    shape.opacity(clamp01(raw * 3.5));
    elapsed += yield;
  }
  shape.scale.set(1, 1, 1);
  shape.opacity(1);
}

export interface RandomAnimateOptions {
  /** Total duration in seconds. Defaults to `Infinity` for ambient background floating (fork with `yield`). */
  duration?: number;
  /** Max ± drift `[rx, ry]` or uniform radius via `Vec2Like` (overrides `rangeX`/`rangeY`). */
  range?: Vec2Like;
  /** Max ±X drift in pixels around the starting position (full 1920px canvas width by default). @default 960 */
  rangeX?: number;
  /** Max ±Y drift in pixels around the starting position (full 1080px canvas height by default). @default 540 */
  rangeY?: number;
  /** Noise speed multiplier (lower = slower, dreamier drift). @default 0.5 */
  speed?: number;
  /** Easing curve applied to each noise waypoint transition and edge ramp. @default Easing.easeInOutQuad */
  ease?: EasingInput;
  /** Optional max ±Z depth drift in pixels. @default 0 */
  rangeZ?: number;
  /** Optional breathing scale factor (`0.06` = ±6%). @default 0.06 */
  scaleAmount?: number;
  /** Optional gentle rotation sway in degrees. @default 0 */
  rotationAmount?: number;
  /** Optional subtle opacity shimmer (`0.1` = ±10%). @default 0 */
  opacityAmount?: number;
  /** Deterministic seed (defaults to a hash of `shape.name`). */
  seed?: number;
  /** Smoothly ramp drift in/out at start & end so it returns cleanly to base state. @default true */
  fadeEdges?: boolean;
}

function hashNameSeed(name: string): number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) {
    h ^= name.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h % 100000) + 1;
}

/**
 * Deterministic, organic wandering/floating animation driven by `seededNoise2D()`.
 * Safe for timeline scrubbing and frame-by-frame exports.
 *
 * ```ts
 * yield glowA.animate.random();
 * yield glowB.animate.random({ duration: 60, range: [240, 150], speed: 0.25, scaleAmount: 0.14 });
 * ```
 */
export function random(
  shape: Shape,
  options: RandomAnimateOptions = {},
): ThreadGenerator {
  const duration = options.duration ?? Infinity;
  const isFiniteDur = Number.isFinite(duration);
  const [rx, ry] =
    options.range !== undefined
      ? toVec2(options.range, [960, 540])
      : [options.rangeX ?? 960, options.rangeY ?? 540];
  const rz = options.rangeZ ?? 0;
  const speed = options.speed ?? 0.5;
  const easeFn = Interpolation.getEasing(options.ease ?? Easing.easeInOutQuad);
  const scaleAmount = options.scaleAmount ?? 0.06;
  const rotationAmount = options.rotationAmount ?? 0;
  const opacityAmount = options.opacityAmount ?? 0;
  const seed = options.seed ?? hashNameSeed(shape.name || "shape");
  const fadeEdges = options.fadeEdges ?? true;

  const baseX = shape.position.x();
  const baseY = shape.position.y();
  const baseZ = shape.position.z();
  const baseSx = shape.scale.x();
  const baseSy = shape.scale.y();
  const baseSz = shape.scale.z();
  const baseRot = shape.rotation.z();
  const baseOp = shape.opacity();

  const rampDur = isFiniteDur ? Math.min(0.5, duration * 0.1) : 0;

  const gen = (function* (): ThreadGenerator {
    let elapsed = 0;

    while (elapsed < duration) {
      let env = 1;
      if (fadeEdges && isFiniteDur && rampDur > 1e-4) {
        const enter = clamp01(elapsed / rampDur);
        const exit = clamp01((duration - elapsed) / rampDur);
        const edge = Math.min(enter, exit);
        env = easeFn(edge);
      }

      const t = elapsed * speed;
      // Simple zero-allocation CPU value noise in [-1..1] (no WebGPU, no perm-table cache thrashing)
      const n = (x: number, y: number, s: number) => seededNoise2D(x, y, s) * 2 - 1;
      const nx = n(t, 0.31, seed);
      const ny = n(t, 0.73, seed + 101);
      shape.position.x(baseX + nx * rx * env);
      shape.position.y(baseY + ny * ry * env);
      if (rz > 0) {
        const nz = n(t, 1.19, seed + 211);
        shape.position.z(baseZ + nz * rz * env);
      }
      if (scaleAmount !== 0) {
        const ns = n(t * 0.85, 2.07, seed + 307);
        const factor = 1 + ns * scaleAmount * env;
        shape.scale.set(baseSx * factor, baseSy * factor, baseSz);
      }
      if (rotationAmount !== 0) {
        const nr = n(t * 0.7, 3.11, seed + 409);
        shape.rotation.z(baseRot + nr * rotationAmount * env);
      }
      if (opacityAmount !== 0) {
        const no = n(t * 0.9, 4.17, seed + 521);
        shape.opacity(clamp01(baseOp + no * opacityAmount * env));
      }

      elapsed += yield;
    }

    if (fadeEdges && isFiniteDur) {
      shape.position.set(baseX, baseY, baseZ);
      shape.scale.set(baseSx, baseSy, baseSz);
      shape.rotation.z(baseRot);
      shape.opacity(baseOp);
    }
  })();

  // Infinite ambient floats are daemon threads so they never pin the scene to maxMeasureSeconds
  return isFiniteDur ? gen : markDaemon(gen);
}

/** Gentle continuous floating bob animation. */
export function* floatLoop(
  shape: Shape,
  amplitude = 14,
  duration = 4.0,
  cycles = 2,
): ThreadGenerator {
  const baseY = shape.position.y();
  let elapsed = 0;
  while (elapsed < duration) {
    const p = elapsed / Math.max(1e-6, duration);
    shape.position.y(baseY + Math.sin(p * Math.PI * 2 * cycles) * amplitude);
    elapsed += yield;
  }
  shape.position.y(baseY);
}

/** Smooth circular/elliptical orbit around `(centerX, centerY)`. */
export function* orbit(
  shape: Shape,
  radiusX: number,
  radiusY = radiusX,
  duration = 3.0,
  turns = 1,
  centerX = shape.position.x(),
  centerY = shape.position.y(),
): ThreadGenerator {
  const startAngle = Math.atan2(
    shape.position.y() - centerY,
    shape.position.x() - centerX,
  );
  let elapsed = 0;
  while (elapsed < duration) {
    const p = clamp01(elapsed / Math.max(1e-6, duration));
    const a = startAngle + p * Math.PI * 2 * turns;
    shape.position.x(centerX + Math.cos(a) * radiusX);
    shape.position.y(centerY + Math.sin(a) * radiusY);
    elapsed += yield;
  }
}

/** Per-shape blur-in reveal using WebGL2 `shape.fx.blur`. */
export function* blurIn(shape: Shape, duration = 0.7): ThreadGenerator {
  shape.opacity(0);
  let elapsed = 0;
  while (elapsed < duration) {
    const p = Easing.easeOutCubic(clamp01(elapsed / Math.max(1e-6, duration)));
    shape.fx.blur((1 - p) * 0.75);
    shape.opacity(p);
    elapsed += yield;
  }
  shape.fx.blur(0);
  shape.opacity(1);
}

/** Digital glitch-in entrance using WebGL2 `shape.fx.glitch` + slight micro-jitter. */
export function* glitchIn(shape: Shape, duration = 0.65): ThreadGenerator {
  const baseX = shape.position.x();
  shape.opacity(0);
  let elapsed = 0;
  while (elapsed < duration) {
    const p = clamp01(elapsed / Math.max(1e-6, duration));
    const amt = (1 - p) * 0.85;
    shape.fx.glitch(amt);
    shape.position.x(baseX + Math.sin(elapsed * 95) * 10 * (1 - p));
    shape.opacity(clamp01(p * 1.8));
    elapsed += yield;
  }
  shape.fx.glitch(0);
  shape.position.x(baseX);
  shape.opacity(1);
}

/** Bound animation presets exposed via `shape.animate.*`. */
export interface ShapeAnimateAPI {
  fadeIn(duration?: number, ease?: EasingFn): ThreadGenerator;
  fadeOut(duration?: number, ease?: EasingFn): ThreadGenerator;
  popIn(duration?: number, ease?: EasingFn): ThreadGenerator;
  popOut(duration?: number, ease?: EasingFn): ThreadGenerator;
  pulse(scaleFactor?: number, duration?: number): ThreadGenerator;
  slideIn(
    direction?: SlideDirection,
    distance?: number,
    duration?: number,
    ease?: EasingFn,
  ): ThreadGenerator;
  slideOut(
    direction?: SlideDirection,
    distance?: number,
    duration?: number,
    ease?: EasingFn,
  ): ThreadGenerator;
  bounce(height?: number, duration?: number): ThreadGenerator;
  shake(intensity?: number, duration?: number): ThreadGenerator;
  spin(
    degrees?: number,
    duration?: number,
    axis?: "x" | "y" | "z",
    ease?: EasingFn,
  ): ThreadGenerator;
  flipIn(duration?: number, axis?: "x" | "y"): ThreadGenerator;
  flipOut(duration?: number, axis?: "x" | "y"): ThreadGenerator;
  zoomIn(duration?: number): ThreadGenerator;
  zoomOut(duration?: number): ThreadGenerator;
  revealUp(distance?: number, duration?: number): ThreadGenerator;
  revealDown(distance?: number, duration?: number): ThreadGenerator;
  elasticPop(duration?: number): ThreadGenerator;
  floatLoop(amplitude?: number, duration?: number, cycles?: number): ThreadGenerator;
  random(options?: RandomAnimateOptions): ThreadGenerator;
  orbit(
    radiusX: number,
    radiusY?: number,
    duration?: number,
    turns?: number,
    centerX?: number,
    centerY?: number,
  ): ThreadGenerator;
  blurIn(duration?: number): ThreadGenerator;
  glitchIn(duration?: number): ThreadGenerator;
  drawBorderThenFill(duration?: number, strokeColor?: SolidColorInput): ThreadGenerator;
  indicate(
    highlightColor?: SolidColorInput,
    scaleFactor?: number,
    duration?: number,
  ): ThreadGenerator;
}

/** Creates a `ShapeAnimateAPI` object bound to `shape`. */
export function createShapeAnimateAPI(shape: Shape): ShapeAnimateAPI {
  return {
    fadeIn: (duration, ease) => fadeIn(shape, duration, ease),
    fadeOut: (duration, ease) => fadeOut(shape, duration, ease),
    popIn: (duration, ease) => popIn(shape, duration, ease),
    popOut: (duration, ease) => popOut(shape, duration, ease),
    pulse: (scaleFactor, duration) => pulse(shape, scaleFactor, duration),
    slideIn: (direction, distance, duration, ease) =>
      slideIn(shape, direction, distance, duration, ease),
    slideOut: (direction, distance, duration, ease) =>
      slideOut(shape, direction, distance, duration, ease),
    bounce: (height, duration) => bounce(shape, height, duration),
    shake: (intensity, duration) => shake(shape, intensity, duration),
    spin: (degrees, duration, axis, ease) => spin(shape, degrees, duration, axis, ease),
    flipIn: (duration, axis) => flipIn(shape, duration, axis),
    flipOut: (duration, axis) => flipOut(shape, duration, axis),
    zoomIn: (duration) => zoomIn(shape, duration),
    zoomOut: (duration) => zoomOut(shape, duration),
    revealUp: (distance, duration) => revealUp(shape, distance, duration),
    revealDown: (distance, duration) => revealDown(shape, distance, duration),
    elasticPop: (duration) => elasticPop(shape, duration),
    floatLoop: (amplitude, duration, cycles) => floatLoop(shape, amplitude, duration, cycles),
    random: (options) => random(shape, options),
    orbit: (radiusX, radiusY, duration, turns, centerX, centerY) =>
      orbit(shape, radiusX, radiusY, duration, turns, centerX, centerY),
    blurIn: (duration) => blurIn(shape, duration),
    glitchIn: (duration) => glitchIn(shape, duration),
    drawBorderThenFill: (duration, strokeColor) =>
      drawBorderThenFill(shape, duration, strokeColor),
    indicate: (highlightColor, scaleFactor, duration) =>
      indicate(shape, highlightColor, scaleFactor, duration),
  };
}

Shape.registerAnimateFactory(createShapeAnimateAPI);
