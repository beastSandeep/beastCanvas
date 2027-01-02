import {
  all,
  Circle,
  createSignal,
  delay,
  Easing,
  FunctionGraph,
  GridRepeater,
  Group,
  Latex,
  LensFlare,
  Line,
  LinearGradient,
  makeScene,
  markDaemon,
  NumberPlane,
  PolarPlane,
  Rect,
  ShaderTexture,
  Txt,
} from "beast-canvas";

const AURORA_BG_SHADER = /* glsl */ `
void main() {
  vec2 uv = vUv;
  vec2 p = (uv - 0.5) * vec2(1.777, 1.0);
  float d = length(p);
  float t = uTime * 0.22;

  // Deep midnight gradient with soft drifting aurora ribbons
  vec3 base = mix(vec3(0.03, 0.05, 0.11), vec3(0.015, 0.02, 0.05), smoothstep(0.0, 1.15, d));
  float ribbon1 = sin(p.x * 2.6 + t * 1.4 + sin(p.y * 2.2 - t) * 0.8) * 0.5 + 0.5;
  float ribbon2 = sin(p.x * 1.9 - t * 1.1 + cos(p.y * 2.8 + t * 0.7) * 0.9) * 0.5 + 0.5;

  vec3 cyanGlow = vec3(0.06, 0.28, 0.45) * pow(ribbon1, 3.2) * (1.0 - smoothstep(0.1, 0.95, abs(p.y + 0.05)));
  vec3 violetGlow = vec3(0.22, 0.08, 0.36) * pow(ribbon2, 3.5) * (1.0 - smoothstep(0.05, 0.9, abs(p.y - 0.12)));

  // Soft radial center vignette lift
  float lift = exp(-d * d * 2.4) * 0.06;
  vec3 col = base + cyanGlow * 0.55 + violetGlow * 0.45 + vec3(0.08, 0.14, 0.25) * lift;
  fragColor = vec4(col, 1.0);
}
`;

export default makeScene("math-plotting-showcase", function* (view) {
  view.camera.fov(46);
  view.camera.position.set(0, 0, 1260);
  view.camera.lookAt(0, 0, 0);

  // Subtle GPU-accelerated ShaderTexture aurora backdrop
  const auroraTex = new ShaderTexture(AURORA_BG_SHADER, { width: 512, height: 288 });
  const backdrop = new Rect({
    width: 3600,
    height: 2200,
    z: -420,
    fill: auroraTex,
    opacity: 0.95,
    renderOrder: -10,
  });

  // Delicate floating ambient particle dust via GridRepeater
  const dustPhase = createSignal(0);
  const dust = new GridRepeater({
    rows: 7,
    columns: 12,
    gap: 175,
    createItem: (i) =>
      new Circle({
        radius: i % 3 === 0 ? 3.5 : 2.2,
        fill: i % 4 === 0 ? "#fde68a" : i % 2 === 0 ? "#38bdf8" : "#c084fc",
        opacity: 0.22,
      }),
  });
  dust.addEffect({
    apply: (item) => {
      const seed = item.index * 1.618 + 0.4;
      const t = dustPhase();
      item.position.x = item.basePosition.x + Math.sin(t * 0.7 + seed * 6.28) * 28;
      item.position.y = item.basePosition.y + Math.cos(t * 0.55 + seed * 4.1) * 22;
      item.position.z = -240 - (item.index % 5) * 35;
      const tw = Math.sin(t * 1.8 + seed * 5.0) * 0.5 + 0.5;
      item.opacity = 0.06 + tw * 0.28;
    },
  });

  view.add(backdrop, dust);

  // Smooth caption crossfade helper
  function* swapCaption(node: Txt, nextText: string, baseY = 434) {
    yield* all(node.opacity(0, 0.35, Easing.easeInOutSine), node.position.y(baseY + 10, 0.35, Easing.easeInOutSine));
    node.text(nextText);
    node.position.y(baseY - 10);
    yield* all(node.opacity(1, 0.55, Easing.easeOutCubic), node.position.y(baseY, 0.55, Easing.easeOutCubic));
  }

  // Reusable cinematic LensFlare accent
  const flare = new LensFlare({
    x: 0,
    y: 0,
    z: -40,
    color: "#38bdf8",
    intensity: 0,
    horizontalStreak: 2.0,
    verticalStreak: 1.3,
  });
  view.add(flare);

  // Gradient fills for hero text & shaded integral
  const titleGrad = new LinearGradient({
    stops: [
      { offset: 0, color: "#e0f2fe" },
      { offset: 0.48, color: "#38bdf8" },
      { offset: 1, color: "#c084fc" },
    ],
  });
  const areaGrad = new LinearGradient({
    stops: [
      { offset: 0, color: "#38bdf8" },
      { offset: 0.5, color: "#6366f1" },
      { offset: 1, color: "#c084fc" },
    ],
  });

  // =========================================================================
  // ACT 1: Cinematic Title Card with Glow + Flare
  // =========================================================================
  const badge = new Txt({
    text: "BEAST CANVAS  ·  REAL-TIME GPU MATH ENGINE",
    y: 130,
    fontSize: 18,
    fontWeight: 700,
    fill: "#7dd3fc",
    opacity: 0,
    padding: 8,
  });
  const title = new Txt({
    text: "The Beauty of Calculus",
    y: 36,
    fontSize: 82,
    fontWeight: 900,
    fill: titleGrad,
    opacity: 0,
    padding: 24,
  });
  title.fx.bloom(0.32);

  const introEq = new Latex({
    tex: "\\frac{d}{dx}\\sin(x) = \\cos(x) \\quad\\Longleftrightarrow\\quad \\int_0^{\\pi} \\sin(x)\\,dx = 2",
    y: -74,
    fontSize: 40,
    fill: "#e0f2fe",
    opacity: 0,
    padding: 18,
  });

  view.add(badge, title, introEq);

  // Background stardust drifts continuously as a daemon so it never pins scene length
  yield markDaemon(dustPhase(32, 65, Easing.linear));

  // --- Act 1 ---
  yield* all(
    badge.opacity(0.9, 0.9, Easing.easeOutCubic),
    title.opacity(1, 1.25, Easing.easeOutCubic),
    title.position.y(54, 1.25, Easing.easeOutCubic),
    flare.intensity(1.3, 0.45, Easing.easeOutExpo).to(0, 1.2, Easing.easeOutCubic),
  );
  yield* all(introEq.opacity(1, 1.0, Easing.easeOutCubic), introEq.position.y(-52, 1.0, Easing.easeOutCubic));
  yield* title.opacity(1, 1.5);
  yield* all(badge.opacity(0, 0.7, Easing.easeInOutSine), title.opacity(0, 0.85, Easing.easeInOutSine), introEq.opacity(0, 0.85, Easing.easeInOutSine));

  // =========================================================================
  // ACT 2 & 3: Cartesian NumberPlane — Derivative -> Riemann -> Exact Integral
  // =========================================================================
  const plane = new NumberPlane({
    xRange: [-0.5, 3.8, 0.5],
    yRange: [-1.15, 1.35, 0.5],
    width: 1420,
    height: 640,
    y: -25,
    scale: 0.95,
    showNumbers: true,
    xLabel: "x",
    yLabel: "y",
    minorSubdivisions: 2,
    opacity: 0,
  });

  const caption = new Txt({
    text: "Start with the wave  f(x) = sin(x)",
    y: 422,
    fontSize: 36,
    fontWeight: 700,
    fill: "#f1f5f9",
    opacity: 0,
    padding: 14,
  });

  const xPos = createSignal(0.25);

  const sinCurve = plane.plot((x) => Math.sin(x), {
    xRange: [-0.25, Math.PI + 0.35],
    stroke: "#38bdf8",
    strokeWidth: 5,
    end: 0,
  });
  sinCurve.fx.bloom(0.35);

  const cosCurve = plane.plot((x) => Math.cos(x), {
    xRange: [-0.25, Math.PI + 0.35],
    stroke: "#c084fc",
    strokeWidth: 3.5,
    opacity: 0,
    end: 0,
  });
  cosCurve.fx.bloom(0.28);

  const dropLine = new Line({
    from: () => plane.c2p(xPos(), 0),
    to: () => plane.c2p(xPos(), Math.sin(xPos())),
    stroke: "#fbbf24",
    strokeWidth: 2,
    lineDash: [8, 8],
    opacity: 0,
  });
  plane.add(dropLine);

  const sinDot = plane.dot(xPos, () => Math.sin(xPos()), {
    radius: 10,
    fill: "#fde047",
    stroke: "#ffffff",
    strokeWidth: 2.5,
    opacity: 0,
  });
  sinDot.fx.bloom(0.45);

  const cosDot = plane.dot(xPos, () => Math.cos(xPos()), {
    radius: 8,
    fill: "#e9d5ff",
    stroke: "#a855f7",
    strokeWidth: 2,
    opacity: 0,
  });

  const tangent = plane.tangentLine(sinCurve, xPos, {
    length: 1.05,
    stroke: "#f472b6",
    strokeWidth: 4,
    opacity: 0,
  });
  tangent.fx.bloom(0.35);

  const slopeReadout = new Txt({
    text: () => `x = ${xPos().toFixed(2)}    |    sin(x) = ${Math.sin(xPos()).toFixed(3)}    |    slope f'(x) = cos(x) = ${Math.cos(xPos()).toFixed(3)}`,
    y: 364,
    fontSize: 24,
    fontWeight: 600,
    fill: "#f9a8d4",
    opacity: 0,
    padding: 10,
  });

  // Riemann rectangles converging toward 2.0000
  const rects = plane.riemannRects(sinCurve, {
    xRange: [0, Math.PI],
    dx: Math.PI / 4,
    inputSample: "center",
    fill: (i, n) => {
      const t = i / Math.max(1, n - 1);
      return t < 0.35 ? "#6366f1" : t < 0.7 ? "#38bdf8" : "#c084fc";
    },
    opacity: 0.62,
    stroke: "#f0f9ff",
    strokeWidth: 1.4,
  });
  rects.opacity(0);
  rects.scale.y(0);

  const exactArea = plane.area(sinCurve, [0, Math.PI], {
    fill: areaGrad,
    fillOpacity: 0,
    samples: 180,
  });

  const areaReadout = new Txt({
    text: () => {
      const n = rects.children.length;
      const sum = rects.sum();
      const err = Math.abs(sum - 2);
      return `n = ${n} slices    |    Area ≈ ${sum.toFixed(5)}    |    Error = ${err.toFixed(5)}`;
    },
    y: 364,
    fontSize: 24,
    fontWeight: 600,
    fill: "#7dd3fc",
    opacity: 0,
    padding: 10,
  });

  const finalEq = new Latex({
    tex: "\\int_0^{\\pi} \\sin(x)\\,dx = 2",
    y: -420,
    fontSize: 58,
    fill: "#fde047",
    opacity: 0,
    padding: 18,
  });
  finalEq.fx.bloom(0.35);

  view.add(plane, caption, slopeReadout, areaReadout, finalEq);

  // Act 2A: Subtle camera push + reveal plane & curve
  yield* all(
    plane.opacity(1, 1.1, Easing.easeOutCubic),
    plane.scale(1, 1.1, Easing.easeOutCubic),
    caption.opacity(1, 0.9, Easing.easeOutCubic),
    caption.position.y(434, 0.9, Easing.easeOutCubic),
    view.camera.fov(44, 2.2, Easing.easeInOutSine),
  );
  yield* sinCurve.end(1, 2.2, Easing.easeInOutSine);

  // Act 2B: Save camera state, clear lookAt target so position pans sideways cleanly,
  // zoom in softly, and follow the tangent tracer as cos(x) draws
  view.camera.target = null;
  view.camera.position.save();
  view.camera.fov.save();

  yield* swapCaption(caption, "The tangent slope traces out  f'(x) = cos(x)");
  yield* all(
    dropLine.opacity(0.65, 0.45, Easing.easeOutQuad),
    sinDot.opacity(1, 0.45, Easing.easeOutCubic),
    cosDot.opacity(1, 0.45, Easing.easeOutCubic),
    tangent.opacity(1, 0.45, Easing.easeOutCubic),
    cosCurve.opacity(0.9, 0.45, Easing.easeOutCubic),
    slopeReadout.opacity(1, 0.6, Easing.easeOutCubic),
    // Zoom in tightly onto the starting tangent point
    view.camera.fov(28, 0.9, Easing.easeInOutCubic),
    view.camera.position.x(-410, 0.9, Easing.easeInOutCubic),
    view.camera.position.y(55, 0.9, Easing.easeInOutCubic),
  );
  yield* all(
    xPos(Math.PI - 0.15, 4.0, Easing.easeInOutSine),
    cosCurve.end(1, 4.0, Easing.easeInOutSine),
    // Actively track the tracer dot up over the crest and back down along the curve
    view.camera.position.x(370, 4.0, Easing.easeInOutSine),
    view.camera.position.y(195, 2.0, Easing.easeInOutSine).to(-40, 2.0, Easing.easeInOutSine),
  );
  // Smoothly restore camera back to its exact saved framing
  yield* all(
    dropLine.opacity(0, 0.5, Easing.easeInOutSine),
    sinDot.opacity(0, 0.5, Easing.easeInOutSine),
    cosDot.opacity(0, 0.5, Easing.easeInOutSine),
    tangent.opacity(0, 0.5, Easing.easeInOutSine),
    cosCurve.opacity(0, 0.6, Easing.easeInOutSine),
    slopeReadout.opacity(0, 0.5, Easing.easeInOutSine),
    view.camera.position.restore(1.0, Easing.easeInOutSine) || undefined,
    view.camera.fov.restore(1.0, Easing.easeInOutSine) || undefined,
  );

  // Act 3A: Rising Riemann rectangles (n = 4)
  yield* swapCaption(caption, "Now slice the area under sin(x) into rectangles");
  yield* all(rects.opacity(1, 0.85, Easing.easeOutCubic), rects.scale.y(1, 1.05, Easing.easeOutCubic), areaReadout.opacity(1, 0.75, Easing.easeOutCubic));
  yield* rects.opacity(1, 0.9);

  // Act 3B: Silky subdivision n = 4 -> 8 -> 16 -> 32 -> 100 -> 200 while the grid subdivides too
  yield* swapCaption(caption, "Thinner slices → error shrinks toward zero");
  yield* rects
    .dx(Math.PI / 8, 1.0, Easing.easeInOutSine)
    .wait(0.6)
    .to(Math.PI / 16, 1.0, Easing.easeInOutSine)
    .also(plane.minorSubdivisions(4, 1.0, Easing.easeInOutSine))
    .wait(0.6)
    .to(Math.PI / 32, 1.1, Easing.easeInOutSine)
    .also(plane.minorSubdivisions(8, 1.1, Easing.easeInOutSine))
    .wait(0.6)
    .to(Math.PI / 100, 1.3, Easing.easeInOutSine)
    .also(plane.minorSubdivisions(12, 1.3, Easing.easeInOutSine))
    .wait(0.6)
    .to(Math.PI / 200, 1.3, Easing.easeInOutSine)
    .also(rects.strokeWidth(0, 1.3), plane.minorSubdivisions(16, 1.3, Easing.easeInOutSine))
    .wait(0.8);

  // Act 3C: Exact gradient integral + golden LensFlare celebration
  flare.color = "#fde047";
  flare.position.set(0, -398, -30);
  yield* swapCaption(caption, "As dx → 0, the sum becomes the exact integral");
  yield* all(
    rects.opacity(0, 0.9, Easing.easeInOutSine),
    exactArea.fillOpacity(0.55, 1.1, Easing.easeInOutSine),
    areaReadout.opacity(0, 0.65, Easing.easeInOutSine),
  );
  yield* all(
    finalEq.opacity(1, 0.95, Easing.easeOutCubic),
    finalEq.position.y(-398, 0.95, Easing.easeOutCubic),
    delay(0.15, flare.intensity(1.6, 0.2, Easing.easeOutExpo).to(0, 0.9, Easing.easeOutCubic)),
  );
  yield* finalEq.scale(1.055, 0.7, Easing.easeInOutSine).to(1, 0.7, Easing.easeInOutSine);
  yield* finalEq.opacity(1, 1.1);

  yield* all(plane.opacity(0, 0.95, Easing.easeInOutSine), finalEq.opacity(0, 0.85, Easing.easeInOutSine), view.camera.fov(46, 1.0, Easing.easeInOutSine));

  // =========================================================================
  // ACT 4: PolarPlane Dual Rose Finale with Center LensFlare & Bloom
  // =========================================================================
  const polarTheta = createSignal(0);
  const polar = new PolarPlane({
    radius: 365,
    maxR: 4,
    rStep: 1,
    angleStep: 30,
    gridColor: "#ffffff",
    fontSize: 18,
    opacity: 0,
    scale: 0.92,
  });
  const outerRose = polar.plotPolar((t) => 3.3 * Math.cos(4 * t), {
    stroke: "#fbbf24",
    strokeWidth: 4.5,
    samples: 400,
    end: 0,
  });
  outerRose.fx.bloom(0.38);

  const innerRose = polar.plotPolar((t) => 2.2 * Math.sin(3 * t), {
    stroke: "#c084fc",
    strokeWidth: 3.5,
    samples: 360,
    end: 0,
    opacity: 0.92,
  });
  innerRose.fx.bloom(0.32);

  const polarDot = new Circle({
    radius: 10,
    fill: "#fef08a",
    stroke: "#f472b6",
    strokeWidth: 3,
    opacity: 0,
    position: () => {
      const t = polarTheta();
      const r = 3.3 * Math.cos(4 * t);
      return polar.p2c(r, (t * 180) / Math.PI);
    },
  });
  polarDot.fx.bloom(0.5);

  const polarEq = new Latex({
    tex: "r(\\theta) = 3.3\\cos(4\\theta) \\quad\\text{and}\\quad r(\\theta) = 2.2\\sin(3\\theta)",
    y: -432,
    fontSize: 34,
    fill: "#fde68a",
    opacity: 0,
    padding: 12,
  });
  polar.add(polarDot);
  view.add(polar, polarEq);

  flare.position.set(0, 0, -25);
  flare.color = "#f472b6";

  yield* swapCaption(caption, "And in polar coordinates — harmonic rose curves");
  yield* all(
    polar.opacity(1, 0.9, Easing.easeOutCubic),
    polar.scale(1, 0.9, Easing.easeOutCubic),
    polarEq.opacity(1, 0.9, Easing.easeOutCubic),
    flare.intensity(1.4, 0.3, Easing.easeOutExpo).to(0.25, 1.5, Easing.easeOutCubic),
  );
  yield* all(
    polarDot.opacity(1, 0.3, Easing.easeOutQuad),
    outerRose.end(1, 3.2, Easing.easeInOutSine),
    innerRose.end(1, 3.2, Easing.easeInOutSine),
    polarTheta(Math.PI * 2, 3.2, Easing.easeInOutSine),
  );
  yield* all(
    polar.rotation.z(36, 2.0, Easing.easeInOutSine).to(0, 2.0, Easing.easeInOutSine),
    flare.intensity(0.9, 1.0, Easing.easeInOutSine).to(0, 2.5, Easing.easeInOutSine),
  );

  // Transition out PolarPlane while keeping caption for Act 5
  yield* all(polar.opacity(0, 0.85, Easing.easeInOutSine), polarEq.opacity(0, 0.8, Easing.easeInOutSine));

  // =========================================================================
  // ACT 5 (~14s): Fourier Series Epicycles → Square Wave Finale
  // =========================================================================
  const fourierPhase = createSignal(0);
  const harmonicMix = createSignal(1); // smoothly grows from 1 -> 5 odd harmonics
  const oddOrders = [1, 3, 5, 7, 9];
  const baseRadius = 115; // radius for n = 1
  const waveStartX = -45;
  const waveSpan = 640;

  // Helper computing the chained epicycle center/tip at phase t
  const epicyclePoint = (upToIndex: number, phase: number, mix: number): [number, number] => {
    let x = 0;
    let y = 0;
    for (let i = 0; i <= upToIndex; i++) {
      const n = oddOrders[i];
      const w = i === 0 ? 1 : Math.max(0, Math.min(1, mix - i));
      const r = ((4 / Math.PI) * baseRadius * w) / n;
      x += r * Math.cos(n * phase);
      y += r * Math.sin(n * phase);
    }
    return [x, y];
  };

  const fourierRig = new Group({ x: -375, y: -10, opacity: 0, scale: 0.94, layout: false });
  const ringColors = ["#38bdf8", "#818cf8", "#c084fc", "#f472b6", "#fbbf24"];

  for (let i = 0; i < oddOrders.length; i++) {
    const n = oddOrders[i];
    const color = ringColors[i];
    const getWeight = () => (i === 0 ? 1 : Math.max(0, Math.min(1, harmonicMix() - i)));
    const getRadius = () => ((4 / Math.PI) * baseRadius * getWeight()) / n;

    // Orbit ring centered at previous epicycle tip
    fourierRig.add(
      new Circle({
        radius: () => Math.max(0.5, getRadius()),
        fill: "transparent",
        stroke: color,
        strokeWidth: i === 0 ? 2.4 : 1.9,
        opacity: () => 0.12 + getWeight() * (i === 0 ? 0.68 : 0.56),
        position: () => (i === 0 ? [0, 0] : epicyclePoint(i - 1, fourierPhase(), harmonicMix())),
      }),
    );

    // Rotating phasor vector from center to tip
    const vec = new Line({
      from: () => (i === 0 ? [0, 0] : epicyclePoint(i - 1, fourierPhase(), harmonicMix())),
      to: () => epicyclePoint(i, fourierPhase(), harmonicMix()),
      stroke: color,
      strokeWidth: i === 0 ? 3.5 : 2.6,
      opacity: () => getWeight() * 0.95,
    });
    vec.fx.bloom(0.28);
    fourierRig.add(vec);
  }

  const tipDot = new Circle({
    radius: 8,
    fill: "#fef08a",
    stroke: "#ffffff",
    strokeWidth: 2,
    position: () => epicyclePoint(oddOrders.length - 1, fourierPhase(), harmonicMix()),
  });
  tipDot.fx.bloom(0.55);
  fourierRig.add(tipDot);

  // Right-side time-domain waveform axis
  const waveCenterY = -10;
  const wavePlane = new NumberPlane({
    xRange: [0, Math.PI * 2, Math.PI / 2],
    yRange: [-1.45, 1.45, 0.5],
    width: waveSpan,
    height: 390,
    x: waveStartX + waveSpan * 0.5,
    y: waveCenterY,
    showNumbers: false,
    gridColor: "rgba(125, 211, 252, 0.3)",
    minorGridColor: "rgba(148, 163, 184, 0.14)",
    opacity: 0,
  });

  // Live Fourier square-wave curve scrolling out of the spinning epicycle tip
  const fourierWave = new FunctionGraph({
    autoCenter: false,
    tRange: [0, Math.PI * 2],
    samples: 260,
    stroke: "#fde047",
    strokeWidth: 4,
    opacity: 0,
    parametric: (u) => {
      const phase = fourierPhase() - u;
      const [, y] = epicyclePoint(oddOrders.length - 1, phase, harmonicMix());
      return [waveStartX + (u / (Math.PI * 2)) * waveSpan, waveCenterY + y];
    },
  });
  fourierWave.fx.bloom(0.38);

  // Horizontal projection connector from epicycle tip to waveform pen
  const projLine = new Line({
    from: () => {
      const [tx, ty] = epicyclePoint(oddOrders.length - 1, fourierPhase(), harmonicMix());
      return [-375 + tx, -10 + ty];
    },
    to: () => {
      const [, ty] = epicyclePoint(oddOrders.length - 1, fourierPhase(), harmonicMix());
      return [waveStartX, waveCenterY + ty];
    },
    stroke: "#f472b6",
    strokeWidth: 2,
    lineDash: [8, 8],
    opacity: 0,
  });

  const penDot = new Circle({
    radius: 7.5,
    fill: "#f472b6",
    stroke: "#ffffff",
    strokeWidth: 2,
    opacity: 0,
    position: () => {
      const [, ty] = epicyclePoint(oddOrders.length - 1, fourierPhase(), harmonicMix());
      return [waveStartX, waveCenterY + ty];
    },
  });
  penDot.fx.bloom(0.45);

  const fourierEq = new Latex({
    tex: "f(t) = \\frac{4}{\\pi}\\sum_{k=0}^{N-1} \\frac{\\sin((2k+1)t)}{2k+1}",
    y: -395,
    fontSize: 38,
    fill: "#e0f2fe",
    opacity: 0,
    padding: 14,
  });

  const fourierReadout = new Txt({
    text: () => {
      const active = Math.min(oddOrders.length, Math.max(1, Math.round(harmonicMix())));
      const maxN = oddOrders[active - 1];
      return `Harmonics: ${active}    |    odd terms n = 1 … ${maxN}`;
    },
    y: 356,
    fontSize: 24,
    fontWeight: 600,
    fill: "#fde68a",
    opacity: 0,
    padding: 10,
  });

  view.add(wavePlane, fourierRig, fourierWave, projLine, penDot, fourierEq, fourierReadout);

  flare.position.set(-375, -10, -25);
  flare.color = "#38bdf8";

  // 0.0 -> 0.9s: swap caption
  yield* swapCaption(caption, "Fourier Transform — summing circles builds any wave");
  // 0.9 -> 1.9s: reveal Fourier epicycles & wave plane
  yield* all(
    fourierRig.opacity(1, 1.0, Easing.easeOutCubic),
    fourierRig.scale(1, 1.0, Easing.easeOutCubic),
    wavePlane.opacity(1, 1.0, Easing.easeOutCubic),
    fourierWave.opacity(1, 1.0, Easing.easeOutCubic),
    projLine.opacity(0.75, 0.9, Easing.easeOutCubic),
    penDot.opacity(1, 0.9, Easing.easeOutCubic),
    fourierEq.opacity(1, 1.0, Easing.easeOutCubic),
    fourierReadout.opacity(1, 0.9, Easing.easeOutCubic),
    flare.intensity(1.2, 0.35, Easing.easeOutExpo).to(0.15, 0.9, Easing.easeOutCubic),
  );
  // 1.9 -> 11.8s: continuous spin — pure sine (2.6s), harmonics 1→9 (5.0s), full square wave (2.3s)
  yield fourierPhase(Math.PI * 10, 9.9, Easing.linear);
  yield* harmonicMix(1, 2.6, Easing.linear)
    .to(5, 5.0, Easing.easeInOutSine)
    .also(flare.intensity(0.75, 1.0, Easing.easeInOutSine).to(0.15, 4.0, Easing.easeInOutSine))
    .wait(1.2)
    .also(delay(0.1, flare.intensity(1.1, 0.25, Easing.easeOutExpo).to(0, 0.85, Easing.easeOutCubic)))
    .wait(1.1);

  // 12.6 -> 14.0s: clean finale outro fade
  yield* all(
    fourierRig.opacity(0, 1.3, Easing.easeInOutSine),
    wavePlane.opacity(0, 1.3, Easing.easeInOutSine),
    fourierWave.opacity(0, 1.2, Easing.easeInOutSine),
    projLine.opacity(0, 0.9, Easing.easeInOutSine),
    penDot.opacity(0, 0.9, Easing.easeInOutSine),
    fourierEq.opacity(0, 1.1, Easing.easeInOutSine),
    fourierReadout.opacity(0, 1.0, Easing.easeInOutSine),
    caption.opacity(0, 1.2, Easing.easeInOutSine),
    flare.intensity(0, 0.8, Easing.easeInOutSine),
  );
});
