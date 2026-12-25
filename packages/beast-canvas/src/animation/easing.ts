export type EasingFn = (t: number) => number;

/** Clamps a number into the `[0, 1]` range. */
export function clamp01(t: number): number {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

/** Linearly interpolates between `from` and `to` using normalized factor `t`. */
export function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

const C1 = 1.70158;
const C2 = C1 * 1.525;
const C3 = C1 + 1;
const ELASTIC_W = (2 * Math.PI) / 3;

/** Collection of standard normalized `[0..1] -> [0..1]` easing curves. */
export const Easing = {
  linear: (t: number): number => t,

  easeInQuad: (t: number): number => t * t,
  easeOutQuad: (t: number): number => 1 - (1 - t) * (1 - t),
  easeInOutQuad: (t: number): number => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),

  easeInCubic: (t: number): number => t * t * t,
  easeOutCubic: (t: number): number => 1 - Math.pow(1 - t, 3),
  easeInOutCubic: (t: number): number =>
    t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,

  easeOutBack: (t: number): number => 1 + C3 * Math.pow(t - 1, 3) + C1 * Math.pow(t - 1, 2),
  easeInBack: (t: number): number => C3 * t * t * t - C1 * t * t,

  easeInOutBack: (t: number): number =>
    t < 0.5
      ? (Math.pow(2 * t, 2) * ((C2 + 1) * 2 * t - C2)) / 2
      : (Math.pow(2 * t - 2, 2) * ((C2 + 1) * (t * 2 - 2) + C2) + 2) / 2,

  easeOutElastic: (t: number): number => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ELASTIC_W) + 1;
  },
  easeInElastic: (t: number): number => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return -Math.pow(2, 10 * t - 10) * Math.sin((t * 10 - 10.75) * ELASTIC_W);
  },
  easeInSine: (t: number): number => 1 - Math.cos((t * Math.PI) / 2),
  easeOutSine: (t: number): number => Math.sin((t * Math.PI) / 2),
  easeInOutSine: (t: number): number => -(Math.cos(Math.PI * t) - 1) / 2,
  easeInQuint: (t: number): number => t * t * t * t * t,
  easeInCirc: (t: number): number => 1 - Math.sqrt(Math.max(0, 1 - t * t)),
  easeIn: (t: number): number => t * t * t,
  easeOut: (t: number): number => 1 - Math.pow(1 - t, 3),
  easeInOut: (t: number): number =>
    t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,

  // Natural motion-graphics curves (After Effects / Motion Canvas favorites)
  easeOutExpo: (t: number): number => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  easeInExpo: (t: number): number => (t <= 0 ? 0 : Math.pow(2, 10 * t - 10)),
  easeInOutExpo: (t: number): number =>
    t <= 0
      ? 0
      : t >= 1
        ? 1
        : t < 0.5
          ? Math.pow(2, 20 * t - 10) / 2
          : (2 - Math.pow(2, -20 * t + 10)) / 2,
  easeOutQuint: (t: number): number => 1 - Math.pow(1 - t, 5),
  easeInOutQuint: (t: number): number =>
    t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2,
  easeOutCirc: (t: number): number => Math.sqrt(Math.max(0, 1 - Math.pow(t - 1, 2))),
  easeInOutCirc: (t: number): number =>
    t < 0.5
      ? (1 - Math.sqrt(Math.max(0, 1 - Math.pow(2 * t, 2)))) / 2
      : (Math.sqrt(Math.max(0, 1 - Math.pow(-2 * t + 2, 2))) + 1) / 2,
  smoothstep: (t: number): number => {
    const c = clamp01(t);
    return c * c * (3 - 2 * c);
  },
} as const satisfies Record<string, EasingFn>;

/**
 * Exact analytical derivatives `df/dt` for each built-in {@link Easing} curve.
 * Gives the instantaneous rate of change at normalized progress `t` in `[0..1]`.
 */
export const EasingDerivative = {
  linear: (): number => 1,

  easeInQuad: (t: number): number => 2 * t,
  easeOutQuad: (t: number): number => 2 * (1 - t),
  easeInOutQuad: (t: number): number => (t < 0.5 ? 4 * t : 4 * (1 - t)),

  easeInCubic: (t: number): number => 3 * t * t,
  easeOutCubic: (t: number): number => 3 * (1 - t) * (1 - t),
  easeInOutCubic: (t: number): number => (t < 0.5 ? 12 * t * t : 12 * (1 - t) * (1 - t)),

  easeOutBack: (t: number): number => 3 * C3 * (t - 1) * (t - 1) + 2 * C1 * (t - 1),
  easeInBack: (t: number): number => 3 * C3 * t * t - 2 * C1 * t,

  easeInOutBack: (t: number): number => {
    if (t < 0.5) {
      const u = 2 * t;
      return 3 * (C2 + 1) * u * u - 2 * C2 * u;
    }
    const u = 2 * t - 2;
    return 3 * (C2 + 1) * u * u + 2 * C2 * u;
  },

  easeOutElastic: (t: number): number => {
    if (t <= 0 || t >= 1) return 0;
    const theta = (t * 10 - 0.75) * ELASTIC_W;
    const decay = Math.pow(2, -10 * t);
    return decay * (-10 * Math.LN2 * Math.sin(theta) + 10 * ELASTIC_W * Math.cos(theta));
  },
  easeInElastic: (t: number): number => {
    if (t <= 0 || t >= 1) return 0;
    const theta = (t * 10 - 10.75) * ELASTIC_W;
    const growth = Math.pow(2, 10 * t - 10);
    return -growth * (10 * Math.LN2 * Math.sin(theta) + 10 * ELASTIC_W * Math.cos(theta));
  },
  easeInSine: (t: number): number => (Math.PI / 2) * Math.sin((t * Math.PI) / 2),
  easeOutSine: (t: number): number => (Math.PI / 2) * Math.cos((t * Math.PI) / 2),
  easeInOutSine: (t: number): number => (Math.PI / 2) * Math.sin(Math.PI * t),
  easeInQuint: (t: number): number => 5 * t * t * t * t,
  easeInCirc: (t: number): number => t / Math.sqrt(Math.max(1e-6, 1 - t * t)),
  easeIn: (t: number): number => 3 * t * t,
  easeOut: (t: number): number => 3 * (1 - t) * (1 - t),
  easeInOut: (t: number): number => (t < 0.5 ? 12 * t * t : 12 * (1 - t) * (1 - t)),

  easeOutExpo: (t: number): number => (t >= 1 ? 0 : 10 * Math.LN2 * Math.pow(2, -10 * t)),
  easeInExpo: (t: number): number => (t <= 0 ? 0 : 10 * Math.LN2 * Math.pow(2, 10 * t - 10)),
  easeInOutExpo: (t: number): number =>
    t <= 0 || t >= 1
      ? 0
      : t < 0.5
        ? 10 * Math.LN2 * Math.pow(2, 20 * t - 10)
        : 10 * Math.LN2 * Math.pow(2, -20 * t + 10),
  easeOutQuint: (t: number): number => 5 * Math.pow(1 - t, 4),
  easeInOutQuint: (t: number): number =>
    t < 0.5 ? 80 * t * t * t * t : 80 * Math.pow(1 - t, 4),
  easeOutCirc: (t: number): number => {
    const u = t - 1;
    const denom = Math.sqrt(Math.max(1e-6, 1 - u * u));
    return -u / denom;
  },
  easeInOutCirc: (t: number): number => {
    if (t < 0.5) {
      const u = 2 * t;
      return (2 * u) / Math.sqrt(Math.max(1e-6, 1 - u * u));
    }
    const u = -2 * t + 2;
    return (2 * u) / Math.sqrt(Math.max(1e-6, 1 - u * u));
  },
  smoothstep: (t: number): number => {
    const c = clamp01(t);
    return 6 * c * (1 - c);
  },
} as const satisfies Record<keyof typeof Easing, EasingFn>;

// Maps any EasingFn (built-in or cubicBezier) to its analytical derivative function
const derivativeRegistry = new WeakMap<EasingFn, EasingFn>([
  [Easing.linear, EasingDerivative.linear],
  [Easing.easeInQuad, EasingDerivative.easeInQuad],
  [Easing.easeOutQuad, EasingDerivative.easeOutQuad],
  [Easing.easeInOutQuad, EasingDerivative.easeInOutQuad],
  [Easing.easeInCubic, EasingDerivative.easeInCubic],
  [Easing.easeOutCubic, EasingDerivative.easeOutCubic],
  [Easing.easeInOutCubic, EasingDerivative.easeInOutCubic],
  [Easing.easeOutBack, EasingDerivative.easeOutBack],
  [Easing.easeInOutBack, EasingDerivative.easeInOutBack],
  [Easing.easeOutElastic, EasingDerivative.easeOutElastic],
  [Easing.easeOutExpo, EasingDerivative.easeOutExpo],
  [Easing.easeInExpo, EasingDerivative.easeInExpo],
  [Easing.easeInOutExpo, EasingDerivative.easeInOutExpo],
  [Easing.easeOutQuint, EasingDerivative.easeOutQuint],
  [Easing.easeInOutQuint, EasingDerivative.easeInOutQuint],
  [Easing.easeOutCirc, EasingDerivative.easeOutCirc],
  [Easing.easeInOutCirc, EasingDerivative.easeInOutCirc],
  [Easing.smoothstep, EasingDerivative.smoothstep],
]);

/**
 * Registers an analytical derivative function for a custom {@link EasingFn}.
 */
export function registerEasingDerivative(ease: EasingFn, derivative: EasingFn): EasingFn {
  derivativeRegistry.set(ease, derivative);
  return ease;
}

/**
 * Returns the analytical derivative `df/dt` for `ease`, or falls back to a
 * central finite difference when given an unregistered custom easing function.
 */
export function getEasingDerivative(ease: EasingFn): EasingFn {
  const known = derivativeRegistry.get(ease);
  if (known) return known;

  const eps = 1e-4;
  return (t: number): number => {
    const t0 = Math.max(0, t - eps);
    const t1 = Math.min(1, t + eps);
    const span = t1 - t0;
    return span > 0 ? (ease(t1) - ease(t0)) / span : 0;
  };
}

function simpsonSlice(dfdt: EasingFn, a: number, b: number): number {
  const mid = (a + b) * 0.5;
  return ((dfdt(a) + 4 * dfdt(mid) + dfdt(b)) / 6) * (b - a);
}

/**
 * Integrates an easing derivative `df/dt` over `[t0, t1]` using composite Simpson's rule,
 * splitting across `t = 0.5` so piecewise `easeInOut*` curves integrate without error.
 */
export function integrateEasingDerivative(
  dfdt: EasingFn,
  t0: number,
  t1: number,
  substeps = 4,
): number {
  if (t0 === t1) return 0;
  const sign = t1 < t0 ? -1 : 1;
  const start = Math.min(t0, t1);
  const end = Math.max(t0, t1);

  const integrateSpan = (a: number, b: number): number => {
    let sum = 0;
    const h = (b - a) / substeps;
    for (let i = 0; i < substeps; i++) {
      sum += simpsonSlice(dfdt, a + i * h, a + (i + 1) * h);
    }
    return sum;
  };

  // Split at t = 0.5 so piecewise easeInOut curves have zero boundary error
  const total =
    start < 0.5 && end > 0.5
      ? integrateSpan(start, 0.5) + integrateSpan(0.5, end)
      : integrateSpan(start, end);

  return total * sign;
}

/**
 * Creates a CSS-style cubic-bezier easing curve `cubicBezier(x1, y1, x2, y2)`
 * solved via Newton-Raphson with its exact analytical derivative registered.
 */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): EasingFn {
  const sample = (a: number, b: number, u: number): number =>
    ((1 - 3 * b + 3 * a) * u + (3 * b - 6 * a)) * u * u + 3 * a * u;

  const sampleDeriv = (a: number, b: number, u: number): number =>
    (3 * (1 - 3 * b + 3 * a) * u + 2 * (3 * b - 6 * a)) * u + 3 * a;

  const solveU = (x: number): number => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let u = x;
    for (let i = 0; i < 6; i++) {
      const err = sample(x1, x2, u) - x;
      if (Math.abs(err) < 1e-6) return u;
      const dx = sampleDeriv(x1, x2, u);
      if (Math.abs(dx) < 1e-6) break;
      u = clamp01(u - err / dx);
    }
    // Bisection fallback if slope was near zero
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) * 0.5;
      if (sample(x1, x2, mid) < x) lo = mid;
      else hi = mid;
    }
    return (lo + hi) * 0.5;
  };

  const ease: EasingFn = (t: number): number => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return sample(y1, y2, solveU(t));
  };

  const deriv: EasingFn = (t: number): number => {
    if (t <= 0 || t >= 1) return 0;
    const u = solveU(t);
    const dx = sampleDeriv(x1, x2, u);
    const dy = sampleDeriv(y1, y2, u);
    return Math.abs(dx) > 1e-5 ? dy / dx : 0;
  };

  return registerEasingDerivative(ease, deriv);
}

export interface SpringOptions {
  /** Mass of the animated object (defaults to `1`). */
  mass?: number;
  /** Spring stiffness constant `k` — higher is snappier (defaults to `170`). */
  stiffness?: number;
  /** Damping friction `c` — lower is bouncier (defaults to `26`). */
  damping?: number;
  /** Initial normalized velocity at `t = 0` (defaults to `0`). */
  velocity?: number;
  /** Optional explicit duration in seconds; omit to auto-compute natural settling time. */
  duration?: number;
  /** Settling threshold used when auto-computing `duration` (defaults to `0.0005`). */
  precision?: number;
}

/** Custom spring easing function with its natural/configured `duration` in seconds. */
export type SpringEasing = EasingFn & {
  /** Duration in seconds corresponding to normalized `t = 1`. */
  readonly duration: number;
};

/**
 * Creates a physics-based damped harmonic spring {@link EasingFn} with its exact
 * analytical derivative registered for `Animation.tween()`.
 *
 * Supports underdamped (bouncy), critically damped, and overdamped regimes.
 */
export function spring(options: SpringOptions = {}): SpringEasing {
  const mass = Math.max(options.mass ?? 1, 1e-4);
  const stiffness = Math.max(options.stiffness ?? 170, 1e-4);
  const damping = Math.max(options.damping ?? 26, 0);
  const v0 = options.velocity ?? 0;
  const precision = Math.max(options.precision ?? 0.0005, 1e-6);

  const w0 = Math.sqrt(stiffness / mass);
  const zeta = damping / (2 * Math.sqrt(stiffness * mass));

  // Evaluate normalized displacement y(tau) and velocity dy/dtau at physical time tau >= 0
  let evalY: (tau: number) => number;
  let evalDY: (tau: number) => number;

  if (zeta < 1 - 1e-5) {
    // Underdamped (oscillatory)
    const wd = w0 * Math.sqrt(1 - zeta * zeta);
    const b = (zeta * w0 - v0) / wd;
    const sinCoeff = zeta * w0 * b + wd;

    evalY = (tau: number): number => {
      const env = Math.exp(-zeta * w0 * tau);
      return 1 - env * (Math.cos(wd * tau) + b * Math.sin(wd * tau));
    };
    evalDY = (tau: number): number => {
      const env = Math.exp(-zeta * w0 * tau);
      return env * (v0 * Math.cos(wd * tau) + sinCoeff * Math.sin(wd * tau));
    };
  } else if (zeta <= 1 + 1e-5) {
    // Critically damped
    const b = w0 - v0;
    evalY = (tau: number): number => 1 - Math.exp(-w0 * tau) * (1 + b * tau);
    evalDY = (tau: number): number => Math.exp(-w0 * tau) * (v0 + w0 * b * tau);
  } else {
    // Overdamped
    const gamma = w0 * Math.sqrt(zeta * zeta - 1);
    const r1 = -w0 * zeta + gamma;
    const r2 = -w0 * zeta - gamma;
    const a = (-v0 - r2) / (2 * gamma);
    const b = 1 - a;

    evalY = (tau: number): number => 1 - (a * Math.exp(r1 * tau) + b * Math.exp(r2 * tau));
    evalDY = (tau: number): number => -(a * r1 * Math.exp(r1 * tau) + b * r2 * Math.exp(r2 * tau));
  }

  // Determine physical time T for normalized t = 1
  let totalTime = options.duration;
  const autoSettled = totalTime === undefined;
  if (totalTime === undefined) {
    const dtScan = 0.01;
    const maxScan = 10;
    let settledRun = 0;
    totalTime = maxScan;

    for (let tau = dtScan; tau <= maxScan; tau += dtScan) {
      const err = Math.abs(1 - evalY(tau));
      const velErr = Math.abs(evalDY(tau)) / w0;
      if (err <= precision && velErr <= precision) {
        settledRun += dtScan;
        if (settledRun >= 0.05) {
          totalTime = tau;
          break;
        }
      } else {
        settledRun = 0;
      }
    }
  }

  const T = Math.max(totalTime, 1e-4);
  const endY = evalY(T);
  // When auto-settled, normalize slightly so f(1) === 1 and integral(df/dt, 0, 1) === 1 exactly
  const scale = autoSettled && Math.abs(endY) > 1e-4 ? 1 / endY : 1;

  const easeImpl = (t: number): number => {
    if (t <= 0) return 0;
    if (t >= 1) return autoSettled ? 1 : evalY(T) * scale;
    return evalY(t * T) * scale;
  };

  const derivImpl: EasingFn = (t: number): number => {
    if (t < 0 || t > 1) return 0;
    return T * evalDY(t * T) * scale;
  };

  const ease = Object.assign(easeImpl, { duration: T }) as SpringEasing;
  return registerEasingDerivative(ease, derivImpl) as SpringEasing;
}
