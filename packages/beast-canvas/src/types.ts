import { Matrix4 } from "./core/math/Matrix";
import type { ColorLike, Vec2Like, Vec3Like, Vec4Like } from "./core/vecLike";

export type { Vec2Like, Vec3Like, Vec4Like };
export type Color = ColorLike;

export type BufferTarget = "vertex" | "index" | "uniform";
export type BufferUsage = "static" | "dynamic" | "stream";
export type UniformValue = number | boolean | Float32Array | number[] | Matrix4;
export type ProjectionMode = "perspective" | "orthographic";
export type GraphicsBackend = "webgl2" | "webgpu" | "auto";
export type ActiveBackend = "webgl2" | "webgpu";
