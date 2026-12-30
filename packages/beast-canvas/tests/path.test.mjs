import assert from "node:assert/strict";
import test from "node:test";
import { Color, compilePathAnchors, Path } from "../dist/beast-canvas.js";

test("compilePathAnchors supports mixed plain points, per-vertex radius, and rounded corners", () => {
  const d = compilePathAnchors(
    [
      [-100, -50],
      { at: [100, -50], radius: 24 },
      [100, 50],
      [-100, 50],
    ],
    { closed: true, radius: 10 },
  );
  assert.match(d, /^M /);
  assert.match(d, /Q /); // corner fillet commands
  assert.match(d, /Z$/);
});

test("compilePathAnchors handles relative handles, symmetric mirroring, and auto-smooth", () => {
  const dSym = compilePathAnchors([
    { at: [0, 0], out: [40, -60], mode: "symmetric" },
    { at: [120, 0], smooth: true, tension: 0.4 },
    { at: [240, 0], in: [-40, 60] },
  ]);
  assert.match(dSym, /C /);

  const dBlob = compilePathAnchors(
    [
      [0, -100],
      [100, 0],
      [0, 100],
      [-100, 0],
    ],
    { closed: true, smooth: true, tension: 0.45 },
  );
  assert.equal((dBlob.match(/C /g) ?? []).length, 4);
  assert.match(dBlob, /Z$/);
});

test("Path fluent builder generates valid SVG commands and clears cleanly", () => {
  const p = new Path({ stroke: "#38bdf8", strokeWidth: 4 })
    .startAt(-100, 0)
    .lineTo(0, -80)
    .quadTo(60, -80, 100, 0)
    .cubicTo(80, 60, -80, 60, -100, 0)
    .close();
  const svg = p.toSVG();
  assert.match(svg, /^M -100 0 L 0 -80 Q 60 -80, 100 0 C /);
  assert.match(svg, /Z$/);
  assert.ok(p.length() > 300);

  p.clear();
  assert.equal(p.toSVG(), "");
  assert.equal(p.length(), 0);
});

test("Path samples position, tangent, normal, and Motion Canvas getPointAtPercentage()", () => {
  const line = new Path({
    data: "M -100 0 L 100 0",
    fill: Color.rgba(0, 0, 0, 0),
  });
  const mid = line.getPointAtPercentage(0.5);
  assert.ok(Math.abs(mid.position.x() - 0) < 0.5);
  assert.ok(Math.abs(mid.position.y() - 0) < 0.5);
  assert.ok(Math.abs(mid.tangent.x - 1) < 1e-3);
  assert.ok(Math.abs(mid.tangent.degrees) < 1e-2);
  assert.ok(Math.abs(mid.normal.y() - 1) < 1e-3);

  const pts = line.toPoints(5);
  assert.equal(pts.length, 5);
  assert.ok(Math.abs(pts[0][0] + 100) < 0.5);
  assert.ok(Math.abs(pts[4][0] - 100) < 0.5);
});

test("Path trim signals (start, end, offset, fillOpacity) and drawStroke/write/trace run cleanly", () => {
  const p = Path.fromPoints(
    [
      [-120, 0],
      [0, -90],
      [120, 0],
    ],
    { smooth: true, end: 0, fillOpacity: 0 },
  );
  assert.equal(p.start(), 0);
  assert.equal(p.end(), 0);
  assert.equal(p.fillOpacity(), 0);

  const runGen = (gen, frames = 20, dt = 0.05) => {
    let step = gen.next();
    for (let i = 0; i < frames && !step.done; i++) {
      step = gen.next(dt);
    }
  };

  runGen(p.write(0.5), 25, 0.05);
  assert.equal(p.end(), 1);
  assert.equal(p.fillOpacity(), 1);

  runGen(p.drawStroke(0.4), 20, 0.05);
  assert.equal(p.end(), 1);

  runGen(p.trace(0.25, 0.4), 20, 0.05);
  assert.equal(p.start(), 0);
  assert.equal(p.end(), 1);
  assert.equal(p.offset(), 0);
});
