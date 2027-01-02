import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ArrayModifier,
  Attractor,
  blendGeometry,
  booleanPolygons,
  ColorEffector,
  CopyPositionConstraint,
  CopyRotationConstraint,
  CopyScaleConstraint,
  createCustomGeometry,
  createEvaluationContext,
  createItemState,
  DelayEffector,
  DistanceConstraint,
  extrudePolygon,
  fragmentMesh,
  GridRepeater,
  LimitConstraint,
  LinearArray,
  LookAtConstraint,
  mergeGeometries,
  ModifierStack,
  morphGeometry,
  morphPolygons,
  Null,
  offsetGeometry,
  offsetPolygon,
  ParentConstraint,
  PostProcess,
  ProximityEffector,
  PullEffector,
  PushEffector,
  RadialArray,
  RandomEffector,
  Repulsor,
  resetItemState,
  RotationEffector,
  roundCorners,
  sampleMetaballField,
  ScaleEffector,
  SpiralArray,
  splitGeometry,
  StepEffector,
  subdivideMesh,
  trimPath,
} from "../dist/beast-canvas.js";

describe("Blender-style Array Modifiers", () => {
  const makeItems = (n = 6) => Array.from({ length: n }, (_, i) => createItemState({ index: i, count: n }));

  it("applies ArrayModifier, LinearArray, RadialArray, SpiralArray, and ModifierStack", () => {
    const items = makeItems(5);
    new ArrayModifier({ count: 5, constantOffset: { x: 100 } }).evaluate(items);
    assert.equal(items[0].position.x, 0);
    assert.equal(items[4].position.x, 400);

    const lin = makeItems(3);
    new LinearArray({ spacing: 50, center: true }).evaluate(lin);
    assert.equal(lin[0].position.x, -50);
    assert.equal(lin[2].position.x, 50);

    const rad = makeItems(4);
    new RadialArray({ radius: 100, plane: "xy" }).evaluate(rad);
    assert.ok(Math.abs(rad[0].position.x - 100) < 1e-4);
    assert.ok(Math.abs(rad[1].position.y - 100) < 1e-4);

    const sp = makeItems(5);
    new SpiralArray({ startRadius: 50, endRadius: 150, turns: 1 }).evaluate(sp);
    assert.ok(Math.abs(Math.hypot(sp[0].position.x, sp[0].position.y) - 50) < 1e-4);
    assert.ok(Math.abs(Math.hypot(sp[4].position.x, sp[4].position.y) - 150) < 1e-4);

    const stacked = makeItems(4);
    new ModifierStack().add(new LinearArray({ spacing: 40 })).evaluate(stacked, createEvaluationContext(), true);
    assert.equal(stacked[3].position.x, 60);
  });
});

describe("Constraints & Node hooks", () => {
  it("evaluates LookAt, Copy*, Limit, Distance, and Parent constraints directly on Node", () => {
    const target = new Null({ x: 100, y: 0, rotationZ: 45, scale: 2 });
    const follower = new Null({ x: 0, y: 0 });

    follower.addConstraint(new LookAtConstraint({ target, mode: "2d" }));
    follower.addConstraint(new CopyPositionConstraint({ target, axes: { x: true, y: false, z: false }, offset: { x: -20 } }));
    follower.addConstraint(new CopyRotationConstraint({ target, axes: { x: false, y: false, z: true } }));
    follower.addConstraint(new CopyScaleConstraint({ target, axes: { x: true, y: true, z: false } }));
    follower.evaluateConstraints();

    assert.equal(follower.position.x(), 80);
    assert.equal(follower.rotation.z(), 45);
    assert.equal(follower.scale.x(), 2);

    const clamped = new Null({ x: 500, y: -500 });
    clamped.addConstraint(new LimitConstraint({ min: { x: -100, y: -50 }, max: { x: 100, y: 50 } }));
    clamped.evaluateConstraints();
    assert.equal(clamped.position.x(), 100);
    assert.equal(clamped.position.y(), -50);

    const shell = new Null({ x: 10, y: 0 });
    shell.addConstraint(new DistanceConstraint({ target: new Null({ x: 0, y: 0 }), distance: 80, mode: "outside" }));
    shell.evaluateConstraints();
    assert.ok(Math.abs(shell.position.x() - 80) < 1e-4);

    const child = new Null();
    child.addConstraint(new ParentConstraint({ target: new Null({ x: 50, y: 60 }), offset: { x: 10, y: 0 } }));
    child.evaluateConstraints();
    assert.ok(Math.abs(child.position.x() - 60) < 1e-4);
    assert.ok(Math.abs(child.position.y() - 60) < 1e-4);
  });
});

describe("MoGraph Influence Effectors", () => {
  it("evaluates Attractor, Repulsor, Push, Pull, Scale, Rotation, Color, Random, Delay, Step, Proximity", () => {
    const ctx = createEvaluationContext({ time: 1.0, fps: 60 });
    const target = new Null({ x: 100, y: 0 });
    const item = createItemState({ index: 2, count: 5, position: { x: 0, y: 0, z: 0 }, scale: 1, opacity: 1 });

    new Attractor({ target, amount: 40 }).evaluate(item, ctx);
    assert.ok(item.position.x > 0);

    resetItemState(item);
    new Repulsor({ target, amount: 40 }).evaluate(item, ctx);
    assert.ok(item.position.x < 0);

    resetItemState(item);
    new PushEffector({ direction: { x: 0, y: 1 }, distance: 30 }).evaluate(item, ctx);
    assert.equal(item.position.y, 30);

    resetItemState(item);
    new PullEffector({ point: { x: 100, y: 0 }, factor: 0.5 }).evaluate(item, ctx);
    assert.equal(item.position.x, 50);

    resetItemState(item);
    new ScaleEffector({ scale: 2.5 }).evaluate(item, ctx);
    assert.equal(item.scale.x, 2.5);

    resetItemState(item);
    new RotationEffector({ rotation: 90 }).evaluate(item, ctx);
    assert.equal(item.rotation.z, 90);

    resetItemState(item);
    new ColorEffector({ stops: ["#000000", "#ff0000"] }).evaluate(item, ctx);
    assert.equal(item.color[0], 1);

    const r1 = createItemState({ index: 3, count: 5 });
    const r2 = createItemState({ index: 3, count: 5 });
    new RandomEffector({ seed: 42, position: { x: 50 } }).evaluate(r1, ctx);
    new RandomEffector({ seed: 42, position: { x: 50 } }).evaluate(r2, ctx);
    assert.equal(r1.position.x, r2.position.x);

    resetItemState(item);
    new DelayEffector({ delay: 0.3, amplitude: 20, frequency: 1 }).evaluate(item, ctx);
    assert.ok(Number.isFinite(item.position.y));

    resetItemState(item);
    new StepEffector({ scale: 3 }).evaluate(item, ctx);
    assert.ok(item.scale.x > 1);

    resetItemState(item);
    new ProximityEffector({ targets: [target], radius: 200, scale: 2 }).evaluate(item, ctx);
    assert.ok(item.scale.x > 1);
  });
});

describe("Immersive Grid metadata & masking", () => {
  const makeStub = () => ({
    position: { _x: 0, _y: 0, _z: 0, x() { return this._x; }, y() { return this._y; }, z() { return this._z; }, set(x, y, z) { this._x = x; this._y = y; this._z = z; } },
    rotation: { _x: 0, _y: 0, _z: 0, x() { return this._x; }, y() { return this._y; }, z() { return this._z; }, set(x, y, z) { this._x = x; this._y = y; this._z = z; } },
    scale: { _x: 1, _y: 1, _z: 1, x() { return this._x; }, y() { return this._y; }, z() { return this._z; }, set(x, y, z) { this._x = x; this._y = y; this._z = z; } },
    fill: "#38bdf8",
    opacity: 1,
    parent: null,
  });

  it("supports 3D layers, hex stagger, cell metadata, and filter carving", () => {
    const g = new GridRepeater({ rows: 3, columns: 3, layers: 2, gap: 50, stagger: "hex", createItem: makeStub });
    assert.equal(g.items.length, 18);
    assert.equal(g.items[0].u, 0);
    assert.equal(g.items[0].v, 0);
    assert.equal(g.items[0].w, 0);
    assert.equal(g.items[0].isEdge, true);
    assert.equal(g.items[17].layer, 1);

    const carved = new GridRepeater({
      rows: 3,
      columns: 3,
      gap: 40,
      filter: (m) => m.checker === 0,
      createItem: makeStub,
    });
    assert.equal(carved.items.length, 5);
  });
});

describe("Appearance GPU signals", () => {
  it("tracks dissolve, halftone, dither, and outline on PostProcess", () => {
    const pp = new PostProcess();
    for (const k of ["dissolve", "halftone", "dither", "outline"]) {
      pp[k](0.6);
      assert.equal(pp[k](), 0.6);
      assert.equal(pp.hasActiveEffects(), true);
      pp.reset();
      assert.equal(pp.hasActiveEffects(), false);
    }
  });
});

describe("Shape Transformations (3D meshOps & 2D pathOps)", () => {
  it("subdivides, extrudes, morphs, blends, merges, splits, offsets, and fragments meshes", () => {
    const tri = createCustomGeometry({
      positions: [0, 0, 0, 10, 0, 0, 0, 10, 0],
      indices: [0, 1, 2],
    });
    const sub = subdivideMesh(tri, 1);
    assert.equal(sub.triangleCount, 4);

    const ext = extrudePolygon([[-10, -10], [10, -10], [10, 10], [-10, 10]], 30);
    assert.ok(ext.triangleCount >= 16);

    const tri2 = createCustomGeometry({
      positions: [10, 0, 0, 20, 0, 0, 10, 10, 0],
      indices: [0, 1, 2],
    });
    const morphed = morphGeometry(tri, tri2, 0.5);
    assert.equal(morphed.vertices[0], 5);

    const blended = blendGeometry([tri, tri2], [1, 1]);
    assert.equal(blended.vertices[0], 5);

    const merged = mergeGeometries([tri, tri2]);
    assert.equal(merged.triangleCount, 2);

    const [neg, pos] = splitGeometry(merged, "x", 8);
    assert.equal(neg.triangleCount, 1);
    assert.equal(pos.triangleCount, 1);

    const inf = offsetGeometry(tri, 5);
    assert.equal(inf.vertexCount, 3);

    const frag = fragmentMesh(tri, 20, 42);
    assert.equal(frag.triangleCount, 1);
  });

  it("trims, rounds, offsets, morphs, booleans, and samples metaballs in 2D", () => {
    const sq = [[0, 0], [100, 0], [100, 100], [0, 100]];
    const trimmed = trimPath(sq, 0, 0.5);
    assert.ok(trimmed.length >= 2);

    const rounded = roundCorners(sq, 15, 3);
    assert.ok(rounded.length > sq.length);

    const off = offsetPolygon(sq, 10);
    assert.equal(off.length, sq.length);

    const morphed = morphPolygons(sq, [[0, 0], [50, 100], [100, 0]], 0.5);
    assert.equal(morphed.length, 4);

    const union = booleanPolygons(sq, [[50, 0], [150, 0], [150, 100], [50, 100]], "union");
    assert.equal(union(120, 50), true);
    assert.equal(union(200, 50), false);

    const field = sampleMetaballField(0, 0, [{ x: 0, y: 0, radius: 50 }]);
    assert.ok(field > 1);
  });
});
