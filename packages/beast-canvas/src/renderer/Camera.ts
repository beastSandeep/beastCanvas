import { Matrix4 } from "../core/math/Matrix";
import { Vector3 } from "../core/math/Vector";
import { ProjectionMode } from "../types";

interface CameraOptions {
  projection?: ProjectionMode;
  x?: number;
  y?: number;
  z?: number;
  rotationX?: number;
  rotationY?: number;
  rotationZ?: number;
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
 * Starts at (0, 0, z) looking straight down -Z.
 */
export class Camera {
  projection: ProjectionMode;

  x: number;
  y: number;
  z: number;
  rotationX: number;
  rotationY: number;
  rotationZ: number;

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
    this.projection = options.projection ?? "perspective";
    this.fov = options.fov ?? 45;
    this.near = options.near ?? 0.1;
    this.far = options.far ?? 5000;
    this.zoom = options.zoom ?? 1;
    this.orthoNear = options.orthoNear ?? -5000;
    this.orthoFar = options.orthoFar ?? 5000;

    this.x = options.x ?? 0;
    this.y = options.y ?? 0;
    this.z = options.z ?? 724.264;
    this.rotationX = options.rotationX ?? 0;
    this.rotationY = options.rotationY ?? 0;
    this.rotationZ = options.rotationZ ?? 0;
    this.target = options.target ?? null;
  }

  /**
   * Sets `camera.z` so that at z = 0 in perspective mode, 1 world unit equals 1 CSS pixel.
   * Formula: z = (viewportHeight / 2) / tan(fov / 2).
   */
  fitViewportHeight(viewportHeight: number): this {
    const halfFovRad = ((this.fov * Math.PI) / 180) * 0.5;
    this.z = (viewportHeight * 0.5) / Math.tan(halfFovRad);
    return this;
  }

  setProjection(mode: ProjectionMode): this {
    this.projection = mode;
    return this;
  }

  setPerspective(fov = this.fov, near = this.near, far = this.far): this {
    this.projection = "perspective";
    this.fov = fov;
    this.near = near;
    this.far = far;
    return this;
  }

  setOrthographic(zoom = this.zoom, near = this.orthoNear, far = this.orthoFar): this {
    this.projection = "orthographic";
    this.zoom = zoom;
    this.orthoNear = near;
    this.orthoFar = far;
    return this;
  }

  /** Aims the camera at a 3D world point (overrides Euler rotation). */
  lookAt(x: number, y: number, z: number): this {
    this.target = new Vector3(x, y, z);
    return this;
  }

  /** Reverts to free Euler rotation aiming straight down -Z when rotations are 0. */
  clearLookAt(): this {
    this.target = null;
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
        this.x,
        this.y,
        this.z,
        this.target.x(),
        this.target.y(),
        this.target.z(),
        this.up.x(),
        this.up.y(),
        this.up.z(),
      );
    }

    // View matrix is the inverse of the camera's world transform
    return this.viewMatrix
      .setIdentity()
      .rotate(-this.rotationX, 1, 0, 0)
      .rotate(-this.rotationY, 0, 1, 0)
      .rotate(-this.rotationZ, 0, 0, 1)
      .translate(-this.x, -this.y, -this.z);
  }

  getViewProjection(viewportWidth: number, viewportHeight: number): Matrix4 {
    const proj = this.getProjectionMatrix(viewportWidth, viewportHeight);
    const view = this.getViewMatrix();
    return this.viewProjMatrix.set(proj).multiply(view);
  }
}
