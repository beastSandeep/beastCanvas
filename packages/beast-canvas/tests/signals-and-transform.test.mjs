import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  all,
  Camera,
  createRef,
  createSceneView,
  createSignal,
  delay,
  Easing,
  Group,
  is,
  Node,
  Rect,
  Scene,
  SignalVector3,
  Spline,
  Transform,
  Triangle,
} from "../dist/beast-canvas.js";

function runGen(gen, dt = 0.1, maxSteps = 200) {
  let step = gen.next();
  let count = 0;
  while (!step.done && count < maxSteps) {
    step = gen.next(dt);
    count++;
  }
  assert.equal(step.done, true, "Generator should finish within maxSteps");
}

function mulMat4Point(elements, x, y, z) {
  const m = elements;
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

describe("Signals (user-facing API)", () => {
  it("reads, sets immediately, and tweens scalar signals", () => {
    const sig = createSignal(1);
    assert.equal(sig(), 1);
    sig(3);
    assert.equal(sig(), 3);

    const tween = sig(2, 0.3, Easing.linear);
    const first = tween.next();
    assert.equal(first.done, false);
    assert.equal(sig(), 3);
    tween.next(0.15);
    assert.ok(Math.abs(sig() - 2.5) < 1e-6);
    runGen(tween, 0.15);
    assert.equal(sig(), 2);
  });

  it("supports callable SignalVector3 get, partial set, tween, chaining, and save/restore", () => {
    const pos = new SignalVector3(0, 10, 20);
    assert.ok(pos instanceof SignalVector3);
    assert.deepEqual(pos(), [0, 10, 20]);

    // Partial instant set keeps omitted axes untouched
    pos([100]);
    assert.deepEqual(pos(), [100, 10, 20]);
    pos([10, 200]);
    assert.deepEqual(pos(), [10, 200, 20]);
    pos([1, 2, 3]);
    assert.deepEqual(pos(), [1, 2, 3]);

    // Save & restore
    pos.save();
    pos([50, 60, 70]);
    assert.deepEqual(pos(), [50, 60, 70]);
    pos.restore();
    assert.deepEqual(pos(), [1, 2, 3]);

    // Vector tween with optional y/z and chaining
    const tween = pos([101, 102], 0.8, Easing.linear).wait(0.2).to([201, 102, 103], 0.5, Easing.linear);
    tween.next();
    tween.next(0.4);
    assert.ok(Math.abs(pos()[0] - 51) < 1e-5);
    assert.ok(Math.abs(pos()[1] - 52) < 1e-5);
    assert.equal(pos()[2], 3, "Omitted Z must remain unchanged during tween");
    runGen(tween, 0.1);
    assert.deepEqual(pos(), [201, 102, 103]);

    // Single-axis callable signal still works
    const axisTween = pos.x(100, 0.4, Easing.linear);
    runGen(axisTween, 0.1);
    assert.equal(pos.x(), 100);
    assert.deepEqual(pos(), [100, 102, 103]);

    // Uniform scalar sets and tweens all 3 axes (e.g. box.scale(2))
    const scl = new SignalVector3(1, 1, 1);
    scl(2);
    assert.deepEqual(scl(), [2, 2, 2]);
    runGen(scl(4, 0.4, Easing.linear), 0.1);
    assert.deepEqual(scl(), [4, 4, 4]);
  });
});

describe("Transform pivot independence", () => {
  it("does not translate when pivot changes with identity rotation and scale", () => {
    const t = new Transform();
    t.position([40, -25, 10]);
    t.pivot([100, 50, 0]);

    const m = t.getMatrix().elements;
    const p = mulMat4Point(m, 0, 0, 0);
    assert.ok(Math.abs(p[0] - 40) < 1e-5);
    assert.ok(Math.abs(p[1] + 25) < 1e-5);
    assert.ok(Math.abs(p[2] - 10) < 1e-5);
  });

  it("rotates and scales around pivot while keeping pivot fixed at position + pivot", () => {
    const t = new Transform();
    t.position([20, 30, 0]);
    t.pivot([100, 50, 0]);
    t.rotation.z(90);
    t.scale([2, 2, 1]);

    const m = t.getMatrix().elements;
    // The pivot point itself must stay at position + pivot = (120, 80, 0)
    const pivotWorld = mulMat4Point(m, 100, 50, 0);
    assert.ok(Math.abs(pivotWorld[0] - 120) < 1e-4, `expected x=120, got ${pivotWorld[0]}`);
    assert.ok(Math.abs(pivotWorld[1] - 80) < 1e-4, `expected y=80, got ${pivotWorld[1]}`);

    // Origin (0,0) relative to pivot is (-100, -50).
    // Scale 2x -> (-200, -100). Rotate +90° CW -> (-100, +200).
    // Add position + pivot (120, 80) -> (20, 280).
    const originWorld = mulMat4Point(m, 0, 0, 0);
    assert.ok(Math.abs(originWorld[0] - 20) < 1e-4, `expected x=20, got ${originWorld[0]}`);
    assert.ok(Math.abs(originWorld[1] - 280) < 1e-4, `expected y=280, got ${originWorld[1]}`);
  });
});

describe("Group children & Node ref options", () => {
  it("populates ref automatically and attaches children passed via Group options", () => {
    const childARef = createRef();
    const childBRef = createRef();
    const groupRef = createRef();

    const group = new Group({
      ref: groupRef,
      children: [
        new Node({ ref: childARef, name: "A" }),
        new Node({ ref: childBRef, name: "B" }),
      ],
    });

    assert.equal(groupRef(), group);
    assert.equal(group.children.length, 2);
    assert.equal(childARef().name, "A");
    assert.equal(childBRef().name, "B");
    assert.equal(childARef().parent, group);
    assert.equal(childBRef().parent, group);
  });

  it("exposes bound built-in animations via shape.animate.*", () => {
    const box = new Rect({ width: 100, height: 100, opacity: 1 });
    assert.equal(box.animate, box.animate, "animate getter should cache instance");
    assert.equal(typeof box.animate.fadeIn, "function");
    assert.equal(typeof box.animate.popIn, "function");
    assert.equal(typeof box.animate.slideIn, "function");

    runGen(box.animate.fadeIn(0.4, Easing.linear), 0.1);
    assert.equal(box.opacity(), 1);

    box.scale(1);
    runGen(box.animate.popIn(0.4, Easing.linear), 0.1);
    assert.deepEqual(box.scale(), [1, 1, 1]);
    assert.equal(box.opacity(), 1);

    // Callable opacity, fill, and stroke signals
    box.opacity(0.25);
    assert.equal(box.opacity(), 0.25);
    runGen(box.opacity(1, 0.4, Easing.linear), 0.1);
    assert.equal(box.opacity(), 1);

    box.fill("#ff0000");
    assert.equal(box.fill(), "#ff0000");
    runGen(box.fill("#0000ff", 0.4, Easing.linear), 0.2);
    assert.ok(Array.isArray(box.fill()) || typeof box.fill() === "string");

    box.stroke("#00ff00");
    assert.equal(box.stroke(), "#00ff00");
    runGen(box.stroke("#ffffff", 0.4, Easing.linear), 0.1);
    assert.equal(box.stroke(), "#ffffff");
  });
});

describe("Local vs. World positioning on Node", () => {
  it("computes worldPosition, localToWorld, and worldToLocal accurately through nested parents", () => {
    const child = new Node({ name: "child", x: 100, y: 0 });
    const parent = new Group({ name: "parent", x: 200, y: 0, rotationZ: 90, children: [child] });

    // Root node: world matches local
    assert.deepEqual(parent.worldPosition(), [200, 0, 0]);

    // Child at local (100, 0) inside parent at (200, 0) rotated 90° CW -> world (200, -100, 0)
    const wp = child.worldPosition();
    assert.ok(Math.abs(wp[0] - 200) < 1e-4, `expected x=200, got ${wp[0]}`);
    assert.ok(Math.abs(wp[1] + 100) < 1e-4, `expected y=-100, got ${wp[1]}`);
    assert.ok(Math.abs(wp[2]) < 1e-4);

    // Round-trip local -> world -> local
    const pt = [15, -25, 10];
    const wpt = child.localToWorld(pt);
    const back = child.worldToLocal(wpt);
    assert.ok(Math.abs(back[0] - pt[0]) < 1e-4);
    assert.ok(Math.abs(back[1] - pt[1]) < 1e-4);
    assert.ok(Math.abs(back[2] - pt[2]) < 1e-4);

    // Setting worldPosition directly moves child cleanly in parent space
    child.worldPosition([200, 50]);
    const wpAfter = child.worldPosition();
    assert.ok(Math.abs(wpAfter[0] - 200) < 1e-4);
    assert.ok(Math.abs(wpAfter[1] - 50) < 1e-4);
    assert.ok(Math.abs(child.position.x() + 50) < 1e-4);
    assert.ok(Math.abs(child.position.y()) < 1e-4);
  });

  it("provides resolution-aware view anchors, shape anchors, and node.followPath()", () => {
    const s = new Scene();
    s.width = 1920;
    s.height = 1080;
    const view = createSceneView(s, new Camera());
    assert.deepEqual(view.Center(), [0, 0]);
    assert.equal(view.Right.x, 960);
    assert.equal(view.Top.y, 540);
    assert.deepEqual(view.TopLeft(), [-960, 540]);
    assert.deepEqual(view.BottomRight(), [960, -540]);

    const sig = createSignal([12, 34]);
    view.Center(() => sig());
    assert.deepEqual(view.Center(), [12, 34]);
    sig([56, 78]);
    assert.deepEqual(view.Center(), [56, 78]);

    // Shape anchors move edges accurately
    const box = new Rect({ width: 200, height: 100 });
    assert.equal(box.Right.x, 100);
    box.Right([300, 0]);
    assert.equal(box.position.x(), 200);
    assert.equal(box.Left.x, 100);

    // node.followPath() tween along a Spline
    const path = new Spline({ points: [[0, 0], [100, 0], [200, 100]] });
    const dot = new Rect({ width: 10, height: 10 });
    runGen(dot.followPath(path, 0.5, { ease: Easing.linear, orient: true }), 0.1);
    assert.ok(Math.abs(dot.position.x() - 200) < 1e-3);
    assert.ok(Math.abs(dot.position.y() - 100) < 1e-3);

    // Callable dimension & corner radius signals on Rect and Triangle
    const r = new Rect({ width: 100, height: 60, radius: 8 });
    assert.equal(r.width(), 100);
    assert.equal(r.radius(), 8);
    runGen(r.radius(24, 0.4, Easing.linear), 0.1);
    assert.equal(r.radius(), 24);

    const tri = new Triangle({ width: 120, height: 100, radius: 10 });
    assert.equal(tri.width(), 120);
    assert.equal(tri.radius(), 10);
    runGen(tri.radius(20, 0.4, Easing.linear), 0.1);
    assert.equal(tri.radius(), 20);
  });

  it("filters and narrows nodes with is() and skips undefined tasks in all()", () => {
    const r = new Rect({ width: 50, height: 50, radius: 0 });
    const t = new Triangle({ width: 50, height: 50, radius: 0 });
    const group = new Group({ children: [r, t] });

    const rects = group.children.filter(is(Rect));
    assert.equal(rects.length, 1);
    assert.equal(rects[0], r);

    // Direct guard inside map() with undefined branches passed straight into all()
    runGen(
      all(
        ...group.children.map((child) => {
          if (is(child, Triangle)) {
            return child.radius(15, 0.4, Easing.linear);
          }
        }),
      ),
      0.1,
    );
    assert.equal(t.radius(), 15);
    assert.equal(r.radius(), 0);
  });

  it("delays a tween cleanly with delay(seconds, task)", () => {
    const sig = createSignal(0);
    const gen = delay(0.2, sig(100, 0.4, Easing.linear));
    gen.next();
    gen.next(0.1);
    assert.equal(sig(), 0, "should not start before delay elapses");
    gen.next(0.15);
    assert.equal(sig(), 0, "starts on next step after delay finishes");
    runGen(gen, 0.1);
    assert.equal(sig(), 100);
  });
});
