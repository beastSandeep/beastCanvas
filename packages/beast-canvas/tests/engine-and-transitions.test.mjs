import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  Camera,
  createSceneView,
  fadeTransition,
  flashTransition,
  glitchTransition,
  irisTransition,
  isWebGPUSupported,
  pixelateTransition,
  PostProcess,
  resolveBackend,
  Scene,
  slideTransition,
  transition,
  wipeTransition,
  zoomTransition,
} from "../dist/beast-canvas.js";

function stepAll(gen, dt = 1 / 60, maxSteps = 300) {
  let res = gen.next();
  let steps = 0;
  while (!res.done && steps < maxSteps) {
    res = gen.next(dt);
    steps++;
  }
  assert.ok(res.done, `Transition did not finish within ${maxSteps} steps`);
}

describe("WebGPU / backend selection", () => {
  it("resolves backends safely without navigator.gpu", () => {
    assert.equal(typeof isWebGPUSupported(), "boolean");
    assert.equal(resolveBackend("webgl2"), "webgl2");
    assert.equal(resolveBackend("webgpu"), "webgpu");
    assert.equal(resolveBackend("auto"), isWebGPUSupported() ? "webgpu" : "webgl2");
  });
});

describe("PostProcess effects", () => {
  it("tracks active state and resets all 6 new single-pass effects", () => {
    const pp = new PostProcess();
    assert.equal(pp.hasActiveEffects(), false);

    for (const key of ["pixelate", "scanlines", "posterize", "barrel", "duotone", "rgbShift"]) {
      pp[key](0.5);
      assert.equal(pp[key](), 0.5, `${key} should return set value`);
      assert.equal(pp.hasActiveEffects(), true, `${key} should mark hasActiveEffects()`);
      pp.reset();
      assert.equal(pp.hasActiveEffects(), false, `${key} should reset to neutral`);
    }
  });

  it("tracks motionBlur, angle, samples, radial mix, and setMotionBlur()", () => {
    const pp = new PostProcess();
    assert.equal(pp.motionBlur(), 0);
    assert.equal(pp.motionBlurAngle(), 0);
    assert.equal(pp.motionBlurSamples(), 12);
    assert.equal(pp.motionBlurRadial(), 0);
    assert.equal(pp.motionBlurSmart(), 1);
    assert.equal(pp.motionBlurForAll(), 0);
    assert.equal(pp.motionBlurShutter(), 18);
    assert.equal(pp.motionBlurThreshold(), 0.0008);
    assert.equal(pp.motionBlurMax(), 1);
    assert.equal(pp.hasActiveEffects(), false);

    pp.setMotionBlur(0.6, { angle: 45, samples: 16, radial: 0.35, smart: false, forAll: true, shutter: 30, threshold: 0.005, max: 0.8 });
    assert.equal(pp.motionBlur(), 0.6);
    assert.equal(pp.motionBlurAngle(), 45);
    assert.equal(pp.motionBlurSamples(), 16);
    assert.equal(pp.motionBlurRadial(), 0.35);
    assert.equal(pp.motionBlurSmart(), 0);
    assert.equal(pp.motionBlurForAll(), 1);
    assert.equal(pp.motionBlurShutter(), 30);
    assert.equal(pp.motionBlurThreshold(), 0.005);
    assert.equal(pp.motionBlurMax(), 0.8);
    assert.equal(pp.hasActiveEffects(), true);

    const snap = pp.getSnapshot();
    const restored = new PostProcess();
    restored.applySnapshot(snap);
    assert.equal(restored.motionBlur(), 0.6);
    assert.equal(restored.motionBlurAngle(), 45);
    assert.equal(restored.motionBlurSamples(), 16);
    assert.equal(restored.motionBlurRadial(), 0.35);
    assert.equal(restored.motionBlurSmart(), 0);
    assert.equal(restored.motionBlurForAll(), 1);
    assert.equal(restored.motionBlurShutter(), 30);
    assert.equal(restored.motionBlurThreshold(), 0.005);
    assert.equal(restored.motionBlurMax(), 0.8);

    pp.reset();
    assert.equal(pp.motionBlur(), 0);
    assert.equal(pp.motionBlurAngle(), 0);
    assert.equal(pp.motionBlurSamples(), 12);
    assert.equal(pp.motionBlurRadial(), 0);
    assert.equal(pp.motionBlurSmart(), 1);
    assert.equal(pp.motionBlurForAll(), 0);
    assert.equal(pp.motionBlurShutter(), 18);
    assert.equal(pp.motionBlurThreshold(), 0.0008);
    assert.equal(pp.motionBlurMax(), 1);
    assert.equal(pp.hasActiveEffects(), false);
  });
});

describe("Scene transitions", () => {
  const makeView = () => {
    const scene = new Scene();
    const camera = new Camera();
    return createSceneView(scene, camera);
  };

  it("completes all 'in' transitions and leaves no leftover curtains", () => {
    const kinds = ["fade", "slide", "wipe", "iris", "flash", "zoom", "glitch", "blur", "pixelate"];
    for (const kind of kinds) {
      const view = makeView();
      stepAll(transition(kind, view, { mode: "in", duration: 0.25 }));
      assert.equal(view.scene.shapes.length, 0, `${kind} (in) left a curtain shape behind`);
      assert.equal(view.effects.hasActiveEffects(), false, `${kind} (in) did not restore effects`);
    }
  });

  it("executes individual exported transition helpers cleanly", () => {
    const view = makeView();
    stepAll(fadeTransition(view, { mode: "in", duration: 0.1 }));
    stepAll(slideTransition(view, { mode: "in", direction: "right", duration: 0.1 }));
    stepAll(wipeTransition(view, { mode: "in", direction: "up", duration: 0.1 }));
    stepAll(irisTransition(view, { mode: "in", duration: 0.1 }));
    stepAll(flashTransition(view, { duration: 0.1 }));
    stepAll(zoomTransition(view, { mode: "in", duration: 0.1 }));
    stepAll(glitchTransition(view, { duration: 0.1 }));
    stepAll(pixelateTransition(view, { mode: "in", duration: 0.1 }));
    assert.equal(view.scene.shapes.length, 0);
  });
});
