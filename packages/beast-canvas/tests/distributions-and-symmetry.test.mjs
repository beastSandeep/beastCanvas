import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  Repeater,
  FriezeModifier,
  generateTessellation,
  generateWallpaperTransforms,
  PostProcess,
  Rect,
  RecursiveModifier,
  sampleFibonacci,
  samplePoissonDisk,
  sampleScatter,
  sampleVoronoiCells,
  SymmetryModifier,
} from "../dist/beast-canvas.js";

describe("Distributions & extended Repeater patterns", () => {
  it("generates Fibonacci disk and 3D sphere distributions", () => {
    const disk = sampleFibonacci({ count: 32, radius: 200 });
    assert.equal(disk.length, 32);
    assert.ok(disk.every((p) => p.z === 0 && Math.hypot(p.x, p.y) <= 200.01));

    const sphere = sampleFibonacci({ count: 24, radius: 150, sphere3D: true });
    assert.equal(sphere.length, 24);
    for (const p of sphere) {
      assert.ok(Math.abs(Math.hypot(p.x, p.y, p.z) - 150) < 0.01);
    }
  });

  it("generates deterministic weighted Scatter, Poisson Disk, and Voronoi cells", () => {
    const s1 = sampleScatter({ count: 20, seed: 99, spread: [400, 300] });
    const s2 = sampleScatter({ count: 20, seed: 99, spread: [400, 300] });
    assert.deepEqual(s1, s2);

    const poisson = samplePoissonDisk({ spread: [300, 300], minDistance: 40, seed: 7 });
    assert.ok(poisson.length > 5);
    for (let i = 0; i < poisson.length; i++) {
      for (let j = i + 1; j < poisson.length; j++) {
        const d = Math.hypot(poisson[i].x - poisson[j].x, poisson[i].y - poisson[j].y);
        assert.ok(d >= 39.99, `Poisson spacing violated: ${d}`);
      }
    }

    const cells = sampleVoronoiCells({ count: 12, relaxIterations: 2, seed: 11 });
    assert.equal(cells.length, 12);
    assert.ok(cells.every((c) => c.nearestDistance > 0));

    const cFib = new Repeater({ pattern: "fibonacci", count: 16, createItem: () => new Rect({ width: 10, height: 10 }) });
    const cPoi = new Repeater({ pattern: "poisson", count: 16, minDistance: 45, createItem: () => new Rect({ width: 10, height: 10 }) });
    assert.equal(cFib.items.length, 16);
    assert.ok(cPoi.items.length > 0);
  });
});

describe("Symmetry, Tiling, Repetition & PostProcess signals", () => {
  it("applies Symmetry, Frieze, and Recursive modifiers cleanly", () => {
    const repeater = new Repeater({ pattern: "line", count: 6, createItem: () => new Rect({ width: 20, height: 20 }) });
    new SymmetryModifier({ mode: "radial", folds: 6 }).evaluate(repeater.items);
    new FriezeModifier({ pattern: "spin", spacing: 50 }).evaluate(repeater.items);
    new RecursiveModifier({ scaleDecay: 0.8, rotationStep: 15 }).evaluate(repeater.items);
    assert.ok(repeater.items[5].scale.x < repeater.items[0].scale.x);

    const hex = generateTessellation({ pattern: "hex", rows: 3, cols: 4, size: 40 });
    assert.equal(hex.length, 12);

    const wp = generateWallpaperTransforms({ group: "p4m", rows: 2, cols: 2 });
    assert.equal(wp.length, 32);
  });

  it("tracks emboss, mirror, kaleidoscope, tile, and infiniteZoom on PostProcess", () => {
    const pp = new PostProcess();
    assert.equal(pp.hasActiveEffects(), false);
    pp.emboss(0.6);
    assert.equal(pp.hasActiveEffects(), true);
    pp.reset();
    pp.kaleidoscope(6);
    assert.equal(pp.hasActiveEffects(), true);
    pp.reset();
    pp.mirror(3);
    assert.equal(pp.hasActiveEffects(), true);
    pp.reset();
    pp.tile(2);
    assert.equal(pp.hasActiveEffects(), true);
    pp.reset();
    pp.infiniteZoom(1);
    assert.equal(pp.hasActiveEffects(), true);
    pp.reset();
    assert.equal(pp.hasActiveEffects(), false);
  });
});
