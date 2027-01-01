export { Vector4, Vector3, Vector2 } from "./math/Vector";
export { Matrix4 } from "./math/Matrix";
export { cartesianToPolar, polarToCartesian, Transform } from "./Transform";
export type { PolarAccessor, PolarCoords, PolarOptions } from "./Transform";
export {
  isVec2Like,
  isVec3Like,
  isVec4Like,
  toVec2,
  toVec3,
  toVec4,
  vec2Like,
  vec3Like,
  vec4Like,
} from "./vecLike";
export type {
  ColorLike,
  Vec2Like,
  Vec3Like,
  Vec4Like,
  Vector2Like,
  Vector3Like,
  Vector4Like,
} from "./vecLike";
export { BBox, BoundingBox, getShapeWorldMatrix } from "./BBox";
export type { BBoxPoint } from "./BBox";

export {
  attachColorTweenMethods,
  Color,
  createColorSignal,
  Gradient,
  LinearGradient,
  MAX_GRADIENT_STOPS,
  NAMED_COLORS,
  RadialGradient,
} from "./Color";
export type {
  ColorSignal,
  ColorSpace,
  ColorTweenMethods,
  FillInput,
  GradientStop,
  LinearGradientOptions,
  RadialGradientOptions,
  ResolvedGradientStop,
  RGBA,
  SolidColorInput,
  SuggestedColor,
  Vec2,
} from "./Color";

export { GLContext } from "./GLContext";
export type { GLContextOptions } from "./GLContext";
export {
  isWebGPUSupported,
  WebGPUBufferUsage,
  WebGPUContext,
  WebGPUShaderStage,
  WebGPUTextureUsage,
} from "./WebGPUContext";
export type { WebGPUContextOptions } from "./WebGPUContext";
export { DualBackendCompositor } from "./DualBackendCompositor";
export type { DualBackendCompositorOptions } from "./DualBackendCompositor";
export { createBackend, createEngine, resolveBackend } from "./engine";
export type {
  BackendInstance,
  BackendOptions,
  CreateEngineOptions,
  EngineStats,
  RenderBackendContext,
  RenderEngine,
} from "./engine";
export { Program } from "./Program";
export { VertexArray } from "./VertexArray";
export type { AttributeLayout } from "./VertexArray";
export { Texture2D } from "./Texture2D";
export type { Texture2DOptions, TextureFilter, TextureSource, TextureWrap } from "./Texture2D";
export { Material, MATERIAL_GLSL } from "./Material";
export type { MaterialMapSlot, MaterialOptions, TextureMapInput } from "./Material";
export { GLASS_FRAGMENT_SHADER, GlassMaterial } from "./GlassMaterial";
export type { GlassMaterialOptions } from "./GlassMaterial";
export { Textures } from "./Textures";
export type { ProceduralTextureOptions, TextureMapsBundle } from "./Textures";
export {
  generateContourMap,
  generateCracksMap,
  generateErosionMap,
  generateFlowMap,
  generateTopographicMap,
  generateWeatheringMap,
  heightToNormalMap,
} from "./surfaceMaps";
export type { SurfaceHeightMap, SurfaceMapOptions } from "./surfaceMaps";
export { Framebuffer } from "./Framebuffer";
export type { FramebufferOptions } from "./Framebuffer";
export { RenderObject } from "./RenderObject";
export type { DrawMode, RenderObjectOptions } from "./RenderObject";
export { Debug } from "./Debug";
export type { DebugOptions, FrameStats } from "./Debug";

export { createCanvas } from "./createCanvas";
export type { CanvasApp, CreateCanvasOptions } from "./createCanvas";
