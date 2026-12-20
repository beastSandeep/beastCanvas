import {
  all,
  BezierCurve,
  Circle,
  Color,
  createSignal,
  Cube,
  Easing,
  GridFloor,
  Group,
  Line,
  makeScene,
  popIn,
  Txt,
  typewriter,
  waitFor,
  waitUntil,
} from "beast-canvas";

export default makeScene("shader-fx-lab", function* (scene) {
  scene.background("#080b14");

  const energy = createSignal(0);

  // 3D perspective floor
  const floor = new GridFloor({
    name: "grid-floor",
    y: -260,
    size: 4600,
    cellSize: 80,
    majorEvery: 4,
  });

  // Hero orbiting 3D rig
  const rig = new Group({ name: "orbital-rig", x: 0, y: 20, z: 0 });

  const core = new Cube({
    name: "core-cube",
    size: 190,
    rotationX: 22,
    rotationY: 36,
    fill: Color.linear({
      angle: 135,
      stops: [
        { offset: 0, color: "#6366f1" },
        { offset: 0.5, color: "#a855f7" },
        { offset: 1, color: "#ec4899" },
      ],
    }),
    stroke: "#f5d0fe",
    lineWidth: 2,
  });

  const satA = new Cube({
    name: "sat-cyan",
    x: -340,
    y: 70,
    z: 90,
    size: 92,
    rotationX: 35,
    rotationY: 18,
    fill: Color.linear({
      angle: 45,
      stops: [
        { offset: 0, color: "#06b6d4" },
        { offset: 1, color: "#3b82f6" },
      ],
    }),
    stroke: "#e0f2fe",
    lineWidth: 2,
  });

  const satB = new Cube({
    name: "sat-amber",
    x: 340,
    y: -50,
    z: -80,
    size: 100,
    rotationX: -24,
    rotationY: 50,
    fill: Color.linear({
      angle: 90,
      stops: [
        { offset: 0, color: "#f59e0b" },
        { offset: 1, color: "#ef4444" },
      ],
    }),
    stroke: "#fef3c7",
    lineWidth: 2,
  });

  rig.add(core, satA, satB);

  // Energy Bezier ribbons connecting satellites to core
  const ribbonL = new BezierCurve({
    name: "ribbon-left",
    z: -180,
    renderOrder: -1,
    p0: [-520, 140],
    p1: [-280, 290],
    p2: [-160, -140],
    p3: [0, 20],
    stroke: () => Color.lerp("#38bdf8", "#f472b6", energy()),
    lineWidth: 6,
    segments: 80,
  });

  const ribbonR = new BezierCurve({
    name: "ribbon-right",
    z: -180,
    renderOrder: -1,
    p0: [0, 20],
    p1: [190, 230],
    p2: [310, -240],
    p3: [540, -110],
    stroke: () => Color.lerp("#fbbf24", "#a855f7", energy()),
    lineWidth: 6,
    segments: 80,
  });

  // Polyline telemetry frame
  const hudLine = new Line({
    name: "telemetry-line",
    points: [
      [-800, 390],
      [-520, 390],
      [-460, 340],
      [460, 340],
      [520, 390],
      [800, 390],
    ],
    start: 0,
    end: 0,
    stroke: "#38bdf8",
    lineWidth: 3,
    lineDash: [20, 10],
  });

  const pulseHalo = new Circle({
    name: "halo",
    radius: () => 220 + energy() * 90,
    fill: "rgba(99, 102, 241, 0.08)",
    stroke: () => Color.lerp("#38bdf8", "#ec4899", energy()),
    lineWidth: 3,
    renderOrder: -1,
  });

  const headline = new Txt({
    name: "fx-title",
    text: "",
    y: 410,
    fontSize: 48,
    fontWeight: 700,
    fill: "#f8fafc",
    stroke: "#090d1a",
    lineWidth: 2,
  });

  const readout = new Txt({
    name: "fx-readout",
    text: () => `ENERGY ${(energy() * 100).toFixed(0)}%  •  WEBGL2 POST-FX`,
    y: -365,
    fontSize: 24,
    fontWeight: 600,
    fill: "#94a3b8",
  });

  scene.add(floor, pulseHalo, ribbonL, ribbonR, rig, hudLine, headline, readout);

  // Act 1: Clean boot + bloom ramp
  yield typewriter(headline, "WebGL2 FBO & Post-Processing", 1.1);
  yield hudLine.endTo(1, 1.2);
  yield* all(
    popIn(core, 0.6),
    popIn(satA, 0.65),
    popIn(satB, 0.7),
    scene.effects.vignette(0.5, 0.8),
  );

  // Act 2: Orbital energy surge with Bloom + Chromatic
  yield* all(
    rig.rotation.y(180, 2.2, Easing.easeInOutCubic),
    core.rotation.x(200, 2.2),
    satA.rotation.z(360, 2.2),
    satB.rotation.z(-360, 2.2),
    energy(1, 1.4).to(0.25, 0.8),
    scene.effects.bloom(0.95, 1.2).to(0.35, 1.0),
    scene.effects.chromatic(0.45, 1.1).to(0.08, 1.1),
  );

  // Act 3: Glitch + Film Grain drop marker
  yield* waitUntil("glitch-drop");
  yield* all(
    scene.effects.glitch(0.85, 0.4).to(0, 0.5),
    scene.effects.grain(0.55, 0.35).to(0.12, 0.55),
    scene.effects.chromatic(0.7, 0.3).to(0, 0.6),
    rig.rotation.y(360, 1.2, Easing.easeOutCubic),
  );

  yield* all(
    scene.effects.bloom(0.15, 0.6),
    scene.effects.grain(0, 0.6),
    waitFor(0.6),
  );
});
