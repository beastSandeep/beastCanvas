import { Matrix4 } from "./math/Matrix";
import { Vector3 } from "./math/Vector";

export class Transform {
  position = new Vector3(0, 0, 0);
  rotation = new Vector3(0, 0, 0);
  scale = new Vector3(1, 1, 1);
  private matrix = new Matrix4();

  /**
   * Builds and returns the local-to-world 4x4 matrix in T * Rz * Ry * Rx * S order.
   * Reuses `this.matrix` to avoid per-frame Float32Array allocations.
   */
  getMatrix(): Matrix4 {
    return this.matrix
      .setIdentity()
      .translate(this.position.x(), this.position.y(), this.position.z())
      .rotate(this.rotation.z(), 0, 0, 1)
      .rotate(this.rotation.y(), 0, 1, 0)
      .rotate(this.rotation.x(), 1, 0, 0)
      .scale(this.scale.x(), this.scale.y(), this.scale.z());
  }
}
