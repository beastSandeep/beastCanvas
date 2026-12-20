import {
  all,
  createSignal,
  Easing,
  makeScene,
  Rect,
  Txt,
  waitFor,
  waitUntil,
  write,
} from "beast-canvas";
import blackholeShader from "./shaders/blackhole.glsl?raw";

export default makeScene("black-hole", function* (scene) {
  scene.background("#000000");

  // Subtle bloom complementing the shader's own Haze & GasDisc
  scene.effects.bloom(0.05, 0.25);
  scene.effects.vignette(0.22);

  // Camera & simulation signals matching the provided Shadertoy camera
  const yaw = createSignal(1.0);
  const pitch = createSignal(0.06);
  const warp = createSignal(5.0);
  const exposure = createSignal(0.6);

  // Fullscreen raymarched Gargantua black hole
  const blackHole = new Rect({
    name: "black-hole",
    width: 1920,
    height: 1080,
    renderOrder: -10,
    shaders: {
      fragment: blackholeShader,
      uniforms: {
        uYaw: () => yaw(),
        uPitch: () => pitch(),
        uWarp: () => warp(),
        uSpeed: 0.06,
        uExposure: () => exposure(),
      },
    },
  });

  // Minimal cinematic title overlay (top-left)
  const title = new Txt({
    name: "title",
    text: "GARGANTUA",
    x: -660,
    y: 420,
    fontSize: 44,
    fontWeight: 700,
    fill: "#f8fafc",
    stroke: "#fde68a",
    opacity: 0.92,
  });

  const subtitle = new Txt({
    name: "subtitle",
    text: "Gravitational Lensing  •  WebGL2 Raymarcher  •  Separable Bloom",
    x: -565,
    y: 368,
    fontSize: 18,
    fontWeight: 500,
    fill: "rgba(253, 230, 138, 0.72)",
    opacity: 0,
  });

  scene.add(blackHole, title, subtitle);

  // Act 1: Title reveal & slow cinematic drift
  yield yaw(1.35, 8.0, Easing.easeInOutCubic);
  yield pitch(0.09, 4.0, Easing.easeInOutCubic).to(0.05, 4.0, Easing.easeInOutCubic);
  yield write(title, undefined, 1.4, Easing.easeInOutCubic);
  yield* subtitle.opacityTo(1, 0.9);
  yield* waitFor(1.2);

  // Act 2: Gentle warp & exposure pulse
  yield* waitUntil("warp-peak");
  yield* all(
    warp(5.4, 1.6, Easing.easeInOutCubic),
    exposure(0.7, 1.6, Easing.easeInOutCubic),
    scene.effects.bloom(0.08, 1.2).to(0.05, 1.2),
  );
  yield* waitFor(0.8);

  // Act 3: Settle back into serene orbit
  yield* all(
    warp(5.0, 1.8, Easing.easeInOutCubic),
    exposure(0.6, 1.8, Easing.easeInOutCubic),
    title.opacityTo(0.28, 1.4),
    subtitle.opacityTo(0.22, 1.4),
  );
  yield* waitFor(0.8);
});
