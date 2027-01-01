import assert from "node:assert/strict";
import test from "node:test";
import {
  Camera,
  Easing,
  Interpolation,
  isVec2Like,
  isVec3Like,
  isVec4Like,
  vec2Like,
  vec3Like,
  vec4Like,
  Vector2,
  Vector3,
  Vector4,
} from "../dist/beast-canvas.js";

const approx = (a, b, eps = 1e-4) => {
  assert.ok(Math.abs(a - b) <= eps, `Expected ${a} ≈ ${b} (eps=${eps})`);
};

function runGen(gen, dt = 0.05) {
  let step = gen.next();
  let guard = 0;
  while (!step.done && guard < 1000) {
    step = gen.next(dt);
    guard++;
  }
}

test("Interpolation scalar, logLerp, remap, angle, and vector helpers", () => {
  approx(Interpolation.lerp(0, 100, 0.25), 25);
  // logLerp(1, 16, 0.5) === sqrt(16) === 4 (geometric midpoint, not 8.5!)
  approx(Interpolation.logLerp(1, 16, 0.5), 4);
  approx(Interpolation.logLerp(0.5, 8, 0.5), 2);
  approx(Interpolation.inverseLerp(10, 20, 15), 0.5);
  approx(Interpolation.remap(15, 10, 20, 0, 100), 50);
  approx(Interpolation.angle(350, 10, 0.5), 360);
  assert.deepEqual(Interpolation.vec2([0, 0], [10, 20], 0.5), [5, 10]);
  assert.deepEqual(Interpolation.vec3([0, 0, 0], [2, 4, 6], 0.5), [1, 2, 3]);
  assert.deepEqual(Interpolation.value([0, 10], [10, 20], 0.5), [5, 15]);
});

test("Interpolation custom easing registry & combinators", () => {
  const custom = Interpolation.registerEasing("test-quad", (t) => t * t);
  assert.equal(Interpolation.getEasing("test-quad"), custom);
  approx(Interpolation.ease(0.5, "test-quad"), 0.25);

  const rev = Interpolation.reverse(Easing.easeInQuad);
  approx(rev(0.5), 0.75);

  const step = Interpolation.steps(4, "end");
  approx(step(0.6), 0.5);
  approx(step(1.0), 1.0);

  let last = 0;
  runGen(
    Interpolation.tween(1, 16, 1.0, (v) => {
      last = v;
    }, { mode: "log", ease: "linear" }),
    0.1,
  );
  approx(last, 16);
});

test("Camera.zoomTo and Camera.zoomBy use logarithmic interpolation", () => {
  const cam = new Camera();
  cam.projection = "orthographic";
  cam.zoom(1);
  const gen = cam.zoomTo(16, 1.0, Easing.linear);
  gen.next();
  gen.next(0.5);
  // Geometric midpoint between 1 and 16 is 4 (NOT linear 8.5!)
  approx(cam.zoom(), 4, 0.05);
  runGen(gen, 0.1);
  approx(cam.zoom(), 16);

  runGen(cam.zoomBy(0.25, 0.5, Easing.linear), 0.1);
  approx(cam.zoom(), 4);
});

test("vec2Like, vec3Like, vec4Like normalize scalars, tuples, and objects", () => {
  assert.deepEqual(vec2Like(5), [5, 5]);
  assert.deepEqual(vec2Like([3]), [3, 0]);
  assert.deepEqual(vec2Like({ x: 4, y: 7 }), [4, 7]);
  assert.deepEqual(vec2Like(new Vector2(2, 9)), [2, 9]);
  assert.equal(isVec2Like({ x: 1 }), true);

  assert.deepEqual(vec3Like(3), [3, 3, 3]);
  assert.deepEqual(vec3Like([1, 2]), [1, 2, 0]);
  assert.deepEqual(vec3Like({ x: 1, z: 5 }), [1, 0, 5]);
  assert.deepEqual(vec3Like(new Vector3(1, 2, 3)), [1, 2, 3]);
  assert.deepEqual(vec3Like(new Vector2(2, 9)), [2, 9, 0]);
  assert.equal(isVec3Like(new Vector2(2, 9)), true);
  assert.equal(isVec3Like([1, 2]), true);

  assert.deepEqual(vec4Like(1), [1, 1, 1, 1]);
  assert.deepEqual(vec4Like([1, 2, 3]), [1, 2, 3, 1]);
  assert.deepEqual(vec4Like({ r: 0.5, g: 0.2, b: 0.8 }), [0.5, 0.2, 0.8, 1]);
  assert.deepEqual(vec4Like(new Vector4(1, 2, 3, 4)), [1, 2, 3, 4]);
  assert.equal(isVec4Like({ r: 1, g: 0, b: 0 }), true);
});
