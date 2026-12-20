import { Color, SolidColorInput } from "../core/Color";
import { Shape } from "../shapes/Shape";
import { Txt } from "../shapes/2D/Txt";
import { clamp01, Easing, EasingFn, lerp } from "./easing";
import { ThreadGenerator } from "./Thread";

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
  shape.opacity = 0;
  let elapsed = 0;
  while (elapsed < duration) {
    shape.opacity = lerp(from, 1, ease(clamp01(elapsed / duration)));
    elapsed += yield;
  }
  shape.opacity = 1;
}

export function* fadeOut(
  shape: Shape,
  duration = 0.5,
  ease: EasingFn = Easing.easeInCubic,
): ThreadGenerator {
  const from = shape.opacity;
  let elapsed = 0;
  while (elapsed < duration) {
    shape.opacity = lerp(from, 0, ease(clamp01(elapsed / duration)));
    elapsed += yield;
  }
  shape.opacity = 0;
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
  shape.opacity = 0;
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
    shape.opacity = clamp01(raw * 2.2);
    elapsed += yield;
  }
  shape.scale.x(targetX);
  shape.scale.y(targetY);
  shape.scale.z(targetZ);
  shape.opacity = 1;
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
    shape.opacity = 1 - raw;
    elapsed += yield;
  }
  shape.scale.x(0);
  shape.scale.y(0);
  shape.scale.z(0);
  shape.opacity = 0;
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

  shape.opacity = 0;
  shape.position.x(startX);
  shape.position.y(startY);

  let elapsed = 0;
  while (elapsed < duration) {
    const raw = clamp01(elapsed / duration);
    const p = ease(raw);
    shape.position.x(lerp(startX, targetX, p));
    shape.position.y(lerp(startY, targetY, p));
    shape.opacity = clamp01(raw * 1.8);
    elapsed += yield;
  }
  shape.position.x(targetX);
  shape.position.y(targetY);
  shape.opacity = 1;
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
    shape.opacity = 1 - raw;
    elapsed += yield;
  }
  shape.position.x(targetX);
  shape.position.y(targetY);
  shape.opacity = 0;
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
    txt.text = fullText.slice(0, count);
    elapsed += yield;
  }
  txt.text = fullText;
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
    txt.text = format(val);
    elapsed += yield;
  }
  txt.text = format(to);
}

// --- Manim-Style Text & Shape Animations ---

/**
 * Manim-style **`Write`** animation for `Txt`.
 * First draws the outline stroke progressively left-to-right (`strokeProgress: 0 → 1`),
 * then smoothly fades the fill opacity in (`fillOpacity: 0 → 1`).
 */
export function* write(
  txt: Txt,
  fullText?: string,
  duration = 1.2,
  ease: EasingFn = Easing.easeInOutCubic,
): ThreadGenerator {
  const target = fullText ?? txt.text;
  const origStroke = txt.stroke;
  const origLineWidth = txt.lineWidth;
  const origOpacity = txt.opacity || 1;
  const hasVisibleStroke = Color.toRGBA(origStroke)[3] > 0.01;

  const activeLineWidth =
    origLineWidth > 0 ? origLineWidth : Math.max(0.9, Math.min(2.2, txt.fontSize * 0.016));
  txt.text = target;
  txt.stroke = hasVisibleStroke ? origStroke : (txt.fill as SolidColorInput);
  txt.lineWidth = activeLineWidth;
  txt.fillOpacity = 0;
  txt.strokeProgress = 0;
  txt.opacity = origOpacity;

  const split = duration * 0.62;
  let elapsed = 0;
  while (elapsed < duration) {
    if (elapsed < split) {
      const p = ease(clamp01(elapsed / Math.max(1e-6, split)));
      txt.strokeProgress = p;
      txt.fillOpacity = 0;
      txt.lineWidth = activeLineWidth;
    } else {
      const p = ease(clamp01((elapsed - split) / Math.max(1e-6, duration - split)));
      txt.strokeProgress = 1;
      txt.fillOpacity = p;
      // Gently settle stroke width back to original (0 if no permanent outline was set)
      txt.lineWidth = lerp(activeLineWidth, origLineWidth, p);
    }
    elapsed += yield;
  }

  txt.text = target;
  txt.stroke = origStroke;
  txt.lineWidth = origLineWidth;
  txt.fillOpacity = 1;
  txt.strokeProgress = 1;
  txt.opacity = origOpacity;
}

/**
 * Manim-style **`Unwrite`** animation — erases text smoothly right-to-left.
 */
export function* unwrite(
  txt: Txt,
  duration = 0.85,
  ease: EasingFn = Easing.easeInOutCubic,
): ThreadGenerator {
  const full = txt.text;
  const len = Math.max(1, full.length);
  const origOpacity = txt.opacity;

  let elapsed = 0;
  while (elapsed < duration) {
    const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
    const keep = Math.max(0, Math.floor((1 - p) * len));
    txt.text = full.slice(0, keep);
    txt.opacity = origOpacity * (1 - p * 0.25);
    elapsed += yield;
  }

  txt.text = "";
  txt.opacity = origOpacity;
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
    const origStroke = shape.stroke;
    const origLineWidth = shape.lineWidth;
    const origOpacity = shape.opacity || 1;
    const hasVisibleStroke = Color.toRGBA(origStroke)[3] > 0.01;
    const activeLineWidth =
      origLineWidth > 0 ? origLineWidth : Math.max(0.9, Math.min(2.2, shape.fontSize * 0.016));

    shape.stroke =
      strokeColor ?? (hasVisibleStroke ? origStroke : (shape.fill as SolidColorInput));
    shape.lineWidth = activeLineWidth;
    shape.fillOpacity = 0;
    shape.strokeProgress = 0;
    shape.opacity = origOpacity;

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
        shape.lineWidth = lerp(activeLineWidth, origLineWidth, p);
      }
      elapsed += yield;
    }

    shape.stroke = origStroke;
    shape.lineWidth = origLineWidth;
    shape.fillOpacity = 1;
    shape.strokeProgress = 1;
    shape.opacity = origOpacity;
    return;
  }

  const origStroke = shape.stroke;
  const origLineWidth = shape.lineWidth;
  const origOpacity = shape.opacity || 1;
  const activeStroke = strokeColor ?? (shape.fill as SolidColorInput);

  shape.stroke = activeStroke;
  shape.lineWidth = Math.max(3, origLineWidth);
  shape.opacity = 0;

  const split = duration * 0.55;
  let elapsed = 0;
  while (elapsed < duration) {
    if (elapsed < split) {
      const p = Easing.easeOutCubic(clamp01(elapsed / Math.max(1e-6, split)));
      shape.opacity = origOpacity * p * 0.55;
      shape.lineWidth = lerp(0.5, Math.max(3, origLineWidth), p);
    } else {
      const p = Easing.easeInOutCubic(clamp01((elapsed - split) / Math.max(1e-6, duration - split)));
      shape.opacity = lerp(origOpacity * 0.55, origOpacity, p);
      shape.lineWidth = lerp(Math.max(3, origLineWidth), origLineWidth, p);
    }
    elapsed += yield;
  }

  shape.stroke = origStroke;
  shape.lineWidth = origLineWidth;
  shape.opacity = origOpacity;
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
  const origFill = shape.fill;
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
      shape.fill = Color.lerp(origFill as SolidColorInput, highlightColor, wave);
    }
    elapsed += yield;
  }

  shape.scale.x(origSx);
  shape.scale.y(origSy);
  shape.fill = origFill;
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
