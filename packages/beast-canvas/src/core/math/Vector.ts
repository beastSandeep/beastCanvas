abstract class Vector<T extends Vector<T>> {
  abstract add(other: T): T;
  abstract subtract(other: T): T;
  abstract multiply(scalar: number): T;
  abstract divide(scalar: number): T;

  abstract magnitude(): number;
  abstract normalize(): T;
  abstract toArray(): number[];
  abstract clone(): T;
  abstract set(...values: number[]): T;

  zero(): T {
    return this.multiply(0);
  }
}

type Axis<T> = {
  (): number;
  (value: number): T;
};

// Vector4
export class Vector4 extends Vector<Vector4> {
  private _x = 0;
  private _y = 0;
  private _z = 0;
  private _w = 0;

  readonly x: Axis<this> = Object.assign((value?: number) => {
    if (value === undefined) return this._x;
    this._x = value;
    return this;
  }, {}) as Axis<this>;

  readonly y: Axis<this> = Object.assign((value?: number) => {
    if (value === undefined) return this._y;
    this._y = value;
    return this;
  }, {}) as Axis<this>;

  readonly z: Axis<this> = Object.assign((value?: number) => {
    if (value === undefined) return this._z;
    this._z = value;
    return this;
  }, {}) as Axis<this>;

  readonly w: Axis<this> = ((value?: number) => {
    if (value === undefined) return this._w;
    this._w = value;
    return this;
  }) as Axis<this>;

  constructor(x = 0, y = 0, z = 0, w = 1) {
    super();
    this.set(x, y, z, w);
  }

  static from(value: Vector4 | [number, number, number, number]): Vector4 {
    return value instanceof Vector4 ? value.clone() : new Vector4(...value);
  }

  set(x: number, y: number, z: number, w: number): this {
    this._x = x;
    this._y = y;
    this._z = z;
    this._w = w;
    return this;
  }

  add(v: Vector4): this {
    this._x += v._x;
    this._y += v._y;
    this._z += v._z;
    this._w += v._w;
    return this;
  }

  subtract(v: Vector4): this {
    this._x -= v._x;
    this._y -= v._y;
    this._z -= v._z;
    this._w -= v._w;
    return this;
  }

  multiply(s: number): this {
    this._x *= s;
    this._y *= s;
    this._z *= s;
    this._w *= s;
    return this;
  }

  divide(s: number): this {
    if (s === 0) throw new Error("Division by zero");
    return this.multiply(1 / s);
  }

  magnitude(): number {
    return Math.hypot(this._x, this._y, this._z, this._w);
  }

  normalize(): this {
    const mag = this.magnitude();
    return mag === 0 ? this : this.divide(mag);
  }

  toArray(): number[] {
    return [this._x, this._y, this._z, this._w];
  }

  clone(): Vector4 {
    return new Vector4(this._x, this._y, this._z, this._w);
  }
}

// Vector3
export class Vector3 extends Vector<Vector3> {
  private _x = 0;
  private _y = 0;
  private _z = 0;

  readonly x: Axis<this> = Object.assign((value?: number) => {
    if (value === undefined) return this._x;
    this._x = value;
    return this;
  }, {}) as Axis<this>;

  readonly y: Axis<this> = Object.assign((value?: number) => {
    if (value === undefined) return this._y;
    this._y = value;
    return this;
  }, {}) as Axis<this>;

  readonly z: Axis<this> = Object.assign((value?: number) => {
    if (value === undefined) return this._z;
    this._z = value;
    return this;
  }, {}) as Axis<this>;

  constructor(x = 0, y = 0, z = 0) {
    super();
    this.set(x, y, z);
  }

  static from(value: Vector3 | [number, number, number]): Vector3 {
    return value instanceof Vector3 ? value.clone() : new Vector3(...value);
  }

  set(x: number, y: number, z: number): this {
    this._x = x;
    this._y = y;
    this._z = z;
    return this;
  }

  add(v: Vector3): this {
    this._x += v._x;
    this._y += v._y;
    this._z += v._z;
    return this;
  }

  subtract(v: Vector3): this {
    this._x -= v._x;
    this._y -= v._y;
    this._z -= v._z;
    return this;
  }

  multiply(s: number): this {
    this._x *= s;
    this._y *= s;
    this._z *= s;
    return this;
  }

  divide(s: number): this {
    if (s === 0) throw new Error("Division by zero");
    return this.multiply(1 / s);
  }

  magnitude(): number {
    return Math.hypot(this._x, this._y, this._z);
  }

  normalize(): this {
    const mag = this.magnitude();
    return mag === 0 ? this : this.divide(mag);
  }

  toArray(): number[] {
    return [this._x, this._y, this._z];
  }

  clone(): Vector3 {
    return new Vector3(this._x, this._y, this._z);
  }
}

// Vector2
export class Vector2 extends Vector<Vector2> {
  private _x = 0;
  private _y = 0;

  readonly x: Axis<this> = Object.assign((value?: number) => {
    if (value === undefined) return this._x;
    this._x = value;
    return this;
  }, {}) as Axis<this>;

  readonly y: Axis<this> = Object.assign((value?: number) => {
    if (value === undefined) return this._y;
    this._y = value;
    return this;
  }, {}) as Axis<this>;

  constructor(x = 0, y = 0) {
    super();
    this.set(x, y);
  }

  static from(value: Vector2 | [number, number]): Vector2 {
    return value instanceof Vector2 ? value.clone() : new Vector2(...value);
  }

  set(x: number, y: number): this {
    this._x = x;
    this._y = y;
    return this;
  }

  add(v: Vector2): this {
    this._x += v._x;
    this._y += v._y;
    return this;
  }

  subtract(v: Vector2): this {
    this._x -= v._x;
    this._y -= v._y;
    return this;
  }

  multiply(s: number): this {
    this._x *= s;
    this._y *= s;
    return this;
  }

  divide(s: number): this {
    if (s === 0) throw new Error("Division by zero");
    return this.multiply(1 / s);
  }

  magnitude(): number {
    return Math.hypot(this._x, this._y);
  }

  normalize(): this {
    const mag = this.magnitude();
    return mag === 0 ? this : this.divide(mag);
  }

  toArray(): number[] {
    return [this._x, this._y];
  }

  clone(): Vector2 {
    return new Vector2(this._x, this._y);
  }
}
