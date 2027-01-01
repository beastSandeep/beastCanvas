import { Color, SolidColorInput } from "./Color";
import { Material, MaterialOptions } from "./Material";
import { ShaderConfig } from "../renderer/CustomShader";

export interface GlassMaterialOptions extends MaterialOptions {
  /** Index of refraction (`1.0` = air, `1.33` = water, `1.5` = glass, `2.42` = diamond). @default 1.5 */
  ior?: number;
  /** Light transmission factor (`0..1`). @default 0.92 */
  transmission?: number;
  /** Virtual glass thickness driving refraction offset & absorption (`0..4`). @default 1.2 */
  thickness?: number;
  /** Frosted glass blur radius (`0..1`). @default 0.18 */
  blur?: number;
  /** Spectral dispersion / RGB split strength (`0..1`). @default 0.12 */
  chromaticAberration?: number;
  /** Fresnel edge falloff exponent (`0.5..8`). @default 3.0 */
  fresnelPower?: number;
  /** Rim Fresnel glow color. @default "#e0f2fe" */
  fresnelColor?: SolidColorInput;
  /** Interior glass tint color (absorption tint). @default "#bae6fd" */
  tintColor?: SolidColorInput;
  /** Specular highlight intensity (`0..3`). @default 1.35 */
  specularIntensity?: number;
  /** Environment reflection strength (`0..1`). @default 0.45 */
  reflectionStrength?: number;
  /** Crisp inner bezel / edge highlight (`0..1`). @default 0.6 */
  edgeHighlight?: number;
}

/**
 * Ready-to-use WebGL2 GLSL ES 3.00 fragment shader for physical **glass / frosted glass / crystal**
 * with Fresnel rim glow, refraction offset, RGB chromatic dispersion, frost blur, and specular sheen.
 */
export const GLASS_FRAGMENT_SHADER = /* glsl */ `#version 300 es
precision highp float;

uniform float uIor;
uniform float uTransmission;
uniform float uThickness;
uniform float uBlur;
uniform float uChromatic;
uniform float uFresnelPower;
uniform vec4 uFresnelColor;
uniform vec4 uTintColor;
uniform float uSpecular;
uniform float uReflection;
uniform float uEdgeHighlight;
uniform float uGlassOpacity;

// Measures how close this pixel is to the shape's outer silhouette edge (0 = inside, 1 = edge)
float edgeProximity(vec2 uv, float stepPx) {
  vec2 px = vec2(stepPx) / max(resolution, vec2(1.0));
  float aMin = 1.0;
  aMin = min(aMin, texture(sourceTexture, clamp(uv + vec2(px.x, 0.0), 0.0, 1.0)).a);
  aMin = min(aMin, texture(sourceTexture, clamp(uv - vec2(px.x, 0.0), 0.0, 1.0)).a);
  aMin = min(aMin, texture(sourceTexture, clamp(uv + vec2(0.0, px.y), 0.0, 1.0)).a);
  aMin = min(aMin, texture(sourceTexture, clamp(uv - vec2(0.0, px.y), 0.0, 1.0)).a);
  aMin = min(aMin, texture(sourceTexture, clamp(uv + px * 0.707, 0.0, 1.0)).a);
  aMin = min(aMin, texture(sourceTexture, clamp(uv - px * 0.707, 0.0, 1.0)).a);
  aMin = min(aMin, texture(sourceTexture, clamp(uv + vec2(px.x, -px.y) * 0.707, 0.0, 1.0)).a);
  aMin = min(aMin, texture(sourceTexture, clamp(uv + vec2(-px.x, px.y) * 0.707, 0.0, 1.0)).a);
  return 1.0 - aMin;
}

// Estimates outward 2D edge normal from the shape silhouette alpha
vec2 silhouetteNormal(vec2 uv, float stepPx) {
  vec2 px = vec2(stepPx) / max(resolution, vec2(1.0));
  float axR = texture(sourceTexture, clamp(uv + vec2(px.x, 0.0), 0.0, 1.0)).a;
  float axL = texture(sourceTexture, clamp(uv - vec2(px.x, 0.0), 0.0, 1.0)).a;
  float ayU = texture(sourceTexture, clamp(uv + vec2(0.0, px.y), 0.0, 1.0)).a;
  float ayD = texture(sourceTexture, clamp(uv - vec2(0.0, px.y), 0.0, 1.0)).a;
  vec2 grad = vec2(axL - axR, ayD - ayU);
  float len = length(grad);
  return len > 0.001 ? grad / len : vec2(0.0, 1.0);
}

void main() {
  vec4 src = texture(sourceTexture, screenUV);
  if (src.a <= 0.001) {
    outColor = vec4(0.0);
    return;
  }

  float thick = max(0.35, uThickness);
  float rbEdge  = edgeProximity(screenUV, 2.2 * thick);   // rb2: sharp outer glass border
  float rbBevel = edgeProximity(screenUV, 11.0 * thick);  // rb3: curved refraction bevel
  float rbDeep  = edgeProximity(screenUV, 24.0 * thick);
  vec2 n2d = silhouetteNormal(screenUV, 12.0 * thick);

  // Real Apple Liquid Glass lens warp sampling the LIVE scene behind the shape (destinationTexture)
  float refractPower = (max(1.0, uIor) - 1.0) * 0.055 * thick * (rbBevel * 0.8 + rbDeep * 0.35);
  vec2 lensUV = clamp(screenUV - n2d * refractPower, 0.0, 1.0);
  vec2 chromaOffset = n2d * uChromatic * 0.008 * rbBevel * thick;

  // Multi-tap Gaussian-ish blur of the REAL background behind the glass
  vec3 bgBlur = vec3(0.0);
  float total = 0.0;
  float blurStep = mix(0.25, 2.2, clamp(uBlur, 0.0, 1.0));
  vec2 px = vec2(blurStep) / max(resolution, vec2(1.0));
  for (float x = -3.0; x <= 3.0; x += 1.0) {
    for (float y = -3.0; y <= 3.0; y += 1.0) {
      vec2 sampleUv = clamp(lensUV + vec2(x, y) * px, 0.0, 1.0);
      float r = texture(destinationTexture, clamp(sampleUv + chromaOffset, 0.0, 1.0)).r;
      float g = texture(destinationTexture, sampleUv).g;
      float b = texture(destinationTexture, clamp(sampleUv - chromaOffset, 0.0, 1.0)).b;
      bgBlur += vec3(r, g, b);
      total += 1.0;
    }
  }
  bgBlur /= max(total, 1.0);

  // Subtle absorption tint while preserving true background refraction
  vec3 glassCol = mix(bgBlur, bgBlur * uTintColor.rgb + uTintColor.rgb * 0.14, 0.25 * (1.0 - uTransmission * 0.55));

  // Signature Shadertoy Liquid Glass vertical lighting gradient + crisp border rim
  float topGrad = clamp(n2d.y * 0.5 + 0.5, 0.0, 1.0);
  float gradient = clamp((clamp(topGrad - 0.5, 0.0, 0.5) + 0.08) * 0.35, 0.0, 1.0)
                 + clamp((clamp(0.5 - topGrad, 0.0, 0.5) * rbBevel + 0.05) * 0.25, 0.0, 1.0);

  float fresnel = pow(clamp(rbBevel, 0.0, 1.0), max(0.6, uFresnelPower * 0.65));
  vec3 borderLight = uFresnelColor.rgb * (rbEdge * 0.42 * uEdgeHighlight + fresnel * 0.28 * uReflection);
  vec3 specArch = vec3(pow(topGrad, 6.0) * rbBevel * 0.38 * uSpecular);

  vec3 lighting = clamp(glassCol + uFresnelColor.rgb * gradient + borderLight + specArch, 0.0, 1.0);
  outColor = vec4(lighting, src.a * clamp(uGlassOpacity, 0.0, 1.0));
}
`;

/**
 * Physical **GlassMaterial** extending `Material` with customizable refraction (`ior`),
 * `transmission`, `thickness`, frosted `blur`, `chromaticAberration`, Fresnel rim,
 * tint absorption, reflection strength, and edge highlights.
 *
 * Works seamlessly on 3D meshes (`material: glass`) AND on any 2D/3D shape via
 * `shaders: glass.toShaderConfig()`.
 */
export class GlassMaterial extends Material {
  /** Index of refraction (`1.0` = air, `1.33` = water, `1.5` = glass, `2.42` = diamond). */
  ior: number;
  /** Light transmission factor (`0..1`). */
  transmission: number;
  /** Virtual glass thickness driving refraction offset & absorption. */
  thickness: number;
  /** Frosted glass blur radius (`0..1`). */
  blur: number;
  /** Spectral dispersion / RGB split strength (`0..1`). */
  chromaticAberration: number;
  /** Fresnel edge falloff exponent. */
  fresnelPower: number;
  /** Rim Fresnel glow color. */
  fresnelColor: SolidColorInput;
  /** Interior glass tint color. */
  tintColor: SolidColorInput;
  /** Specular highlight intensity. */
  specularIntensity: number;
  /** Environment reflection strength (`0..1`). */
  reflectionStrength: number;
  /** Crisp inner bezel / edge highlight (`0..1`). */
  edgeHighlight: number;

  /**
   * Creates a new `GlassMaterial`.
   *
   * **Options**
   * - `ior?`: Index of refraction (`1.0` = air, `1.33` = water, `1.5` = glass, `2.42` = diamond). Default: `1.5`
   * - `transmission?`: Light transmission factor (`0..1`). Default: `0.92`
   * - `thickness?`: Virtual glass thickness driving refraction offset & absorption (`0..4`). Default: `1.2`
   * - `blur?`: Frosted glass blur radius (`0..1`). Default: `0.18`
   * - `chromaticAberration?`: Spectral dispersion / RGB split strength (`0..1`). Default: `0.12`
   * - `fresnelPower?`: Fresnel edge falloff exponent (`0.5..8`). Default: `3.0`
   * - `fresnelColor?`: Rim Fresnel glow color. Default: `"#e0f2fe"`
   * - `tintColor?`: Interior glass tint color (absorption tint). Default: `"#bae6fd"`
   * - `specularIntensity?`: Specular highlight intensity (`0..3`). Default: `1.35`
   * - `reflectionStrength?`: Environment reflection strength (`0..1`). Default: `0.45`
   * - `edgeHighlight?`: Crisp inner bezel / edge highlight (`0..1`). Default: `0.6`
   *
   * **Inherited from `Material`**
   * - `name?`: Human-readable material label.
   * - `color?`: Base tint color multiplied with `albedoMap` (defaults to `"#ffffff"`).
   * - `metalness?`: Metallic factor (`0` = dielectric, `1` = metal). Defaults to `0`.
   * - `roughness?`: Surface roughness (`0` = mirror smooth, `1` = matte). Defaults to `0.45`.
   * - `shininess?`: Explicit Blinn-Phong shininess override (auto-derived from `roughness` if omitted).
   * - `emissive?`: Self-illumination emissive tint (defaults to `"#000000"`).
   * - `emissiveIntensity?`: Multiplier for `emissive` / `emissiveMap` (defaults to `1.0`).
   * - `normalScale?`: Normal map perturbation strength (defaults to `1.0`).
   * - `aoIntensity?`: Ambient occlusion map strength (`0..1`, defaults to `1.0`).
   * - `opacity?`: Alpha/opacity multiplier (`0..1`, defaults to `1.0`).
   * - `displacementScale?`: Height/displacement scale metadata (defaults to `0.05`).
   * - `uvScale?`: UV tiling scale `[scaleX, scaleY]` (defaults to `[1, 1]`).
   * - `uvOffset?`: UV offset `[offsetX, offsetY]` (defaults to `[0, 0]`).
   * - `repeat?`: Wrap texture coordinates by repeating (defaults to `true`).
   * - `albedoMap?`: Albedo / base color / diffuse map (alias: `map`, `diffuseMap`).
   * - `map?`: Alias for `albedoMap`.
   * - `diffuseMap?`: Alias for `albedoMap`.
   * - `normalMap?`: Tangent-space RGB normal map.
   * - `roughnessMap?`: Grayscale roughness map (`0` = glossy, `1` = rough).
   * - `metalnessMap?`: Grayscale metalness map (`0` = non-metal, `1` = metal).
   * - `aoMap?`: Ambient occlusion grayscale map.
   * - `emissiveMap?`: Emissive self-illumination RGB map.
   * - `specularMap?`: Specular intensity/mask grayscale map.
   * - `alphaMap?`: Alpha transparency grayscale map.
   * - `displacementMap?`: Height / displacement map.
   */
  constructor(options: GlassMaterialOptions = {}) {
    super({
      name: options.name ?? "GlassMaterial",
      color: options.tintColor ?? options.color ?? "#e0f2fe",
      metalness: options.metalness ?? 0.05,
      roughness: options.roughness ?? Math.max(0.02, options.blur ?? 0.18),
      opacity: options.opacity ?? 0.82,
      ...options,
    });
    this.ior = options.ior ?? 1.5;
    this.transmission = options.transmission ?? 0.92;
    this.thickness = options.thickness ?? 1.2;
    this.blur = options.blur ?? 0.18;
    this.chromaticAberration = options.chromaticAberration ?? 0.12;
    this.fresnelPower = options.fresnelPower ?? 3.0;
    this.fresnelColor = options.fresnelColor ?? "#e0f2fe";
    this.tintColor = options.tintColor ?? "#bae6fd";
    this.specularIntensity = options.specularIntensity ?? 1.35;
    this.reflectionStrength = options.reflectionStrength ?? 0.45;
    this.edgeHighlight = options.edgeHighlight ?? 0.6;
  }

  /** Static reference to the GLSL ES 3.00 glass fragment shader source. */
  static readonly shader = GLASS_FRAGMENT_SHADER;

  /** Returns a `ShaderConfig` (`{ fragment, uniforms }`) ready for `shape.shaders`. */
  toShaderConfig(): ShaderConfig {
    return {
      fragment: GLASS_FRAGMENT_SHADER,
      uniforms: {
        uIor: this.ior,
        uTransmission: this.transmission,
        uThickness: this.thickness,
        uBlur: this.blur,
        uChromatic: this.chromaticAberration,
        uFresnelPower: this.fresnelPower,
        uFresnelColor: Color.toRGBA(this.fresnelColor),
        uTintColor: Color.toRGBA(this.tintColor),
        uSpecular: this.specularIntensity,
        uReflection: this.reflectionStrength,
        uEdgeHighlight: this.edgeHighlight,
        uGlassOpacity: this.opacity,
      },
    };
  }

  /** Crystal-clear optical glass preset. */
  static clear(overrides: GlassMaterialOptions = {}): GlassMaterial {
    return new GlassMaterial({
      name: "ClearGlass",
      ior: 1.5,
      transmission: 0.96,
      thickness: 1.1,
      blur: 0.04,
      chromaticAberration: 0.08,
      fresnelPower: 3.4,
      tintColor: "#e0f2fe",
      fresnelColor: "#ffffff",
      opacity: 0.72,
      ...overrides,
    });
  }

  /** Soft frosted UI glassmorphism preset. */
  static frosted(overrides: GlassMaterialOptions = {}): GlassMaterial {
    return new GlassMaterial({
      name: "FrostedGlass",
      ior: 1.45,
      transmission: 0.85,
      thickness: 1.4,
      blur: 0.58,
      chromaticAberration: 0.14,
      fresnelPower: 2.6,
      tintColor: "#cbd5e1",
      fresnelColor: "#f8fafc",
      specularIntensity: 0.9,
      reflectionStrength: 0.35,
      edgeHighlight: 0.7,
      opacity: 0.88,
      ...overrides,
    });
  }

  /** High-dispersion diamond / prism crystal preset. */
  static crystal(overrides: GlassMaterialOptions = {}): GlassMaterial {
    return new GlassMaterial({
      name: "CrystalGlass",
      ior: 2.42,
      transmission: 0.94,
      thickness: 1.9,
      blur: 0.02,
      chromaticAberration: 0.65,
      fresnelPower: 2.4,
      tintColor: "#c4b5fd",
      fresnelColor: "#f5d0fe",
      specularIntensity: 2.1,
      reflectionStrength: 0.75,
      edgeHighlight: 0.85,
      opacity: 0.84,
      ...overrides,
    });
  }

  /** Apple-style **Liquid Glass** preset with crisp studio window reflections, meniscus rim & rainbow dispersion. */
  static liquid(overrides: GlassMaterialOptions = {}): GlassMaterial {
    return new GlassMaterial({
      name: "LiquidGlass",
      ior: 1.56,
      transmission: 0.95,
      thickness: 1.45,
      blur: 0.14,
      chromaticAberration: 0.55,
      fresnelPower: 2.1,
      tintColor: "#e0f2fe",
      fresnelColor: "#ffffff",
      specularIntensity: 1.85,
      reflectionStrength: 0.92,
      edgeHighlight: 1.0,
      opacity: 0.92,
      ...overrides,
    });
  }

  /** Smoked dark obsidian glass preset. */
  static obsidian(overrides: GlassMaterialOptions = {}): GlassMaterial {
    return new GlassMaterial({
      name: "ObsidianGlass",
      ior: 1.62,
      transmission: 0.62,
      thickness: 1.8,
      blur: 0.28,
      chromaticAberration: 0.18,
      fresnelPower: 3.8,
      tintColor: "#1e293b",
      fresnelColor: "#38bdf8",
      specularIntensity: 1.7,
      reflectionStrength: 0.68,
      edgeHighlight: 0.75,
      opacity: 0.92,
      ...overrides,
    });
  }
}
