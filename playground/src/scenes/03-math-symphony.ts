import {
  all,
  Circle,
  Color,
  createSignal,
  Easing,
  join,
  Latex,
  Line,
  makeScene,
  pulse,
  spawn,
  Txt,
  waitFor,
  waitUntil,
  write,
} from "beast-canvas";

export default makeScene("math-symphony", function* (scene) {
  scene.background("#11121a");
  scene.effects.vignette(0.35);

  const radius = createSignal(2.2);
  const area = createSignal(() => Math.PI * radius() * radius());
  const pxScale = 72;

  const accent = () => Color.lerp("#e13238", "#33a6ff", (area() - 15) / 55);

  // Hero title using stroke-first-then-fill animation
  const hero = new Txt({
    name: "hero-title",
    text: "Calculus & Geometry",
    y: 410,
    fontSize: 56,
    fontWeight: 700,
    fill: "#e2e8f0",
    stroke: "#89dceb",
    fillOpacity: 0,
    strokeProgress: 0,
  });
  scene.add(hero);

  // Left: Interactive Circle & tangent / radius geometry
  const circle = new Circle({
    name: "geo-circle",
    x: -420,
    y: -30,
    radius: () => radius() * pxScale,
    fill: accent,
    stroke: "rgba(255,255,255,0.3)",
    lineWidth: 4,
  });

  const radiusLine = new Line({
    name: "r-line",
    from: () => [circle.position.x(), circle.position.y()],
    to: () => [circle.right().x, circle.position.y()],
    lineDash: [16, 12],
    startArrow: true,
    endArrow: true,
    endOffset: 8,
    stroke: "#0f172a",
    lineWidth: 7,
  });

  const rTxt = new Txt({
    name: "r-txt",
    text: () => `r = ${radius().toFixed(2)}`,
    x: () => (circle.position.x() + circle.right().x) * 0.5,
    y: 22,
    fontSize: 32,
    fontWeight: 700,
    fill: "#0f172a",
  });

  const aTxt = new Txt({
    name: "a-txt",
    text: () => `A = ${area().toFixed(2)}`,
    x: -420,
    y: () => circle.bottom().y - 54,
    fontSize: 38,
    fontWeight: 700,
    fill: accent,
  });

  // Right: Multi-step Latex derivations with real fractions & square roots
  const eq1 = new Latex({
    name: "eq-area",
    tex: "A = \\pi r^{2}",
    x: 380,
    y: 120,
    fontSize: 58,
    fill: "#f9e2af",
  });

  const eq2 = new Latex({
    name: "eq-quad",
    tex: "x = \\frac{-b \\pm \\sqrt{b^{2} - 4ac}}{2a}",
    x: 380,
    y: -60,
    fontSize: 44,
    fill: "#89dceb",
    opacity: 0,
  });

  const eq3 = new Latex({
    name: "eq-sum",
    tex: "\\sum_{k=1}^{n} k = \\frac{n(n+1)}{2}",
    x: 380,
    y: -230,
    fontSize: 44,
    fill: "#a6e3a1",
    opacity: 0,
  });

  scene.add(circle, radiusLine, rTxt, aTxt, eq1, eq2, eq3);

  // Draw stroke progressively first, then fade fill opacity in
  yield* write(hero, undefined, 1.3);

  // Parallel spawned thread gently pulsing the main equation while geometry animates
  const eqTask = spawn(function* () {
    yield* eq1.opacityTo(1, 0.4);
    yield* waitFor(0.4);
    yield* eq2.opacityTo(1, 0.6);
    yield* waitFor(0.5);
    yield* eq3.opacityTo(1, 0.6);
    yield* eq1.edit("\\int dA = \\int 2\\pi r \\, dr", 0.75);
  });

  yield* radius(3.8, 1.8, Easing.easeInOutCubic).to(2.4, 1.6, Easing.easeInOutCubic);
  yield* join(eqTask);

  yield* waitUntil("finale");
  yield* all(
    pulse(circle, 1.12, 0.45),
    scene.effects.bloom(0.55, 0.35).to(0.15, 0.5),
  );
  yield* waitFor(0.6);
});
