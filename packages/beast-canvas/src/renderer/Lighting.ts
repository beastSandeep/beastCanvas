import { GLContext } from "../core/GLContext";
import { Matrix4 } from "../core/math/Matrix";
import { UniformValue } from "../types";
import { getEnvironmentUniforms } from "./Environment";

/** Maximum number of simultaneous scene `Light` nodes uploaded to 3D shaders. */
export const MAX_SCENE_LIGHTS = 8;

/** 3D visualization mode applied globally or per object (`shape.viewMode`). */
export type ViewMode = "solid" | "solid-wire" | "wireframe" | "vertex" | "normals";

export function viewModeToInt(mode: ViewMode): number {
  switch (mode) {
    case "wireframe":
      return 1;
    case "vertex":
      return 2;
    case "normals":
      return 3;
    case "solid-wire":
      return 4;
    default:
      return 0;
  }
}

export interface SceneLightData {
  count: number;
  kinds: Float32Array;
  positions: Float32Array;
  directions: Float32Array;
  colors: Float32Array;
  intensities: Float32Array;
  radii: Float32Array;
  coneCos: Float32Array;
  coneSoft: Float32Array;
  cameraPos: [number, number, number];
  ambientColor: [number, number, number];
  viewMode: ViewMode;
  shadowUniforms?: Record<string, UniformValue>;
}

const activeLights = new WeakMap<GLContext, SceneLightData>();

const DEFAULT_LIGHT_DATA: SceneLightData = {
  count: 0,
  kinds: new Float32Array(MAX_SCENE_LIGHTS),
  positions: new Float32Array(MAX_SCENE_LIGHTS * 3),
  directions: new Float32Array(MAX_SCENE_LIGHTS * 3),
  colors: new Float32Array(MAX_SCENE_LIGHTS * 3),
  intensities: new Float32Array(MAX_SCENE_LIGHTS),
  radii: new Float32Array(MAX_SCENE_LIGHTS),
  coneCos: new Float32Array(MAX_SCENE_LIGHTS),
  coneSoft: new Float32Array(MAX_SCENE_LIGHTS),
  cameraPos: [0, 0, 900],
  ambientColor: [0.22, 0.24, 0.3],
  viewMode: "solid",
  shadowUniforms: { uHasShadow: 0 },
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

/** Returns WebGL2 uniform dictionary for Blinn-Phong 3D lighting + shadows + IBL + view mode. */
export function getLightUniforms(
  ctx: GLContext,
  viewModeOverride?: ViewMode | null,
): Record<string, UniformValue> {
  const data = activeLights.get(ctx) ?? DEFAULT_LIGHT_DATA;
  return {
    uLightCount: data.count,
    uLightKind: data.kinds,
    uLightPos: data.positions,
    uLightDir: data.directions,
    uLightColor: data.colors,
    uLightIntensity: data.intensities,
    uLightRadius: data.radii,
    uLightConeCos: data.coneCos,
    uLightConeSoft: data.coneSoft,
    uCameraPos: data.cameraPos,
    uAmbientColor: data.ambientColor,
    uViewMode: viewModeToInt(viewModeOverride ?? data.viewMode),
    ...(data.shadowUniforms ?? { uHasShadow: 0, uLightSpaceMatrix: new Matrix4() }),
    ...getEnvironmentUniforms(ctx),
  };
}

/**
 * Shared GLSL snippet providing:
 * - Multi-light Blinn-Phong shading (`point`, `spot` w/ soft penumbra, `directional`)
 * - 3×3 PCF soft shadow sampling (`uShadowMap`)
 * - Equirectangular IBL environment reflection (`uEnvMap`)
 * - All 5 `ViewMode`s (`0=solid`, `1=wireframe`, `2=vertex`, `3=normals`, `4=solid-wire`)
 */
export const LIGHTING_GLSL = /* glsl */ `
uniform int uLightCount;
uniform float uLightKind[${MAX_SCENE_LIGHTS}];
uniform vec3 uLightPos[${MAX_SCENE_LIGHTS}];
uniform vec3 uLightDir[${MAX_SCENE_LIGHTS}];
uniform vec3 uLightColor[${MAX_SCENE_LIGHTS}];
uniform float uLightIntensity[${MAX_SCENE_LIGHTS}];
uniform float uLightRadius[${MAX_SCENE_LIGHTS}];
uniform float uLightConeCos[${MAX_SCENE_LIGHTS}];
uniform float uLightConeSoft[${MAX_SCENE_LIGHTS}];
uniform vec3 uCameraPos;
uniform vec3 uAmbientColor;
uniform int uViewMode;

uniform int uHasShadow;
uniform sampler2D uShadowMap;
uniform mat4 uLightSpaceMatrix;
uniform float uShadowBias;

uniform int uHasEnvMap;
uniform sampler2D uEnvMap;
uniform float uEnvIntensity;

float sampleShadowPCF(vec3 worldPos, vec3 N, vec3 L) {
  if (uHasShadow == 0) return 1.0;
  vec4 lsPos = uLightSpaceMatrix * vec4(worldPos, 1.0);
  vec3 proj = lsPos.xyz / max(lsPos.w, 1e-6);
  proj = proj * 0.5 + 0.5;
  if (proj.z > 1.0 || proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0) return 1.0;

  float bias = max(uShadowBias * (1.0 - max(dot(N, L), 0.0)), uShadowBias * 0.35);
  vec2 texel = 1.0 / vec2(textureSize(uShadowMap, 0));
  float shadow = 0.0;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      float pcfDepth = texture(uShadowMap, proj.xy + vec2(float(x), float(y)) * texel).r;
      shadow += (proj.z - bias > pcfDepth) ? 0.25 : 1.0;
    }
  }
  return shadow / 9.0;
}

vec3 sampleEnvReflection(vec3 R, float roughness) {
  if (uHasEnvMap == 0 || uEnvIntensity <= 0.001) return vec3(0.0);
  vec3 d = normalize(R);
  float u = atan(d.z, d.x) / (2.0 * 3.14159265) + 0.5;
  float v = asin(clamp(d.y, -1.0, 1.0)) / 3.14159265 + 0.5;
  return texture(uEnvMap, vec2(u, v), roughness * 5.0).rgb * uEnvIntensity;
}

vec3 computeLitColor(vec3 baseColor, vec3 worldPos, vec3 normal, float shininess) {
  vec3 N = normalize(normal);
  if (uViewMode == 3) {
    return N * 0.5 + 0.5;
  }

  vec3 V = normalize(uCameraPos - worldPos);
  vec3 lit = baseColor * uAmbientColor;

  if (uLightCount <= 0) {
    vec3 L1 = normalize(vec3(0.48, 0.72, 0.92));
    float d1 = max(dot(N, L1), 0.0);
    vec3 H1 = normalize(L1 + V);
    float s1 = pow(max(dot(N, H1), 0.0), shininess) * 0.35;
    vec3 L2 = normalize(vec3(-0.6, -0.25, -0.5));
    float d2 = max(dot(N, L2), 0.0) * 0.25;
    vec3 col = baseColor * (0.28 + 0.68 * d1 + d2) + vec3(s1);
    float rough = clamp(1.0 - sqrt(clamp((shininess - 4.0) / 160.0, 0.0, 1.0)), 0.05, 1.0);
    col += sampleEnvReflection(reflect(-V, N), rough) * mix(0.25, 0.03, rough);
    return col;
  }

  for (int i = 0; i < ${MAX_SCENE_LIGHTS}; i++) {
    if (i >= uLightCount) break;
    float kind = uLightKind[i];
    vec3 L;
    float att = uLightIntensity[i];

    if (kind > 1.5) {
      // Directional light
      L = normalize(-uLightDir[i]);
    } else {
      vec3 toLight = uLightPos[i] - worldPos;
      float dist = length(toLight);
      float rad = max(uLightRadius[i], 1.0);
      float dAtt = clamp(1.0 - dist / rad, 0.0, 1.0);
      att *= dAtt * dAtt;
      L = toLight / max(dist, 0.0001);
      if (kind > 0.5) {
        // Spot light cone attenuation with smooth penumbra
        vec3 sDir = normalize(uLightDir[i]);
        float theta = dot(-L, sDir);
        float outerCos = uLightConeCos[i];
        float innerCos = mix(outerCos, 1.0, clamp(uLightConeSoft[i], 0.01, 0.9));
        att *= smoothstep(outerCos, innerCos, theta);
      }
    }

    if (att <= 0.0001) continue;
    float shadow = (i == 0 || kind > 0.5) ? sampleShadowPCF(worldPos, N, L) : 1.0;
    float diff = max(dot(N, L), 0.0);
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), shininess) * 0.55;

    lit += (baseColor * diff + vec3(spec)) * uLightColor[i] * att * shadow;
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
