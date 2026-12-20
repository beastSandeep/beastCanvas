import {
  all,
  BezierCurve,
  Circle,
  Color,
  createSignal,
  Easing,
  Latex,
  Line,
  makeScene,
  pulse,
  Rect,
  Txt,
  waitFor,
  waitUntil,
  write,
} from "beast-canvas";
import physicsBgShader from "./shaders/physics-bg.glsl?raw";

export default makeScene("projectile-physics", function* (scene) {
  scene.background("#070b14");
  scene.effects.vignette(0.32);

  // --- Exact Physics Constants (3-4-5 launch triangle!) ---
  const v0 = 25; // m/s
  const thetaDeg = 53.13; // atan(4/3) -> cos = 0.6, sin = 0.8
  const thetaRad = (thetaDeg * Math.PI) / 180;
  const g = 9.8; // m/s^2
  const v0x = v0 * Math.cos(thetaRad); // ~15.0 m/s
  const v0y = v0 * Math.sin(thetaRad); // ~20.0 m/s

  const tApex = v0y / g; // ~2.041 s
  const tTotal = (2 * v0y) / g; // ~4 .082 s
  const hMax = (v0y * v0y) / (2 * g); // ~20.41 m
  const rangeR = v0x * tTotal; // ~61.22 m

  // World-space mapping (origin at bottom-left of launch pad)
  const originX = -680;
  const originY = -230;
  const scale = 21.5; // pixels per meter
  const vecScale = 6.2; // pixels per (m/s)

  // Live simulation time signal (drives entire physics model deterministically!)
  const t = createSignal(0);
  const bgPhase = createSignal(0);

  const posX = () => v0x * t();
  const posY = () => Math.max(0, v0y * t() - 0.5 * g * t() * t());
  const velX = () => v0x;
  const velY = () => v0y - g * t();
  const speed = () => Math.hypot(velX(), velY());

  const wx = () => originX + posX() * scale;
  const wy = () => originY + posY() * scale;

  // --- Animated WebGL2 GLSL Shader Background (aurora + blueprint grid + sweep) ---
  const shaderBg = new Rect({
    name: "shader-background",
    width: 1920,
    height: 1080,
    fill: "#070b14",
    opacity: 0.45,
    renderOrder: -10,
    shaders: {
      fragment: physicsBgShader,
      uniforms: {
        uPhase: () => bgPhase(),
      },
    },
  });

  // Subtle horizontal blueprint altitude guides (5m, 10m, 15m, 20m)
  const altGuides: (Line | Txt)[] = [];
  for (let m = 5; m <= 20; m += 5) {
    const gy = originY + m * scale;
    altGuides.push(
      new Line({
        name: `alt-guide-${m}`,
        from: [originX - 24, gy],
        to: [originX + rangeR * scale + 48, gy],
        stroke: "rgba(148, 163, 184, 0.14)",
        lineWidth: 1.5,
        lineDash: [10, 14],
        renderOrder: -4,
      }),
      new Txt({
        name: `alt-lbl-${m}`,
        text: `${m}m`,
        x: originX - 54,
        y: gy,
        fontSize: 15,
        fontWeight: 600,
        fill: "rgba(148, 163, 184, 0.55)",
        renderOrder: -4,
      }),
    );
  }

  // --- Title ---
  const title = new Txt({
    name: "title",
    text: "Projectile Motion",
    x: -440,
    y: 425,
    fontSize: 54,
    fontWeight: 800,
    fill: "#f8fafc",
    stroke: "#38bdf8",
  });

  // --- Problem Card (Top Left) ---
  const givenCard = new Rect({
    name: "given-card",
    x: -490,
    y: 295,
    width: 470,
    height: 150,
    radius: 16,
    fill: "rgba(15, 23, 42, 0.78)",
    stroke: "rgba(56, 189, 248, 0.35)",
    lineWidth: 2,
    opacity: 0,
  });

  const givenText = new Txt({
    name: "given-text",
    text: `v₀ = ${v0} m/s    θ = 53.1°    g = ${g} m/s²\nFind:  Max Height (H),  Time (T),  Range (R)`,
    x: -490,
    y: 295,
    fontSize: 22,
    fontWeight: 600,
    fill: "#e2e8f0",
    lineHeight: 1.55,
    opacity: 0,
  });

  // --- Solution Card (Top Right) ---
  const solCard = new Rect({
    name: "sol-card",
    x: 410,
    y: 300,
    width: 680,
    height: 220,
    radius: 16,
    fill: "rgba(15, 23, 42, 0.78)",
    stroke: "rgba(167, 139, 250, 0.35)",
    lineWidth: 2,
    opacity: 0,
  });

  const solTitle = new Txt({
    name: "sol-title",
    text: "ANALYTIC SOLUTION",
    x: 410,
    y: 382,
    fontSize: 15,
    fontWeight: 800,
    fill: "#c4b5fd",
    opacity: 0,
  });

  const eqHeight = new Latex({
    name: "eq-height",
    tex: `H = \\frac{v_{0y}^{2}}{2g} = \\frac{20^{2}}{19.6} = ${hMax.toFixed(2)}\\,m`,
    x: 410,
    y: 315,
    fontSize: 34,
    fill: "#4ade80",
    opacity: 0,
  });

  const eqRange = new Latex({
    name: "eq-range",
    tex: `T = \\frac{2v_{0y}}{g} = ${tTotal.toFixed(2)}\\,s\\quad R = v_{0x}T = ${rangeR.toFixed(2)}\\,m`,
    x: 410,
    y: 235,
    fontSize: 30,
    fill: "#fde68a",
    opacity: 0,
  });

  // --- Ground Axis & Meter Ticks ---
  const ground = new Line({
    name: "ground",
    from: [originX - 50, originY],
    to: [originX + rangeR * scale + 70, originY],
    stroke: "#475569",
    lineWidth: 4,
  });

  const ticks: (Line | Txt)[] = [];
  for (let m = 0; m <= 60; m += 10) {
    const tx = originX + m * scale;
    ticks.push(
      new Line({
        name: `tick-${m}`,
        from: [tx, originY - 10],
        to: [tx, originY + 8],
        stroke: "#64748b",
        lineWidth: 2,
      }),
      new Txt({
        name: `tick-lbl-${m}`,
        text: `${m}m`,
        x: tx,
        y: originY - 30,
        fontSize: 18,
        fontWeight: 600,
        fill: "#94a3b8",
      }),
    );
  }

  // Exact analytic quadratic parabola represented as a cubic Bezier:
  // P0 = (0, 0), P3 = (R, 0), control points P1 = (R/3, 4H/3), P2 = (2R/3, 4H/3)
  const apexCtrlY = (4 * hMax) / 3;
  const fullPath = new BezierCurve({
    name: "trajectory-ghost",
    p0: [originX, originY],
    p1: [originX + (rangeR / 3) * scale, originY + apexCtrlY * scale],
    p2: [originX + ((2 * rangeR) / 3) * scale, originY + apexCtrlY * scale],
    p3: [originX + rangeR * scale, originY],
    stroke: "rgba(148, 163, 184, 0.18)",
    lineWidth: 2.5,
    segments: 100,
    opacity: 0,
  });

  // Progressive animated projectile trail (28 stroboscopic dots with reactive opacity!)
  const trailCount = 28;
  const trailDots: Circle[] = [];
  for (let i = 0; i < trailCount; i++) {
    const sampleT = (i / (trailCount - 1)) * tTotal;
    const dx = originX + v0x * sampleT * scale;
    const dy = originY + Math.max(0, v0y * sampleT - 0.5 * g * sampleT * sampleT) * scale;
    const frac = i / (trailCount - 1);
    trailDots.push(
      new Circle({
        name: `trail-dot-${i}`,
        x: dx,
        y: dy,
        radius: 5.5,
        fill: Color.lerp("#38bdf8", "#f472b6", frac),
        renderOrder: 2,
        opacity: () => {
          const curT = t();
          if (curT < sampleT) return 0;
          return curT - sampleT < 0.35 ? 0.95 : 0.42;
        },
      }),
    );
  }

  // Live glowing trail following the ball via a vertical dashed height line
  const heightMarker = new Line({
    name: "apex-height-line",
    from: [originX + rangeR * 0.5 * scale, originY],
    to: [originX + rangeR * 0.5 * scale, originY + hMax * scale],
    lineDash: [12, 8],
    startArrow: true,
    endArrow: true,
    stroke: "#4ade80",
    lineWidth: 3.5,
    opacity: 0,
  });

  const heightLbl = new Txt({
    name: "apex-height-lbl",
    text: `H = ${hMax.toFixed(2)} m\n(vᵧ = 0)`,
    x: originX + rangeR * 0.5 * scale + 115,
    y: originY + hMax * scale * 0.55,
    fontSize: 24,
    fontWeight: 700,
    fill: "#4ade80",
    opacity: 0,
  });

  // Horizontal range bracket
  const rangeBracket = new Line({
    name: "range-bracket",
    from: [originX, originY - 68],
    to: [originX + rangeR * scale, originY - 68],
    startArrow: true,
    endArrow: true,
    stroke: "#fde68a",
    lineWidth: 4,
    opacity: 0,
  });

  const rangeLbl = new Txt({
    name: "range-lbl",
    text: `R = ${rangeR.toFixed(2)} m   (T = ${tTotal.toFixed(2)} s)`,
    x: originX + rangeR * 0.5 * scale,
    y: originY - 104,
    fontSize: 26,
    fontWeight: 800,
    fill: "#fde68a",
    opacity: 0,
  });

  // --- Projectile Ball & Live Velocity/Gravity Vector Arrows ---
  const launchPad = new Circle({
    name: "origin-dot",
    x: originX,
    y: originY,
    radius: 8,
    fill: "#e2e8f0",
  });

  const ball = new Circle({
    name: "projectile-ball",
    x: wx,
    y: wy,
    radius: 20,
    fill: () => Color.lerp("#38bdf8", "#f472b6", t() / tTotal),
    stroke: "#f8fafc",
    lineWidth: 3,
    renderOrder: 5,
  });

  // vx (cyan, constant horizontal!)
  const vxArrow = new Line({
    name: "vec-vx",
    from: () => [wx(), wy()],
    to: () => [wx() + velX() * vecScale, wy()],
    endArrow: true,
    arrowSize: 14,
    stroke: "#38bdf8",
    lineWidth: 4,
    renderOrder: 4,
  });

  // vy (emerald, shrinks to 0 at apex, reverses!)
  const vyArrow = new Line({
    name: "vec-vy",
    from: () => [wx(), wy()],
    to: () => [wx(), wy() + velY() * vecScale],
    endArrow: true,
    arrowSize: 14,
    stroke: "#4ade80",
    lineWidth: 4,
    renderOrder: 4,
  });

  // v resultant (amber, tangent to parabola!)
  const vArrow = new Line({
    name: "vec-v",
    from: () => [wx(), wy()],
    to: () => [wx() + velX() * vecScale, wy() + velY() * vecScale],
    endArrow: true,
    arrowSize: 16,
    stroke: "#fde68a",
    lineWidth: 5,
    renderOrder: 6,
  });

  // g gravity (coral red, always straight down!)
  const gArrow = new Line({
    name: "vec-g",
    from: () => [wx(), wy() - 24],
    to: () => [wx(), wy() - 24 - 62],
    endArrow: true,
    arrowSize: 13,
    stroke: "#f43f5e",
    lineWidth: 3.5,
    opacity: 0.9,
    renderOrder: 3,
  });

  const gLbl = new Txt({
    name: "vec-g-lbl",
    text: "g",
    x: () => wx() + 20,
    y: () => wy() - 62,
    fontSize: 22,
    fontWeight: 800,
    fill: "#f43f5e",
    renderOrder: 3,
  });

  // Impact ripple ring
  const impactRing = new Circle({
    name: "impact-ring",
    x: originX + rangeR * scale,
    y: originY,
    radius: 16,
    fill: "rgba(253, 230, 138, 0.25)",
    stroke: "#fde68a",
    lineWidth: 3,
    opacity: 0,
    scale: 0.5,
  });

  // --- Bottom Live Telemetry Strip ---
  const hud = new Txt({
    name: "physics-hud",
    text: () =>
      `t = ${t().toFixed(2)} s   •   x = ${posX().toFixed(1)} m   •   y = ${posY().toFixed(1)} m   •   vₓ = ${velX().toFixed(1)} m/s   •   vᵧ = ${velY().toFixed(1)} m/s   •   |v| = ${speed().toFixed(1)} m/s`,
    y: -415,
    fontSize: 24,
    fontWeight: 700,
    fill: "#e2e8f0",
    opacity: 0,
  });

  // Legend
  const legend = new Txt({
    name: "vec-legend",
    text: "Yellow: v (velocity)    Cyan: vₓ (constant)    Green: vᵧ (changes by -g·t)    Red: g (gravity)",
    y: -458,
    fontSize: 17,
    fontWeight: 600,
    fill: "#94a3b8",
    opacity: 0,
  });

  scene.add(
    shaderBg,
    ...altGuides,
    ground,
    ...ticks,
    fullPath,
    ...trailDots,
    heightMarker,
    heightLbl,
    rangeBracket,
    rangeLbl,
    launchPad,
    impactRing,
    gArrow,
    gLbl,
    vxArrow,
    vyArrow,
    vArrow,
    ball,
    title,
    givenCard,
    givenText,
    solCard,
    solTitle,
    eqHeight,
    eqRange,
    hud,
    legend,
  );

  // --- Act 1: Setup ---
  yield bgPhase(1, 7.6, Easing.linear);
  yield write(title, undefined, 1.35, Easing.easeInOutCubic);
  yield* all(
    givenCard.opacityTo(1, 0.5),
    givenText.opacityTo(1, 0.5),
    solCard.opacityTo(1, 0.5),
    solTitle.opacityTo(1, 0.5),
    fullPath.opacityTo(1, 0.6),
    hud.opacityTo(1, 0.45),
    legend.opacityTo(1, 0.45),
  );
  yield* waitFor(0.45);

  // --- Act 2A: Launch to Apex (t: 0 -> tApex) ---
  yield* t(tApex, 2.2, Easing.linear);
  yield* waitUntil("apex");
  yield* all(
    pulse(ball, 1.35, 0.45),
    heightMarker.opacityTo(1, 0.45),
    heightLbl.opacityTo(1, 0.45),
    eqHeight.opacityTo(1, 0.55),
    scene.effects.bloom(0.32, 0.35).to(0.1, 0.5),
  );
  yield* waitFor(0.6);

  // --- Act 2B: Descend to Impact (t: tApex -> tTotal) ---
  yield* t(tTotal, 2.2, Easing.linear);
  yield* waitUntil("impact");
  yield* all(
    impactRing.opacityTo(1, 0.25),
    impactRing.scaleTo(2.4, 0.6, Easing.easeOutCubic),
    rangeBracket.opacityTo(1, 0.45),
    rangeLbl.opacityTo(1, 0.45),
    eqRange.opacityTo(1, 0.55),
    scene.effects.bloom(0.38, 0.3).to(0.12, 0.6),
  );
  yield* impactRing.opacityTo(0.35, 0.5);
  yield* waitFor(0.8);
});
