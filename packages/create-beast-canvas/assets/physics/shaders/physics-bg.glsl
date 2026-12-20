#version 300 es
precision highp float;

uniform float uPhase;

float topologize(float noise) {
  float smoothFloor = noise * 12.0;
  vec2 fracU = vec2(smoothFloor, fwidth(smoothFloor) * 1.3);
  fracU.x = fract(fracU.x);
  fracU += (1.0 - 2.0 * fracU) * step(fracU.y, fracU.x);
  smoothFloor = smoothFloor - clamp(1.0 - fracU.x / max(fracU.y, 1e-5), 0.0, 1.0);
  return noise * 0.25 + smoothFloor * 0.75 / 11.0;
}

vec3 hash33(vec3 p) {
  p = vec3(
    dot(p, vec3(127.1, 311.7, 74.7)),
    dot(p, vec3(269.5, 183.3, 246.1)),
    dot(p, vec3(113.5, 271.9, 124.6))
  );
  return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}

float tetraNoise(vec2 o, float t) {
  vec3 p = vec3(o.x + 0.03 * t, o.y + 0.015 * t, 0.02 * t);
  vec3 i = floor(p + dot(p, vec3(0.33333, 0.33333, 0.33333)));
  p -= i - dot(i, vec3(0.16666, 0.16666, 0.16666));
  vec3 i1 = step(p.yzx, p);
  vec3 i2 = max(i1, 1.0 - i1.zxy);
  i1 = min(i1, 1.0 - i1.zxy);
  vec3 p1 = p - i1 + 0.16666;
  vec3 p2 = p - i2 + 0.33333;
  vec3 p3 = p - 0.5;
  vec4 v = max(0.5 - vec4(dot(p, p), dot(p1, p1), dot(p2, p2), dot(p3, p3)), 0.0);
  vec4 d = vec4(
    dot(p, hash33(i)),
    dot(p1, hash33(i + i1)),
    dot(p2, hash33(i + i2)),
    dot(p3, hash33(i + 1.0))
  );
  return clamp(dot(d, v * v * v * 8.0) * 1.732 + 0.5, 0.0, 1.0);
}

void main() {
  float t = time + uPhase * 4.0;
  vec2 fragCoord = screenUV * resolution;
  vec2 p = (fragCoord.xy * 2.5 - resolution.xy) / (resolution.y * 0.5 + resolution.x * 0.5);
  vec2 e = vec2(10.0 / max(resolution.y + resolution.x, 1.0), 0.0);

  float fxl = topologize(tetraNoise(p + e.xy, t));
  float fxr = topologize(tetraNoise(p - e.xy, t));
  float fyu = topologize(tetraNoise(p + e.yx, t));
  float fyd = topologize(tetraNoise(p - e.yx, t));

  float weight = clamp((max(abs(fxl - fxr), abs(fyu - fyd)) - 0.01) * 12.0, 0.0, 1.0);
  vec3 base = vec3(0.032, 0.042, 0.068);
  vec3 contour = vec3(0.068, 0.098, 0.148);
  outColor = vec4(mix(base, contour, weight), 1.0);
}
