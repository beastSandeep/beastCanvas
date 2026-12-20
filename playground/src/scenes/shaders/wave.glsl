#version 300 es
precision highp float;

uniform float uSpeed;
uniform vec4 uTint;

void main() {
  vec4 src = texture(sourceTexture, sourceUV);
  if (src.a <= 0.001) discard;

  float w = 0.5 + 0.5 * sin(sourceUV.x * 24.0 + sourceUV.y * 16.0 - time * uSpeed);
  float shimmer = 0.5 + 0.5 * cos(sourceUV.y * 30.0 + time * (uSpeed * 0.7));
  vec3 col = mix(src.rgb, uTint.rgb, w * 0.65) + shimmer * 0.14;
  outColor = vec4(col, src.a);
}
