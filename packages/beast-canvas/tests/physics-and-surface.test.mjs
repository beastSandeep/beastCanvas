import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  Cloth,
  FlockingSystem,
  FluidSim2D,
  FORCE_KIND_ID,
  generateContourMap,
  generateCracksMap,
  generateErosionMap,
  generateFlowMap,
  generateTopographicMap,
  generateWeatheringMap,
  heightToNormalMap,
  Material,
  ReactionDiffusion,
  resolveBoxBounds,
  resolveCircleCollisions,
  resolveSphereCollisions,
  RigidBody,
  RigidBodyWorld,
  SoftBody,
} from "../dist/beast-canvas.js";

describe("Physics & Simulation systems", () => {
  it("resolves circle, sphere, and box bounds collisions", () => {
    const c = [{ x: 0, y: 0, vx: 10, vy: 0, radius: 20 }, { x: 10, y: 0, vx: -10, vy: 0, radius: 20 }];
    assert.equal(resolveCircleCollisions(c), 1);
    assert.ok(c[1].x - c[0].x >= 39.99);

    const s = [{ x: 0, y: 0, z: 0, vx: 5, vy: 0, vz: 0, radius: 15 }, { x: 8, y: 0, z: 0, vx: -5, vy: 0, vz: 0, radius: 15 }];
    assert.equal(resolveSphereCollisions(s), 1);
    assert.ok(s[1].x - s[0].x >= 29.99);

    const b = { x: 500, y: 0, vx: 50, vy: 0, radius: 10 };
    resolveBoxBounds(b, 100, 100, 0.5, 0.1);
    assert.equal(b.x, 90);
    assert.ok(b.vx < 0);
  });

  it("steps FlockingSystem, Cloth, SoftBody, RigidBodyWorld, FluidSim2D, and ReactionDiffusion", () => {
    assert.equal(FORCE_KIND_ID.friction, 8);

    const flock = new FlockingSystem({ count: 24, seed: 5 }).setTarget(100, 0, 0);
    flock.step(1 / 60);
    assert.equal(flock.boids.length, 24);

    const cloth = new Cloth({ rows: 5, cols: 6, spacing: 20 }).setWind(40, 0, 20);
    cloth.step(1 / 60);
    assert.equal(cloth.toPositionsArray().length, 5 * 6 * 3);

    const soft = new SoftBody({ segments: 12, radius: 50 });
    soft.step(1 / 60);
    assert.equal(soft.getOutline().length, 12);

    const world = new RigidBodyWorld();
    const rb = new RigidBody({ x: 0, y: 100, radius: 20 }).applyImpulse(40, 0);
    world.add(rb).step(1 / 60);
    assert.ok(rb.x > 0 && rb.y < 100);

    const fluid = new FluidSim2D({ count: 20, seed: 3 });
    fluid.step(1 / 60);
    assert.equal(fluid.particles.length, 20);

    const rd = new ReactionDiffusion({ width: 24, height: 24, preset: "coral" }).step(4);
    assert.equal(rd.toRGBA().length, 24 * 24 * 4);
    assert.ok(rd.sample(12, 12) >= 0 && rd.sample(12, 12) <= 1);
  });
});

describe("Surface maps & Material UV scrolling", () => {
  it("scrolls UV offsets on Material and generates all procedural surface maps", () => {
    const mat = new Material({ color: "#ffffff" });
    mat.scrollUV(0.5, -0.25, 1.0);
    assert.equal(mat.uvOffset[0], 0.5);
    assert.equal(mat.uvOffset[1], -0.25);

    const cracks = generateCracksMap({ width: 32, height: 32, cells: 8 });
    assert.equal(cracks.data.length, 32 * 32);

    const erosion = generateErosionMap({ width: 32, height: 32, iterations: 3 });
    assert.equal(erosion.data.length, 32 * 32);

    const weathering = generateWeatheringMap({ width: 32, height: 32 });
    assert.equal(weathering.data.length, 32 * 32);

    const contour = generateContourMap(erosion.data, 32, 32, 8);
    assert.equal(contour.data.length, 32 * 32);

    const normal = heightToNormalMap(erosion.data, 32, 32, 2.5);
    assert.equal(normal.length, 32 * 32 * 4);

    const topo = generateTopographicMap(erosion.data, 32, 32, 8);
    assert.equal(topo.length, 32 * 32 * 4);

    const flow = generateFlowMap({ width: 32, height: 32 });
    assert.equal(flow.length, 32 * 32 * 4);
  });
});
