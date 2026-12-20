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
