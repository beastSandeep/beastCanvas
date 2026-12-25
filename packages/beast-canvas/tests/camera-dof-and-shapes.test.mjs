import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Camera, Easing, getEasingDerivative, LensFlare, Polygon, Spline } from "../dist/beast-canvas.js";

describe("Camera Depth of Field & Smooth Easings", () => {
  it("computes depth-of-field blur based on distance from focal plane", () => {
    const cam = new Camera({ z: 1304 });
    assert.equal(cam.getBlurForDepth(0), 0);

    cam.setDepthOfField({ enabled: true, focusDistance: 1304, aperture: 0.5, maxBlur: 16 });
    assert.equal(cam.getBlurForDepth(0), 0, "Focal plane at z=0 should be sharp");
    assert.ok(cam.getBlurForDepth(-600) > 0, "Background behind focal plane should blur");
    assert.ok(cam.getBlurForDepth(-9000) <= 16, "Blur should clamp to maxBlur");
  });

  it("evaluates new smooth motion-graphics easings and derivatives", () => {
    for (const key of ["easeOutExpo", "easeInExpo", "easeInOutExpo", "easeOutQuint", "easeInOutQuint", "easeOutCirc", "easeInOutCirc", "smoothstep"]) {
      const fn = Easing[key];
      assert.equal(typeof fn, "function");
      assert.ok(Math.abs(fn(0)) < 1e-3, `${key}(0) should be ~0`);
      assert.ok(Math.abs(fn(1) - 1) < 1e-3, `${key}(1) should be ~1`);
      const df = getEasingDerivative(fn);
      assert.ok(Number.isFinite(df(0.5)), `${key} derivative should be finite`);
    }
  });
});

describe("LensFlare, Spline.wave() & Polygon exports", () => {
  it("exports LensFlare, Polygon, and Spline cleanly", () => {
    assert.equal(typeof LensFlare, "function");
    assert.equal(typeof Polygon, "function");
    assert.equal(typeof Spline, "function");
    assert.equal(typeof Spline.wave, "function");
  });

  it("animates Spline.wave() phase via callable signal, setPhase(), and setWave()", () => {
    const wave = Spline.wave({ width: 800, amplitude: 50, frequency: 2, phase: 0, segments: 16 });
    assert.equal(wave.phase(), 0);
    const y0Before = wave.points[0][1];
    assert.ok(Math.abs(y0Before) < 1e-6);

    wave.setPhase(Math.PI * 0.5);
    assert.ok(Math.abs(wave.phase() - Math.PI * 0.5) < 1e-6);
    assert.ok(Math.abs(wave.points[0][1] - 50) < 1e-4, "sin(pi/2) * 50 should be 50");

    wave.phase(Math.PI);
    wave.syncReactiveProps();
    assert.ok(Math.abs(wave.points[0][1]) < 1e-4, "sin(pi) * 50 should be 0");

    wave.setWave({ amplitude: 80, phase: Math.PI * 0.5 });
    assert.ok(Math.abs(wave.points[0][1] - 80) < 1e-4);
    assert.equal(wave.getWaveConfig()?.amplitude, 80);
  });

  it("exposes callable animatable signals on LensFlare", () => {
    const flare = new LensFlare({ radius: 300, intensity: 1.5 });
    assert.equal(flare.radius(), 300);
    assert.equal(flare.intensity(), 1.5);
    flare.intensity(2.2);
    assert.equal(flare.intensity(), 2.2);
    const tween = flare.intensity(1.0, 0.5);
    assert.equal(typeof tween.next, "function");
  });
});
