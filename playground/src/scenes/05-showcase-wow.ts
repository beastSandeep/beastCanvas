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
  Light,
  Line,
  makeScene,
  popIn,
  Rect,
  Txt,
  waitFor,
  waitUntil,
  write,
} from "beast-canvas";

export default makeScene("showcase-wow", function* (scene) {
  scene.background("#060913");
  scene.effects.vignette(0.38);

  // --- Soft Ambient WebGL2 Point Lights (no cones) ---
  const lightCyan = new Light({
    name: "light-cyan",
    kind: "point",
    x: -460,
    y: 120,
    z: -240,
    radius: 680,
    intensity: 0.58,
    color: "#38bdf8",
    falloff: 2.1,
    showBulb: false,
  });

  const lightViolet = new Light({
    name: "light-violet",
    kind: "point",
    x: 460,
    y: -100,
    z: -240,
    radius: 680,
    intensity: 0.52,
    color: "#a78bfa",
    falloff: 2.1,
    showBulb: false,
  });

  scene.add(lightCyan, lightViolet);

  // =========================================================================
  // ACT 1: REACTIVE CIRCLE (Full Stage)
  // =========================================================================
  const radius = createSignal(1.2);
  const maxRadius = 3.0;
  const maxArea = Math.PI * maxRadius * maxRadius;
  const circumference = createSignal(() => 2 * Math.PI * radius());
  const area = createSignal(() => Math.PI * radius() * radius());
  const radiusFrac = createSignal(() => (radius() - 1.2) / (maxRadius - 1.2));
  const ringColor = () => Color.lerp("#38bdf8", "#f472b6", radiusFrac());

  const circleCx = -210;
  const circleCy = -10;
  const pxScale = 76;

  const circleHeading = new Txt({
    name: "circle-heading",
    text: "Reactive Geometry",
    y: 380,
    fontSize: 56,
    fontWeight: 800,
    fill: "#f8fafc",
    stroke: "#7dd3fc",
    fillOpacity: 0,
    strokeProgress: 0,
  });

  const maxRefRing = new Circle({
    name: "geo-max-ref",
    x: circleCx,
    y: circleCy,
    radius: maxRadius * pxScale,
    fill: "rgba(56, 189, 248, 0.04)",
    stroke: "rgba(148, 163, 184, 0.28)",
    lineWidth: 2,
    opacity: 0,
  });

  const circle = new Circle({
    name: "geo-circle",
    x: circleCx,
    y: circleCy,
    radius: () => radius() * pxScale,
    fill: ringColor,
    stroke: "rgba(255, 255, 255, 0.45)",
    lineWidth: 4,
    opacity: 0,
  });

  const radiusLine = new Line({
    name: "geo-radius-line",
    from: () => [circle.position.x(), circle.position.y()],
    to: () => [circle.right().x, circle.position.y()],
    lineDash: [14, 10],
    startArrow: true,
    endArrow: true,
    endOffset: 7,
    stroke: "#0b1120",
    lineWidth: 5,
    opacity: 0,
  });

  const centerDot = new Circle({
    name: "geo-center-dot",
    x: circleCx,
    y: circleCy,
    radius: 8,
    fill: "#f8fafc",
    opacity: 0,
  });

  const edgeDot = new Circle({
    name: "geo-edge-dot",
    x: () => circle.right().x,
    y: circleCy,
    radius: 9,
    fill: "#f8fafc",
    stroke: "#0f172a",
    lineWidth: 2,
    opacity: 0,
  });

  const rInlineTxt = new Txt({
    name: "geo-r-inline",
    text: () => `r = ${radius().toFixed(2)}`,
    x: () => (circle.position.x() + circle.right().x) * 0.5,
    y: circleCy + 30,
    fontSize: 28,
    fontWeight: 800,
    fill: "#0f172a",
    opacity: 0,
  });

  // Clean right-side telemetry column
  const colX = 340;
  const rTxt = new Txt({
    name: "geo-r-txt",
    text: () => `r = ${radius().toFixed(2)}`,
    x: colX,
    y: 110,
    fontSize: 56,
    fontWeight: 700,
    fill: "#f8fafc",
    opacity: 0,
  });

  const cTxt = new Txt({
    name: "geo-c-txt",
    text: () => `C = ${circumference().toFixed(2)}`,
    x: colX,
    y: 30,
    fontSize: 44,
    fontWeight: 600,
    fill: "#cbd5e1",
    opacity: 0,
  });

  const aTxt = new Txt({
    name: "geo-a-txt",
    text: () => `A = ${area().toFixed(2)}`,
    x: colX,
    y: -55,
    fontSize: 60,
    fontWeight: 800,
    fill: ringColor,
    opacity: 0,
  });

  const barTrack = new Rect({
    name: "geo-bar-track",
    x: colX,
    y: -140,
    width: 340,
    height: 16,
    radius: 8,
    fill: "rgba(148, 163, 184, 0.22)",
    opacity: 0,
  });

  const barFill = new Line({
    name: "geo-bar-fill",
    from: [colX - 170, -140],
    to: () => [colX - 170 + Math.max(16, 340 * (area() / maxArea)), -140],
    stroke: ringColor,
    lineWidth: 16,
    opacity: 0,
  });

  scene.add(
    circleHeading,
    maxRefRing,
    circle,
    radiusLine,
    centerDot,
    edgeDot,
    rInlineTxt,
    rTxt,
    cTxt,
    aTxt,
    barTrack,
    barFill,
  );

  // Entrance
  yield write(circleHeading, undefined, 1.5, Easing.easeInOutCubic);
  yield* all(
    maxRefRing.opacityTo(1, 0.45),
    circle.opacityTo(1, 0.5),
    radiusLine.opacityTo(1, 0.5),
    centerDot.opacityTo(1, 0.4),
    edgeDot.opacityTo(1, 0.4),
    rInlineTxt.opacityTo(1, 0.45),
    rTxt.opacityTo(1, 0.45),
    cTxt.opacityTo(1, 0.45),
    aTxt.opacityTo(1, 0.45),
    barTrack.opacityTo(1, 0.45),
    barFill.opacityTo(1, 0.45),
  );

  // Smooth reactive growth -> settle -> pulse
  yield* radius(maxRadius, 2.2, Easing.easeInOutCubic).to(1.85, 1.4, Easing.easeInOutCubic);
  yield* waitFor(0.35);

  // Clean fade out of Act 1
  yield* all(
    circleHeading.opacityTo(0, 0.4),
    maxRefRing.opacityTo(0, 0.35),
    circle.opacityTo(0, 0.4),
    radiusLine.opacityTo(0, 0.35),
    centerDot.opacityTo(0, 0.3),
    edgeDot.opacityTo(0, 0.3),
    rInlineTxt.opacityTo(0, 0.3),
    rTxt.opacityTo(0, 0.3),
    cTxt.opacityTo(0, 0.3),
    aTxt.opacityTo(0, 0.3),
    barTrack.opacityTo(0, 0.3),
    barFill.opacityTo(0, 0.3),
  );

  // =========================================================================
  // ACT 2: EXACT SHADER-FX LAB
  // =========================================================================
  const energy = createSignal(0);

  // 3D perspective floor
  const floor = new GridFloor({
    name: "grid-floor",
    y: -260,
    size: 4600,
    cellSize: 80,
    majorEvery: 4,
    opacity: 0,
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
    scale: 0,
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
    scale: 0,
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
    scale: 0,
  });

  rig.add(core, satA, satB);

  // Energy Bezier ribbons connecting satellites to core (layered behind cubes)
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
    opacity: 0,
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
    opacity: 0,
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
    opacity: 0,
  });

  const headline = new Txt({
    name: "fx-title",
    text: "The 3D Cube Pool",
    y: 410,
    fontSize: 48,
    fontWeight: 700,
    fill: "#f8fafc",
    stroke: "#38bdf8",
    fillOpacity: 0,
    strokeProgress: 0,
  });

  const readout = new Txt({
    name: "fx-readout",
    text: () => `ENERGY ${(energy() * 100).toFixed(0)}%  •  GPU POST-FX`,
    y: -365,
    fontSize: 24,
    fontWeight: 600,
    fill: "#94a3b8",
    opacity: 0,
  });

  scene.add(floor, pulseHalo, ribbonL, ribbonR, rig, hudLine, headline, readout);

  // Act 2 boot: headline stroke-write + telemetry line + cubes + bloom ramp
  yield write(headline, undefined, 1.5, Easing.easeInOutCubic);
  yield hudLine.endTo(1, 1.2);
  yield* all(
    floor.opacityTo(1, 0.6),
    pulseHalo.opacityTo(1, 0.5),
    ribbonL.opacityTo(1, 0.5),
    ribbonR.opacityTo(1, 0.5),
    readout.opacityTo(1, 0.5),
    popIn(core, 0.6),
    popIn(satA, 0.65),
    popIn(satB, 0.7),
    scene.effects.vignette(0.5, 0.8),
  );

  // Orbital energy surge with Bloom + Chromatic
  yield* all(
    rig.rotation.y(180, 2.2, Easing.easeInOutCubic),
    core.rotation.x(200, 2.2),
    satA.rotation.z(360, 2.2),
    satB.rotation.z(-360, 2.2),
    energy(1, 1.4).to(0.25, 0.8),
    scene.effects.bloom(0.95, 1.2).to(0.35, 1.0),
    scene.effects.chromatic(0.45, 1.1).to(0.08, 1.1),
  );

  // Glitch + Film Grain drop marker
  yield* waitUntil("glitch-drop");
  yield* all(
    scene.effects.glitch(0.85, 0.4).to(0, 0.5),
    scene.effects.grain(0.55, 0.35).to(0.12, 0.55),
    scene.effects.chromatic(0.7, 0.3).to(0, 0.6),
    rig.rotation.y(360, 1.2, Easing.easeOutCubic),
  );

  yield* all(scene.effects.bloom(0.15, 0.6), scene.effects.grain(0, 0.6), waitFor(0.6));
});
