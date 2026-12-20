import { GLContext } from "../core/GLContext";
import { UniformValue } from "../types";

/** Maximum number of simultaneous scene `Light` nodes uploaded to 3D shaders. */
export const MAX_SCENE_LIGHTS = 8;

/** 3D visualization mode applied by `Renderer` to all 3D primitives. */
export type ViewMode = "solid" | "wireframe" | "vertex" | "normals";

export function viewModeToInt(mode: ViewMode): number {
  switch (mode) {
    case "wireframe":
      return 1;
    case "vertex":
      return 2;
    case "normals":
      return 3;
    default:
      return 0;
  }
}

export interface SceneLightData {
  count: number;
  positions: Float32Array;
  colors: Float32Array;
  intensities: Float32Array;
  radii: Float32Array;
  cameraPos: [number, number, number];
  ambientColor: [number, number, number];
  viewMode: ViewMode;
}

const activeLights = new WeakMap<GLContext, SceneLightData>();

const DEFAULT_LIGHT_DATA: SceneLightData = {
  count: 0,
  positions: new Float32Array(MAX_SCENE_LIGHTS * 3),
  colors: new Float32Array(MAX_SCENE_LIGHTS * 3),
  intensities: new Float32Array(MAX_SCENE_LIGHTS),
  radii: new Float32Array(MAX_SCENE_LIGHTS),
  cameraPos: [0, 0, 900],
  ambientColor: [0.22, 0.24, 0.3],
  viewMode: "solid",
};

/** Stores the current frame's collected scene lights for 3D shape shaders. */
export function setActiveSceneLights(ctx: GLContext, data: SceneLightData): void {
  activeLights.set(ctx, data);
}

/** Reads the current frame's view mode for a given `GLContext`. */
export function getActiveViewMode(ctx: GLContext): ViewMode {
  return activeLights.get(ctx)?.viewMode ?? "solid";
}

/** Resolves an object's effective `ViewMode` (per-shape override takes priority over global `Renderer.viewMode`). */
export function resolveViewMode(ctx: GLContext, override?: ViewMode | null): ViewMode {
  return override ?? getActiveViewMode(ctx);
}

/** Returns WebGL2 uniform dictionary for Blinn-Phong 3D lighting + view mode. */
export function getLightUniforms(
  ctx: GLContext,
  viewModeOverride?: ViewMode | null,
): Record<string, UniformValue> {
  const data = activeLights.get(ctx) ?? DEFAULT_LIGHT_DATA;
  return {
    uLightCount: data.count,
    uLightPos: data.positions,
    uLightColor: data.colors,
    uLightIntensity: data.intensities,
    uLightRadius: data.radii,
    uCameraPos: data.cameraPos,
    uAmbientColor: data.ambientColor,
    uViewMode: viewModeToInt(viewModeOverride ?? data.viewMode),
  };
}

/**
 * Shared GLSL snippet providing real multi-light Blinn-Phong shading + view modes
 * (`0 = solid`, `1 = wireframe`, `2 = vertex`, `3 = normals`).
 */
export const LIGHTING_GLSL = /* glsl */ `
uniform int uLightCount;
uniform vec3 uLightPos[${MAX_SCENE_LIGHTS}];
uniform vec3 uLightColor[${MAX_SCENE_LIGHTS}];
uniform float uLightIntensity[${MAX_SCENE_LIGHTS}];
uniform float uLightRadius[${MAX_SCENE_LIGHTS}];
uniform vec3 uCameraPos;
uniform vec3 uAmbientColor;
uniform int uViewMode;

vec3 computeLitColor(vec3 baseColor, vec3 worldPos, vec3 normal, float shininess) {
  vec3 N = normalize(normal);
  if (uViewMode == 3) {
    return N * 0.5 + 0.5;
  }

  vec3 V = normalize(uCameraPos - worldPos);
  vec3 lit = baseColor * uAmbientColor;

  if (uLightCount <= 0) {
    // Balanced default studio key + cool rim light when no Light nodes are in the scene
    vec3 L1 = normalize(vec3(0.48, 0.72, 0.92));
    float d1 = max(dot(N, L1), 0.0);
    vec3 H1 = normalize(L1 + V);
    float s1 = pow(max(dot(N, H1), 0.0), shininess) * 0.35;
    vec3 L2 = normalize(vec3(-0.6, -0.25, -0.5));
    float d2 = max(dot(N, L2), 0.0) * 0.25;
    return baseColor * (0.28 + 0.68 * d1 + d2) + vec3(s1);
  }

  for (int i = 0; i < ${MAX_SCENE_LIGHTS}; i++) {
    if (i >= uLightCount) break;
    vec3 toLight = uLightPos[i] - worldPos;
    float dist = length(toLight);
    float rad = max(uLightRadius[i], 1.0);
    float att = clamp(1.0 - dist / rad, 0.0, 1.0);
    att = att * att * uLightIntensity[i];
    if (att <= 0.0001) continue;

    vec3 L = toLight / max(dist, 0.0001);
    float diff = max(dot(N, L), 0.0);
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), shininess) * 0.55;

    lit += (baseColor * diff + vec3(spec)) * uLightColor[i] * att;
  }
  return lit;
}
`;

/** Converts a triangle index buffer into a deduplicated `gl.LINES` wireframe index buffer. */
export function buildWireframeIndices(triIndices: Uint16Array): Uint16Array<ArrayBuffer> {
  const seen = new Set<string>();
  const out: number[] = [];
  const pushEdge = (a: number, b: number) => {
    const k = a < b ? `${a}_${b}` : `${b}_${a}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push(a, b);
  };
  for (let i = 0; i + 2 < triIndices.length; i += 3) {
    const a = triIndices[i];
    const b = triIndices[i + 1];
    const c = triIndices[i + 2];
    pushEdge(a, b);
    pushEdge(b, c);
    pushEdge(c, a);
  }
  return new Uint16Array(out);
}
