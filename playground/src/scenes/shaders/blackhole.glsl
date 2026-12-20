#version 300 es
precision highp float;

// Faithful port of the user's provided Shadertoy black hole shader.

uniform float uYaw;
uniform float uPitch;
uniform float uWarp;
uniform float uSpeed;
uniform float uExposure;

#define ITERATIONS 160
const float pi = 3.14159265;
const vec3 MainColor = vec3(1.0);

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

// Procedural 3D noise replacing Shadertoy's iChannel0 texture lookup
float noise(in vec3 x) {
  vec3 p = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);

  float n000 = hash31(p + vec3(0.0, 0.0, 0.0));
  float n100 = hash31(p + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(p + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(p + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(p + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(p + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(p + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(p + vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);

  return -1.0 + 2.0 * mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
}

float saturate(float x) {
  return clamp(x, 0.0, 1.0);
}

vec3 saturate(vec3 x) {
  return clamp(x, vec3(0.0), vec3(1.0));
}

float rand(vec2 coord) {
  return saturate(fract(sin(dot(coord, vec2(12.9898, 78.223))) * 43758.5453));
}

float pcurve(float x, float a, float b) {
  float xc = clamp(x, 0.0001, 0.9999);
  float k = pow(a + b, a + b) / (pow(a, a) * pow(b, b));
  return k * pow(xc, a) * pow(1.0 - xc, b);
}

float atan2_custom(float y, float x) {
  if (x > 0.0) return atan(y / x);
  if (x == 0.0) {
    if (y > 0.0) return pi / 2.0;
    if (y < 0.0) return -pi / 2.0;
    return 0.0;
  }
  return y >= 0.0 ? atan(y / x) + pi : atan(y / x) - pi;
}

float sdTorus(vec3 p, vec2 t) {
  vec2 q = vec2(length(p.xz) - t.x, p.y);
  return length(q) - t.y;
}

void Haze(inout vec3 color, vec3 pos, float alpha) {
  vec2 t = vec2(1.0, 0.01);
  float torusDist = abs(sdTorus(pos + vec3(0.0, -0.05, 0.0), t));
  float bloomDisc = 1.0 / (pow(torusDist, 2.0) + 0.001);
  vec3 col = MainColor;
  bloomDisc *= length(pos) < 1.02 ? 0.0 : 1.0;

  color += col * bloomDisc * (2.9 / float(ITERATIONS)) * (1.0 - alpha);
}

void GasDisc(inout vec3 color, inout float alpha, vec3 pos) {
  float discRadius = 3.2;
  float discWidth = 5.3;
  float discInner = discRadius - discWidth * 0.5;

  vec3 origin = vec3(0.0);
  vec3 discNormal = normalize(vec3(0.0, 1.0, 0.0));
  float discThickness = 0.1;

  float distFromCenter = distance(pos, origin);
  float distFromDisc = dot(discNormal, pos - origin);

  float radialGradient = 1.0 - saturate((distFromCenter - discInner) / discWidth * 0.5);
  float coverage = pcurve(radialGradient, 4.0, 0.9);

  discThickness *= max(radialGradient, 0.001);
  coverage *= saturate(1.0 - abs(distFromDisc) / discThickness);

  vec3 dustColorLit = MainColor;
  float dustGlow = 1.0 / (pow(max(1.0 - radialGradient, 0.0), 2.0) * 290.0 + 0.002);
  vec3 dustColor = dustColorLit * dustGlow * 8.2;

  coverage = saturate(coverage * 0.7);

  float fade = pow(abs(distFromCenter - discInner) + 0.4, 4.0) * 0.04;
  float bloomFactor = 1.0 / (pow(distFromDisc, 2.0) * 40.0 + fade + 0.00002);
  vec3 b = dustColorLit * pow(bloomFactor, 1.5);

  b *= mix(vec3(1.7, 1.1, 1.0), vec3(0.5, 0.6, 1.0), vec3(pow(radialGradient, 2.0)));
  b *= mix(vec3(1.7, 0.5, 0.1), vec3(1.0), vec3(pow(radialGradient, 0.5)));

  dustColor = mix(dustColor, b * 150.0, saturate(1.0 - coverage));
  coverage = saturate(coverage + bloomFactor * bloomFactor * 0.1);

  if (coverage < 0.01) {
    return;
  }

  vec3 radialCoords;
  radialCoords.x = distFromCenter * 1.5 + 0.55;
  radialCoords.y = atan2_custom(-pos.x, -pos.z) * 1.5;
  radialCoords.z = distFromDisc * 1.5;
  radialCoords *= 0.95;

  float speed = uSpeed;

  float noise1 = 1.0;
  vec3 rc = radialCoords;
  rc.y += time * speed;
  noise1 *= noise(rc * 3.0) * 0.5 + 0.5;
  rc.y -= time * speed;
  noise1 *= noise(rc * 6.0) * 0.5 + 0.5;
  rc.y += time * speed;
  noise1 *= noise(rc * 12.0) * 0.5 + 0.5;
  rc.y -= time * speed;
  noise1 *= noise(rc * 24.0) * 0.5 + 0.5;

  float noise2 = 2.0;
  rc = radialCoords + 30.0;
  noise2 *= noise(rc * 3.0) * 0.5 + 0.5;
  rc.y += time * speed;
  noise2 *= noise(rc * 6.0) * 0.5 + 0.5;
  rc.y -= time * speed;
  noise2 *= noise(rc * 12.0) * 0.5 + 0.5;
  rc.y += time * speed;
  noise2 *= noise(rc * 24.0) * 0.5 + 0.5;
  rc.y -= time * speed;
  noise2 *= noise(rc * 48.0) * 0.5 + 0.5;

  dustColor *= noise1 * 0.998 + 0.002;
  coverage *= noise2;

  float streak = pow(max(0.0, noise(vec3(radialCoords.y * 0.9 + time * speed * 0.5, radialCoords.x * 4.5, 0.0)) * 0.5 + 0.5), 2.0) * 3.2;
  dustColor *= streak;

  coverage = saturate(coverage * 1200.0 / float(ITERATIONS));
  dustColor = max(vec3(0.0), dustColor);

  coverage *= pcurve(radialGradient, 4.0, 0.9);

  color = (1.0 - alpha) * dustColor * coverage + color;
  alpha = (1.0 - alpha) * coverage + alpha;
}

vec3 rotate(vec3 p, float x, float y, float z) {
  mat3 matx = mat3(
    1.0, 0.0, 0.0,
    0.0, cos(x), sin(x),
    0.0, -sin(x), cos(x)
  );
  mat3 maty = mat3(
    cos(y), 0.0, -sin(y),
    0.0, 1.0, 0.0,
    sin(y), 0.0, cos(y)
  );
  mat3 matz = mat3(
    cos(z), sin(z), 0.0,
    -sin(z), cos(z), 0.0,
    0.0, 0.0, 1.0
  );
  p = matx * p;
  p = matz * p;
  p = maty * p;
  return p;
}

void RotateCamera(inout vec3 eyevec, inout vec3 eyepos) {
  vec3 angle = vec3(uPitch, uYaw, -0.45);
  eyevec = rotate(eyevec, angle.x, angle.y, angle.z);
  eyepos = rotate(eyepos, angle.x, angle.y, angle.z);
}

void WarpSpace(inout vec3 eyevec, inout vec3 raypos) {
  vec3 origin = vec3(0.0);
  float singularityDist = distance(raypos, origin);
  float warpFactor = 1.0 / (pow(singularityDist, 2.0) + 0.000001);
  vec3 singularityVector = normalize(origin - raypos);
  eyevec = normalize(eyevec + singularityVector * warpFactor * uWarp / float(ITERATIONS));
}

void main() {
  vec2 uv = screenUV;
  float aspect = resolution.x / max(resolution.y, 1.0);

  vec3 eyevec = normalize(vec3((uv * 2.0 - 1.0) * vec2(aspect, 1.0), 6.0));
  vec3 eyepos = vec3(-0.45, 0.0, -10.0);

  const float far = 15.0;
  RotateCamera(eyevec, eyepos);

  vec3 color = vec3(0.0);
  float dither = rand(uv + fract(time * 0.13)) * 1.2;

  float alpha = 0.0;
  vec3 raypos = eyepos + eyevec * dither * far / float(ITERATIONS);
  for (int i = 0; i < ITERATIONS; i++) {
    WarpSpace(eyevec, raypos);
    raypos += eyevec * far / float(ITERATIONS);
    if (length(raypos) < 0.95) {
      break;
    }
    GasDisc(color, alpha, raypos);
    Haze(color, raypos, alpha);
  }

  color *= uExposure;
  color = max(color, vec3(0.0));
  color = pow(color, vec3(1.5));
  color = color / (1.0 + color);
  color = pow(color, vec3(1.0 / 1.5));

  color = mix(color, color * color * (3.0 - 2.0 * color), vec3(1.0));
  color = pow(color, vec3(1.3, 1.20, 1.0));
  color = saturate(color * 1.01);

  outColor = vec4(color, 1.0);
}
