import assert from "node:assert/strict";
import test from "node:test";
import {
  all,
  cartesianToPolar,
  Circle,
  Easing,
  polarToCartesian,
} from "../dist/beast-canvas.js";

const approx = (actual, expected, eps = 1e-6) => {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `Expected ${actual} to be within ${eps} of ${expected}`,
  );
};

/** Drives a generator coroutine with fixed dt steps until completion. */
function runGen(gen, dt = 1 / 60, maxSteps = 2000) {
  let step = gen.next();
  let count = 0;
  while (!step.done && count < maxSteps) {
    step = gen.next(dt);
    count++;
  }
  assert.equal(step.done, true, "Generator did not finish within maxSteps");
}

test("polarToCartesian and cartesianToPolar round-trip in 2D and 3D", () => {
  const c2 = polarToCartesian(100, 90, 0);
  approx(c2[0], 0);
  approx(c2[1], 100);
  approx(c2[2], 0);

  const p2 = cartesianToPolar(c2[0], c2[1], c2[2]);
  approx(p2.r, 100);
  approx(p2.tX, 90);
  approx(p2.tY, 0);

  const p3 = cartesianToPolar(0, 100, 100);
  approx(p3.r, Math.hypot(100, 100));
  approx(p3.tX, 90);
  approx(p3.tY, 45);

  const c3 = polarToCartesian(p3.r, p3.tX, p3.tY);
  approx(c3[0], 0);
  approx(c3[1], 100);
  approx(c3[2], 100);
});

test("node.polar initializes and stays synced with node.position", () => {
  const orb = new Circle({
    radius: 20,
    polar: { r: 220, tX: 0, tY: 0 },
  });

  approx(orb.position.x(), 220);
  approx(orb.position.y(), 0);
  approx(orb.position.z(), 0);
  approx(orb.polar.r(), 220);
  approx(orb.polar.tX(), 0);
  approx(orb.polar.tY(), 0);

  // Aliases share the exact same underlying signal
  assert.equal(orb.polar.theta, orb.polar.tX);
  assert.equal(orb.polar.t, orb.polar.tX);
  assert.equal(orb.polar.phi, orb.polar.tY);

  // External Cartesian write immediately reflects on polar reads
  orb.position.set(0, 100, 100);
  approx(orb.polar.r(), Math.hypot(100, 100));
  approx(orb.polar.tX(), 90);
  approx(orb.polar.tY(), 45);

  // Polar write immediately reflects on Cartesian position
  orb.polar.theta(0).phi(0).r(150);
  approx(orb.position.x(), 150);
  approx(orb.position.y(), 0);
  approx(orb.position.z(), 0);
});

test("passing through r = 0 preserves cached angles", () => {
  const orb = new Circle({ radius: 10, polar: { r: 100, tX: 37, tY: 22 } });
  orb.polar.r(0);
  approx(orb.position.x(), 0);
  approx(orb.position.y(), 0);
  approx(orb.position.z(), 0);
  approx(orb.polar.tX(), 37);
  approx(orb.polar.tY(), 22);

  orb.polar.r(200);
  const expected = polarToCartesian(200, 37, 22);
  approx(orb.position.x(), expected[0]);
  approx(orb.position.y(), expected[1]);
  approx(orb.position.z(), expected[2]);
});

test("simultaneous all() tweens on r, tX, and tY work without wrap-around", () => {
  const orb = new Circle({ radius: 15, polar: { r: 220, tX: 0, tY: 0 } });

  const gen = all(
    orb.polar.tX(360, 1.0, Easing.linear),
    orb.polar.r(120, 0.5, Easing.linear).to(260, 0.5, Easing.linear),
    orb.polar.tY(45, 0.5, Easing.linear).to(-45, 0.5, Easing.linear),
  );
  runGen(gen, 1 / 60);

  approx(orb.polar.r(), 260);
  approx(orb.polar.tX(), 360);
  approx(orb.polar.tY(), -45);

  const expected = polarToCartesian(260, 360, -45);
  approx(orb.position.x(), expected[0]);
  approx(orb.position.y(), expected[1]);
  approx(orb.position.z(), expected[2]);
});

test("polar center offset and save/restore work correctly", () => {
  const orb = new Circle({
    radius: 10,
    polar: { center: [100, 50, 0], r: 80, tX: 90, tY: 0 },
  });
  approx(orb.position.x(), 100);
  approx(orb.position.y(), 130);
  approx(orb.position.z(), 0);

  // Changing center does not teleport the node
  orb.polar.center = [0, 0, 0];
  approx(orb.position.x(), 100);
  approx(orb.position.y(), 130);
  approx(orb.polar.r(), Math.hypot(100, 130));

  // save / restore on polar signal
  orb.polar.r.save();
  orb.polar.r(250);
  approx(orb.polar.r(), 250);
  orb.polar.r.restore();
  approx(orb.polar.r(), Math.hypot(100, 130));
});
