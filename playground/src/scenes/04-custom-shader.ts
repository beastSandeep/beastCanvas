import {
  all,
  Circle,
  Color,
  makeScene,
  Rect,
  Txt,
  waitFor,
} from "beast-canvas";
import waveShader from "./shaders/wave.glsl?raw";

const invertShader = /* glsl */ `#version 300 es
precision highp float;

void main() {
  vec4 c = texture(sourceTexture, sourceUV);
  if (c.a <= 0.001) discard;
  outColor = vec4(1.0 - c.rgb, c.a);
}
`;

export default makeScene("custom-shader", function* (scene) {
  scene.background("#0c0f18");

  const title = new Txt({
    name: "title",
    text: "Custom Shaders · Masking · Blend Modes",
    y: 410,
    fontSize: 44,
    fontWeight: 700,
    fill: "#f8fafc",
  });

  // 1. Circle with custom external GLSL file (`wave.glsl?raw`) + custom uniforms
  const shaderOrb = new Circle({
    name: "shader-orb",
    x: -460,
    y: 0,
    radius: 170,
    fill: "#20b2aa",
    shaders: {
      fragment: waveShader,
      uniforms: {
        uSpeed: 4.5,
        uTint: Color.hex("#ec4899"),
      },
    },
  });

  const lbl1 = new Txt({
    name: "lbl-wave",
    text: "wave.glsl + uniforms",
    x: -460,
    y: -225,
    fontSize: 24,
    fill: "#94a3b8",
  });

  // 2. Rect with simple inline invert shader
  const invertCard = new Rect({
    name: "invert-card",
    x: 0,
    y: 0,
    width: 280,
    height: 220,
    radius: 28,
    fill: Color.linear({
      angle: 135,
      stops: [
        { offset: 0, color: "#f97316" },
        { offset: 1, color: "#3b82f6" },
      ],
    }),
    shaders: invertShader,
  });

  const lbl2 = new Txt({
    name: "lbl-invert",
    text: "inline invert shader",
    x: 0,
    y: -225,
    fontSize: 24,
    fill: "#94a3b8",
  });

  // 3. Animated FBO Alpha Mask + additive blend glow
  const maskLens = new Circle({ name: "mask-lens", x: 340, y: 0, radius: 110 });
  const maskedCard = new Rect({
    name: "masked-card",
    x: 470,
    y: 0,
    width: 320,
    height: 240,
    radius: 24,
    fill: Color.linear({
      angle: 45,
      stops: [
        { offset: 0, color: "#38bdf8" },
        { offset: 0.5, color: "#a855f7" },
        { offset: 1, color: "#f43f5e" },
      ],
    }),
    mask: maskLens,
  });

  const lbl3 = new Txt({
    name: "lbl-mask",
    text: "mask: lens",
    x: 470,
    y: -225,
    fontSize: 24,
    fill: "#94a3b8",
  });

  scene.add(title, shaderOrb, lbl1, invertCard, lbl2, maskedCard, lbl3);

  yield* all(
    maskLens.position.x(600, 1.8).to(340, 1.8),
    invertCard.rotation.z(180, 2.4).to(0, 1.2),
    shaderOrb.fx.bloom(0.55, 1.2).to(0.15, 1.2),
  );
  yield* waitFor(0.8);
});
