import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DualBackendCompositor,
  FORCE_KIND_ID,
  PARTICLE_COMPUTE_WGSL,
  PARTICLE_RENDER_WGSL,
  ParticleForceField,
  ParticleSystem,
} from "../dist/beast-canvas.js";

describe("ParticleForceField & WGSL shaders", () => {
  it("exports valid WGSL compute and render shader entry points", () => {
    assert.ok(PARTICLE_COMPUTE_WGSL.includes("@compute"));
    assert.ok(PARTICLE_COMPUTE_WGSL.includes("@workgroup_size(64)"));
    assert.ok(PARTICLE_COMPUTE_WGSL.includes("fn cs_main"));
    assert.ok(PARTICLE_RENDER_WGSL.includes("@vertex"));
    assert.ok(PARTICLE_RENDER_WGSL.includes("@fragment"));
    assert.equal(FORCE_KIND_ID.attractor, 0);
    assert.equal(FORCE_KIND_ID.boxBounds, 7);
  });

  it("supports fluent force field setters and enabled toggle", () => {
    const f = new ParticleForceField({ kind: "attractor", strength: 100, radius: 300 });
    f.setPosition(10, 20, 30).setStrength(250).setRadius(500).setEnabled(false);
    assert.deepEqual(f.getWorldPosition(), [10, 20, 30]);
    assert.equal(f.strength, 250);
    assert.equal(f.radius, 500);
    assert.equal(f.enabled, false);
  });
});

describe("ParticleSystem deterministic physics", () => {
  it("initializes and resets deterministically from seed", () => {
    const sys = new ParticleSystem({ count: 64, seed: 42, emitter: "sphere", emitterRadius: 120 });
    const a = sys.getParticlesSnapshot(6);
    sys.step(1 / 60);
    sys.reset();
    const b = sys.getParticlesSnapshot(6);
    assert.deepEqual(a, b);
  });

  it("pulls particles toward an attractor and pushes away from a repulsor", () => {
    const attr = new ParticleSystem({
      count: 16,
      emitter: "point",
      origin: [0, 0, 0],
      initialSpeed: 0,
      lifeRange: [10, 10],
      forces: [new ParticleForceField({ kind: "attractor", position: [200, 0, 0], strength: 400, radius: 500 })],
    });
    attr.step(0.04);
    assert.ok(attr.getParticlesSnapshot(1)[0].vx > 0, "Attractor should accelerate +X");

    const rep = new ParticleSystem({
      count: 16,
      emitter: "point",
      origin: [0, 0, 0],
      initialSpeed: 0,
      lifeRange: [10, 10],
      forces: [new ParticleForceField({ kind: "repulsor", position: [200, 0, 0], strength: 400, radius: 500 })],
    });
    rep.step(0.04);
    assert.ok(rep.getParticlesSnapshot(1)[0].vx < 0, "Repulsor should accelerate -X");
  });

  it("applies drag, gravity, vortex, turbulence, and boxBounds containment", () => {
    const sys = new ParticleSystem({
      count: 32,
      emitter: "box",
      emitterRadius: 200,
      initialSpeed: 200,
      lifeRange: [10, 10],
      forces: [
        new ParticleForceField({ kind: "gravity", direction: [0, -1, 0], strength: 180 }),
        new ParticleForceField({ kind: "vortex", direction: [0, 1, 0], strength: 120, radius: 600 }),
        new ParticleForceField({ kind: "turbulence", strength: 60 }),
        new ParticleForceField({ kind: "drag", strength: 0.5 }),
        new ParticleForceField({ kind: "boxBounds", boxSize: [100, 100, 100] }),
      ],
    });
    for (let i = 0; i < 10; i++) sys.step(0.03);
    const snap = sys.getParticlesSnapshot(32);
    for (const p of snap) {
      assert.ok(Math.abs(p.x) <= 100.01, "x must stay inside boxBounds");
      assert.ok(Math.abs(p.y) <= 100.01, "y must stay inside boxBounds");
      assert.ok(Math.abs(p.z) <= 100.01, "z must stay inside boxBounds");
    }
    assert.equal(sys.getActiveBackend(), "webgl2");
    assert.equal(typeof sys.renderWebGPU, "function");
    assert.equal(typeof DualBackendCompositor, "function");
  });
});
