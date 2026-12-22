import { Matrix4 } from "./core/math/Matrix";
// import { Vector2, Vector3, Vector4 } from "./core/math/Vector";

// export type Vector4Like = Vector4 | [number, number, number, number];
// export type Vector3Like = Vector3 | [number, number, number];
// export type Vector2Like = Vector2 | [number, number];

export type RGBA = [number, number, number, number];
/** Flexible user color input: float/byte tuple or hex string. */
export type Color = [number, number, number, number] | string;

export type BufferTarget = "vertex" | "index" | "uniform";
export type BufferUsage = "static" | "dynamic" | "stream";
export type UniformValue = number | boolean | Float32Array | number[] | Matrix4;
export type ProjectionMode = "perspective" | "orthographic";
export type GraphicsBackend = "webgl2" | "webgpu" | "auto";
export type ActiveBackend = "webgl2" | "webgpu";
