import assert from "node:assert/strict";
import test from "node:test";
import { all, Circle, createRefArray, Thread } from "../dist/beast-canvas.js";

function sampleAt(shape, options, targetTime, dt = 0.05) {
  const gen = shape.animate.random(options);
  gen.next();
  let t = 0;
  while (t < targetTime) {
    gen.next(dt);
    t += dt;
  }
  return [shape.position.x(), shape.position.y()];
}

test("shape.animate.random() is deterministic for a given seed", () => {
  const a = new Circle({ name: "glowA", radius: 50 });
  const b = new Circle({ name: "glowB", radius: 50 });
  const opts = { duration: 4, range: [120, 80], speed: 0.5, seed: 42 };
  const p1 = sampleAt(a, opts, 1.5);
  const p2 = sampleAt(b, opts, 1.5);
  assert.deepEqual(p1, p2);
});

test("shape.animate.random() auto-diverges by shape.name and stays bounded", () => {
  const a = new Circle({ name: "glowA", radius: 50 });
  const b = new Circle({ name: "glowB", radius: 50 });
  const opts = { duration: 4, range: [100, 60], speed: 0.6 };
  const p1 = sampleAt(a, opts, 1.5);
  const p2 = sampleAt(b, opts, 1.5);
  assert.notDeepEqual(p1, p2);
  assert.ok(Math.abs(p1[0]) <= 100.01 && Math.abs(p1[1]) <= 60.01);
  assert.ok(Math.abs(p2[0]) <= 100.01 && Math.abs(p2[1]) <= 60.01);
});

test("shape.animate.random() returns cleanly to base state when fadeEdges is true", () => {
  const c = new Circle({ name: "orb", x: 50, y: -30, radius: 20 });
  const gen = c.animate.random({ duration: 2, range: [90, 70], scaleAmount: 0.15, rotationAmount: 12 });
  let step = gen.next();
  while (!step.done) {
    step = gen.next(0.1);
  }
  assert.equal(c.position.x(), 50);
  assert.equal(c.position.y(), -30);
  assert.equal(c.scale.x(), 1);
  assert.equal(c.rotation.z(), 0);
});

test("createRefArray collects nodes via ref option and behaves like a real array", () => {
  const dots = createRefArray();
  for (let i = 0; i < 4; i++) {
    new Circle({ ref: dots, name: `dot-${i}`, x: i * 10, radius: 3 });
  }
  assert.equal(dots.length, 4);
  assert.equal(dots[2].name, "dot-2");
  assert.deepEqual(
    dots.map((d) => d.position.x()),
    [0, 10, 20, 30],
  );
  const names = [];
  for (const d of dots) names.push(d.name);
  assert.deepEqual(names, ["dot-0", "dot-1", "dot-2", "dot-3"]);
});

test("infinite yield shape.animate.random() runs as daemon and never pins scene length", () => {
  const glow = new Circle({ name: "glow", radius: 40 });
  const sceneThread = new Thread(function* () {
    yield glow.animate.random(); // default duration: Infinity
    let t = 0;
    while (t < 0.5) {
      t += yield;
    }
  });
  let steps = 0;
  while (sceneThread.step(0.1) && steps < 50) {
    steps++;
  }
  assert.ok(sceneThread.finished, "Parent thread should finish once main scene completes");
  assert.ok(steps < 10, `Expected ~5 steps, got ${steps}`);
});

test("yield all(...dots.map(d => d.animate.random())) propagates daemon flag", () => {
  const dots = createRefArray();
  for (let i = 0; i < 3; i++) new Circle({ ref: dots, name: `d-${i}`, radius: 4 });
  const sceneThread = new Thread(function* () {
    yield all(...dots.map((d) => d.animate.random({ range: [20, 20] })));
    let t = 0;
    while (t < 0.5) t += yield;
  });
  let steps = 0;
  while (sceneThread.step(0.1) && steps < 50) steps++;
  assert.ok(sceneThread.finished);
  assert.ok(steps < 10, `Expected ~5 steps, got ${steps}`);
});
