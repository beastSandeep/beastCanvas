import { Easing, EasingFn } from "../animation/easing";
import { EasingInput, Interpolation } from "../animation/Interpolation";
import { ThreadGenerator } from "../animation/Thread";
import { Matrix4 } from "../core/math/Matrix";
import { Vector3 } from "../core/math/Vector";
import { Transform } from "../core/Transform";
import { ProjectionMode } from "../types";

export interface DepthOfFieldOptions {
  /** Enable cinematic depth-of-field blur simulation. @default false */
  enabled?: boolean;
  /** Distance from camera to the sharp focal plane in world units. @default 1304 */
  focusDistance?: number;
  /** Aperture intensity (higher = shallower focus / stronger background bokeh). @default 0.35 */
  aperture?: number;
  /** Maximum blur radius in pixels for out-of-focus layers. @default 12 */
  maxBlur?: number;
}

export interface CameraOptions {
  projection?: ProjectionMode;
  x?: number;
  y?: number;
  z?: number;
  rotationX?: number;
  rotationY?: number;
  rotationZ?: number;
  pivot?: Vector3;
  fov?: number;
  near?: number;
  far?: number;
  zoom?: number;
  orthoNear?: number;
  orthoFar?: number;
  target?: Vector3 | null;
  /** Optional cinematic depth-of-field settings. */
  depthOfField?: DepthOfFieldOptions;
}

/**
 * 3D Camera with switchable Perspective / Orthographic projection and optional lookAt target.
 *
 * Extends `Transform` directly so users write:
 *   `camera.position.z(724)`, `camera.rotation.y(15)`, `camera.pivot.set(0, 0, 0)`
 * Starts at `(0, 0, z)` looking straight down `-Z`.
 */
export class Camera extends Transform {
  projection: ProjectionMode;

  // Perspective parameters
  fov: number;
  near: number;
  far: number;

  // Orthographic parameters
  zoom: number;
  orthoNear: number;
  orthoFar: number;

  target: Vector3 | null;
  up: Vector3 = new Vector3(0, 1, 0);
  depthOfField: Required<DepthOfFieldOptions>;

  private projectionMatrix = new Matrix4();
  private viewMatrix = new Matrix4();
  private viewProjMatrix = new Matrix4();

  constructor(options: CameraOptions = {}) {
    super();
    this.projection = options.projection ?? "perspective";
    this.fov = options.fov ?? 45;
    this.near = options.near ?? 0.1;
    this.far = options.far ?? 5000;
    this.zoom = options.zoom ?? 1;
    this.orthoNear = options.orthoNear ?? -5000;
    this.orthoFar = options.orthoFar ?? 5000;

    this.position.set(options.x ?? 0, options.y ?? 0, options.z ?? 724.264);
    this.rotation.set(
      options.rotationX ?? 0,
      options.rotationY ?? 0,
      options.rotationZ ?? 0,
    );
    if (options.pivot) {
      this.pivot.set(options.pivot.x(), options.pivot.y(), options.pivot.z());
    }
    this.target = options.target ?? null;
    this.depthOfField = {
      enabled: options.depthOfField?.enabled ?? false,
      focusDistance: options.depthOfField?.focusDistance ?? 1304,
      aperture: options.depthOfField?.aperture ?? 0.35,
      maxBlur: options.depthOfField?.maxBlur ?? 12,
    };
  }

  /** Configures cinematic depth-of-field on this camera. */
  setDepthOfField(opts: DepthOfFieldOptions): this {
    if (opts.enabled !== undefined) this.depthOfField.enabled = opts.enabled;
    if (opts.focusDistance !== undefined) this.depthOfField.focusDistance = Math.max(1, opts.focusDistance);
    if (opts.aperture !== undefined) this.depthOfField.aperture = Math.max(0, Math.min(2, opts.aperture));
    if (opts.maxBlur !== undefined) this.depthOfField.maxBlur = Math.max(0, opts.maxBlur);
    return this;
  }

  /** Computes the blur radius (in pixels) for an object at world depth `z`. */
  getBlurForDepth(worldZ: number): number {
    if (!this.depthOfField.enabled) return 0;
    const dist = Math.abs(this.position.z() - worldZ);
    const coc = Math.abs(dist - this.depthOfField.focusDistance) * 0.0025 * this.depthOfField.aperture;
    return Math.min(this.depthOfField.maxBlur, coc * this.depthOfField.maxBlur);
  }

  /** Smoothly animates rack focus (`depthOfField.focusDistance`) over `duration` seconds. */
  *focusTo(
    distance: number,
    duration = 0.8,
    ease: EasingFn = Easing.easeInOutCubic,
  ): ThreadGenerator {
    const from = this.depthOfField.focusDistance;
    let elapsed = 0;
    while (elapsed < duration) {
      this.depthOfField.focusDistance = Interpolation.lerp(
        from,
        Math.max(1, distance),
        ease(Interpolation.clamp01(elapsed / Math.max(1e-6, duration))),
      );
      elapsed += yield;
    }
    this.depthOfField.focusDistance = Math.max(1, distance);
  }

  /**
   * Sets `position.z` so that at `z = 0` in perspective mode, 1 world unit equals 1 CSS pixel.
   * Formula: `z = (viewportHeight / 2) / tan(fov / 2)`.
   */
  fitViewportHeight(viewportHeight: number): this {
    const halfFovRad = ((this.fov * Math.PI) / 180) * 0.5;
    this.position.z((viewportHeight * 0.5) / Math.tan(halfFovRad));
    return this;
  }

  /** Aims the camera at a 3D world point (overrides `rotation`). */
  lookAt(x: number, y: number, z: number): this {
    this.target = new Vector3(x, y, z);
    return this;
  }

  /** Smoothly tweens camera position `(x, y, z)` over `duration` seconds. */
  *moveTo(
    x: number,
    y: number,
    z = this.position.z(),
    duration = 0.8,
    ease: EasingInput = Easing.easeInOutCubic,
  ): ThreadGenerator {
    const sx = this.position.x();
    const sy = this.position.y();
    const sz = this.position.z();
    const fn = Interpolation.getEasing(ease);
    let elapsed = 0;
    while (elapsed < duration) {
      const p = fn(Interpolation.clamp01(elapsed / Math.max(1e-6, duration)));
      this.position.set(
        Interpolation.lerp(sx, x, p),
        Interpolation.lerp(sy, y, p),
        Interpolation.lerp(sz, z, p),
      );
      elapsed += yield;
    }
    this.position.set(x, y, z);
  }

  /**
   * Smoothly tweens `zoom` (orthographic) or `fov` (perspective) over `duration` seconds
   * using logarithmic interpolation: `exp(lerp(log(z0), log(z1), t))`.
   * Produces uniform perceived zoom speed across any zoom range.
   */
  *zoomTo(
    value: number,
    duration = 0.8,
    ease: EasingInput = Easing.easeInOutCubic,
  ): ThreadGenerator {
    const isOrtho = this.projection === "orthographic";
    const from = isOrtho ? Math.max(0.01, this.zoom) : Math.max(10, this.fov);
    const target = isOrtho ? Math.max(0.01, value) : Math.max(10, Math.min(140, value));
    const fn = Interpolation.getEasing(ease);
    let elapsed = 0;
    while (elapsed < duration) {
      const p = fn(Interpolation.clamp01(elapsed / Math.max(1e-6, duration)));
      const next = Interpolation.logLerp(from, target, p);
      if (isOrtho) this.zoom = Math.max(0.01, next);
      else this.fov = Math.max(10, Math.min(140, next));
      elapsed += yield;
    }
    if (isOrtho) this.zoom = target;
    else this.fov = target;
  }

  /**
   * Multiplies current zoom smoothly by `factor` using logarithmic interpolation
   * (e.g. `yield* camera.zoomBy(2, 0.8)` zooms 2× closer cleanly).
   */
  *zoomBy(
    factor: number,
    duration = 0.8,
    ease: EasingInput = Easing.easeInOutCubic,
  ): ThreadGenerator {
    const safeFactor = Math.max(1e-4, factor);
    const target = this.projection === "orthographic" ? this.zoom * safeFactor : this.fov / safeFactor;
    yield* this.zoomTo(target, duration, ease);
  }

  /** Smoothly transitions the camera's lookAt target to `(x, y, z)`. */
  *lookAtTo(
    x: number,
    y: number,
    z = 0,
    duration = 0.8,
    ease: EasingFn = Easing.easeInOutCubic,
  ): ThreadGenerator {
    const sx = this.target ? this.target.x() : this.position.x();
    const sy = this.target ? this.target.y() : this.position.y();
    const sz = this.target ? this.target.z() : 0;
    this.target = new Vector3(sx, sy, sz);
    let elapsed = 0;
    while (elapsed < duration) {
      const p = ease(Interpolation.clamp01(elapsed / Math.max(1e-6, duration)));
      this.target.set(
        Interpolation.lerp(sx, x, p),
        Interpolation.lerp(sy, y, p),
        Interpolation.lerp(sz, z, p),
      );
      elapsed += yield;
    }
    this.target.set(x, y, z);
  }

  /** Applies a damped cinematic camera shake around the current position. */
  *shake(intensity = 12, duration = 0.45): ThreadGenerator {
    const bx = this.position.x();
    const by = this.position.y();
    let elapsed = 0;
    while (elapsed < duration) {
      const raw = Interpolation.clamp01(elapsed / Math.max(1e-6, duration));
      const decay = (1 - raw) * (1 - raw);
      this.position.x(bx + Math.sin(raw * Math.PI * 12) * intensity * decay);
      this.position.y(by + Math.cos(raw * Math.PI * 15) * intensity * 0.7 * decay);
      elapsed += yield;
    }
    this.position.x(bx);
    this.position.y(by);
  }

  /** Resets position/rotation/zoom back to default framing. */
  *reset(
    duration = 0.6,
    viewportHeight = 1080,
    ease: EasingFn = Easing.easeInOutCubic,
  ): ThreadGenerator {
    const halfFovRad = ((45 * Math.PI) / 180) * 0.5;
    const targetZ = (viewportHeight * 0.5) / Math.tan(halfFovRad);
    const sx = this.position.x();
    const sy = this.position.y();
    const sz = this.position.z();
    const srx = this.rotation.x();
    const sry = this.rotation.y();
    const srz = this.rotation.z();
    const szoom = this.zoom;
    const sfov = this.fov;
    this.target = null;

    let elapsed = 0;
    while (elapsed < duration) {
      const p = ease(Interpolation.clamp01(elapsed / Math.max(1e-6, duration)));
      this.position.set(
        Interpolation.lerp(sx, 0, p),
        Interpolation.lerp(sy, 0, p),
        Interpolation.lerp(sz, targetZ, p),
      );
      this.rotation.set(
        Interpolation.lerp(srx, 0, p),
        Interpolation.lerp(sry, 0, p),
        Interpolation.lerp(srz, 0, p),
      );
      this.zoom = Interpolation.logLerp(szoom, 1, p);
      this.fov = Interpolation.logLerp(sfov, 45, p);
      elapsed += yield;
    }
    this.position.set(0, 0, targetZ);
    this.rotation.set(0, 0, 0);
    this.zoom = 1;
    this.fov = 45;
  }

  /**
   * Orbits the camera spherically around `target` (defaults to current `this.target` or origin `[0, 0, 0]`).
   * Keeps pitch clamped to `[-89°, 89°]` so the camera never flips upside down.
   */
  orbitBy(
    deltaYawDeg: number,
    deltaPitchDeg: number,
    distance?: number,
    target?: [number, number, number],
  ): this {
    const tx = target ? target[0] : this.target ? this.target.x() : 0;
    const ty = target ? target[1] : this.target ? this.target.y() : 0;
    const tz = target ? target[2] : this.target ? this.target.z() : 0;
    this.target = new Vector3(tx, ty, tz);

    const dx = this.position.x() - tx;
    const dy = this.position.y() - ty;
    const dz = this.position.z() - tz;
    const r = Math.max(10, distance ?? Math.hypot(dx, dy, dz));
    const yaw = Math.atan2(dx, dz) - (deltaYawDeg * Math.PI) / 180;
    const pitch = Math.max(
      (-89 * Math.PI) / 180,
      Math.min((89 * Math.PI) / 180, Math.asin(Math.max(-1, Math.min(1, dy / r))) + (deltaPitchDeg * Math.PI) / 180),
    );
    const cosP = Math.cos(pitch);
    this.position.set(tx + r * cosP * Math.sin(yaw), ty + r * Math.sin(pitch), tz + r * cosP * Math.cos(yaw));
    return this;
  }

  /**
   * Pans both the camera position and its `target` along the camera's local right/up axes.
   */
  panBy(deltaX: number, deltaY: number): this {
    const tx = this.target ? this.target.x() : 0;
    const ty = this.target ? this.target.y() : 0;
    const tz = this.target ? this.target.z() : 0;
    const fx = tx - this.position.x();
    const fy = ty - this.position.y();
    const fz = tz - this.position.z();
    const fLen = Math.hypot(fx, fy, fz) || 1;
    const fwdX = fx / fLen;
    const fwdY = fy / fLen;
    const fwdZ = fz / fLen;
    // right = normalize(cross(fwd, up(0,1,0)))
    let rx = -fwdZ;
    let rz = fwdX;
    const rLen = Math.hypot(rx, rz) || 1;
    rx /= rLen;
    rz /= rLen;
    // up = cross(right, fwd)
    const ux = -rz * fwdY;
    const uy = rz * fwdX - rx * fwdZ;
    const uz = rx * fwdY;

    const ox = -rx * deltaX + ux * deltaY;
    const oy = uy * deltaY;
    const oz = -rz * deltaX + uz * deltaY;
    this.position.set(this.position.x() + ox, this.position.y() + oy, this.position.z() + oz);
    this.target = new Vector3(tx + ox, ty + oy, tz + oz);
    return this;
  }

  /** Moves the camera closer (`delta < 0`) or farther (`delta > 0`) along its view axis toward `target`. */
  dollyBy(delta: number): this {
    const tx = this.target ? this.target.x() : 0;
    const ty = this.target ? this.target.y() : 0;
    const tz = this.target ? this.target.z() : 0;
    const dx = this.position.x() - tx;
    const dy = this.position.y() - ty;
    const dz = this.position.z() - tz;
    const r = Math.hypot(dx, dy, dz) || 1;
    const nextR = Math.max(40, Math.min(4800, r + delta));
    const scale = nextR / r;
    this.position.set(tx + dx * scale, ty + dy * scale, tz + dz * scale);
    this.target = new Vector3(tx, ty, tz);
    return this;
  }

  /** Smoothly orbits the camera to spherical `(yawDeg, pitchDeg, distance)` around `target`. */
  *orbitTo(
    yawDeg: number,
    pitchDeg: number,
    distance: number,
    duration = 1.2,
    ease: EasingFn = Easing.easeInOutCubic,
    target?: [number, number, number],
  ): ThreadGenerator {
    const tx = target ? target[0] : this.target ? this.target.x() : 0;
    const ty = target ? target[1] : this.target ? this.target.y() : 0;
    const tz = target ? target[2] : this.target ? this.target.z() : 0;
    this.target = new Vector3(tx, ty, tz);

    const dx = this.position.x() - tx;
    const dy = this.position.y() - ty;
    const dz = this.position.z() - tz;
    const sr = Math.max(10, Math.hypot(dx, dy, dz));
    const sYaw = (Math.atan2(dx, dz) * 180) / Math.PI;
    const sPitch = (Math.asin(Math.max(-1, Math.min(1, dy / sr))) * 180) / Math.PI;

    let elapsed = 0;
    while (elapsed < duration) {
      const p = ease(Interpolation.clamp01(elapsed / Math.max(1e-6, duration)));
      const y = ((Interpolation.lerp(sYaw, yawDeg, p) * Math.PI) / 180);
      const pt = (Math.max(-89, Math.min(89, Interpolation.lerp(sPitch, pitchDeg, p))) * Math.PI) / 180;
      const r = Interpolation.logLerp(sr, distance, p);
      const cp = Math.cos(pt);
      this.position.set(tx + r * cp * Math.sin(y), ty + r * Math.sin(pt), tz + r * cp * Math.cos(y));
      elapsed += yield;
    }
  }

  getProjectionMatrix(viewportWidth: number, viewportHeight: number): Matrix4 {
    if (this.projection === "orthographic") {
      const z = Math.max(this.zoom, 0.0001);
      const halfW = (viewportWidth * 0.5) / z;
      const halfH = (viewportHeight * 0.5) / z;
      return this.projectionMatrix.setOrtho(
        -halfW,
        halfW,
        -halfH,
        halfH,
        this.orthoNear,
        this.orthoFar,
      );
    }

    const aspect = viewportWidth / Math.max(viewportHeight, 1);
    return this.projectionMatrix.setPerspective(this.fov, aspect, this.near, this.far);
  }

  getViewMatrix(): Matrix4 {
    if (this.target) {
      return this.viewMatrix.setLookAt(
        this.position.x(),
        this.position.y(),
        this.position.z(),
        this.target.x(),
        this.target.y(),
        this.target.z(),
        this.up.x(),
        this.up.y(),
        this.up.z(),
      );
    }

    // View matrix is the inverse of the camera's world transform matrix
    return this.viewMatrix.setInverseOf(this.getMatrix());
  }

  getViewProjection(viewportWidth: number, viewportHeight: number): Matrix4 {
    const proj = this.getProjectionMatrix(viewportWidth, viewportHeight);
    const view = this.getViewMatrix();
    return this.viewProjMatrix.set(proj).multiply(view);
  }
}
