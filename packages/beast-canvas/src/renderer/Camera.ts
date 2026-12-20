import { clamp01, Easing, EasingFn, lerp } from "../animation/easing";
import { ThreadGenerator } from "../animation/Thread";
import { Matrix4 } from "../core/math/Matrix";
import { Vector3 } from "../core/math/Vector";
import { Transform } from "../core/Transform";
import { ProjectionMode } from "../types";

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
    ease: EasingFn = Easing.easeInOutCubic,
  ): ThreadGenerator {
    const sx = this.position.x();
    const sy = this.position.y();
    const sz = this.position.z();
    let elapsed = 0;
    while (elapsed < duration) {
      const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
      this.position.set(lerp(sx, x, p), lerp(sy, y, p), lerp(sz, z, p));
      elapsed += yield;
    }
    this.position.set(x, y, z);
  }

  /** Smoothly tweens `zoom` (orthographic) or `fov` (perspective) over `duration` seconds. */
  *zoomTo(
    value: number,
    duration = 0.8,
    ease: EasingFn = Easing.easeInOutCubic,
  ): ThreadGenerator {
    const isOrtho = this.projection === "orthographic";
    const from = isOrtho ? this.zoom : this.fov;
    let elapsed = 0;
    while (elapsed < duration) {
      const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
      const next = lerp(from, value, p);
      if (isOrtho) this.zoom = Math.max(0.01, next);
      else this.fov = Math.max(10, Math.min(140, next));
      elapsed += yield;
    }
    if (isOrtho) this.zoom = Math.max(0.01, value);
    else this.fov = Math.max(10, Math.min(140, value));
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
      const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
      this.target.set(lerp(sx, x, p), lerp(sy, y, p), lerp(sz, z, p));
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
      const raw = clamp01(elapsed / Math.max(1e-6, duration));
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
      const p = ease(clamp01(elapsed / Math.max(1e-6, duration)));
      this.position.set(lerp(sx, 0, p), lerp(sy, 0, p), lerp(sz, targetZ, p));
      this.rotation.set(lerp(srx, 0, p), lerp(sry, 0, p), lerp(srz, 0, p));
      this.zoom = lerp(szoom, 1, p);
      this.fov = lerp(sfov, 45, p);
      elapsed += yield;
    }
    this.position.set(0, 0, targetZ);
    this.rotation.set(0, 0, 0);
    this.zoom = 1;
    this.fov = 45;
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
