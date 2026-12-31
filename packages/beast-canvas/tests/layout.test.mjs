import assert from "node:assert/strict";
import test from "node:test";
import { Group, Layout, Rect } from "../dist/beast-canvas.js";

test("Group supports toggling layout: true directly (Motion Canvas style)", () => {
  const a = new Rect({ width: 80, height: 40 });
  const b = new Rect({ width: 80, height: 40 });
  const g = new Group({ layout: true, direction: "column", gap: 20, offsetY: -1, children: [a, b] });

  assert.equal(g.getComputedSize().height, 100);
  assert.equal(a.position.y(), -20);
  assert.equal(b.position.y(), -80);

  g.layout = false;
  a.position.y(123);
  g.syncReactiveProps();
  assert.equal(a.position.y(), 123);
});

test("Layout arranges children in row, row-reverse, column, and column-reverse with gap", () => {
  const a = new Rect({ width: 100, height: 40 });
  const b = new Rect({ width: 60, height: 40 });
  const c = new Rect({ width: 40, height: 40 });

  const row = new Layout({ direction: "row", gap: 20, children: [a, b, c] });
  // Total width = 100 + 20 + 60 + 20 + 40 = 240 -> centered [-120, +120]
  assert.equal(row.getComputedSize().width, 240);
  assert.equal(a.position.x(), -70);
  assert.equal(b.position.x(), 30);
  assert.equal(c.position.x(), 100);

  row.direction("row-reverse");
  assert.equal(c.position.x(), -100);
  assert.equal(b.position.x(), -30);
  assert.equal(a.position.x(), 70);

  const col = new Layout({ direction: "column", gap: 30, children: [a, b] });
  // Total height = 40 + 30 + 40 = 110 -> centered [-55, +55]
  assert.equal(col.getComputedSize().height, 110);
  assert.equal(a.position.y(), 35);
  assert.equal(b.position.y(), -35);

  col.direction("column-reverse");
  assert.equal(b.position.y(), 35);
  assert.equal(a.position.y(), -35);
});

test("Layout supports justifyContent, alignItems, padding shorthand, and offsetY anchor", () => {
  const a = new Rect({ width: 60, height: 40 });
  const b = new Rect({ width: 60, height: 80 });

  const box = new Layout({
    direction: "row",
    width: 400,
    height: 200,
    padding: [10, 20],
    justifyContent: "space-between",
    alignItems: "start",
    children: [a, b],
  });

  // Inner box x: [-180, +180], y: [+90, -90]
  assert.equal(a.position.x(), -150);
  assert.equal(b.position.x(), 150);
  assert.equal(a.position.y(), 70);
  assert.equal(b.position.y(), 50);

  // offsetY = -1 pins top edge to y = 0
  box.offsetY = -1;
  box.applyLayout();
  assert.equal(a.position.y(), -30);
  assert.equal(b.position.y(), -50);
});

test("Layout supports flex wrap and tuple gap [colGap, rowGap]", () => {
  const items = Array.from({ length: 4 }, () => new Rect({ width: 100, height: 50 }));
  const grid = new Layout({
    direction: "row",
    width: 240,
    gap: [20, 40],
    wrap: "wrap",
    children: items,
  });

  // 2 items per line (100 + 20 + 100 = 220 <= 240); 2 lines with rowGap 40 -> height = 140
  assert.equal(grid.getComputedSize().height, 140);
  assert.equal(items[0].position.y(), 45);
  assert.equal(items[1].position.y(), 45);
  assert.equal(items[2].position.y(), -45);
  assert.equal(items[3].position.y(), -45);
});

test("Layout supports animatable grow signal, margin, and nested flex reflow", () => {
  const colA = new Rect({ grow: 1 });
  const rowA = new Rect({ grow: 8, margin: 2 });
  const rowB = new Rect({ grow: 2 });
  const mid = new Group({ layout: true, direction: "column", gap: 10, grow: 3, alignItems: "stretch", children: [rowA, rowB] });
  const colB = new Rect({ grow: 3 });

  const root = new Layout({
    direction: "row",
    gap: 10,
    padding: 10,
    width: 440,
    height: 240,
    alignItems: "stretch",
    children: [colA, mid, colB],
  });

  // Inner width = 420; minus 2 gaps of 10 = 400; totalGrow = 7
  assert.ok(Math.abs(colA.width() - 400 * (1 / 7)) < 1e-4);
  assert.ok(Math.abs(colB.width() - 400 * (3 / 7)) < 1e-4);
  assert.ok(Math.abs(mid.width - 400 * (3 / 7)) < 1e-4);

  // Inner height of mid = 220; minus gap 10 and rowA margin 4 -> free = 206; 0.8 -> 164.8, 0.2 -> 41.2
  assert.ok(Math.abs(rowA.height() - 164.8) < 1e-4);
  assert.ok(Math.abs(rowB.height() - 41.2) < 1e-4);

  // Changing grow & re-running applyLayout reflows both parent and nested column
  colA.grow(2);
  colB.grow(1);
  root.applyLayout();
  assert.ok(Math.abs(colA.width() - 400 * (2 / 6)) < 1e-4);
  assert.ok(Math.abs(colB.width() - 400 * (1 / 6)) < 1e-4);
});

test("Group.animateLayout() smoothly interpolates alignment and direction changes", () => {
  const a = new Rect({ width: 60, height: 40 });
  const b = new Rect({ width: 60, height: 40 });
  const g = new Group({
    layout: true,
    direction: "row",
    width: 400,
    height: 200,
    justifyContent: "center",
    children: [a, b],
  });

  const startAx = a.position.x();
  const gen = g.justifyContent("space-between", 0.5);

  gen.next();
  gen.next(0.25); // halfway
  const midAx = a.position.x();
  assert.ok(midAx < startAx && midAx > -170, `expected mid (${midAx}) between -170 and ${startAx}`);

  let done = false;
  for (let i = 0; i < 10 && !done; i++) {
    done = Boolean(gen.next(0.1).done);
  }
  assert.equal(g.justifyContent(), "space-between");
  assert.equal(a.position.x(), -170);
  assert.equal(b.position.x(), 170);
  assert.equal(g.layout, true);
});
