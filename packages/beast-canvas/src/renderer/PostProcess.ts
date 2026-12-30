import { NumberSignal, Signal } from "../animation/signal";
import { Framebuffer } from "../core/Framebuffer";
import { GLContext } from "../core/GLContext";
import { Program } from "../core/Program";
import { VertexArray } from "../core/VertexArray";

const FULLSCREEN_VERT = /* glsl */ `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;
out vec2 vUv;

void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// Pass A: Extract bright regions for smooth cinema bloom
const BRIGHT_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
uniform sampler2D uTex;
uniform float uThreshold;
out vec4 fragColor;

void main() {
  vec4 c = texture(uTex, vUv);
  float luma = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
  float mask = smoothstep(uThreshold, uThreshold + 0.45, luma);
  fragColor = vec4(c.rgb * c.a * mask, c.a * mask);
}
`;

// Pass B: True separable 1D Gaussian blur (horizontal OR vertical)
const GAUSS_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDir;
uniform float uRadius;

out vec4 fragColor;

void main() {
  float sigma = max(uRadius * 0.42, 0.001);
  float invTwoSigmaSq = 1.0 / (2.0 * sigma * sigma);
  vec4 acc = texture(uTex, vUv);
  float wSum = 1.0;

  for (int i = 1; i <= 16; i++) {
    float frac = float(i) / 16.0;
    float px = frac * uRadius;
    float w = exp(-(px * px) * invTwoSigmaSq);
    vec2 offset = uDir * px;
    acc += texture(uTex, clamp(vUv + offset, 0.0, 1.0)) * w;
    acc += texture(uTex, clamp(vUv - offset, 0.0, 1.0)) * w;
    wSum += 2.0 * w;
  }

  fragColor = acc / wSum;
}
`;

// Pass C: Final composite (Glitch, Chromatic, Bloom, Color Filters, Grain, Vignette)
const COMPOSITE_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;

uniform sampler2D uTex;
uniform sampler2D uBloomTex;
uniform float uTime;
uniform float uBloom;
uniform float uGrain;
uniform float uGlitch;
uniform float uVignette;
uniform float uChromatic;
uniform float uSaturation;
uniform float uBrightness;
uniform float uContrast;
uniform float uGrayscale;
uniform float uSepia;
uniform float uInvert;
uniform float uHue;
uniform float uPixelate;
uniform float uScanlines;
uniform float uPosterize;
uniform float uBarrel;
uniform float uDuotone;
uniform float uRgbShift;
uniform float uDissolve;
uniform float uHalftone;
uniform float uDither;
uniform float uOutline;
uniform float uEmboss;
uniform float uMirror;
uniform float uKaleidoscope;
uniform float uTile;
uniform float uInfiniteZoom;
uniform float uMotionBlur;
uniform float uMotionBlurAngle;
uniform float uMotionBlurSamples;
uniform float uMotionBlurRadial;
uniform float uFxaa;
uniform vec2 uTexelSize;
uniform float uHasBloom;
uniform float uPreserveAlpha;

out vec4 fragColor;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 hueRotate(vec3 col, float angleRad) {
  const vec3 k = vec3(0.57735026919);
  float c = cos(angleRad);
  return col * c + cross(k, col) * sin(angleRad) + k * dot(k, col) * (1.0 - c);
}

void main() {
  vec2 uv = vUv;

  // 0. Lens Barrel / Pincushion Distortion (-1..1)
  if (abs(uBarrel) > 0.001) {
    vec2 centered = uv - 0.5;
    float r2 = dot(centered, centered);
    uv = 0.5 + centered * (1.0 + uBarrel * 1.15 * r2);
  }

  // 0a2. Symmetry, Mirror, Kaleidoscope, Tile & Infinite Zoom UV warps
  if (uInfiniteZoom > 0.001) {
    vec2 p = uv - 0.5;
    float r = max(length(p), 0.001);
    float a = atan(p.y, p.x);
    float logR = fract(log(r) * 1.4 - uTime * uInfiniteZoom * 0.6);
    float nr = exp(logR / 1.4) * 0.45;
    uv = 0.5 + vec2(cos(a), sin(a)) * nr;
  }
  if (uKaleidoscope > 1.5) {
    vec2 p = uv - 0.5;
    float seg = 6.2831853 / floor(uKaleidoscope);
    float a = atan(p.y, p.x) + uTime * 0.15;
    a = mod(a, seg);
    a = abs(a - seg * 0.5);
    float r = length(p);
    uv = 0.5 + vec2(cos(a), sin(a)) * r;
  }
  if (uMirror > 0.5) {
    if (uMirror < 1.5) {
      uv.x = uv.x > 0.5 ? 1.0 - uv.x : uv.x;
    } else if (uMirror < 2.5) {
      uv.y = uv.y > 0.5 ? 1.0 - uv.y : uv.y;
    } else {
      uv.x = uv.x > 0.5 ? 1.0 - uv.x : uv.x;
      uv.y = uv.y > 0.5 ? 1.0 - uv.y : uv.y;
    }
  }
  if (uTile > 1.01) {
    uv = fract(uv * uTile);
  }

  // 0b. Pixelate / Mosaic block sampling (0..1)
  if (uPixelate > 0.001) {
    float blocks = mix(360.0, 22.0, clamp(uPixelate, 0.0, 1.0));
    uv = floor(uv * blocks) / blocks + 0.5 / blocks;
  }

  // 1. Glitch: horizontal slice jitter
  float glitchShift = 0.0;
  if (uGlitch > 0.001) {
    float band = floor(uv.y * 28.0 + uTime * 9.0);
    float trigger = step(0.82 - uGlitch * 0.25, hash12(vec2(band, floor(uTime * 18.0))));
    float offset = (hash12(vec2(band * 1.7, floor(uTime * 24.0))) - 0.5) * 0.08 * uGlitch;
    glitchShift = trigger * offset;
    uv.x = clamp(uv.x + glitchShift, 0.0, 1.0);
  }

  // 2. Chromatic Aberration + Directional RGB Shift
  float caAmount = uChromatic * 0.012 + abs(glitchShift) * 0.45;
  vec2 dir = (uv - 0.5) * caAmount + vec2(uRgbShift * 0.016, 0.0);

  vec4 base;
  if (length(dir) > 0.0001) {
    vec4 sr = texture(uTex, clamp(uv + dir, 0.0, 1.0));
    vec4 sg = texture(uTex, clamp(uv, 0.0, 1.0));
    vec4 sb = texture(uTex, clamp(uv - dir, 0.0, 1.0));
    base = vec4(sr.r, sg.g, sb.b, max(sg.a, max(sr.a, sb.a)));
  } else {
    base = texture(uTex, clamp(uv, 0.0, 1.0));
  }

  vec3 color = base.rgb;
  float alpha = base.a;

  // 3. Separable Bloom halo
  if (uHasBloom > 0.5 && uBloom > 0.001) {
    vec4 glow = texture(uBloomTex, uv);
    color += glow.rgb * (uBloom * 1.85);
    if (uPreserveAlpha > 0.5) {
      alpha = clamp(alpha + glow.a * uBloom * 0.7, 0.0, 1.0);
    }
  }

  // 3b. Directional + Radial Motion Blur (scene or per-shape)
  if (uMotionBlur > 0.001) {
    float rad = radians(uMotionBlurAngle);
    vec2 dirVec = vec2(cos(rad), sin(rad)) * (uMotionBlur * 0.045);
    vec2 radialVec = (uv - 0.5) * (uMotionBlur * 0.14);
    vec2 stepVec = mix(dirVec, radialVec, clamp(uMotionBlurRadial, 0.0, 1.0));
    int count = clamp(int(floor(uMotionBlurSamples + 0.5)), 4, 32);
    float invCount = 1.0 / float(count);
    vec3 mbColor = vec3(0.0);
    float mbAlpha = 0.0;
    for (int i = 0; i < 32; i++) {
      if (i >= count) break;
      float t = (float(i) / max(1.0, float(count - 1))) - 0.5;
      vec4 s = texture(uTex, clamp(uv + stepVec * t, 0.0, 1.0));
      mbColor += s.rgb;
      mbAlpha += s.a;
    }
    mbColor *= invCount;
    mbAlpha *= invCount;
    float mbMix = clamp(uMotionBlur * 1.25, 0.0, 1.0);
    color = mix(color, mbColor, mbMix);
    if (uPreserveAlpha > 0.5) {
      alpha = mix(alpha, mbAlpha, mbMix);
      if (alpha > 0.001) {
        base.a = alpha;
      }
    }
  }

  // 4. CSS-style color filters (Hue, Contrast, Saturation, Brightness, Grayscale, Sepia, Invert)
  if (abs(uHue) > 0.01) {
    color = hueRotate(color, radians(uHue));
  }
  color = (color - 0.5) * uContrast + 0.5;
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = mix(vec3(luma), color, uSaturation);
  color *= uBrightness;

  if (uGrayscale > 0.001) {
    float g = dot(color, vec3(0.2126, 0.7152, 0.0722));
    color = mix(color, vec3(g), clamp(uGrayscale, 0.0, 1.0));
  }
  if (uSepia > 0.001) {
    vec3 s = vec3(
      dot(color, vec3(0.393, 0.769, 0.189)),
      dot(color, vec3(0.349, 0.686, 0.168)),
      dot(color, vec3(0.272, 0.534, 0.131))
    );
    color = mix(color, s, clamp(uSepia, 0.0, 1.0));
  }
  if (uInvert > 0.001) {
    color = mix(color, 1.0 - clamp(color, 0.0, 1.0), clamp(uInvert, 0.0, 1.0));
  }
  if (uPosterize > 0.001) {
    float levels = mix(24.0, 3.0, clamp(uPosterize, 0.0, 1.0));
    color = floor(clamp(color, 0.0, 1.0) * levels + 0.5) / levels;
  }
  if (uDuotone > 0.001) {
    float dLuma = clamp(dot(color, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
    vec3 duo = mix(vec3(0.06, 0.14, 0.36), vec3(0.96, 0.45, 0.72), dLuma);
    color = mix(color, duo, clamp(uDuotone, 0.0, 1.0));
  }

  // 5. Scanlines (CRT horizontal bars)
  if (uScanlines > 0.001) {
    float line = 0.5 + 0.5 * sin(vUv.y * 540.0 * 3.14159265);
    color *= mix(1.0, 0.65 + 0.35 * line, clamp(uScanlines, 0.0, 1.0));
  }

  // 6. Film Grain
  if (uGrain > 0.001) {
    float n = hash12(uv * 512.0 + fract(uTime * 13.37) * 100.0) - 0.5;
    color += n * uGrain * 0.25;
  }

  // 6b. Comic Halftone dot screen (0..1)
  if (uHalftone > 0.001) {
    float dotFreq = 95.0;
    vec2 cell = fract(vUv * dotFreq) - 0.5;
    float lum = dot(clamp(color, 0.0, 1.0), vec3(0.299, 0.587, 0.114));
    float dotMask = smoothstep(lum * 0.58, lum * 0.58 - 0.12, length(cell));
    color = mix(color, color * (0.25 + 0.75 * dotMask), clamp(uHalftone, 0.0, 1.0));
  }

  // 6c. Ordered 4x4 Bayer Dithering (0..1)
  if (uDither > 0.001) {
    vec2 p = floor(mod(vUv * 360.0, 4.0));
    float bayer = fract(dot(p, vec2(0.25, 0.5)) * 0.75);
    float levels = 4.0;
    vec3 quant = floor(clamp(color, 0.0, 1.0) * levels + bayer) / levels;
    color = mix(color, quant, clamp(uDither, 0.0, 1.0));
  }

  // 6d. Sobel Contour Outline (0..1)
  if (uOutline > 0.001) {
    vec2 e = vec2(0.0018);
    float lR = dot(texture(uTex, clamp(uv + vec2(e.x, 0.0), 0.0, 1.0)).rgb, vec3(0.299, 0.587, 0.114));
    float lL = dot(texture(uTex, clamp(uv - vec2(e.x, 0.0), 0.0, 1.0)).rgb, vec3(0.299, 0.587, 0.114));
    float lU = dot(texture(uTex, clamp(uv + vec2(0.0, e.y), 0.0, 1.0)).rgb, vec3(0.299, 0.587, 0.114));
    float lD = dot(texture(uTex, clamp(uv - vec2(0.0, e.y), 0.0, 1.0)).rgb, vec3(0.299, 0.587, 0.114));
    float edge = clamp(length(vec2(lR - lL, lU - lD)) * 6.0, 0.0, 1.0);
    color = mix(color, vec3(0.22, 0.74, 0.97), edge * clamp(uOutline, 0.0, 1.0));
  }

  // 6d2. Surface Emboss relief (0..1)
  if (uEmboss > 0.001) {
    vec2 ee = vec2(0.0022);
    float a1 = dot(texture(uTex, clamp(uv - ee, 0.0, 1.0)).rgb, vec3(0.299, 0.587, 0.114));
    float a2 = dot(texture(uTex, clamp(uv + ee, 0.0, 1.0)).rgb, vec3(0.299, 0.587, 0.114));
    float emb = clamp(0.5 + (a2 - a1) * 3.2, 0.0, 1.0);
    color = mix(color, vec3(emb), clamp(uEmboss, 0.0, 1.0));
  }

  // 6e. Noise Dissolve with subtle glowing edge (0..1)
  if (uDissolve > 0.001) {
    float dn = hash12(floor(uv * 160.0));
    float thresh = clamp(uDissolve, 0.0, 1.0);
    if (dn < thresh) {
      alpha = 0.0;
      if (uPreserveAlpha < 0.5) color = vec3(0.0);
    } else if (dn < thresh + 0.06) {
      color = mix(color, vec3(0.22, 0.82, 1.0), 0.85);
    }
  }

  // 6. Vignette (scene pass only)
  if (uVignette > 0.001 && uPreserveAlpha < 0.5) {
    float d = length(vUv - 0.5) * 1.41421356;
    float vig = 1.0 - smoothstep(0.45, 1.15, d) * uVignette;
    color *= vig;
  }

  // 7. Fast Approximate Anti-Aliasing (FXAA) edge smoothing
  if (uFxaa > 0.5 && uPreserveAlpha < 0.5) {
    vec2 px = uTexelSize;
    vec3 lumaW = vec3(0.299, 0.587, 0.114);
    float lC = dot(color, lumaW);
    float lNW = dot(texture(uTex, clamp(vUv + vec2(-1.0, -1.0) * px, 0.0, 1.0)).rgb, lumaW);
    float lNE = dot(texture(uTex, clamp(vUv + vec2(1.0, -1.0) * px, 0.0, 1.0)).rgb, lumaW);
    float lSW = dot(texture(uTex, clamp(vUv + vec2(-1.0, 1.0) * px, 0.0, 1.0)).rgb, lumaW);
    float lSE = dot(texture(uTex, clamp(vUv + vec2(1.0, 1.0) * px, 0.0, 1.0)).rgb, lumaW);
    float lMin = min(lC, min(min(lNW, lNE), min(lSW, lSE)));
    float lMax = max(lC, max(max(lNW, lNE), max(lSW, lSE)));
    if (lMax - lMin > max(0.0312, lMax * 0.125)) {
      vec2 fdir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
      float dirReduce = max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125);
      float rcpDirMin = 1.0 / (min(abs(fdir.x), abs(fdir.y)) + dirReduce);
      fdir = clamp(fdir * rcpDirMin, vec2(-8.0), vec2(8.0)) * px;
      vec3 rgbA = 0.5 * (
        texture(uTex, clamp(vUv + fdir * (1.0 / 3.0 - 0.5), 0.0, 1.0)).rgb +
        texture(uTex, clamp(vUv + fdir * (2.0 / 3.0 - 0.5), 0.0, 1.0)).rgb
      );
      vec3 rgbB = rgbA * 0.5 + 0.25 * (
        texture(uTex, clamp(vUv + fdir * -0.5, 0.0, 1.0)).rgb +
        texture(uTex, clamp(vUv + fdir * 0.5, 0.0, 1.0)).rgb
      );
      float lB = dot(rgbB, lumaW);
      color = (lB < lMin || lB > lMax) ? rgbA : rgbB;
    }
  }

  if (uPreserveAlpha > 0.5) {
    if (alpha <= 0.001) discard;
    vec3 unpremul = base.a > 0.001 ? clamp(color / base.a, 0.0, 1.0) : color;
    fragColor = vec4(unpremul, alpha);
  } else {
    fragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
  }
}
`;

// Pass D: Alpha/luma/red masking composite (normal or inverted cutout)
const MASK_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
uniform sampler2D uContentTex;
uniform sampler2D uMaskTex;
uniform float uInvertMask;
uniform int uMaskChannel;
out vec4 fragColor;

void main() {
  vec4 content = texture(uContentTex, vUv);
  vec4 m = texture(uMaskTex, vUv);
  // Multiply luma/red by mask alpha so transparent texels (e.g. white RGB with a = 0) never leak dots
  float maskVal = uMaskChannel == 1
    ? dot(m.rgb, vec3(0.299, 0.587, 0.114)) * m.a
    : uMaskChannel == 2
      ? m.r * m.a
      : m.a;
  float factor = uInvertMask > 0.5 ? (1.0 - maskVal) : maskVal;
  float alpha = content.a * factor;
  if (alpha <= 0.001) discard;
  // Un-premultiply content RGB because shapeFbo was blended onto transparent black
  vec3 rgb = content.a > 0.001 ? clamp(content.rgb / content.a, 0.0, 1.0) : vec3(0.0);
  fragColor = vec4(rgb, alpha);
}
`;

interface PostGPU {
  bright: Program;
  gauss: Program;
  composite: Program;
  mask: Program;
  vao: VertexArray;
  ping: Framebuffer;
  pong: Framebuffer;
  bloomPing: Framebuffer;
  bloomPong: Framebuffer;
}

const postGpuCache = new WeakMap<GLContext, PostGPU>();

function getPostGPU(ctx: GLContext, width: number, height: number): PostGPU {
  const bw = Math.max(1, Math.round(width * 0.25));
  const bh = Math.max(1, Math.round(height * 0.25));
  let cached = postGpuCache.get(ctx);
  if (!cached) {
    const vbo = ctx.buffer(
      "vertex",
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      "static",
    );
    const vao = ctx.vertexArray().setAttribute(0, { buffer: vbo, size: 2 });
    cached = {
      bright: ctx.program(FULLSCREEN_VERT, BRIGHT_FRAG),
      gauss: ctx.program(FULLSCREEN_VERT, GAUSS_FRAG),
      composite: ctx.program(FULLSCREEN_VERT, COMPOSITE_FRAG),
      mask: ctx.program(FULLSCREEN_VERT, MASK_FRAG),
      vao,
      ping: new Framebuffer(ctx, { width, height, samples: 0, depth: false, linear: true }),
      pong: new Framebuffer(ctx, { width, height, samples: 0, depth: false, linear: true }),
      bloomPing: new Framebuffer(ctx, { width: bw, height: bh, samples: 0, depth: false, linear: true }),
      bloomPong: new Framebuffer(ctx, { width: bw, height: bh, samples: 0, depth: false, linear: true }),
    };
    postGpuCache.set(ctx, cached);
  }
  cached.ping.resize(width, height, 0);
  cached.pong.resize(width, height, 0);
  cached.bloomPing.resize(bw, bh, 0);
  cached.bloomPong.resize(bw, bh, 0);
  return cached;
}

/** Disposes cached fullscreen post-processing FBOs and shaders for a `GLContext`. */
export function disposePostProcess(ctx: GLContext): void {
  const cached = postGpuCache.get(ctx);
  if (!cached) return;
  cached.ping.dispose();
  cached.pong.dispose();
  cached.bloomPing.dispose();
  cached.bloomPong.dispose();
  cached.bright.dispose();
  cached.gauss.dispose();
  cached.composite.dispose();
  cached.mask.dispose();
  cached.vao.dispose();
  postGpuCache.delete(ctx);
}

/**
 * WebGL2 fullscreen OR per-shape post-processing & filter controller powered by callable `Signal`s.
 */
export class PostProcess {
  readonly bloomSignal = new Signal(0);
  readonly grainSignal = new Signal(0);
  readonly glitchSignal = new Signal(0);
  readonly vignetteSignal = new Signal(0);
  readonly blurSignal = new Signal(0);
  readonly chromaticSignal = new Signal(0);
  readonly saturationSignal = new Signal(1);
  readonly brightnessSignal = new Signal(1);
  readonly contrastSignal = new Signal(1);
  readonly grayscaleSignal = new Signal(0);
  readonly sepiaSignal = new Signal(0);
  readonly invertSignal = new Signal(0);
  readonly hueSignal = new Signal(0);
  readonly pixelateSignal = new Signal(0);
  readonly scanlinesSignal = new Signal(0);
  readonly posterizeSignal = new Signal(0);
  readonly barrelSignal = new Signal(0);
  readonly duotoneSignal = new Signal(0);
  readonly rgbShiftSignal = new Signal(0);
  readonly dissolveSignal = new Signal(0);
  readonly halftoneSignal = new Signal(0);
  readonly ditherSignal = new Signal(0);
  readonly outlineSignal = new Signal(0);
  readonly embossSignal = new Signal(0);
  readonly mirrorSignal = new Signal(0);
  readonly kaleidoscopeSignal = new Signal(0);
  readonly tileSignal = new Signal(1);
  readonly infiniteZoomSignal = new Signal(0);
  readonly motionBlurSignal = new Signal(0);
  readonly motionBlurAngleSignal = new Signal(0);
  readonly motionBlurSamplesSignal = new Signal(12);
  readonly motionBlurRadialSignal = new Signal(0);
  readonly motionBlurSmartSignal = new Signal(1);
  readonly motionBlurForAllSignal = new Signal(0);
  readonly motionBlurShutterSignal = new Signal(18);
  readonly motionBlurThresholdSignal = new Signal(0.0008);
  readonly motionBlurMaxSignal = new Signal(1);

  readonly bloom: NumberSignal<this>;
  readonly grain: NumberSignal<this>;
  readonly glitch: NumberSignal<this>;
  readonly vignette: NumberSignal<this>;
  readonly blur: NumberSignal<this>;
  readonly chromatic: NumberSignal<this>;
  readonly saturation: NumberSignal<this>;
  readonly brightness: NumberSignal<this>;
  readonly contrast: NumberSignal<this>;
  readonly grayscale: NumberSignal<this>;
  readonly sepia: NumberSignal<this>;
  readonly invert: NumberSignal<this>;
  readonly hue: NumberSignal<this>;
  readonly pixelate: NumberSignal<this>;
  readonly scanlines: NumberSignal<this>;
  readonly posterize: NumberSignal<this>;
  readonly barrel: NumberSignal<this>;
  readonly duotone: NumberSignal<this>;
  readonly rgbShift: NumberSignal<this>;
  readonly dissolve: NumberSignal<this>;
  readonly halftone: NumberSignal<this>;
  readonly dither: NumberSignal<this>;
  readonly outline: NumberSignal<this>;
  readonly emboss: NumberSignal<this>;
  readonly mirror: NumberSignal<this>;
  readonly kaleidoscope: NumberSignal<this>;
  readonly tile: NumberSignal<this>;
  readonly infiniteZoom: NumberSignal<this>;
  readonly motionBlur: NumberSignal<this>;
  readonly motionBlurAngle: NumberSignal<this>;
  readonly motionBlurSamples: NumberSignal<this>;
  readonly motionBlurRadial: NumberSignal<this>;
  readonly motionBlurSmart: NumberSignal<this>;
  readonly motionBlurForAll: NumberSignal<this>;
  readonly motionBlurShutter: NumberSignal<this>;
  readonly motionBlurThreshold: NumberSignal<this>;
  readonly motionBlurMax: NumberSignal<this>;

  constructor() {
    this.bloom = this.bloomSignal.accessor(this);
    this.grain = this.grainSignal.accessor(this);
    this.glitch = this.glitchSignal.accessor(this);
    this.vignette = this.vignetteSignal.accessor(this);
    this.blur = this.blurSignal.accessor(this);
    this.chromatic = this.chromaticSignal.accessor(this);
    this.saturation = this.saturationSignal.accessor(this);
    this.brightness = this.brightnessSignal.accessor(this);
    this.contrast = this.contrastSignal.accessor(this);
    this.grayscale = this.grayscaleSignal.accessor(this);
    this.sepia = this.sepiaSignal.accessor(this);
    this.invert = this.invertSignal.accessor(this);
    this.hue = this.hueSignal.accessor(this);
    this.pixelate = this.pixelateSignal.accessor(this);
    this.scanlines = this.scanlinesSignal.accessor(this);
    this.posterize = this.posterizeSignal.accessor(this);
    this.barrel = this.barrelSignal.accessor(this);
    this.duotone = this.duotoneSignal.accessor(this);
    this.rgbShift = this.rgbShiftSignal.accessor(this);
    this.dissolve = this.dissolveSignal.accessor(this);
    this.halftone = this.halftoneSignal.accessor(this);
    this.dither = this.ditherSignal.accessor(this);
    this.outline = this.outlineSignal.accessor(this);
    this.emboss = this.embossSignal.accessor(this);
    this.mirror = this.mirrorSignal.accessor(this);
    this.kaleidoscope = this.kaleidoscopeSignal.accessor(this);
    this.tile = this.tileSignal.accessor(this);
    this.infiniteZoom = this.infiniteZoomSignal.accessor(this);
    this.motionBlur = this.motionBlurSignal.accessor(this);
    this.motionBlurAngle = this.motionBlurAngleSignal.accessor(this);
    this.motionBlurSamples = this.motionBlurSamplesSignal.accessor(this);
    this.motionBlurRadial = this.motionBlurRadialSignal.accessor(this);
    this.motionBlurSmart = this.motionBlurSmartSignal.accessor(this);
    this.motionBlurForAll = this.motionBlurForAllSignal.accessor(this);
    this.motionBlurShutter = this.motionBlurShutterSignal.accessor(this);
    this.motionBlurThreshold = this.motionBlurThresholdSignal.accessor(this);
    this.motionBlurMax = this.motionBlurMaxSignal.accessor(this);
  }

  /** Convenience setter for directional/radial motion blur post-FX. */
  setMotionBlur(
    amount: number,
    options?: {
      angle?: number;
      samples?: number;
      radial?: number;
      smart?: boolean;
      forAll?: boolean;
      shutter?: number;
      threshold?: number;
      max?: number;
    },
  ): this {
    this.motionBlurSignal.set(Math.max(0, Math.min(1, amount)));
    if (options?.angle !== undefined) this.motionBlurAngleSignal.set(options.angle);
    if (options?.samples !== undefined) {
      this.motionBlurSamplesSignal.set(Math.max(4, Math.min(32, Math.round(options.samples))));
    }
    if (options?.radial !== undefined) {
      this.motionBlurRadialSignal.set(Math.max(0, Math.min(1, options.radial)));
    }
    if (options?.smart !== undefined) {
      this.motionBlurSmartSignal.set(options.smart ? 1 : 0);
    }
    if (options?.forAll !== undefined) {
      this.motionBlurForAllSignal.set(options.forAll ? 1 : 0);
    }
    if (options?.shutter !== undefined) {
      this.motionBlurShutterSignal.set(Math.max(0, options.shutter));
    }
    if (options?.threshold !== undefined) {
      this.motionBlurThresholdSignal.set(Math.max(0, options.threshold));
    }
    if (options?.max !== undefined) {
      this.motionBlurMaxSignal.set(Math.max(0, Math.min(1, options.max)));
    }
    return this;
  }

  /** Serializes all post-processing signals into a plain object for `.meta` persistence. */
  getSnapshot(): Record<string, number> {
    return {
      bloom: this.bloomSignal.get(),
      grain: this.grainSignal.get(),
      glitch: this.glitchSignal.get(),
      vignette: this.vignetteSignal.get(),
      blur: this.blurSignal.get(),
      chromatic: this.chromaticSignal.get(),
      saturation: this.saturationSignal.get(),
      brightness: this.brightnessSignal.get(),
      contrast: this.contrastSignal.get(),
      grayscale: this.grayscaleSignal.get(),
      sepia: this.sepiaSignal.get(),
      invert: this.invertSignal.get(),
      hue: this.hueSignal.get(),
      pixelate: this.pixelateSignal.get(),
      scanlines: this.scanlinesSignal.get(),
      posterize: this.posterizeSignal.get(),
      barrel: this.barrelSignal.get(),
      duotone: this.duotoneSignal.get(),
      rgbShift: this.rgbShiftSignal.get(),
      dissolve: this.dissolveSignal.get(),
      halftone: this.halftoneSignal.get(),
      dither: this.ditherSignal.get(),
      outline: this.outlineSignal.get(),
      emboss: this.embossSignal.get(),
      mirror: this.mirrorSignal.get(),
      kaleidoscope: this.kaleidoscopeSignal.get(),
      tile: this.tileSignal.get(),
      infiniteZoom: this.infiniteZoomSignal.get(),
      motionBlur: this.motionBlurSignal.get(),
      motionBlurAngle: this.motionBlurAngleSignal.get(),
      motionBlurSamples: this.motionBlurSamplesSignal.get(),
      motionBlurRadial: this.motionBlurRadialSignal.get(),
      motionBlurSmart: this.motionBlurSmartSignal.get(),
      motionBlurForAll: this.motionBlurForAllSignal.get(),
      motionBlurShutter: this.motionBlurShutterSignal.get(),
      motionBlurThreshold: this.motionBlurThresholdSignal.get(),
      motionBlurMax: this.motionBlurMaxSignal.get(),
    };
  }

  /** Applies a plain `.meta` snapshot object onto matching post-processing signals. */
  applySnapshot(values?: Record<string, number> | null): void {
    if (!values || typeof values !== "object") return;
    const map: Record<string, Signal<number>> = {
      bloom: this.bloomSignal,
      grain: this.grainSignal,
      glitch: this.glitchSignal,
      vignette: this.vignetteSignal,
      blur: this.blurSignal,
      chromatic: this.chromaticSignal,
      saturation: this.saturationSignal,
      brightness: this.brightnessSignal,
      contrast: this.contrastSignal,
      grayscale: this.grayscaleSignal,
      sepia: this.sepiaSignal,
      invert: this.invertSignal,
      hue: this.hueSignal,
      pixelate: this.pixelateSignal,
      scanlines: this.scanlinesSignal,
      posterize: this.posterizeSignal,
      barrel: this.barrelSignal,
      duotone: this.duotoneSignal,
      rgbShift: this.rgbShiftSignal,
      dissolve: this.dissolveSignal,
      halftone: this.halftoneSignal,
      dither: this.ditherSignal,
      outline: this.outlineSignal,
      emboss: this.embossSignal,
      mirror: this.mirrorSignal,
      kaleidoscope: this.kaleidoscopeSignal,
      tile: this.tileSignal,
      infiniteZoom: this.infiniteZoomSignal,
      motionBlur: this.motionBlurSignal,
      motionBlurAngle: this.motionBlurAngleSignal,
      motionBlurSamples: this.motionBlurSamplesSignal,
      motionBlurRadial: this.motionBlurRadialSignal,
      motionBlurSmart: this.motionBlurSmartSignal,
      motionBlurForAll: this.motionBlurForAllSignal,
      motionBlurShutter: this.motionBlurShutterSignal,
      motionBlurThreshold: this.motionBlurThresholdSignal,
      motionBlurMax: this.motionBlurMaxSignal,
    };
    for (const [k, sig] of Object.entries(map)) {
      const v = values[k];
      if (typeof v === "number" && Number.isFinite(v)) {
        sig.set(v);
      }
    }
  }

  /** Resets all effects and filters to neutral defaults. */
  reset(): void {
    this.bloomSignal.set(0);
    this.grainSignal.set(0);
    this.glitchSignal.set(0);
    this.vignetteSignal.set(0);
    this.blurSignal.set(0);
    this.chromaticSignal.set(0);
    this.saturationSignal.set(1);
    this.brightnessSignal.set(1);
    this.contrastSignal.set(1);
    this.grayscaleSignal.set(0);
    this.sepiaSignal.set(0);
    this.invertSignal.set(0);
    this.hueSignal.set(0);
    this.pixelateSignal.set(0);
    this.scanlinesSignal.set(0);
    this.posterizeSignal.set(0);
    this.barrelSignal.set(0);
    this.duotoneSignal.set(0);
    this.rgbShiftSignal.set(0);
    this.dissolveSignal.set(0);
    this.halftoneSignal.set(0);
    this.ditherSignal.set(0);
    this.outlineSignal.set(0);
    this.embossSignal.set(0);
    this.mirrorSignal.set(0);
    this.kaleidoscopeSignal.set(0);
    this.tileSignal.set(1);
    this.infiniteZoomSignal.set(0);
    this.motionBlurSignal.set(0);
    this.motionBlurAngleSignal.set(0);
    this.motionBlurSamplesSignal.set(12);
    this.motionBlurRadialSignal.set(0);
    this.motionBlurSmartSignal.set(1);
    this.motionBlurForAllSignal.set(0);
    this.motionBlurShutterSignal.set(18);
    this.motionBlurThresholdSignal.set(0.0008);
    this.motionBlurMaxSignal.set(1);
  }

  /** Returns `true` when at least one effect or filter differs from its neutral default. */
  hasActiveEffects(): boolean {
    return (
      this.bloomSignal.get() > 0.001 ||
      this.grainSignal.get() > 0.001 ||
      this.glitchSignal.get() > 0.001 ||
      this.vignetteSignal.get() > 0.001 ||
      this.blurSignal.get() > 0.001 ||
      this.chromaticSignal.get() > 0.001 ||
      Math.abs(this.saturationSignal.get() - 1) > 0.001 ||
      Math.abs(this.brightnessSignal.get() - 1) > 0.001 ||
      Math.abs(this.contrastSignal.get() - 1) > 0.001 ||
      this.grayscaleSignal.get() > 0.001 ||
      this.sepiaSignal.get() > 0.001 ||
      this.invertSignal.get() > 0.001 ||
      Math.abs(this.hueSignal.get()) > 0.01 ||
      this.pixelateSignal.get() > 0.001 ||
      this.scanlinesSignal.get() > 0.001 ||
      this.posterizeSignal.get() > 0.001 ||
      Math.abs(this.barrelSignal.get()) > 0.001 ||
      this.duotoneSignal.get() > 0.001 ||
      Math.abs(this.rgbShiftSignal.get()) > 0.001 ||
      this.dissolveSignal.get() > 0.001 ||
      this.halftoneSignal.get() > 0.001 ||
      this.ditherSignal.get() > 0.001 ||
      this.outlineSignal.get() > 0.001 ||
      this.embossSignal.get() > 0.001 ||
      this.mirrorSignal.get() > 0.001 ||
      this.kaleidoscopeSignal.get() > 1.5 ||
      this.motionBlurSignal.get() > 0.001 ||
      this.tileSignal.get() > 1.01 ||
      this.infiniteZoomSignal.get() > 0.001
    );
  }

  /** Composites `contentTex` masked by `maskTex` (`alpha`, `luma`, or `red`) onto the currently bound draw target. */
  static compositeMasked(
    ctx: GLContext,
    contentTex: WebGLTexture,
    maskTex: WebGLTexture,
    width: number,
    height: number,
    invertMask = false,
    maskChannel: "alpha" | "luma" | "red" = "alpha",
    preserveBlend = false,
  ): void {
    const gl = ctx.gl;
    const gpu = getPostGPU(ctx, width, height);
    gl.viewport(0, 0, width, height);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    if (!preserveBlend) {
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }

    const channelIndex = maskChannel === "luma" ? 1 : maskChannel === "red" ? 2 : 0;

    gpu.vao.bind();
    gpu.mask.use();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, contentTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, maskTex);
    gpu.mask.setUniforms({
      uContentTex: 0,
      uMaskTex: 1,
      uInvertMask: invertMask ? 1 : 0,
      uMaskChannel: channelIndex,
    });
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    // Unbind both texture units so FBO attachments can be safely redrawn next frame without feedback loops
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  private static velocityFx = new PostProcess();

  /** Applies per-object velocity-aligned motion blur onto the currently bound draw target. */
  static applyVelocityBlur(
    ctx: GLContext,
    sourceTex: WebGLTexture,
    width: number,
    height: number,
    strength: number,
    angleDeg: number,
    samples = 12,
  ): void {
    const fx = PostProcess.velocityFx;
    fx.motionBlurSignal.set(Math.max(0, Math.min(1, strength)));
    fx.motionBlurAngleSignal.set(angleDeg);
    fx.motionBlurSamplesSignal.set(Math.max(4, Math.min(32, Math.round(samples))));
    fx.motionBlurRadialSignal.set(0);
    fx.motionBlurSmartSignal.set(0);
    fx.apply(ctx, sourceTex, width, height, 0, true, true, false);
  }

  /** Runs the multi-pass separable post-processing & filter pipeline from `sourceTex`. */
  apply(
    ctx: GLContext,
    sourceTex: WebGLTexture,
    width: number,
    height: number,
    timeSeconds: number,
    highQuality = true,
    preserveAlpha = false,
    bindScreen = true,
    fxaa = false,
  ): void {
    const gl = ctx.gl;
    const callerFbo = bindScreen
      ? null
      : (gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null);

    const gpu = getPostGPU(ctx, width, height);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gpu.vao.bind();

    let baseTex = sourceTex;
    const blurAmt = this.blurSignal.get();
    const bloomAmt = this.bloomSignal.get();

    // 1. Separable 2-pass true Gaussian Blur
    if (highQuality && blurAmt > 0.001 && gpu.ping.ready && gpu.pong.ready) {
      const totalRadiusPx = Math.max(1.0, blurAmt * 26.0);
      const passes = totalRadiusPx > 14 ? 2 : 1;
      const passRadius = totalRadiusPx / Math.sqrt(passes);
      gpu.gauss.use();

      let currentSrc = sourceTex;
      for (let p = 0; p < passes; p++) {
        gpu.ping.bind();
        gl.viewport(0, 0, width, height);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, currentSrc);
        gpu.gauss.setUniforms({
          uTex: 0,
          uDir: [1 / Math.max(1, width), 0],
          uRadius: passRadius,
        });
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        gpu.pong.bind();
        gl.viewport(0, 0, width, height);
        gl.bindTexture(gl.TEXTURE_2D, gpu.ping.texture);
        gpu.gauss.setUniforms({
          uTex: 0,
          uDir: [0, 1 / Math.max(1, height)],
          uRadius: passRadius,
        });
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        currentSrc = gpu.pong.texture!;
      }
      baseTex = currentSrc;
    }

    // 2. Quarter-resolution 2-iteration separable Bloom
    let hasBloom = false;
    if (highQuality && bloomAmt > 0.001 && gpu.bloomPing.ready && gpu.bloomPong.ready) {
      const bw = gpu.bloomPing.width;
      const bh = gpu.bloomPing.height;
      const passRadius = Math.min(14.0, 6.0 + bloomAmt * 4.0);

      gpu.bloomPing.bind();
      gl.viewport(0, 0, bw, bh);
      gpu.bright.use();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, baseTex);
      gpu.bright.setUniforms({ uTex: 0, uThreshold: 0.22 });
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gpu.gauss.use();
      for (let p = 0; p < 2; p++) {
        gpu.bloomPong.bind();
        gl.viewport(0, 0, bw, bh);
        gl.bindTexture(gl.TEXTURE_2D, gpu.bloomPing.texture);
        gpu.gauss.setUniforms({
          uTex: 0,
          uDir: [1 / Math.max(1, bw), 0],
          uRadius: passRadius,
        });
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        gpu.bloomPing.bind();
        gl.viewport(0, 0, bw, bh);
        gl.bindTexture(gl.TEXTURE_2D, gpu.bloomPong.texture);
        gpu.gauss.setUniforms({
          uTex: 0,
          uDir: [0, 1 / Math.max(1, bh)],
          uRadius: passRadius,
        });
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }

      hasBloom = true;
    }

    // 3. Final composite
    gl.bindFramebuffer(gl.FRAMEBUFFER, bindScreen ? null : callerFbo);
    gl.viewport(0, 0, width, height);

    if (preserveAlpha) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    } else {
      gl.disable(gl.BLEND);
    }

    gpu.composite.use();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, baseTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, hasBloom ? gpu.bloomPing.texture : baseTex);
    gpu.composite.setUniforms({
      uTex: 0,
      uBloomTex: 1,
      uTime: timeSeconds,
      uBloom: bloomAmt,
      uGrain: this.grainSignal.get(),
      uGlitch: this.glitchSignal.get(),
      uVignette: this.vignetteSignal.get(),
      uChromatic: this.chromaticSignal.get(),
      uSaturation: this.saturationSignal.get(),
      uBrightness: this.brightnessSignal.get(),
      uContrast: this.contrastSignal.get(),
      uGrayscale: this.grayscaleSignal.get(),
      uSepia: this.sepiaSignal.get(),
      uInvert: this.invertSignal.get(),
      uHue: this.hueSignal.get(),
      uPixelate: this.pixelateSignal.get(),
      uScanlines: this.scanlinesSignal.get(),
      uPosterize: this.posterizeSignal.get(),
      uBarrel: this.barrelSignal.get(),
      uDuotone: this.duotoneSignal.get(),
      uRgbShift: this.rgbShiftSignal.get(),
      uDissolve: this.dissolveSignal.get(),
      uHalftone: this.halftoneSignal.get(),
      uDither: this.ditherSignal.get(),
      uOutline: this.outlineSignal.get(),
      uEmboss: this.embossSignal.get(),
      uMirror: this.mirrorSignal.get(),
      uKaleidoscope: this.kaleidoscopeSignal.get(),
      uTile: this.tileSignal.get(),
      uInfiniteZoom: this.infiniteZoomSignal.get(),
      uMotionBlur: this.motionBlurSmartSignal.get() > 0.5 ? 0 : this.motionBlurSignal.get(),
      uMotionBlurAngle: this.motionBlurAngleSignal.get(),
      uMotionBlurSamples: this.motionBlurSamplesSignal.get(),
      uMotionBlurRadial: this.motionBlurRadialSignal.get(),
      uFxaa: fxaa ? 1 : 0,
      uTexelSize: [1 / Math.max(1, width), 1 / Math.max(1, height)],
      uHasBloom: hasBloom ? 1 : 0,
      uPreserveAlpha: preserveAlpha ? 1 : 0,
    });

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    // Unbind both texture units so FBO attachments can be safely redrawn next frame without feedback loops
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }
}
