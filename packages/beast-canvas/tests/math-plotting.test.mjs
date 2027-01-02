import assert from "node:assert/strict";
import test from "node:test";
import {
  Axes,
  createDeferredEffect,
  createEffect,
  createSignal,
  flushDeferredEffects,
  FunctionGraph,
  NumberLine,
  NumberPlane,
  PolarPlane,
} from "../dist/beast-canvas.js";

const approx = (actual, expected, eps = 1e-4) => {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `Expected ${actual} to be within ${eps} of ${expected}`,
  );
};

test("NumberLine maps n2p and p2n accurately", () => {
  const line = new NumberLine({ range: [-5, 5, 1], length: 1000 });
  const [x0, y0] = line.n2p(0);
  approx(x0, 0);
  approx(y0, 0);
  approx(line.n2p(5)[0], 500);
  approx(line.n2p(-5)[0], -500);
  approx(line.p2n(250), 2.5);
  approx(line.p2n(-500), -5);
});

test("Axes and NumberPlane map c2p and p2c accurately", () => {
  const plane = new NumberPlane({
    xRange: [-6, 6, 1],
    yRange: [-3, 3, 1],
    width: 1200,
    height: 600,
  });

  const [ox, oy] = plane.c2p(0, 0);
  approx(ox, 0);
  approx(oy, 0);
  const [px, py] = plane.c2p(3, 1.5);
  approx(px, 300);
  approx(py, 150);

  const [mx, my] = plane.p2c(-300, -150);
  approx(mx, -3);
  approx(my, -1.5);
});

test("FunctionGraph splits across asymptotes and computes numerical derivative", () => {
  const inv = new FunctionGraph({
    fn: (x) => 1 / x,
    xRange: [-4, 4],
    yClip: [-10, 10],
    samples: 80,
  });
  // Multiple M commands confirm path broke cleanly across x = 0 asymptote
  const moveCount = (inv.d.match(/\bM\b/g) || []).length;
  assert.ok(moveCount >= 2, `Expected discontinuity break (>= 2 M commands), got ${moveCount}`);

  const quad = new FunctionGraph({ fn: (x) => x * x, xRange: [-3, 3], samples: 60 });
  approx(quad.valueAt(2), 4);
  approx(quad.derivativeAt(2), 4, 1e-2);
});

test("Axes factories (plot, area, riemannRects, tangentLine, dot) attach cleanly", () => {
  const axes = new Axes({
    xRange: [-4, 4, 1],
    yRange: [-2, 2, 1],
    width: 800,
    height: 400,
  });
  const baseCount = axes.children.length;

  const wave = axes.plot((x) => Math.sin(x));
  const shade = axes.area(wave, [0, Math.PI]);
  const rects = axes.riemannRects(wave, { xRange: [0, Math.PI], dx: Math.PI / 4 });
  const tan = axes.tangentLine(wave, 0);
  const dot = axes.dot(0, 0);

  assert.equal(axes.children.length, baseCount + 5);
  assert.ok(wave.d.startsWith("M "));
  assert.ok(shade.d.endsWith(" Z"));
  assert.equal(rects.children.length, 4);
  assert.ok(tan);
  assert.ok(dot);
});

test("PolarPlane maps p2c/c2p and plots polar curves", () => {
  const polar = new PolarPlane({ radius: 300, maxR: 3, rStep: 1, angleStep: 45 });
  const [px, py] = polar.p2c(3, 90);
  approx(px, 0);
  approx(py, 300);

  const back = polar.c2p(300, 0);
  approx(back.r, 3);
  approx(back.angleDeg, 0);

  const rose = polar.plotPolar((theta) => 2.5 * Math.cos(4 * theta), { samples: 200 });
  assert.ok(rose.d.startsWith("M "));
  assert.ok(rose.d.includes(" L "));
});

test("createEffect runs immediately and createDeferredEffect batches until flush", () => {
  const a = createSignal(1);
  const b = createSignal(2);
  let syncSum = 0;
  let syncCalls = 0;
  const unsubSync = createEffect(() => {
    syncCalls++;
    syncSum = a() + b();
  });
  assert.equal(syncCalls, 1);
  assert.equal(syncSum, 3);

  a(5);
  assert.equal(syncCalls, 2);
  assert.equal(syncSum, 7);
  unsubSync();
  a(10);
  assert.equal(syncCalls, 2); // unsubscribed

  let defSum = 0;
  let defCalls = 0;
  const unsubDef = createDeferredEffect(() => {
    defCalls++;
    defSum = a() + b();
  });
  assert.equal(defCalls, 1);
  assert.equal(defSum, 12);

  a(20);
  b(30);
  assert.equal(defCalls, 1); // still deferred
  flushDeferredEffects();
  assert.equal(defCalls, 2); // batched into a single run!
  assert.equal(defSum, 50);
  unsubDef();
});

test("RiemannRectsGroup rebuilds on dx change and converges toward exact integral", () => {
  const axes = new Axes({ xRange: [0, Math.PI, 1], yRange: [0, 1.5, 1], width: 600, height: 300 });
  const rects = axes.riemannRects((x) => Math.sin(x), {
    xRange: [0, Math.PI],
    dx: Math.PI / 4,
    inputSample: "center",
  });
  assert.equal(rects.children.length, 4);
  const coarseErr = Math.abs(rects.sum() - 2);

  rects.dx(Math.PI / 64);
  rects.syncReactiveProps();
  assert.equal(rects.children.length, 64);
  const fineErr = Math.abs(rects.sum() - 2);
  assert.ok(fineErr < coarseErr && fineErr < 0.01);

  // strokeWidth signal updates both existing rects and newly rebuilt rects
  rects.strokeWidth(0);
  rects.syncReactiveProps();
  assert.equal(rects.children[0].strokeWidth(), 0);
  rects.dx(Math.PI / 32);
  rects.syncReactiveProps();
  assert.equal(rects.children.length, 32);
  assert.equal(rects.children[0].strokeWidth(), 0);
});
