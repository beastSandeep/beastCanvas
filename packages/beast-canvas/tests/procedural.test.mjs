import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  blendNumber,
  BoxField,
  CircleRepeater,
  CircleField,
  createEvaluationContext,
  createItemState,
  createSeededRandom,
  CurveField,
  CustomField,
  Driver,
  DriverGroup,
  Effect,
  fbm2D,
  FieldStack,
  GradientField,
  GridRepeater,
  LineField,
  LineRepeater,
  Modifier,
  NoiseField,
  Null,
  Repeater,
  resetItemState,
  resolveFalloff,
  ScatterRepeater,
  SpiralRepeater,
  syncItemsToInstancedMesh,
  WaveField,
} from "../dist/beast-canvas.js";

describe("falloff", () => {
  it("evaluates all presets and custom curves", () => {
    assert.equal(resolveFalloff("linear")(0.25), 0.25);
    assert.equal(resolveFalloff("smooth")(0), 0);
    assert.equal(resolveFalloff("smooth")(0.5), 0.5);
    assert.equal(resolveFalloff("smooth")(1), 1);
    assert.ok(resolveFalloff("easeIn")(0.5) < 0.5);
    assert.ok(resolveFalloff("easeOut")(0.5) > 0.5);
    assert.ok(Math.abs(resolveFalloff("easeInOut")(0.5) - 0.5) < 1e-6);
    assert.ok(resolveFalloff("exponential")(0.5) < 0.2);
    assert.equal(resolveFalloff("step")(0.49), 0);
    assert.equal(resolveFalloff("step")(0.5), 1);
    assert.equal(resolveFalloff((t) => t * t)(0.5), 0.25);
    // Clamping outside [0, 1]
    assert.equal(resolveFalloff("linear")(-0.5), 0);
    assert.equal(resolveFalloff("linear")(1.5), 1);
  });
});

describe("fields", () => {
  const ctx = createEvaluationContext({ time: 1.5, fps: 60 });

  it("samples CircleField, BoxField, LineField, GradientField", () => {
    const circle = new CircleField({ radius: 100, falloff: "linear" });
    assert.equal(circle.sample({ x: 0, y: 0, z: 0 }, ctx), 1);
    assert.ok(Math.abs(circle.sample({ x: 50, y: 0, z: 0 }, ctx) - 0.5) < 1e-6);
    assert.equal(circle.sample({ x: 150, y: 0, z: 0 }, ctx), 0);

    // innerRadius stays at 1.0
    const ring = new CircleField({ radius: 100, innerRadius: 50, falloff: "linear" });
    assert.equal(ring.sample({ x: 40, y: 0, z: 0 }, ctx), 1);
    assert.ok(Math.abs(ring.sample({ x: 75, y: 0, z: 0 }, ctx) - 0.5) < 1e-6);

    // invert flips output
    const invCircle = new CircleField({ radius: 100, falloff: "linear", invert: true });
    assert.equal(invCircle.sample({ x: 0, y: 0, z: 0 }, ctx), 0);
    assert.equal(invCircle.sample({ x: 120, y: 0, z: 0 }, ctx), 1);

    const box = new BoxField({ width: 100, height: 100, feather: 50, falloff: "linear" });
    assert.equal(box.sample({ x: 0, y: 0, z: 0 }, ctx), 1);
    assert.ok(Math.abs(box.sample({ x: 75, y: 0, z: 0 }, ctx) - 0.5) < 1e-6);
    assert.equal(box.sample({ x: 120, y: 0, z: 0 }, ctx), 0);

    const line = new LineField({
      from: { x: -50, y: 0, z: 0 },
      to: { x: 50, y: 0, z: 0 },
      radius: 40,
      falloff: "linear",
    });
    assert.equal(line.sample({ x: 0, y: 0, z: 0 }, ctx), 1);
    assert.ok(Math.abs(line.sample({ x: 0, y: 20, z: 0 }, ctx) - 0.5) < 1e-6);

    const grad = new GradientField({ angle: 0, length: 200, falloff: "linear" });
    assert.equal(grad.sample({ x: -100, y: 0, z: 0 }, ctx), 0);
    assert.equal(grad.sample({ x: 0, y: 0, z: 0 }, ctx), 0.5);
    assert.equal(grad.sample({ x: 100, y: 0, z: 0 }, ctx), 1);
  });

  it("tracks a moving/rotated/scaled Null target", () => {
    const ctrl = new Null({ name: "ctrl" });
    ctrl.position.set(100, 50, 0);
    ctrl.scale.set(2, 2, 1);

    const field = new CircleField({ target: ctrl, radius: 100, falloff: "linear" });
    assert.equal(field.sample({ x: 100, y: 50, z: 0 }, ctx), 1);
    // World distance 100 / scale 2 = local distance 50 => influence 0.5
    assert.ok(Math.abs(field.sample({ x: 200, y: 50, z: 0 }, ctx) - 0.5) < 1e-6);

    ctrl.position.set(-100, 0, 0);
    assert.equal(field.sample({ x: -100, y: 0, z: 0 }, ctx), 1);
  });

  it("samples WaveField, CurveField, CustomField, and enhanced NoiseField", () => {
    const wave = new WaveField({ wavelength: 100, speed: 1, dampingRadius: 400 });
    const wVal = wave.sample({ x: 25, y: 0, z: 0 }, ctx);
    assert.ok(wVal >= 0 && wVal <= 1);
    assert.equal(wave.sample({ x: 500, y: 0, z: 0 }, ctx), 0);

    // Frozen noise (animate: false) stays identical across timestamps
    const frozen = new NoiseField({ seed: 99, octaves: 3, animate: false, lacunarity: 2.2, persistence: 0.45 });
    assert.equal(
      frozen.sample({ x: 120, y: 40, z: 0 }, createEvaluationContext({ time: 0 })),
      frozen.sample({ x: 120, y: 40, z: 0 }, createEvaluationContext({ time: 42 })),
    );

    // Seamless loopPeriod: t = 0 matches t = loopPeriod
    const loopNoise = new NoiseField({ seed: 11, loopPeriod: 4, speed: 0.8 });
    const atStart = loopNoise.sample({ x: 80, y: -30, z: 0 }, createEvaluationContext({ time: 0 }));
    const atEnd = loopNoise.sample({ x: 80, y: -30, z: 0 }, createEvaluationContext({ time: 4 }));
    assert.ok(Math.abs(atStart - atEnd) < 1e-6);

    // Ridge + bias + offset stay clamped in [0, 1]
    const ridged = new NoiseField({ seed: 7, ridge: true, bias: 0.15, offset: { x: 10, y: -5 } });
    const rVal = ridged.sample({ x: 30, y: 60, z: 0 }, ctx);
    assert.ok(rVal >= 0 && rVal <= 1);

    const curve = new CurveField({
      points: [
        { x: 0, y: 0, z: 0 },
        { x: 100, y: 0, z: 0 },
      ],
      radius: 50,
      falloff: "linear",
    });
    assert.equal(curve.sample({ x: 50, y: 0, z: 0 }, ctx), 1);
    assert.ok(Math.abs(curve.sample({ x: 50, y: 25, z: 0 }, ctx) - 0.5) < 1e-6);

    const custom = new CustomField({
      sample: (p, c) => Math.sin(p.x * 0.01 + c.time) * 0.5 + 0.5,
    });
    const cVal = custom.sample({ x: 100, y: 0, z: 0 }, ctx);
    assert.ok(cVal >= 0 && cVal <= 1);
  });

  it("combines fields cleanly with FieldStack", () => {
    const a = new CustomField({ sample: () => 0.6 });
    const b = new CustomField({ sample: () => 0.5 });

    assert.equal(new FieldStack().sample({ x: 0, y: 0, z: 0 }, ctx), 0);
    assert.equal(new FieldStack().add(a).add(b).sample({ x: 0, y: 0, z: 0 }, ctx), 1);
    assert.ok(Math.abs(new FieldStack().add(a).subtract(b).sample({ x: 0, y: 0, z: 0 }, ctx) - 0.1) < 1e-6);
    assert.ok(Math.abs(new FieldStack().add(a).multiply(b).sample({ x: 0, y: 0, z: 0 }, ctx) - 0.3) < 1e-6);
    assert.ok(Math.abs(new FieldStack().add(a).min(b).sample({ x: 0, y: 0, z: 0 }, ctx) - 0.5) < 1e-6);
    assert.ok(Math.abs(new FieldStack().add(a).max(b).sample({ x: 0, y: 0, z: 0 }, ctx) - 0.6) < 1e-6);
    assert.ok(Math.abs(new FieldStack().add(a).invert().sample({ x: 0, y: 0, z: 0 }, ctx) - 0.4) < 1e-6);
    assert.ok(
      Math.abs(new FieldStack().add(a).blend(b, (cur, inc) => (cur + inc) * 0.5).sample({ x: 0, y: 0, z: 0 }, ctx) - 0.55) < 1e-6,
    );

    const s = new FieldStack().add(a).clear();
    assert.equal(s.sample({ x: 0, y: 0, z: 0 }, ctx), 0);
  });
});

describe("effects, drivers, modifiers, and blending", () => {
  it("supports replace, add, multiply, min, max, and custom blend modes", () => {
    assert.equal(blendNumber(2, 6, 0.5, "replace"), 4);
    assert.equal(blendNumber(2, 4, 0.5, "add"), 4);
    assert.equal(blendNumber(2, 3, 0.5, "multiply"), 4);
    assert.equal(blendNumber(5, 1, 0.5, "min"), 3);
    assert.equal(blendNumber(2, 6, 0.5, "max"), 4);
    assert.equal(blendNumber(2, 10, 0.5, "custom", (c, t, w) => c + t * w * 0.1), 2.5);
  });

  it("applies predefined properties, custom apply(), and respects enabled=false", () => {
    const item = createItemState({ index: 2, row: 1, col: 0, count: 6, position: { x: 10, y: 20, z: 0 }, scale: 1, opacity: 1 });
    let capturedIdx = -1;
    const fx = new Effect({
      position: { x: 30, y: 40 },
      rotation: { x: 15, y: 30, z: 90 },
      scale: { x: 2, y: 3 },
      color: [1, 0, 0, 1],
      opacity: 0.5,
      apply: (_it, _s, c) => {
        capturedIdx = c.index;
      },
    });
    const ctx = createEvaluationContext({ time: 0.5, fps: 60 });
    fx.evaluate(item, ctx);
    assert.equal(item.position.x, 30);
    assert.equal(item.position.y, 40);
    assert.equal(item.rotation.x, 15);
    assert.equal(item.rotation.z, 90);
    assert.equal(item.scale.x, 2);
    assert.equal(item.scale.y, 3);
    assert.equal(item.color[0], 1);
    assert.equal(item.color[1], 0);
    assert.equal(item.opacity, 0.5);
    assert.equal(capturedIdx, 2);

    // Disabled effect leaves state untouched after reset
    resetItemState(item);
    fx.enabled = false;
    fx.evaluate(item, ctx);
    assert.equal(item.position.x, 10);
    assert.equal(item.opacity, 1);
  });

  it("evaluates Driver, DriverGroup, and Modifier deterministically", () => {
    let out = 0;
    const drv = new Driver({
      source: (c) => c.time * 10,
      map: (v) => v * 0.5,
      target: (v) => {
        out = v;
      },
    });
    const group = new DriverGroup().add(drv);
    group.evaluate(createEvaluationContext({ time: 4 }));
    assert.equal(out, 20);

    drv.enabled = false;
    out = 99;
    group.evaluate(createEvaluationContext({ time: 10 }));
    assert.equal(out, 99);

    const item = createItemState({ scale: 1 });
    const mod = new Modifier((it, c) => {
      it.scale.x += c.time;
    });
    mod.evaluate(item, createEvaluationContext({ time: 2 }));
    assert.equal(item.scale.x, 3);
  });

  it("preserves base state and evaluates deterministically on direct frame jumps", () => {
    const item = createItemState({
      index: 3,
      position: { x: 40, y: -20, z: 0 },
      scale: 1,
      opacity: 0.8,
    });

    const noise = new NoiseField({ seed: 777, scale: 0.01, speed: 0.5 });
    const effect = new Effect({
      field: noise,
      scale: 2.5,
      rotation: 180,
      opacity: 1,
      blend: "replace",
    });

    for (let f = 0; f <= 100; f++) {
      resetItemState(item);
      effect.evaluate(item, createEvaluationContext({ time: f / 60, frame: f, fps: 60 }));
    }
    const seqSnap = {
      sx: item.scale.x,
      rz: item.rotation.z,
      op: item.opacity,
      baseX: item.basePosition.x,
    };

    const fresh = createItemState({
      index: 3,
      position: { x: 40, y: -20, z: 0 },
      scale: 1,
      opacity: 0.8,
    });
    resetItemState(fresh);
    effect.evaluate(fresh, createEvaluationContext({ time: 100 / 60, frame: 100, fps: 60 }));

    assert.equal(fresh.scale.x, seqSnap.sx);
    assert.equal(fresh.rotation.z, seqSnap.rz);
    assert.equal(fresh.opacity, seqSnap.op);
    assert.equal(fresh.basePosition.x, 40);
    assert.equal(seqSnap.baseX, 40);
  });

  it("keeps seeded PRNG and fbm2D deterministic", () => {
    const r1 = createSeededRandom(2026);
    const r2 = createSeededRandom(2026);
    for (let i = 0; i < 10; i++) assert.equal(r1(), r2());
    assert.equal(fbm2D(1.23, 4.56, 42, 4), fbm2D(1.23, 4.56, 42, 4));
  });
});

describe("Repeater, GridRepeater & instanced sync", () => {
  const makeStubShape = () => ({
    position: {
      _x: 0, _y: 0, _z: 0,
      x() { return this._x; },
      y() { return this._y; },
      z() { return this._z; },
      set(x, y, z) { this._x = x; this._y = y; this._z = z; },
    },
    rotation: {
      _x: 0, _y: 0, _z: 0,
      x() { return this._x; },
      y() { return this._y; },
      z() { return this._z; },
      set(x, y, z) { this._x = x; this._y = y; this._z = z; },
    },
    scale: {
      _x: 1, _y: 1, _z: 1,
      x() { return this._x; },
      y() { return this._y; },
      z() { return this._z; },
      set(x, y, z) { this._x = x; this._y = y; this._z = z; },
    },
    fill: "#38bdf8",
    opacity: 1,
    parent: null,
  });

  it("creates deterministic grid, circle, and seeded random layouts", () => {
    const grid = new GridRepeater({ rows: 2, columns: 3, gap: 100, createItem: makeStubShape });
    assert.equal(grid.items.length, 6);
    assert.equal(grid.items[0].row, 0);
    assert.equal(grid.items[0].col, 0);
    assert.equal(grid.items[5].row, 1);
    assert.equal(grid.items[5].col, 2);

    const rA = new Repeater({ pattern: "random", count: 8, seed: 555, createItem: makeStubShape });
    const rB = new Repeater({ pattern: "random", count: 8, seed: 555, createItem: makeStubShape });
    for (let i = 0; i < 8; i++) {
      assert.equal(rA.items[i].basePosition.x, rB.items[i].basePosition.x);
      assert.equal(rA.items[i].basePosition.y, rB.items[i].basePosition.y);
    }

    // syncItemsToInstancedMesh commits transforms & colors
    let commits = 0;
    const transforms = [];
    const colors = [];
    const fakeInstanced = {
      count: 4,
      setTransformAt(i, t) { transforms[i] = t; },
      setColorAt(i, c) { colors[i] = c; },
      commit() { commits++; },
    };
    syncItemsToInstancedMesh(grid.items, fakeInstanced);
    assert.equal(transforms.length, 4);
    assert.equal(colors.length, 4);
    assert.equal(commits, 1);
  });

  it("supports Effect.strength signal, named lookup/toggle/remove, skipZero, ease, and oklch color blending", () => {
    const grid = new GridRepeater({ rows: 1, columns: 3, gap: 200, createItem: makeStubShape });
    const ctx = createEvaluationContext({ time: 0 });
    const field = new CircleField({ radius: 100, falloff: "linear" });

    // 1) strength signal + ease + oklch colorSpace
    const fx = new Effect({
      name: "pulse",
      field,
      strength: 0,
      ease: (t) => t * t,
      position: { z: 100 },
      color: "#38bdf8",
      colorSpace: "oklch",
    });
    grid.addEffect(fx);
    assert.equal(grid.getEffect("pulse"), fx);
    assert.equal(fx.strength(), 0);

    grid.evaluate(ctx);
    assert.equal(grid.items[1].position.z, 0);

    fx.strength(1);
    grid.evaluate(ctx);
    assert.equal(grid.items[1].position.z, 100);
    assert.equal(grid.items[0].position.z, 0); // outside radius

    // 2) toggleEffect disables & re-enables cleanly
    grid.toggleEffect("pulse", false);
    grid.evaluate(ctx);
    assert.equal(grid.items[1].position.z, 0);
    grid.toggleEffect("pulse");
    assert.equal(fx.enabled, true);

    // 3) removeEffect by name
    grid.removeEffect("pulse");
    assert.equal(grid.getEffect("pulse"), undefined);

    // 4) skipZero: false still calls apply() for items outside the field (with strength = 0)
    const seen = [];
    grid.addEffect({
      name: "resting",
      field,
      skipZero: false,
      apply: (item, strength) => {
        seen.push([item.index, strength]);
        item.position.y = strength === 0 ? -10 : 10;
      },
    });
    grid.evaluate(ctx);
    assert.equal(seen.length, 3);
    assert.equal(grid.items[0].position.y, -10);
    assert.equal(grid.items[1].position.y, 10);
    assert.equal(grid.items[2].position.y, -10);
  });

  it("supports children[] input and specialized Repeaters", () => {
    const items = [makeStubShape(0), makeStubShape(1), makeStubShape(2)];
    const line = new LineRepeater({ gap: 100, children: items });
    assert.equal(line.items.length, 3);
    assert.equal(line.items[0].basePosition.x, -100);
    assert.equal(line.items[1].basePosition.x, 0);
    assert.equal(line.items[2].basePosition.x, 100);

    const circle = new CircleRepeater({ radius: 120, count: 4, createItem: makeStubShape });
    assert.equal(circle.items.length, 4);

    const spiral = new SpiralRepeater({ radius: 60, endRadius: 200, count: 6, createItem: makeStubShape });
    assert.equal(spiral.items.length, 6);

    const scatter = new ScatterRepeater({ spread: [400, 300], count: 5, seed: 42, createItem: makeStubShape });
    assert.equal(scatter.items.length, 5);
  });
});
