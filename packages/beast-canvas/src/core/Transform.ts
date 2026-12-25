import { SignalVector3 } from "../animation/signal";
import { Matrix4 } from "./math/Matrix";

/**
 * Local 3D transformation powered by tweenable `SignalVector3` axes.
 *
 * Supports both instant get/set AND generator tweens directly on every shape and camera:
 *   - `rect.position.x(100)`              (instant set)
 *   - `yield* rect.position.x(200, 1.0)`  (sequential tween)
 *   - `yield  rect.rotation.y(180, 1.0)`  (parallel tween)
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

  private matrix = new Matrix4();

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
