import { NumberSignal, Signal, SignalVector3 } from "../animation/signal";
import { Matrix4 } from "./math/Matrix";
import { toVec3, Vec3Like } from "./vecLike";

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const POLAR_EPSILON = 1e-9;

/** Polar/spherical coordinate tuple (`r`, `tX` XY-plane deg, `tY` YZ-plane deg). */
export interface PolarCoords {
  /** Distance from `center` (origin `[0, 0, 0]` by default). */
  r: number;
  /** Anticlockwise rotation angle in the XY plane (degrees; `0° = +X`, `90° = +Y`). */
  tX: number;
  /** Rotation angle in the YZ plane (degrees; `0°` = flat in XY plane, `90°` = tilted toward `+Z`). */
  tY: number;
}

/** Options for initializing polar coordinates on a `Node` or `Transform`. */
export interface PolarOptions {
  /** Distance from `center`. */
  r?: number;
  /** Anticlockwise angle in the XY plane (degrees). */
  tX?: number;
  /** Alias for `tX`. */
  theta?: number;
  /** Alias for `tX`. */
  t?: number;
  /** Angle in the YZ plane (degrees). */
  tY?: number;
  /** Alias for `tY`. */
  phi?: number;
  /** Optional origin offset `[cx, cy?, cz?]` (default `[0, 0, 0]`). */
  center?: Vec3Like;
}

/** Converts polar/spherical coordinates `(r, tX, tY)` in degrees to Cartesian `[x, y, z]`. */
export function polarToCartesian(
  r: number,
  tX: number,
  tY = 0,
  center?: readonly [number, number, number],
): [number, number, number] {
  const radX = tX * DEG2RAD;
  const radY = tY * DEG2RAD;
  const cx = center ? center[0] : 0;
  const cy = center ? center[1] : 0;
  const cz = center ? center[2] : 0;
  const y0 = r * Math.sin(radX);
  return [cx + r * Math.cos(radX), cy + y0 * Math.cos(radY), cz + y0 * Math.sin(radY)];
}

/** Converts Cartesian coordinates `(x, y, z)` to polar/spherical `{ r, tX, tY }` in degrees. */
export function cartesianToPolar(
  x: number,
  y: number,
  z = 0,
  center?: readonly [number, number, number],
): PolarCoords {
  const dx = x - (center ? center[0] : 0);
  const dy = y - (center ? center[1] : 0);
  const dz = z - (center ? center[2] : 0);
  const r = Math.hypot(dx, dy, dz);
  if (r <= POLAR_EPSILON) {
    return { r: 0, tX: 0, tY: 0 };
  }
  const tYRad = Math.atan2(dz, dy);
  const y0 = dy * Math.cos(tYRad) + dz * Math.sin(tYRad);
  const tXRad = Math.atan2(y0, dx);
  return {
    r,
    tX: tXRad * RAD2DEG,
    tY: tYRad * RAD2DEG,
  };
}

/**
 * Polar/spherical coordinate view bound to a `Transform`'s `position` signal.
 *
 * `position` (`[x, y, z]`) remains the single source of truth:
 * - Reading `r()`, `tX()`, `tY()` reflects any external `position` changes.
 * - Writing or tweening `r`, `tX` (`theta`/`t`), or `tY` (`phi`) immediately updates `position`
 *   while preserving cached angles across `r === 0` and avoiding `atan2` wrap-around during
 *   simultaneous `all(...)` tweens.
 */
export interface PolarAccessor<TOwner = Transform> {
  /** Distance from `center` (callable signal). */
  readonly r: NumberSignal<PolarAccessor<TOwner>>;
  /** Anticlockwise XY-plane angle in degrees (callable signal). */
  readonly tX: NumberSignal<PolarAccessor<TOwner>>;
  /** Alias for `tX` sharing the exact same underlying signal. */
  readonly theta: NumberSignal<PolarAccessor<TOwner>>;
  /** Alias for `tX` sharing the exact same underlying signal. */
  readonly t: NumberSignal<PolarAccessor<TOwner>>;
  /** YZ-plane tilt angle in degrees (callable signal). */
  readonly tY: NumberSignal<PolarAccessor<TOwner>>;
  /** Alias for `tY` sharing the exact same underlying signal. */
  readonly phi: NumberSignal<PolarAccessor<TOwner>>;
  /** Origin offset `[cx, cy, cz]` (defaults to `[0, 0, 0]`). Setting updates polar readouts without moving `position`. */
  center: Vec3Like;
  /** Applies partial polar options (`center` is applied first if provided) and updates `position`. */
  set(options: PolarOptions): TOwner;
  /** Returns the current Cartesian position `[x, y, z]`. */
  toCartesian(): [number, number, number];
  /** Sets `position` from Cartesian coordinates and resyncs polar values. */
  fromCartesian(x: number, y?: number, z?: number): TOwner;
  /** Returns the current polar snapshot `{ r, tX, tY }`. */
  toObject(): PolarCoords;
}

class SyncedPolarSignal extends Signal<number> {
  private readonly readFn: () => number;
  private readonly writeFn: (value: number) => void;
  private readonly stack: number[] = [];

  constructor(readFn: () => number, writeFn: (value: number) => void) {
    super(0);
    this.readFn = readFn;
    this.writeFn = writeFn;
  }

  override get(): number {
    return this.readFn();
  }

  override set(next: number): this {
    this.writeFn(next);
    return this;
  }

  override save(): this {
    this.stack.push(this.readFn());
    return this;
  }

  override restore(duration?: number, ease?: Parameters<Signal<number>["restore"]>[1]) {
    if (this.stack.length === 0) return;
    const prev = this.stack.pop() as number;
    if (duration !== undefined) {
      return this.to(prev, duration, ease);
    }
    this.writeFn(prev);
  }
}

function createPolarAccessor<TOwner extends Transform>(owner: TOwner): PolarAccessor<TOwner> {
  let center: [number, number, number] = [0, 0, 0];
  let cachedR = 0;
  let cachedTX = 0;
  let cachedTY = 0;
  let lastX = Number.NaN;
  let lastY = Number.NaN;
  let lastZ = Number.NaN;

  const syncFromPosition = (): void => {
    const px = owner.position.x();
    const py = owner.position.y();
    const pz = owner.position.z();
    if (px === lastX && py === lastY && pz === lastZ) {
      return;
    }
    lastX = px;
    lastY = py;
    lastZ = pz;
    const p = cartesianToPolar(px, py, pz, center);
    cachedR = p.r;
    // Preserve previous angles when passing through the origin (r === 0).
    if (p.r > POLAR_EPSILON) {
      cachedTX = p.tX;
      cachedTY = p.tY;
    }
  };

  const applyToPosition = (): void => {
    const [nx, ny, nz] = polarToCartesian(cachedR, cachedTX, cachedTY, center);
    lastX = nx;
    lastY = ny;
    lastZ = nz;
    owner.position.set(nx, ny, nz);
  };

  const rSig = new SyncedPolarSignal(
    () => {
      syncFromPosition();
      return cachedR;
    },
    (next) => {
      syncFromPosition();
      cachedR = next;
      applyToPosition();
    },
  );

  const tXSig = new SyncedPolarSignal(
    () => {
      syncFromPosition();
      return cachedTX;
    },
    (next) => {
      syncFromPosition();
      cachedTX = next;
      applyToPosition();
    },
  );

  const tYSig = new SyncedPolarSignal(
    () => {
      syncFromPosition();
      return cachedTY;
    },
    (next) => {
      syncFromPosition();
      cachedTY = next;
      applyToPosition();
    },
  );

  syncFromPosition();

  const accessor = {
    get center(): [number, number, number] {
      return [center[0], center[1], center[2]];
    },
    set center(value: Vec3Like) {
      center = toVec3(value, [0, 0, 0]);
      // Invalidate cache so next polar read recomputes relative to new center
      // without moving the node's Cartesian position.
      lastX = Number.NaN;
      lastY = Number.NaN;
      lastZ = Number.NaN;
    },
    set(options: PolarOptions): TOwner {
      if (options.center !== undefined) {
        center = toVec3(options.center, [0, 0, 0]);
        lastX = Number.NaN;
        lastY = Number.NaN;
        lastZ = Number.NaN;
      }
      syncFromPosition();
      if (options.r !== undefined) cachedR = options.r;
      const nextTX = options.tX ?? options.theta ?? options.t;
      if (nextTX !== undefined) cachedTX = nextTX;
      const nextTY = options.tY ?? options.phi;
      if (nextTY !== undefined) cachedTY = nextTY;
      applyToPosition();
      return owner;
    },
    toCartesian(): [number, number, number] {
      return owner.position.toArray();
    },
    fromCartesian(x: number, y = 0, z = 0): TOwner {
      owner.position.set(x, y, z);
      syncFromPosition();
      return owner;
    },
    toObject(): PolarCoords {
      syncFromPosition();
      return { r: cachedR, tX: cachedTX, tY: cachedTY };
    },
  } as unknown as PolarAccessor<TOwner>;

  const rAcc = rSig.accessor(accessor);
  const tXAcc = tXSig.accessor(accessor);
  const tYAcc = tYSig.accessor(accessor);
  Object.assign(accessor, {
    r: rAcc,
    tX: tXAcc,
    theta: tXAcc,
    t: tXAcc,
    tY: tYAcc,
    phi: tYAcc,
  });

  return accessor;
}

/**
 * Local 3D transformation powered by tweenable `SignalVector3` axes.
 *
 * Supports both instant get/set AND generator tweens directly on every shape and camera:
 *   - `rect.position.x(100)`              (instant set)
 *   - `yield* rect.position.x(200, 1.0)`  (sequential tween)
 *   - `yield  rect.rotation.y(180, 1.0)`  (parallel tween)
 *   - `yield* rect.polar.tX(360, 2.0)`    (polar orbit tween backed by `position`)
 */
export class Transform {
  /** World or parent-local translation `[x, y, z]`. */
  readonly position = new SignalVector3(0, 0, 0);
  /** Euler rotation angles in degrees `[rotX, rotY, rotZ]`. */
  readonly rotation = new SignalVector3(0, 0, 0);
  /** Scale multiplier along each axis `[scaleX, scaleY, scaleZ]`. */
  readonly scale = new SignalVector3(1, 1, 1);
  /** Local origin around which rotation and scaling occur (default: center `0, 0, 0`). */
  readonly pivot = new SignalVector3(0, 0, 0);

  private _polar: PolarAccessor<this> | null = null;
  private matrix = new Matrix4();

  /**
   * Lazily initialized polar/spherical coordinate accessor (`r`, `tX`/`theta`/`t`, `tY`/`phi`)
   * backed by `this.position` as the single source of truth.
   */
  get polar(): PolarAccessor<this> {
    if (!this._polar) {
      this._polar = createPolarAccessor(this);
    }
    return this._polar;
  }

  /**
   * Builds and returns the local-to-parent 4x4 matrix.
   * Order (applied right-to-left to vertices):
   *   `T(position) * T(pivot) * Rz * Ry * Rx * S(scale) * T(-pivot)`
   *
   * Because `T(pivot)` cancels `T(-pivot)` when rotation/scale are identity,
   * `pivot` is completely independent of `position`: it only defines the local
   * origin around which rotation and scaling occur.
   */
  getMatrix(): Matrix4 {
    const px = this.pivot.x();
    const py = this.pivot.y();
    const pz = this.pivot.z();
    const hasPivot = px !== 0 || py !== 0 || pz !== 0;

    this.matrix
      .setIdentity()
      .translate(this.position.x(), this.position.y(), this.position.z());

    if (hasPivot) {
      this.matrix.translate(px, py, pz);
    }

    this.matrix
      .rotate(-this.rotation.z(), 0, 0, 1)
      .rotate(this.rotation.y(), 0, 1, 0)
      .rotate(this.rotation.x(), 1, 0, 0)
      .scale(this.scale.x(), this.scale.y(), this.scale.z());

    if (hasPivot) {
      this.matrix.translate(-px, -py, -pz);
    }

    return this.matrix;
  }
}
