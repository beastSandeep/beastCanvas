import { Vector2, Vector3, Vector4 } from "./math/Vector";

/** Flexible 2D vector input: scalar, `[x, y?]`, `{ x, y? }`, or `Vector2`. */
export type Vec2Like = number | readonly [number, number?] | { x: number; y?: number } | Vector2;

/** Flexible 3D vector input: scalar, `[x, y?, z?]`, `{ x, y?, z? }`, or `Vector3`. */
export type Vec3Like =
  number | readonly [number, number?, number?] | { x: number; y?: number; z?: number } | Vector3;

/** Flexible 4D vector/color input: scalar, `[x, y?, z?, w?]`, `{ x, y?, z?, w? }`, `{ r, g, b, a? }`, or `Vector4`. */
export type Vec4Like =
  | number
  | readonly [number, number?, number?, number?]
  | { x: number; y?: number; z?: number; w?: number }
  | { r: number; g: number; b: number; a?: number }
  | Vector4;

/** Flexible color input built on top of `Vec4Like` (also accepts any CSS color string). */
export type ColorLike = Vec4Like | string;

/** Aliases matching the original commented names in `types.ts`. */
export type Vector2Like = Vec2Like;
export type Vector3Like = Vec3Like;
export type Vector4Like = Vec4Like;

/** True if `value` can be converted to a 2D vector via `toVec2()` / `vec2Like()`. */
export function isVec2Like(value: unknown): value is Vec2Like {
  if (typeof value === "number") return true;
  if (value instanceof Vector2) return true;
  if (Array.isArray(value)) return typeof value[0] === "number";
  return (
    typeof value === "object" &&
    value !== null &&
    "x" in value &&
    typeof (value as { x: unknown }).x === "number"
  );
}

/** True if `value` can be converted to a 3D vector via `toVec3()` / `vec3Like()`. */
export function isVec3Like(value: unknown): value is Vec3Like {
  if (typeof value === "number") return true;
  if (value instanceof Vector3 || value instanceof Vector2) return true;
  if (Array.isArray(value)) return typeof value[0] === "number";
  return (
    typeof value === "object" &&
    value !== null &&
    "x" in value &&
    typeof (value as { x: unknown }).x === "number"
  );
}

/** True if `value` can be converted to a 4D vector via `toVec4()` / `vec4Like()`. */
export function isVec4Like(value: unknown): value is Vec4Like {
  if (typeof value === "number") return true;
  if (value instanceof Vector4) return true;
  if (Array.isArray(value)) return typeof value[0] === "number";
  if (typeof value === "object" && value !== null) {
    if ("x" in value && typeof (value as { x: unknown }).x === "number") return true;
    if ("r" in value && typeof (value as { r: unknown }).r === "number") return true;
  }
  return false;
}

/** Converts any `Vec2Like` input into a `[x, y]` tuple. */
export function toVec2(
  input: Vec2Like,
  fallback: readonly [number, number] = [0, 0],
): [number, number] {
  if (typeof input === "number") return [input, input];
  if (input instanceof Vector2) return [input.x(), input.y()];
  if (Array.isArray(input)) return [input[0] ?? fallback[0], input[1] ?? fallback[1]];
  const obj = input as { x: number; y?: number };
  return [obj.x, obj.y ?? fallback[1]];
}

/** Converts any `Vec3Like` input into a `[x, y, z]` tuple. */
export function toVec3(
  input: Vec3Like | Vec2Like,
  fallback: readonly [number, number, number] = [0, 0, 0],
): [number, number, number] {
  if (typeof input === "number") return [input, input, input];
  if (input instanceof Vector3) return [input.x(), input.y(), input.z()];
  if (input instanceof Vector2) return [input.x(), input.y(), fallback[2]];
  if (Array.isArray(input)) {
    return [input[0] ?? fallback[0], input[1] ?? fallback[1], input[2] ?? fallback[2]];
  }
  const obj = input as { x: number; y?: number; z?: number };
  return [obj.x, obj.y ?? fallback[1], obj.z ?? fallback[2]];
}

/** Converts any `Vec4Like` input into a `[x, y, z, w]` tuple. */
export function toVec4(
  input: Vec4Like,
  fallback: readonly [number, number, number, number] = [0, 0, 0, 1],
): [number, number, number, number] {
  if (typeof input === "number") return [input, input, input, input];
  if (input instanceof Vector4) return [input.x(), input.y(), input.z(), input.w()];
  if (Array.isArray(input)) {
    return [
      input[0] ?? fallback[0],
      input[1] ?? fallback[1],
      input[2] ?? fallback[2],
      input[3] ?? fallback[3],
    ];
  }
  if ("r" in input) {
    const c = input as { r: number; g: number; b: number; a?: number };
    return [c.r, c.g, c.b, c.a ?? fallback[3]];
  }
  const obj = input as { x: number; y?: number; z?: number; w?: number };
  return [obj.x, obj.y ?? fallback[1], obj.z ?? fallback[2], obj.w ?? fallback[3]];
}

/** Alias for `toVec2()`. */
export const vec2Like = toVec2;

/** Alias for `toVec3()`. */
export const vec3Like = toVec3;

/** Alias for `toVec4()`. */
export const vec4Like = toVec4;
