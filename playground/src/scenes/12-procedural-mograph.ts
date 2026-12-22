import {
  Circle,
  CircleField,
  CustomField,
  Driver,
  FieldStack,
  Grid,
  makeScene,
  NoiseField,
  Null,
  play,
  Rect,
  Txt,
  WaveField,
} from "beast-canvas";

export default makeScene("procedural-mograph", function* (scene) {
  scene.background("#0b1222");
  scene.effects.vignette(0.2);

  const title = new Txt({
    name: "title",
    text: "Procedural MoGraph  •  Smooth Null Interaction",
    y: 445,
    fontSize: 32,
    fontWeight: 800,
    fill: "#e2e8f0",
  });

  // 1. Invisible Null controller driving a smooth CircleField
  const control = new Null({ name: "field-control" });
  const controlDot = new Circle({
    name: "control-indicator",
    radius: 14,
    fill: "#f472b6",
    stroke: "#f8fafc",
    lineWidth: 2,
    z: 10,
  });
  control.add(controlDot);

  // 2. Grid Cloner (18 × 11 = 198 rounded rects)
  const grid = new Grid({
    name: "mograph-grid",
    rows: 11,
    columns: 18,
    gapX: 66,
    gapY: 60,
    createItem: () =>
      new Rect({
        width: 30,
        height: 30,
        radius: 8,
        fill: "#1e3a5f",
        stroke: "#38bdf8",
        lineWidth: 1,
        opacity: 0.72,
      }),
  });

  // 3. Fields with smooth falloff & seamless looping
  const duration = 8;

  const radialField = new CircleField({
    target: control,
    radius: 340,
    falloff: "easeInOut",
  });

  const waveField = new WaveField({
    mode: "radial",
    wavelength: 240,
    speed: 0.5,
    dampingRadius: 960,
    falloff: "smooth",
  });

  const noiseField = new NoiseField({
    scale: 0.004,
    speed: 0.35,
    loopPeriod: duration,
    octaves: 2,
    seed: 42,
    falloff: "smooth",
  });

  const rippleField = new CustomField({
    sample: (pos, ctx) => {
      const dx = pos.x - control.position.x();
      const dy = pos.y - control.position.y();
      const d = Math.hypot(dx, dy);
      const env = Math.max(0, 1 - d / 520);
      return (Math.sin(d * 0.022 - ctx.time * Math.PI * 1.5) * 0.5 + 0.5) * env * env;
    },
    falloff: "smooth",
  });

  // Combine ambient wave + seamless noise + strong Null proximity
  const ambientField = new FieldStack()
    .add(waveField, 0.45)
    .multiply(noiseField, 0.85)
    .add(radialField, 0.9);

  // 4. Stacked effects evaluated deterministically from base properties
  grid.addEffect({
    field: ambientField,
    scale: 1.45,
    color: "#38bdf8",
    opacity: 0.92,
    blend: "replace",
  });

  // Smooth Null interaction: gentle magnetic parting so rects never touch the center circle
  grid.addEffect({
    field: radialField,
    color: "#f472b6",
    opacity: 1,
    strength: 0.95,
    blend: "replace",
    apply: (item, strength) => {
      const dx = item.basePosition.x - control.position.x();
      const dy = item.basePosition.y - control.position.y();
      const dist = Math.hypot(dx, dy);

      // Soft denominator eliminates center singularity when Null crosses directly over an item
      const safeDist = Math.hypot(dist, 36);
      const nx = dx / safeDist;
      const ny = dy / safeDist;

      // Push items smoothly outside the circle's visual clearance zone so they never touch
      const clearance = 84;
      const push = strength * 42 + Math.max(0, clearance - dist) * 0.95;
      item.position.x += nx * push;
      item.position.y += ny * push;

      // Smoothly lift scale & softly orient toward the Null controller
      const smoothS = strength * strength * (3 - 2 * strength);
      item.scale.x += smoothS * 0.3;
      item.scale.y += smoothS * 0.3;
      item.rotation.z = ((Math.atan2(dy, dx) * 180) / Math.PI) * smoothS * 0.35;
    },
  });

  // Subtle trailing ripple expanding from the Null controller
  grid.addEffect({
    field: rippleField,
    scale: 0.22,
    strength: 0.65,
    blend: "add",
  });

  // 5. Property Driver linking Null X position -> indicator bar scale
  const meterBar = new Rect({
    name: "driver-meter",
    y: -420,
    width: 320,
    height: 12,
    radius: 6,
    fill: "#38bdf8",
  });
  const barDriver = new Driver({
    source: () => control.position.x(),
    map: (x) => 0.35 + ((x + 480) / 960) * 1.4,
    target: (s) => meterBar.scale.x(s),
  });

  scene.add(title, grid, control, meterBar);

  // Animate ONLY the Null controller! The Grid auto-evaluates every frame!
  yield* play(duration, (t, p) => {
    const phase = p * Math.PI * 2;
    control.position.set(Math.sin(phase) * 440, Math.sin(phase * 2) * 190, 0);
    barDriver.evaluate({ time: t, frame: Math.round(t * 60), fps: 60, deltaTime: 1 / 60, width: 1920, height: 1080 });
  });
});
