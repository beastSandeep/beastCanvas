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
