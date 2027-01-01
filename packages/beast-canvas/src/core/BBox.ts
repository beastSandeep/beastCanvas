import { Matrix4 } from "./math/Matrix";

export interface BBoxPoint {
  x: number;
  y: number;
}

/** Walks a node's `parent` chain to compute its full world transform matrix. */
export function getShapeWorldMatrix(shape: {
  getMatrix(): Matrix4;
  parent?: { getMatrix(): Matrix4; parent?: unknown } | null;
}): Matrix4 {
  const chain: Array<{ getMatrix(): Matrix4 }> = [];
  let curr: { getMatrix(): Matrix4; parent?: unknown } | null = shape;
  while (curr) {
    chain.push(curr);
    curr = (curr.parent as { getMatrix(): Matrix4; parent?: unknown } | null) ?? null;
  }
  const world = new Matrix4();
  for (let i = chain.length - 1; i >= 0; i--) {
    world.multiply(chain[i].getMatrix());
  }
  return world;
}

/**
 * Axis-aligned 2D bounding box (`BBox` / `BoundingBox`).
 *
 * Represents a rectangle anchored at `(x, y)` (top-left in screen/SVG coordinates,
 * or lower-left in world coordinates) with `width` and `height`.
 *
 * @example
 * ```ts
 * const box = new BBox(-60, -40, 120, 80);
 * const union = box.union(otherBox);
 * console.log(box.center, box.left, box.right);
 * ```
 */
export class BBox {
  x: number;
  y: number;
  width: number;
  height: number;

  constructor(x = 0, y = 0, width = 0, height = 0) {
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
  }

  /** Creates a `BBox` centered at `(cx, cy)` with the given `width` and `height`. */
  static fromCenter(cx: number, cy: number, width: number, height: number): BBox {
    return new BBox(cx - width * 0.5, cy - height * 0.5, width, height);
  }

  /** Creates a `BBox` spanning two opposite corners `(x1, y1)` and `(x2, y2)`. */
  static fromCorners(x1: number, y1: number, x2: number, y2: number): BBox {
    const minX = Math.min(x1, x2);
    const minY = Math.min(y1, y2);
    return new BBox(minX, minY, Math.abs(x2 - x1), Math.abs(y2 - y1));
  }

  /** Computes the tightest `BBox` enclosing a list of `[x, y]` or `{ x, y }` points. */
  static fromPoints(points: Array<[number, number] | BBoxPoint>): BBox {
    if (points.length === 0) return new BBox();
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of points) {
      const px = Array.isArray(p) ? p[0] : p.x;
      const py = Array.isArray(p) ? p[1] : p.y;
      if (px < minX) minX = px;
      if (py < minY) minY = py;
      if (px > maxX) maxX = px;
      if (py > maxY) maxY = py;
    }
    return new BBox(minX, minY, maxX - minX, maxY - minY);
  }

  /**
   * Computes a world-space 2D `BBox` around any Beast Canvas shape (2D or 3D)
   * using its position, scale, and geometry properties.
   */
  static fromShape(shape: {
    position: { x(): number; y(): number };
    scale: { x(): number; y(): number };
    width?: number;
    height?: number;
    radius?: number;
    tube?: number;
    radiusTop?: number;
    radiusBottom?: number;
    size?: number;
    p0?: [number, number];
    p1?: [number, number];
    p2?: [number, number];
    p3?: [number, number];
    from?: [number, number];
    to?: [number, number];
    points?: Array<[number, number]>;
  }): BBox {
    const cx = shape.position.x();
    const cy = shape.position.y();
    const sx = Math.abs(shape.scale.x());
    const sy = Math.abs(shape.scale.y());

    // Handle Bezier curves using control hull
    if (shape.p0 && shape.p1 && shape.p2 && shape.p3) {
      return BBox.fromPoints([
        [cx + shape.p0[0] * sx, cy + shape.p0[1] * sy],
        [cx + shape.p1[0] * sx, cy + shape.p1[1] * sy],
        [cx + shape.p2[0] * sx, cy + shape.p2[1] * sy],
        [cx + shape.p3[0] * sx, cy + shape.p3[1] * sy],
      ]);
    }

    // Handle Lines / polylines
    if (Array.isArray(shape.points) && shape.points.length >= 2) {
      return BBox.fromPoints(
        shape.points.map(([px, py]) => [cx + px * sx, cy + py * sy] as [number, number]),
      );
    }
    if (shape.from && shape.to) {
      return BBox.fromPoints([
        [shape.from[0], shape.from[1]],
        [shape.to[0], shape.to[1]],
      ]);
    }

    const readNum = (v: unknown): number | undefined =>
      typeof v === "number" ? v : typeof v === "function" ? (v as () => number)() : undefined;
    const sw = readNum(shape.width);
    const sh = readNum(shape.height);
    const sRad = readNum(shape.radius);
    const sTube = readNum(shape.tube);
    const sRadTop = readNum(shape.radiusTop);
    const sRadBot = readNum(shape.radiusBottom);
    const sSize = readNum(shape.size);

    // Handle 2D/3D primitives
    let hw = 55;
    let hh = 55;
    if (sw !== undefined && sh !== undefined) {
      hw = sw * 0.5;
      hh = sh * 0.5;
    } else if (sRad !== undefined && sTube !== undefined) {
      // Torus outer extent
      hw = sRad + sTube;
      hh = sRad + sTube;
    } else if (sRadBot !== undefined && sh !== undefined) {
      // Cylinder / Cone
      hw = Math.max(sRadTop ?? 0, sRadBot);
      hh = sh * 0.5;
    } else if (sRad !== undefined) {
      hw = sRad;
      hh = sRad;
    } else if (sSize !== undefined) {
      hw = sSize * 0.5;
      hh = sSize * 0.5;
    }

    return BBox.fromCenter(cx, cy, hw * 2 * sx, hh * 2 * sy);
  }

  /**
   * Computes the exact **screen / SVG-space `BBox`** by transforming all 8 local 3D
   * bounding corners through `viewProj * worldMatrix` (perspective divide + viewport map).
   *
   * Automatically tracks 2D/3D rotation, scaling, parent `Group` hierarchies, depth,
   * and camera projection!
   */
  static fromProjectedShape(
    shape: {
      width?: number;
      height?: number;
      depth?: number;
      radius?: number;
      tube?: number;
      radiusTop?: number;
      radiusBottom?: number;
      size?: number;
      geometry?: { vertices: Float32Array };
      p0?: [number, number];
      p1?: [number, number];
      p2?: [number, number];
      p3?: [number, number];
      from?: [number, number];
      to?: [number, number];
      points?: Array<[number, number]>;
      getHalfSize?: () => [number, number];
    },
    worldMatrix: Matrix4,
    viewProj: Matrix4,
    viewportWidth: number,
    viewportHeight: number,
  ): BBox {
    // Gather local-space 3D corner points
    const locals: Array<[number, number, number]> = [];

    if (shape.p0 && shape.p1 && shape.p2 && shape.p3) {
      locals.push(
        [shape.p0[0], shape.p0[1], 0],
        [shape.p1[0], shape.p1[1], 0],
        [shape.p2[0], shape.p2[1], 0],
        [shape.p3[0], shape.p3[1], 0],
      );
    } else if (Array.isArray(shape.points) && shape.points.length >= 2) {
      for (const [px, py] of shape.points) locals.push([px, py, 0]);
    } else if (shape.from && shape.to) {
      locals.push([shape.from[0], shape.from[1], 0], [shape.to[0], shape.to[1], 0]);
    } else {
      let minX = -55, minY = -55, minZ = 0;
      let maxX = 55, maxY = 55, maxZ = 0;

      if (shape.geometry && shape.geometry.vertices.length >= 8) {
        const v = shape.geometry.vertices;
        minX = Infinity; minY = Infinity; minZ = Infinity;
        maxX = -Infinity; maxY = -Infinity; maxZ = -Infinity;
        for (let i = 0; i + 2 < v.length; i += 8) {
          const px = v[i], py = v[i + 1], pz = v[i + 2];
          if (px < minX) minX = px;
          if (py < minY) minY = py;
          if (pz < minZ) minZ = pz;
          if (px > maxX) maxX = px;
          if (py > maxY) maxY = py;
          if (pz > maxZ) maxZ = pz;
        }
      } else {
        const readNum = (v: unknown): number | undefined =>
          typeof v === "number" ? v : typeof v === "function" ? (v as () => number)() : undefined;
        const sw = readNum(shape.width);
        const sh = readNum(shape.height);
        const sd = readNum(shape.depth);
        const sRad = readNum(shape.radius);
        const sTube = readNum(shape.tube);
        const sRadTop = readNum(shape.radiusTop);
        const sRadBot = readNum(shape.radiusBottom);
        const sSize = readNum(shape.size);

        if (sw !== undefined && sh !== undefined && sd !== undefined) {
          minX = -sw * 0.5; maxX = sw * 0.5;
          minY = -sh * 0.5; maxY = sh * 0.5;
          minZ = -sd * 0.5; maxZ = sd * 0.5;
        } else if (sw !== undefined && sh !== undefined) {
          minX = -sw * 0.5; maxX = sw * 0.5;
          minY = -sh * 0.5; maxY = sh * 0.5;
        } else if (sRad !== undefined && sTube !== undefined) {
          const outer = sRad + sTube;
          minX = -outer; maxX = outer;
          minY = -outer; maxY = outer;
          minZ = -sTube; maxZ = sTube;
        } else if (sRadBot !== undefined && sh !== undefined) {
          const r = Math.max(sRadTop ?? 0, sRadBot);
          minX = -r; maxX = r;
          minY = -sh * 0.5; maxY = sh * 0.5;
          minZ = -r; maxZ = r;
        } else if (sRad !== undefined) {
          // Sphere (or Circle when 2D — Z depth gives tight 3D sphere bounds)
          minX = -sRad; maxX = sRad;
          minY = -sRad; maxY = sRad;
          minZ = -sRad; maxZ = sRad;
        } else if (sSize !== undefined) {
          const hs = sSize * 0.5;
          minX = -hs; maxX = hs;
          minY = -hs; maxY = hs;
          minZ = -hs; maxZ = hs;
        } else if (typeof shape.getHalfSize === "function") {
          const [hw, hh] = shape.getHalfSize();
          if (hw > 0 || hh > 0) {
            minX = -hw; maxX = hw;
            minY = -hh; maxY = hh;
          }
        }
      }

      if (minZ === maxZ) {
        locals.push(
          [minX, minY, minZ],
          [maxX, minY, minZ],
          [maxX, maxY, minZ],
          [minX, maxY, minZ],
        );
      } else {
        locals.push(
          [minX, minY, minZ], [maxX, minY, minZ],
          [minX, maxY, minZ], [maxX, maxY, minZ],
          [minX, minY, maxZ], [maxX, minY, maxZ],
          [minX, maxY, maxZ], [maxX, maxY, maxZ],
        );
      }
    }

    const mvp = new Matrix4(viewProj).multiply(worldMatrix).elements;
    let sMinX = Infinity, sMinY = Infinity;
    let sMaxX = -Infinity, sMaxY = -Infinity;

    for (const [lx, ly, lz] of locals) {
      const cx = mvp[0] * lx + mvp[4] * ly + mvp[8] * lz + mvp[12];
      const cy = mvp[1] * lx + mvp[5] * ly + mvp[9] * lz + mvp[13];
      const cw = mvp[3] * lx + mvp[7] * ly + mvp[11] * lz + mvp[15];
      const invW = Math.abs(cw) > 1e-6 ? 1 / cw : 1;
      const ndcX = cx * invW;
      const ndcY = cy * invW;
      const sx = (ndcX * 0.5 + 0.5) * viewportWidth;
      const sy = (0.5 - ndcY * 0.5) * viewportHeight;
      if (sx < sMinX) sMinX = sx;
      if (sy < sMinY) sMinY = sy;
      if (sx > sMaxX) sMaxX = sx;
      if (sy > sMaxY) sMaxY = sy;
    }

    if (!Number.isFinite(sMinX)) {
      return new BBox(viewportWidth * 0.5, viewportHeight * 0.5, 0, 0);
    }
    return new BBox(sMinX, sMinY, sMaxX - sMinX, sMaxY - sMinY);
  }

  get left(): number {
    return this.x;
  }

  get right(): number {
    return this.x + this.width;
  }

  get bottom(): number {
    return this.y;
  }

  get top(): number {
    return this.y + this.height;
  }

  get centerX(): number {
    return this.x + this.width * 0.5;
  }

  get centerY(): number {
    return this.y + this.height * 0.5;
  }

  get center(): BBoxPoint {
    return { x: this.centerX, y: this.centerY };
  }

  get size(): { width: number; height: number } {
    return { width: this.width, height: this.height };
  }

  /** Returns a new `BBox` padded equally on all four sides (or `[padX, padY]`). */
  expand(padX: number, padY = padX): BBox {
    return new BBox(
      this.x - padX,
      this.y - padY,
      Math.max(0, this.width + padX * 2),
      Math.max(0, this.height + padY * 2),
    );
  }

  /** Returns `true` if `(px, py)` lies inside or on the boundary of this box. */
  includes(px: number, py: number): boolean {
    return px >= this.left && px <= this.right && py >= this.bottom && py <= this.top;
  }

  /** Returns `true` if this box overlaps `other`. */
  intersects(other: BBox): boolean {
    return (
      this.left <= other.right &&
      this.right >= other.left &&
      this.bottom <= other.top &&
      this.top >= other.bottom
    );
  }

  /** Returns the smallest `BBox` enclosing both this box and `other`. */
  union(other: BBox): BBox {
    const minX = Math.min(this.left, other.left);
    const minY = Math.min(this.bottom, other.bottom);
    const maxX = Math.max(this.right, other.right);
    const maxY = Math.max(this.top, other.top);
    return new BBox(minX, minY, maxX - minX, maxY - minY);
  }

  /** Returns the four corner points in CCW order. */
  toCorners(): [BBoxPoint, BBoxPoint, BBoxPoint, BBoxPoint] {
    return [
      { x: this.left, y: this.bottom },
      { x: this.right, y: this.bottom },
      { x: this.right, y: this.top },
      { x: this.left, y: this.top },
    ];
  }

  clone(): BBox {
    return new BBox(this.x, this.y, this.width, this.height);
  }
}

/** Alias for `BBox` matching explicit naming preference. */
export { BBox as BoundingBox };
