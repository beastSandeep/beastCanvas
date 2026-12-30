import { Circle, CircleOptions, createSignal, ThreadGenerator } from "beast-canvas";

export interface CommitDotOptions extends CircleOptions {
  /** Ring stroke color (defaults to the dot's fill color). */
  ringColor?: string;
}

/**
 * Example custom component extending `Circle`.
 * Adds a reactive expanding pulse ring driven by its own `pulseSignal`.
 */
export class CommitDot extends Circle {
  readonly pulseSignal = createSignal(0);

  constructor(options: CommitDotOptions = {}) {
    super({ radius: 22, fill: "#38bdf8", ...options });

    const ring = new Circle({
      name: `${this.name}-ring`,
      radius: () => this.radius() * (1 + this.pulseSignal() * 1.6),
      fill: "rgba(0,0,0,0)",
      stroke: options.ringColor ?? (() => this.fill() as string),
      strokeWidth: 3,
      opacity: 1,
    });

    this.add(ring);
  }

  /** Plays a single expanding ripple pulse animation. */
  *ripple(duration = 0.8): ThreadGenerator {
    this.pulseSignal(0);
    yield* this.pulseSignal(1, duration);
    this.pulseSignal(0);
  }
}
