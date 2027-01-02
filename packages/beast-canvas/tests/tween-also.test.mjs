import test from "node:test";
import assert from "node:assert/strict";
import { createSignal, Easing, SignalVector3, Thread } from "../dist/beast-canvas.js";

function stepUntilDone(gen, dt = 0.25) {
  const th = new Thread(gen);
  let elapsed = 0;
  let alive = th.step(0);
  while (alive && elapsed < 20) {
    alive = th.step(dt);
    elapsed += dt;
  }
  assert.equal(alive, false, "thread should finish");
  return elapsed;
}

test(".also() runs concurrently with the preceding .to() step", () => {
  const a = createSignal(0);
  const b = createSignal(0);

  const th = new Thread(a(100, 1, Easing.linear).also(b(50, 1, Easing.linear)));
  assert.equal(th.step(0), true);
  assert.equal(a(), 0);
  assert.equal(b(), 0);

  th.step(0.5);
  assert.ok(Math.abs(a() - 50) < 1e-6);
  assert.ok(Math.abs(b() - 25) < 1e-6);

  th.step(0.5);
  th.step(0.01);
  assert.equal(a(), 100);
  assert.equal(b(), 50);
});

test(".also() waits for a longer sibling task before moving to next step", () => {
  const a = createSignal(0);
  const b = createSignal(0);
  const c = createSignal(0);

  const gen = a(100, 0.5, Easing.linear)
    .also(b(100, 1.0, Easing.linear))
    .to(200, 0.5, Easing.linear)
    .also(c(100, 0.5, Easing.linear));

  const th = new Thread(gen);
  th.step(0);
  th.step(0.5);
  // a reached 100 at 0.5s, but b is still at 50% so step 2 (a->200, c->100) must not have started
  assert.ok(Math.abs(b() - 50) < 1e-6);
  assert.equal(c(), 0);

  th.step(0.5); // finish b (t = 1.0)
  assert.equal(b(), 100);
  assert.equal(a(), 100);
  assert.equal(c(), 0);

  th.step(0.5);
  th.step(0.01);
  assert.equal(a(), 200);
  assert.equal(c(), 100);
});

test(".also() finishes with primary step when sibling task is shorter", () => {
  const a = createSignal(0);
  const b = createSignal(0);

  const th = new Thread(a(100, 1.0, Easing.linear).also(b(100, 0.25, Easing.linear)));
  th.step(0);
  th.step(0.5);
  assert.equal(b(), 100);
  assert.ok(Math.abs(a() - 50) < 1e-6);
  assert.equal(th.finished, false);

  th.step(0.5);
  th.step(0.01);
  assert.equal(a(), 100);
  assert.equal(th.finished, true);
});

test("multiple .also() calls on the same step merge and falsy tasks are ignored", () => {
  const a = createSignal(0);
  const b = createSignal(0);
  const c = createSignal(0);

  stepUntilDone(
    a(10, 0.5, Easing.linear)
      .also(undefined, b(20, 0.5, Easing.linear), null)
      .also(false, c(30, 0.5, Easing.linear)),
  );
  assert.equal(a(), 10);
  assert.equal(b(), 20);
  assert.equal(c(), 30);
});

test(".wait().also() runs sibling task concurrently during wait", () => {
  const a = createSignal(0);
  const b = createSignal(0);

  const th = new Thread(a(100, 0.5, Easing.linear).wait(0.5).also(b(50, 0.5, Easing.linear)));
  th.step(0);
  th.step(0.5);
  // First step finished at t = 0.5; b hasn't moved yet
  assert.equal(a(), 100);
  assert.equal(b(), 0);

  th.step(0.25);
  assert.ok(Math.abs(b() - 25) < 1e-6);

  th.step(0.25);
  th.step(0.01);
  assert.equal(b(), 50);
  assert.equal(th.finished, true);
});

test("SignalVector3 chains support .also() identically", () => {
  const pos = new SignalVector3(0, 0, 0);
  const opacity = createSignal(0);
  const rot = createSignal(0);

  stepUntilDone(
    pos([100, 200], 0.5, Easing.linear)
      .also(opacity(1, 0.5, Easing.linear))
      .wait(0.25)
      .to([0, 0], 0.5, Easing.linear)
      .also(rot(90, 0.5, Easing.linear)),
  );
  assert.deepEqual(pos.toArray(), [0, 0, 0]);
  assert.equal(opacity(), 1);
  assert.equal(rot(), 90);
});
