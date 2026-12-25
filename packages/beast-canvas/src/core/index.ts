export { Vector4, Vector3, Vector2 } from "./math/Vector";
export { Matrix4 } from "./math/Matrix";
export { Transform } from "./Transform";
export { BBox, BoundingBox, getShapeWorldMatrix } from "./BBox";
export type { BBoxPoint } from "./BBox";

export { Color, Gradient, LinearGradient, MAX_GRADIENT_STOPS, RadialGradient } from "./Color";
export type {
  FillInput,
  GradientStop,
  LinearGradientOptions,
  RadialGradientOptions,
  ResolvedGradientStop,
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
