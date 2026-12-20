export const version = "0.1.1";
export { Vector4, Vector3, Vector2 } from "./core/math/Vector";
export { Matrix4 } from "./core/math/Matrix";
export { Transform } from "./core/Transform";

export { GLContext } from "./core/GLContext";
export type { GLContextOptions } from "./core/GLContext";
export { Program } from "./core/Program";
export { Camera } from "./renderer/Camera";
export { GLBuffer } from "./buffer/GLBuffer";
export { Scene } from "./scene/Scene";
export { Shape } from "./shapes/Shape";
export type { ShapeOptions } from "./shapes/Shape";
export { Rect } from "./shapes/Rect";
export type { RectOptions } from "./shapes/Rect";
export { Renderer } from "./renderer/Renderer";
export { Animation } from "./animation/Animation";
export type {
  AnimationOptions,
  DelayHandle,
  TweenHandle,
  TweenOptions,
  UpdateCallback,
} from "./animation/Animation";
export {
  Easing,
  EasingDerivative,
  clamp01,
  cubicBezier,
  getEasingDerivative,
  integrateEasingDerivative,
  lerp,
  registerEasingDerivative,
  spring,
} from "./animation/easing";
export type { EasingFn, SpringEasing, SpringOptions } from "./animation/easing";
export { parseColor } from "./utils";
export type { BufferTarget, BufferUsage, Color, ProjectionMode, RGBA, UniformValue } from "./types";
