import { Color, SolidColorInput } from "./Color";
import { GLContext } from "./GLContext";
import { Program } from "./Program";
import { Texture2D, TextureSource } from "./Texture2D";
import { UniformValue } from "../types";

/** Accepted input for any 3D texture map slot (URL string, `Texture2D`, or DOM image/canvas). */
export type TextureMapInput = Texture2D | TextureSource | string | null;

export interface MaterialOptions {
  /** Human-readable material label. */
  name?: string;
  /** Base tint color multiplied with `albedoMap` (defaults to `"#ffffff"`). */
  color?: SolidColorInput;
  /** Metallic factor (`0` = dielectric, `1` = metal). Defaults to `0`. */
  metalness?: number;
  /** Surface roughness (`0` = mirror smooth, `1` = matte). Defaults to `0.45`. */
  roughness?: number;
  /** Explicit Blinn-Phong shininess override (auto-derived from `roughness` if omitted). */
  shininess?: number;
  /** Self-illumination emissive tint (defaults to `"#000000"`). */
  emissive?: SolidColorInput;
  /** Multiplier for `emissive` / `emissiveMap` (defaults to `1.0`). */
  emissiveIntensity?: number;
  /** Normal map perturbation strength (defaults to `1.0`). */
  normalScale?: number;
  /** Ambient occlusion map strength (`0..1`, defaults to `1.0`). */
  aoIntensity?: number;
  /** Alpha/opacity multiplier (`0..1`, defaults to `1.0`). */
  opacity?: number;
  /** Height/displacement scale metadata (defaults to `0.05`). */
  displacementScale?: number;
  /** UV tiling scale `[scaleX, scaleY]` (defaults to `[1, 1]`). */
  uvScale?: [number, number];
  /** UV offset `[offsetX, offsetY]` (defaults to `[0, 0]`). */
  uvOffset?: [number, number];
  /** Wrap texture coordinates by repeating (defaults to `true`). */
  repeat?: boolean;

  // --- Standard 3D PBR / Phong Texture Maps ---
  /** Albedo / base color / diffuse map (alias: `map`, `diffuseMap`). */
  albedoMap?: TextureMapInput;
  /** Alias for `albedoMap`. */
  map?: TextureMapInput;
  /** Alias for `albedoMap`. */
  diffuseMap?: TextureMapInput;
  /** Tangent-space RGB normal map. */
  normalMap?: TextureMapInput;
  /** Grayscale roughness map (`0` = glossy, `1` = rough). */
  roughnessMap?: TextureMapInput;
  /** Grayscale metalness map (`0` = non-metal, `1` = metal). */
  metalnessMap?: TextureMapInput;
  /** Ambient occlusion grayscale map. */
  aoMap?: TextureMapInput;
  /** Emissive self-illumination RGB map. */
  emissiveMap?: TextureMapInput;
  /** Specular intensity/mask grayscale map. */
  specularMap?: TextureMapInput;
  /** Alpha transparency grayscale map. */
  alphaMap?: TextureMapInput;
  /** Height / displacement map. */
  displacementMap?: TextureMapInput;
}

export type MaterialMapSlot =
  | "albedoMap"
  | "normalMap"
  | "roughnessMap"
  | "metalnessMap"
  | "aoMap"
  | "emissiveMap"
  | "specularMap"
  | "alphaMap"
  | "displacementMap";

const MAP_SLOTS: MaterialMapSlot[] = [
  "albedoMap",
  "normalMap",
  "roughnessMap",
  "metalnessMap",
  "aoMap",
  "emissiveMap",
  "specularMap",
  "alphaMap",
  "displacementMap",
];

const UNIT_MAP: Record<MaterialMapSlot, number> = {
  albedoMap: 0,
  normalMap: 1,
  roughnessMap: 2,
  metalnessMap: 3,
  aoMap: 4,
  emissiveMap: 5,
  specularMap: 6,
  alphaMap: 7,
  displacementMap: 8,
};

interface CachedTexEntry {
  texture: Texture2D | null;
  loading: boolean;
  owner: GLContext | null;
  sourceRef: TextureMapInput;
}

const imageLoadCache = new Map<string, Promise<HTMLImageElement>>();

function loadImageURL(url: string): Promise<HTMLImageElement> {
  const existing = imageLoadCache.get(url);
  if (existing) return existing;
  const p = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = url;
  });
  imageLoadCache.set(url, p);
  return p;
}

/**
 * Full-featured 3D `Material` with all standard PBR/Phong texture map slots:
 * - `albedoMap` (`map` / `diffuseMap`)
 * - `normalMap` (`normalScale`)
 * - `roughnessMap` (`roughness`)
 * - `metalnessMap` (`metalness`)
 * - `aoMap` (`aoIntensity`)
 * - `emissiveMap` (`emissive`, `emissiveIntensity`)
 * - `specularMap`
 * - `alphaMap`
 * - `displacementMap` (`displacementScale`)
 *
 * Accepts URL strings (auto-loaded with caching), `Texture2D`, `HTMLImageElement`,
 * `HTMLCanvasElement`, or `ImageBitmap`.
 *
 * @example
 * ```ts
 * const brick = new Material({
 *   albedoMap: "/tex/brick_color.jpg",
 *   normalMap: "/tex/brick_normal.jpg",
 *   roughnessMap: "/tex/brick_rough.jpg",
 *   aoMap: "/tex/brick_ao.jpg",
 *   uvScale: [2, 2],
 * });
 * const box = new Cube({ size: 160, material: brick });
 * ```
 */
export class Material {
  name: string;
  color: SolidColorInput;
  metalness: number;
  roughness: number;
  shininess: number | null;
  emissive: SolidColorInput;
  emissiveIntensity: number;
  normalScale: number;
  aoIntensity: number;
  opacity: number;
  displacementScale: number;
  uvScale: [number, number];
  uvOffset: [number, number];
  repeat: boolean;

  albedoMap: TextureMapInput;
  normalMap: TextureMapInput;
  roughnessMap: TextureMapInput;
  metalnessMap: TextureMapInput;
  aoMap: TextureMapInput;
  emissiveMap: TextureMapInput;
  specularMap: TextureMapInput;
  alphaMap: TextureMapInput;
  displacementMap: TextureMapInput;

  private gpuSlots = new Map<MaterialMapSlot, CachedTexEntry>();

  /**
   * Creates a new `Material`.
   *
   * **Options**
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
  constructor(options: MaterialOptions = {}) {
    this.name = options.name ?? "Material";
    this.color = options.color ?? "#ffffff";
    this.metalness = options.metalness ?? 0;
    this.roughness = options.roughness ?? 0.45;
    this.shininess = options.shininess ?? null;
    this.emissive = options.emissive ?? "#000000";
    this.emissiveIntensity = options.emissiveIntensity ?? 1.0;
    this.normalScale = options.normalScale ?? 1.0;
    this.aoIntensity = options.aoIntensity ?? 1.0;
    this.opacity = options.opacity ?? 1.0;
    this.displacementScale = options.displacementScale ?? 0.05;
    this.uvScale = options.uvScale ?? [1, 1];
    this.uvOffset = options.uvOffset ?? [0, 0];
    this.repeat = options.repeat ?? true;

    this.albedoMap = options.albedoMap ?? options.map ?? options.diffuseMap ?? null;
    this.normalMap = options.normalMap ?? null;
    this.roughnessMap = options.roughnessMap ?? null;
    this.metalnessMap = options.metalnessMap ?? null;
    this.aoMap = options.aoMap ?? null;
    this.emissiveMap = options.emissiveMap ?? null;
    this.specularMap = options.specularMap ?? null;
    this.alphaMap = options.alphaMap ?? null;
    this.displacementMap = options.displacementMap ?? null;
  }

  /** Convenience factory for a shiny metallic surface. */
  static metallic(color: SolidColorInput = "#cbd5e1", roughness = 0.22): Material {
    return new Material({ name: "Metallic", color, metalness: 0.9, roughness });
  }

  /** Convenience factory for a soft matte/diffuse surface. */
  static matte(color: SolidColorInput = "#e2e8f0"): Material {
    return new Material({ name: "Matte", color, metalness: 0, roughness: 0.92 });
  }

  /** Convenience factory for a glowing emissive surface. */
  static emissive(color: SolidColorInput, intensity = 1.2): Material {
    return new Material({
      name: "Emissive",
      color,
      emissive: color,
      emissiveIntensity: intensity,
      roughness: 0.3,
    });
  }

  /** Convenience method for animating texture scrolling (e.g., water, energy, conveyors). */
  scrollUV(vx: number, vy: number, dt: number): this {
    this.uvOffset[0] = (this.uvOffset[0] + vx * dt) % 1;
    this.uvOffset[1] = (this.uvOffset[1] + vy * dt) % 1;
    return this;
  }

  /** Sets the material UV offset directly. */
  setUVOffset(u: number, v: number): this {
    this.uvOffset[0] = u;
    this.uvOffset[1] = v;
    return this;
  }

  /** Effective Blinn-Phong shininess derived from `roughness` when `shininess` isn't explicitly set. */
  getEffectiveShininess(fallback = 48): number {
    if (this.shininess !== null) return this.shininess;
    const r = Math.max(0.05, Math.min(1, this.roughness));
    return Math.max(4, Math.round(Math.pow(1 - r, 2) * 160 + fallback * 0.15));
  }

  private resolveSlotTexture(ctx: GLContext, slot: MaterialMapSlot): Texture2D | null {
    const src = this[slot];
    if (!src) return null;

    if (src instanceof Texture2D) return src;

    let entry = this.gpuSlots.get(slot);
    if (entry && entry.owner === ctx && entry.sourceRef === src) {
      return entry.texture;
    }

    // Release previously owned texture if source changed
    if (entry?.texture && entry.owner === ctx) {
      entry.texture.dispose();
    }

    const wrap = this.repeat ? "repeat" : "clamp";
    if (typeof src === "string") {
      entry = { texture: null, loading: true, owner: ctx, sourceRef: src };
      this.gpuSlots.set(slot, entry);
      loadImageURL(src)
        .then((img) => {
          const cur = this.gpuSlots.get(slot);
          if (!cur || cur.sourceRef !== src || cur.owner !== ctx) return;
          const tex = new Texture2D(ctx, {
            source: img,
            minFilter: "linear",
            magFilter: "linear",
            wrapS: wrap,
            wrapT: wrap,
            flipY: true,
            mipmaps: true,
          });
          cur.texture = tex;
          cur.loading = false;
        })
        .catch(() => {
          const cur = this.gpuSlots.get(slot);
          if (cur && cur.sourceRef === src) cur.loading = false;
        });
      return null;
    }

    const tex = new Texture2D(ctx, {
      source: src,
      minFilter: "linear",
      magFilter: "linear",
      wrapS: wrap,
      wrapT: wrap,
      flipY: true,
      mipmaps: true,
    });
    entry = { texture: tex, loading: false, owner: ctx, sourceRef: src };
    this.gpuSlots.set(slot, entry);
    return tex;
  }

  /**
   * Binds all loaded texture maps onto `TEXTURE0..TEXTURE8` and returns the
   * complete WebGL2 uniform dictionary for `program.setUniforms(...)`.
   */
  bind(ctx: GLContext, program: Program): Record<string, UniformValue> {
    program.use();
    const gl = ctx.gl;
    const uniforms: Record<string, UniformValue> = {
      uHasMaterial: 1,
      uMatColor: Color.toRGBA(this.color),
      uMatMetalness: Math.max(0, Math.min(1, this.metalness)),
      uMatRoughness: Math.max(0.04, Math.min(1, this.roughness)),
      uMatEmissive: Color.toRGBA(this.emissive).slice(0, 3) as [number, number, number],
      uMatEmissiveIntensity: Math.max(0, this.emissiveIntensity),
      uMatNormalScale: this.normalScale,
      uMatAOIntensity: Math.max(0, Math.min(1, this.aoIntensity)),
      uMatOpacity: Math.max(0, Math.min(1, this.opacity)),
      uMatUVScale: this.uvScale,
      uMatUVOffset: this.uvOffset,
      uHasAlbedoMap: 0,
      uHasNormalMap: 0,
      uHasRoughnessMap: 0,
      uHasMetalnessMap: 0,
      uHasAOMap: 0,
      uHasEmissiveMap: 0,
      uHasSpecularMap: 0,
      uHasAlphaMap: 0,
    };

    const flagMap: Partial<Record<MaterialMapSlot, string>> = {
      albedoMap: "uHasAlbedoMap",
      normalMap: "uHasNormalMap",
      roughnessMap: "uHasRoughnessMap",
      metalnessMap: "uHasMetalnessMap",
      aoMap: "uHasAOMap",
      emissiveMap: "uHasEmissiveMap",
      specularMap: "uHasSpecularMap",
      alphaMap: "uHasAlphaMap",
    };

    const samplerMap: Partial<Record<MaterialMapSlot, string>> = {
      albedoMap: "uAlbedoMap",
      normalMap: "uNormalMap",
      roughnessMap: "uRoughnessMap",
      metalnessMap: "uMetalnessMap",
      aoMap: "uAOMap",
      emissiveMap: "uEmissiveMap",
      specularMap: "uSpecularMap",
      alphaMap: "uAlphaMap",
    };

    for (const slot of MAP_SLOTS) {
      const tex = this.resolveSlotTexture(ctx, slot);
      const unit = UNIT_MAP[slot];
      const flag = flagMap[slot];
      const sampler = samplerMap[slot];
      if (!tex || !flag || !sampler) continue;

      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex.handle);
      uniforms[flag] = 1;
      uniforms[sampler] = unit;
    }

    gl.activeTexture(gl.TEXTURE0);
    return uniforms;
  }

  /** Returns default "no material" uniforms so un-textured shapes keep fast direct shading. */
  static emptyUniforms(): Record<string, UniformValue> {
    return {
      uHasMaterial: 0,
      uHasAlbedoMap: 0,
      uHasNormalMap: 0,
      uHasRoughnessMap: 0,
      uHasMetalnessMap: 0,
      uHasAOMap: 0,
      uHasEmissiveMap: 0,
      uHasSpecularMap: 0,
      uHasAlphaMap: 0,
    };
  }

  /** Disposes any internal GPU textures created by this `Material`. */
  dispose(): void {
    for (const entry of this.gpuSlots.values()) {
      entry.texture?.dispose();
    }
    this.gpuSlots.clear();
  }
}

/**
 * Shared GLSL snippet adding full PBR-inspired texture map sampling
 * (albedo, normal perturbation, roughness, metalness, AO, emissive, specular, alpha)
 * cleanly on top of `LIGHTING_GLSL`.
 */
export const MATERIAL_GLSL = /* glsl */ `
uniform int uHasMaterial;
uniform vec4 uMatColor;
uniform float uMatMetalness;
uniform float uMatRoughness;
uniform vec3 uMatEmissive;
uniform float uMatEmissiveIntensity;
uniform float uMatNormalScale;
uniform float uMatAOIntensity;
uniform float uMatOpacity;
uniform vec2 uMatUVScale;
uniform vec2 uMatUVOffset;

uniform int uHasAlbedoMap;
uniform int uHasNormalMap;
uniform int uHasRoughnessMap;
uniform int uHasMetalnessMap;
uniform int uHasAOMap;
uniform int uHasEmissiveMap;
uniform int uHasSpecularMap;
uniform int uHasAlphaMap;

uniform sampler2D uAlbedoMap;
uniform sampler2D uNormalMap;
uniform sampler2D uRoughnessMap;
uniform sampler2D uMetalnessMap;
uniform sampler2D uAOMap;
uniform sampler2D uEmissiveMap;
uniform sampler2D uSpecularMap;
uniform sampler2D uAlphaMap;

vec3 perturbNormal(vec3 N, vec3 worldPos, vec2 uv, vec3 mapN, float scale) {
  vec3 dp1 = dFdx(worldPos);
  vec3 dp2 = dFdy(worldPos);
  vec2 duv1 = dFdx(uv);
  vec2 duv2 = dFdy(uv);
  vec3 dp2perp = cross(dp2, N);
  vec3 dp1perp = cross(N, dp1);
  vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
  vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
  float invmax = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-6);
  mat3 TBN = mat3(T * invmax, B * invmax, N);
  vec3 n = mapN * 2.0 - 1.0;
  n.xy *= scale;
  return normalize(TBN * n);
}

vec4 shadeWithMaterial(vec4 baseFill, vec3 worldPos, vec3 baseNormal, vec2 rawUV, float baseShininess) {
  if (uHasMaterial == 0) {
    return vec4(computeLitColor(baseFill.rgb, worldPos, baseNormal, baseShininess), baseFill.a);
  }

  vec2 uv = rawUV * uMatUVScale + uMatUVOffset;
  vec4 albedo = uMatColor * baseFill;
  if (uHasAlbedoMap == 1) {
    albedo *= texture(uAlbedoMap, uv);
  }

  float alpha = albedo.a * uMatOpacity;
  if (uHasAlphaMap == 1) {
    alpha *= texture(uAlphaMap, uv).r;
  }

  vec3 N = normalize(baseNormal);
  if (uHasNormalMap == 1) {
    N = perturbNormal(N, worldPos, uv, texture(uNormalMap, uv).rgb, uMatNormalScale);
  }

  float rough = uMatRoughness;
  if (uHasRoughnessMap == 1) {
    rough = clamp(rough * texture(uRoughnessMap, uv).g, 0.04, 1.0);
  }

  float metal = uMatMetalness;
  if (uHasMetalnessMap == 1) {
    metal = clamp(metal * texture(uMetalnessMap, uv).b, 0.0, 1.0);
  }

  float ao = 1.0;
  if (uHasAOMap == 1) {
    ao = mix(1.0, texture(uAOMap, uv).r, uMatAOIntensity);
  }

  float specMask = 1.0;
  if (uHasSpecularMap == 1) {
    specMask = texture(uSpecularMap, uv).r;
  }

  float shininess = max(4.0, pow(1.0 - rough, 2.0) * 160.0 + baseShininess * 0.15);
  vec3 lit = computeLitColor(albedo.rgb * mix(1.0, 0.45, metal), worldPos, N, shininess);
  // Real IBL environment reflection with Schlick Fresnel weighted by metalness & roughness
  vec3 V = normalize(uCameraPos - worldPos);
  vec3 F0 = mix(vec3(0.04), albedo.rgb, metal);
  float cosTheta = max(dot(N, V), 0.0);
  vec3 fresnel = F0 + (1.0 - F0) * pow(1.0 - cosTheta, 5.0);
  vec3 envRefl = sampleEnvReflection(reflect(-V, N), rough);
  lit += envRefl * fresnel * (1.0 - rough * 0.65) * ao;
  lit = mix(lit, lit * mix(vec3(1.0), albedo.rgb, 0.65), metal);
  lit = mix(lit * ao, lit, specMask * 0.15);

  vec3 emissive = uMatEmissive * uMatEmissiveIntensity;
  if (uHasEmissiveMap == 1) {
    emissive *= texture(uEmissiveMap, uv).rgb;
  }
  lit += emissive;

  return vec4(lit, alpha);
}
`;
