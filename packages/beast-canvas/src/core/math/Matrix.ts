/**
 * Matrix4 - 4x4 matrix implementation.
 * Original: cuon-matrix.js (c) 2012 kanda and matsuda
 */

import { Vector3, Vector4 } from "./Vector";

// prettier-ignore
export class Matrix4 {
  elements: Float32Array;

  constructor(opt_src?: Matrix4) {
    this.elements = opt_src
      ? new Float32Array(opt_src.elements)
      : new Float32Array([
          1, 0, 0, 0,
          0, 1, 0, 0,
          0, 0, 1, 0,
          0, 0, 0, 1,
        ]);
  }
  setIdentity(): this {
    this.elements.set([
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      0, 0, 0, 1,
    ]);
    return this;
  }

 set(src: Matrix4): this {
    if (this !== src) {
      this.elements.set(src.elements);
    }
    return this;
  }

  concat(other: Matrix4): this {
    const a = this.elements;
    const b = other.elements;
    const result = new Float32Array(16);

    for (let i = 0; i < 4; i++) {
      const ai0 = a[i];
      const ai1 = a[i + 4];
      const ai2 = a[i + 8];
      const ai3 = a[i + 12];

      result[i] = ai0 * b[0] + ai1 * b[1] + ai2 * b[2] + ai3 * b[3];
      result[i + 4] = ai0 * b[4] + ai1 * b[5] + ai2 * b[6] + ai3 * b[7];
      result[i + 8] = ai0 * b[8] + ai1 * b[9] + ai2 * b[10] + ai3 * b[11];
      result[i + 12] = ai0 * b[12] + ai1 * b[13] + ai2 * b[14] + ai3 * b[15];
    }

    this.elements.set(result);
    return this;
  }

  multiply(other: Matrix4): this {
    return this.concat(other);
  }

  multiplyVector3(pos: Vector3): Vector3 {
    const e = this.elements;

    const x: number = pos.x();
    const y: number = pos.y();
    const z: number = pos.z();

    return new Vector3(
      x * e[0] + y * e[4] + z * e[8] + e[12],
      x * e[1] + y * e[5] + z * e[9] + e[13],
      x * e[2] + y * e[6] + z * e[10] + e[14]
    );
  }


  multiplyVector4(pos: Vector4): Vector4 {
      const e = this.elements;

      const [x, y, z, w] = pos.toArray();

      return new Vector4(
        x * e[0] + y * e[4] + z * e[8] + w * e[12],
        x * e[1] + y * e[5] + z * e[9] + w * e[13],
        x * e[2] + y * e[6] + z * e[10] + w * e[14],
        x * e[3] + y * e[7] + z * e[11] + w * e[15]
      );
    }


  transpose(): this {
    const e = this.elements;

    const swap = (a: number, b: number) => {
      const temp = e[a];
      e[a] = e[b];
      e[b] = temp;
    };

    swap(1, 4);
    swap(2, 8);
    swap(3, 12);
    swap(6, 9);
    swap(7, 13);
    swap(11, 14);

    return this;
  }

  setInverseOf(other: Matrix4): this {
    const s = other.elements;
    const d = this.elements;
    const inv = new Float32Array(16);

    inv[0] = s[5]*s[10]*s[15] - s[5]*s[11]*s[14] - s[9]*s[6]*s[15] + s[9]*s[7]*s[14] + s[13]*s[6]*s[11] - s[13]*s[7]*s[10];
    inv[4] = -s[4]*s[10]*s[15] + s[4]*s[11]*s[14] + s[8]*s[6]*s[15] - s[8]*s[7]*s[14] - s[12]*s[6]*s[11] + s[12]*s[7]*s[10];
    inv[8] = s[4]*s[9]*s[15] - s[4]*s[11]*s[13] - s[8]*s[5]*s[15] + s[8]*s[7]*s[13] + s[12]*s[5]*s[11] - s[12]*s[7]*s[9];
    inv[12] = -s[4]*s[9]*s[14] + s[4]*s[10]*s[13] + s[8]*s[5]*s[14] - s[8]*s[6]*s[13] - s[12]*s[5]*s[10] + s[12]*s[6]*s[9];

    inv[1] = -s[1]*s[10]*s[15] + s[1]*s[11]*s[14] + s[9]*s[2]*s[15] - s[9]*s[3]*s[14] - s[13]*s[2]*s[11] + s[13]*s[3]*s[10];
    inv[5] = s[0]*s[10]*s[15] - s[0]*s[11]*s[14] - s[8]*s[2]*s[15] + s[8]*s[3]*s[14] + s[12]*s[2]*s[11] - s[12]*s[3]*s[10];
    inv[9] = -s[0]*s[9]*s[15] + s[0]*s[11]*s[13] + s[8]*s[1]*s[15] - s[8]*s[3]*s[13] - s[12]*s[1]*s[11] + s[12]*s[3]*s[9];
    inv[13] = s[0]*s[9]*s[14] - s[0]*s[10]*s[13] - s[8]*s[1]*s[14] + s[8]*s[2]*s[13] + s[12]*s[1]*s[10] - s[12]*s[2]*s[9];

    inv[2] = s[1]*s[6]*s[15] - s[1]*s[7]*s[14] - s[5]*s[2]*s[15] + s[5]*s[3]*s[14] + s[13]*s[2]*s[7] - s[13]*s[3]*s[6];
    inv[6] = -s[0]*s[6]*s[15] + s[0]*s[7]*s[14] + s[4]*s[2]*s[15] - s[4]*s[3]*s[14] - s[12]*s[2]*s[7] + s[12]*s[3]*s[6];
    inv[10] = s[0]*s[5]*s[15] - s[0]*s[7]*s[13] - s[4]*s[1]*s[15] + s[4]*s[3]*s[13] + s[12]*s[1]*s[7] - s[12]*s[3]*s[5];
    inv[14] = -s[0]*s[5]*s[14] + s[0]*s[6]*s[13] + s[4]*s[1]*s[14] - s[4]*s[2]*s[13] - s[12]*s[1]*s[6] + s[12]*s[2]*s[5];

    inv[3] = -s[1]*s[6]*s[11] + s[1]*s[7]*s[10] + s[5]*s[2]*s[11] - s[5]*s[3]*s[10] - s[9]*s[2]*s[7] + s[9]*s[3]*s[6];
    inv[7] = s[0]*s[6]*s[11] - s[0]*s[7]*s[10] - s[4]*s[2]*s[11] + s[4]*s[3]*s[10] + s[8]*s[2]*s[7] - s[8]*s[3]*s[6];
    inv[11] = -s[0]*s[5]*s[11] + s[0]*s[7]*s[9] + s[4]*s[1]*s[11] - s[4]*s[3]*s[9] - s[8]*s[1]*s[7] + s[8]*s[3]*s[5];
    inv[15] = s[0]*s[5]*s[10] - s[0]*s[6]*s[9] - s[4]*s[1]*s[10] + s[4]*s[2]*s[9] + s[8]*s[1]*s[6] - s[8]*s[2]*s[5];

    let det = s[0]*inv[0] + s[1]*inv[4] + s[2]*inv[8] + s[3]*inv[12];

    if (det === 0) return this;

    det = 1 / det;

    for (let i = 0; i < 16; i++) {
      d[i] = inv[i] * det;
    }

    return this;
  }

  invert(): this {
    return this.setInverseOf(this);
  }

  setOrtho(left: number, right: number, bottom: number, top: number, near: number, far: number): this {
    if (left === right || bottom === top || near === far) {
      throw new Error("null frustum");
    }

    const rw = 1 / (right - left);
    const rh = 1 / (top - bottom);
    const rd = 1 / (far - near);
    const e = this.elements;

    e.set([
      2 * rw, 0, 0, 0,
      0, 2 * rh, 0, 0,
      0, 0, -2 * rd, 0,
      -(right + left) * rw,
      -(top + bottom) * rh,
      -(far + near) * rd,
      1,
    ]);

    return this;
  }

  ortho(left: number, right: number, bottom: number, top: number, near: number, far: number): this {
    return this.concat(new Matrix4().setOrtho(left, right, bottom, top, near, far));
  }

  setFrustum(left: number, right: number, bottom: number, top: number, near: number, far: number): this {
    if (left === right || top === bottom || near === far) {
      throw new Error("null frustum");
    }
    if (near <= 0) throw new Error("near <= 0");
    if (far <= 0) throw new Error("far <= 0");

    const rw = 1 / (right - left);
    const rh = 1 / (top - bottom);
    const rd = 1 / (far - near);
    const e = this.elements;

    e.set([
      2 * near * rw, 0, 0, 0,
      0, 2 * near * rh, 0, 0,
      (right + left) * rw,
      (top + bottom) * rh,
      -(far + near) * rd,
      -1,
      0, 0,
      -2 * near * far * rd,
      0,
    ]);

    return this;
  }

  frustum(left: number, right: number, bottom: number, top: number, near: number, far: number): this {
    return this.concat(new Matrix4().setFrustum(left, right, bottom, top, near, far));
  }

  setPerspective(fovy: number, aspect: number, near: number, far: number): this {
    if (near === far || aspect === 0) throw new Error("null frustum");
    if (near <= 0) throw new Error("near <= 0");
    if (far <= 0) throw new Error("far <= 0");

    const halfAngle = Math.PI * fovy / 180 / 2;
    const s = Math.sin(halfAngle);

    if (s === 0) throw new Error("null frustum");

    const rd = 1 / (far - near);
    const ct = Math.cos(halfAngle) / s;
    const e = this.elements;

    e.set([
      ct / aspect, 0, 0, 0,
      0, ct, 0, 0,
      0, 0, -(far + near) * rd, -1,
      0, 0, -2 * near * far * rd, 0,
    ]);

    return this;
  }

  perspective(fovy: number, aspect: number, near: number, far: number): this {
    return this.concat(new Matrix4().setPerspective(fovy, aspect, near, far));
  }

  setScale(x: number, y: number, z: number): this {
    this.elements.set([
      x, 0, 0, 0,
      0, y, 0, 0,
      0, 0, z, 0,
      0, 0, 0, 1,
    ]);
    return this;
  }

  scale(x: number, y: number, z: number): this {
    const e = this.elements;

    e[0] *= x; e[4] *= y; e[8] *= z;
    e[1] *= x; e[5] *= y; e[9] *= z;
    e[2] *= x; e[6] *= y; e[10] *= z;
    e[3] *= x; e[7] *= y; e[11] *= z;

    return this;
  }

  setTranslate(x: number, y: number, z: number): this {
    this.elements.set([
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      x, y, z, 1,
    ]);
    return this;
  }

  translate(x: number, y: number, z: number): this {
    const e = this.elements;

    e[12] += e[0] * x + e[4] * y + e[8] * z;
    e[13] += e[1] * x + e[5] * y + e[9] * z;
    e[14] += e[2] * x + e[6] * y + e[10] * z;
    e[15] += e[3] * x + e[7] * y + e[11] * z;

    return this;
  }

  setRotate(angle: number, x: number, y: number, z: number): this {
    const e = this.elements;
    angle = Math.PI * angle / 180;

    let s = Math.sin(angle);
    const c = Math.cos(angle);

    if (x !== 0 && y === 0 && z === 0) {
      if (x < 0) s = -s;

      e.set([
        1, 0, 0, 0,
        0, c, s, 0,
        0, -s, c, 0,
        0, 0, 0, 1,
      ]);
    } else if (x === 0 && y !== 0 && z === 0) {
      if (y < 0) s = -s;

      e.set([
        c, 0, -s, 0,
        0, 1, 0, 0,
        s, 0, c, 0,
        0, 0, 0, 1,
      ]);
    } else if (x === 0 && y === 0 && z !== 0) {
      if (z < 0) s = -s;

      e.set([
        c, s, 0, 0,
        -s, c, 0, 0,
        0, 0, 1, 0,
        0, 0, 0, 1,
      ]);
    } else {
      const len = Math.sqrt(x*x + y*y + z*z);

      if (len === 0) {
        return this.setIdentity();
      }

      if (len !== 1) {
        const rlen = 1 / len;
        x *= rlen;
        y *= rlen;
        z *= rlen;
      }

      const nc = 1 - c;
      const xy = x * y;
      const yz = y * z;
      const zx = z * x;
      const xs = x * s;
      const ys = y * s;
      const zs = z * s;

      e.set([
        x*x*nc + c, xy*nc + zs, zx*nc - ys, 0,
        xy*nc - zs, y*y*nc + c, yz*nc + xs, 0,
        zx*nc + ys, yz*nc - xs, z*z*nc + c, 0,
        0, 0, 0, 1,
      ]);
    }

    return this;
  }

  rotate(angle: number, x: number, y: number, z: number): this {
    return this.concat(new Matrix4().setRotate(angle, x, y, z));
  }

  setLookAt(
    eyeX: number, eyeY: number, eyeZ: number,
    centerX: number, centerY: number, centerZ: number,
    upX: number, upY: number, upZ: number
  ): this {
    let fx = centerX - eyeX;
    let fy = centerY - eyeY;
    let fz = centerZ - eyeZ;

    const rlf = 1 / Math.sqrt(fx*fx + fy*fy + fz*fz);

    fx *= rlf;
    fy *= rlf;
    fz *= rlf;

    let sx = fy * upZ - fz * upY;
    let sy = fz * upX - fx * upZ;
    let sz = fx * upY - fy * upX;

    const rls = 1 / Math.sqrt(sx*sx + sy*sy + sz*sz);

    sx *= rls;
    sy *= rls;
    sz *= rls;

    const ux = sy * fz - sz * fy;
    const uy = sz * fx - sx * fz;
    const uz = sx * fy - sy * fx;

    this.elements.set([
      sx, ux, -fx, 0,
      sy, uy, -fy, 0,
      sz, uz, -fz, 0,
      0, 0, 0, 1,
    ]);

    return this.translate(-eyeX, -eyeY, -eyeZ);
  }

  lookAt(
    eyeX: number, eyeY: number, eyeZ: number,
    centerX: number, centerY: number, centerZ: number,
    upX: number, upY: number, upZ: number
  ): this {
    return this.concat(
      new Matrix4().setLookAt(
        eyeX, eyeY, eyeZ,
        centerX, centerY, centerZ,
        upX, upY, upZ
      )
    );
  }

  dropShadow(plane: number[], light: number[]): this {
    const mat = new Matrix4();
    const e = mat.elements;

    const dot =
      plane[0] * light[0] +
      plane[1] * light[1] +
      plane[2] * light[2] +
      plane[3] * light[3];

    e.set([
      dot - light[0]*plane[0], -light[1]*plane[0], -light[2]*plane[0], -light[3]*plane[0],
      -light[0]*plane[1], dot - light[1]*plane[1], -light[2]*plane[1], -light[3]*plane[1],
      -light[0]*plane[2], -light[1]*plane[2], dot - light[2]*plane[2], -light[3]*plane[2],
      -light[0]*plane[3], -light[1]*plane[3], -light[2]*plane[3], dot - light[3]*plane[3],
    ]);

    return this.concat(mat);
  }

  dropShadowDirectionally(
    normX: number, normY: number, normZ: number,
    planeX: number, planeY: number, planeZ: number,
    lightX: number, lightY: number, lightZ: number
  ): this {
    const a = planeX * normX + planeY * normY + planeZ * normZ;

    return this.dropShadow(
      [normX, normY, normZ, -a],
      [lightX, lightY, lightZ, 0]
    );
  }
};
