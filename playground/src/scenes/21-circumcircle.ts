import { createRef } from "beast-canvas";
import { all, Circle, clamp01, Color, createRefArray, createSignal, Easing, Group, Line, makeScene, Rect, Txt, waitFor } from "beast-canvas";

type Pt = [number, number];
const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

function circumcircle(A: Pt, B: Pt, C: Pt) {
  const d = 2 * (A[0] * (B[1] - C[1]) + B[0] * (C[1] - A[1]) + C[0] * (A[1] - B[1]));
  const valid = clamp01((Math.abs(d) - 3500) / 14000);
  if (Math.abs(d) < 1e-2) return { center: [0, 0] as Pt, radius: 2400, valid: 0 };

  const [a2, b2, c2] = [A, B, C].map(([x, y]) => x * x + y * y);
  const ox = (a2 * (B[1] - C[1]) + b2 * (C[1] - A[1]) + c2 * (A[1] - B[1])) / d;
  const oy = (a2 * (C[0] - B[0]) + b2 * (A[0] - C[0]) + c2 * (B[0] - A[0])) / d;
  return { center: [ox, oy] as Pt, radius: Math.min(2400, Math.hypot(ox - A[0], oy - A[1])), valid };
}

export default makeScene("moving-circumcircle", function* (view) {
  const pointAX = createSignal(260);
  const mix = () => clamp01((pointAX() + 260) / 520); // 0 = left (black on white), 1 = right (white on black)
  const bg = () => Color.lerp("#ffffff", "#000000", mix(), "oklch");
  const accent = () => Color.lerp("#000000", "#ffffff", mix(), "oklch");
  const soft = () => Color.lerp("#3f3f46", "#d4d4d8", mix(), "oklch");

  const B: Pt = [0, 185];
  const C: Pt = [0, -185];
  const A = (): Pt => [pointAX(), 0];
  const cc = () => circumcircle(A(), B, C);
  const O = (): Pt => cc().center;
  const R = () => cc().radius;
  const valid = () => cc().valid;

  const dots = createRefArray<Circle>();
  const grid = new Group({ name: "dot-grid", opacity: 0.22 });
  for (let x = -840; x <= 840; x += 140)
    for (let y = -480; y <= 480; y += 120) grid.add(new Circle({ name: `dot-${x}-${y}`, ref: dots, x, y, radius: 3, fill: accent }));

  const edge = (from: Pt | (() => Pt), to: Pt | (() => Pt)) => new Line({ from, to, stroke: soft, strokeWidth: 3.5 });
  const bisector = (m: Pt | (() => Pt)) =>
    new Line({ from: m, to: O, lineDash: [10, 10], stroke: () => accent().withAlpha(0.5), strokeWidth: 2, opacity: valid });
  const dot = (pt: Pt | (() => Pt), r: number, fill: () => Color, opacity?: () => number) =>
    new Circle({
      x: () => (typeof pt === "function" ? pt()[0] : pt[0]),
      y: () => (typeof pt === "function" ? pt()[1] : pt[1]),
      radius: r,
      fill,
      stroke: bg,
      strokeWidth: 3,
      opacity,
    });

  const title = createRef<Txt>();

  view.add(
    new Rect({ name: "bg", width: 2400, height: 1400, fill: bg }),
    grid,
    new Line({ name: "track-A", from: [-420, 0], to: [420, 0], lineDash: [6, 8], stroke: () => accent().withAlpha(0.32), strokeWidth: 2 }),
    new Line({ name: "collinear-line", from: [0, -560], to: [0, 560], stroke: accent, strokeWidth: 5, opacity: () => 1 - valid() }),
    new Circle({
      name: "glow",
      x: () => O()[0],
      y: () => O()[1],
      radius: R,
      fill: "transparent",
      stroke: () => accent().withAlpha(0.25),
      strokeWidth: 14,
      opacity: valid,
    }),
    new Circle({
      name: "circumcircle",
      x: () => O()[0],
      y: () => O()[1],
      radius: R,
      fill: () => accent().withAlpha(0.08),
      stroke: accent,
      strokeWidth: 4,
      opacity: valid,
    }),
    bisector(() => mid(A(), B)),
    bisector(mid(B, C)),
    bisector(() => mid(C, A())),
    new Line({ name: "radius-OA", from: O, to: A, stroke: accent, strokeWidth: 3, endArrow: true, arrowSize: 12, opacity: valid }),
    edge(A, B),
    edge(B, C),
    edge(C, A),
    dot(A, 14, accent),
    dot(B, 11, soft),
    dot(C, 11, soft),
    dot(O, 10, accent, valid),
    new Txt({ text: "A", x: () => A()[0], y: 34, fontSize: 24, fontWeight: 800, fill: accent }),
    new Txt({ text: "B", x: -30, y: B[1] + 18, fontSize: 24, fontWeight: 800, fill: soft }),
    new Txt({ text: "C", x: -30, y: C[1] - 20, fontSize: 24, fontWeight: 800, fill: soft }),
    new Txt({ text: "O", x: () => O()[0] + 22, y: () => O()[1] - 24, fontSize: 22, fontWeight: 800, fill: accent, opacity: valid }),
    new Txt({ ref: title, text: "", x: -640, y: 430, fontSize: 42, fontWeight: 900, fill: () => accent().invert() }),
    new Txt({
      text: "A, B, C collinear  →  straight line (R = ∞)",
      y: 315,
      fontSize: 24,
      fontWeight: 700,
      fill: () => accent().invert(),
      opacity: () => 1 - valid(),
    }),
    new Txt({
      text: () =>
        valid() < 0.08
          ? `A.x = ${pointAX().toFixed(0)}  ·  R = ∞  ·  D = ∞`
          : `A.x = ${pointAX().toFixed(0)}  ·  R = ${R().toFixed(1)}  ·  D = ${(R() * 2).toFixed(1)}`,
      y: -445,
      fontSize: 26,
      fontWeight: 700,
      fill: soft,
    }),
  );

  yield all(...dots.map((d, i) => d.animate.random({ range: [24, 24], speed: 0.35, seed: i * 137 + 17 })));

  // Back & forth: right (white on black) <-> collinear line (R = ∞) <-> left (black on white)
  yield title().write("MOVING CIRCUMCIRCLE", 4);
  yield* pointAX(0, 2.8, Easing.easeInOutQuint);
  yield* waitFor(0.3);
  yield* pointAX(-260, 2.8, Easing.easeInOutQuint);
  yield* waitFor(0.4);
  yield* pointAX(0, 2.8, Easing.easeInOutQuint);
  yield* waitFor(0.4);
  yield* all(pointAX(260, 2.8, Easing.easeInOutQuint), title().unwrite(4));
  yield* waitFor(0.4);
});
