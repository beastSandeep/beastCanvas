import assert from "node:assert/strict";
import test from "node:test";
import { Color, createColorSignal, Gradient, parseColor } from "../dist/beast-canvas.js";

const approx = (a, b, eps = 0.02) => {
  assert.ok(Math.abs(a - b) <= eps, `Expected ${a} ≈ ${b} (eps=${eps})`);
};

function runGen(gen, dt = 0.05) {
  let step = gen.next();
  let guard = 0;
  while (!step.done && guard < 1000) {
    step = gen.next(dt);
    guard++;
  }
}

test("Color parses numeric RGB/RGBA in 0..1 and 0..255", () => {
  const c1 = new Color(255, 128, 0);
  approx(c1.r, 1);
  approx(c1.g, 128 / 255);
  approx(c1.b, 0);
  approx(c1.a, 1);

  const c2 = new Color(255, 0, 128, 0.5);
  approx(c2.r, 1);
  approx(c2.g, 0);
  approx(c2.b, 128 / 255);
  approx(c2.a, 0.5);

  const c3 = new Color(0.2, 0.4, 0.6, 0.8);
  approx(c3.r, 0.2, 1e-4);
  approx(c3.g, 0.4, 1e-4);
  approx(c3.b, 0.6, 1e-4);
  approx(c3.a, 0.8, 1e-4);
});

test("Color parses hex, rgb, rgba, hsl, hsla, hsv, oklch, oklab, named, and color-mix", () => {
  assert.equal(new Color("#121212").toHex(), "#121212");
  assert.equal(new Color("#f00").toHex(), "#ff0000");
  assert.equal(new Color("#00ff0080").toHex(true), "#00ff0080");
  assert.equal(new Color("transparent").a, 0);

  const rgbSpace = new Color("rgb(255 0 128 / 50%)");
  approx(rgbSpace.r, 1);
  approx(rgbSpace.b, 128 / 255);
  approx(rgbSpace.a, 0.5);

  const hsl = new Color("hsl(120, 100%, 50%)");
  approx(hsl.r, 0);
  approx(hsl.g, 1);
  approx(hsl.b, 0);

  const hsla = new Color("hsla(240deg 100% 50% / 0.25)");
  approx(hsla.b, 1);
  approx(hsla.a, 0.25);

  const hsv = new Color("hsv(0, 100%, 100%)");
  approx(hsv.r, 1);
  approx(hsv.g, 0);
  approx(hsv.b, 0);

  const oklch = new Color("oklch(0.6279 0.2577 29.23)");
  approx(oklch.r, 1, 0.05);
  approx(oklch.g, 0, 0.05);
  approx(oklch.b, 0, 0.05);

  const oklab = new Color("oklab(0.6279 0.2249 0.1258)");
  approx(oklab.r, 1, 0.05);

  assert.equal(new Color("crimson").toHex(), "#dc143c");
  assert.equal(new Color("rebeccapurple").toHex(), "#663399");

  const mixed = new Color("color-mix(in srgb, red 50%, blue 50%)");
  approx(mixed.r, 0.5);
  approx(mixed.g, 0);
  approx(mixed.b, 0.5);

  const mixedOklch = new Color("color-mix(in oklch, #ff0000 40%, #0000ff)");
  assert.ok(mixedOklch.r > 0 && mixedOklch.b > 0);
});

test("Color adjustments & parseColor integration", () => {
  const base = new Color("#38bdf8");
  assert.ok(base.saturate(0.2).toHSL()[1] >= base.toHSL()[1]);
  assert.ok(base.lighten(0.1).toHSL()[2] > base.toHSL()[2]);
  assert.ok(base.darken(0.1).toHSL()[2] < base.toHSL()[2]);
  approx(base.hue(180).toHSL()[0], 180, 1);
  approx(base.contrast(1.5).a, 1);
  approx(base.grayscale().r, base.grayscale().g, 1e-4);
  approx(base.invert().r, 1 - base.r, 1e-4);

  const parsed = parseColor("rebeccapurple");
  approx(parsed[0], 0x66 / 255);
  approx(parsed[1], 0x33 / 255);
  approx(parsed[2], 0x99 / 255);
});

test("createColorSignal supports channel & perceptual tweens", () => {
  const c = createColorSignal("#ff0000");
  approx(c.r(), 1);
  approx(c.g(), 0);

  runGen(c.r(0.2, 0.2));
  approx(c.r(), 0.2);

  runGen(c.g(0.8, 0.2));
  approx(c.g(), 0.8);

  runGen(c.hue(200, 0.2));
  approx(c.hue(), 200, 2);

  runGen(c.saturate(0.15, 0.2));
  runGen(c.contrast(1.2, 0.2));
  runGen(c.mix("#00ffff", 0.5, 0.2, undefined, "oklch"));
  assert.ok(c() instanceof Color);
});

test("Gradient.lerp and Color.lerpFill interpolate smoothly", () => {
  const g1 = Color.linear({
    angle: 0,
    stops: [
      { offset: 0, color: "#ff0000" },
      { offset: 1, color: "#0000ff" },
    ],
  });
  const g2 = Color.linear({
    angle: 90,
    stops: [
      { offset: 0, color: "#00ff00" },
      { offset: 0.5, color: "#ffff00" },
      { offset: 1, color: "#ffffff" },
    ],
  });
  const mid = Gradient.lerp(g1, g2, 0.5, "oklch");
  assert.equal(mid.stops.length, 3);
  approx(mid.from[0], -0.25, 0.05);
  approx(mid.from[1], -0.25, 0.05);

  const promoted = Color.lerpFill("#ff0000", g1, 0.5, "oklch");
  assert.ok(promoted instanceof Gradient);

  const r1 = Color.radial({ center: [0, 0], radius: 0.4, stops: [{ offset: 0, color: "#fff" }, { offset: 1, color: "#000" }] });
  const r2 = Color.radial({ center: [0.2, -0.2], radius: 0.8, stops: [{ offset: 0, color: "#f00" }, { offset: 1, color: "#00f" }] });
  const rMid = Gradient.lerp(r1, r2, 0.5, "oklch");
  approx(rMid.center[0], 0.1, 1e-4);
  approx(rMid.radius, 0.6, 1e-4);

  assert.equal(Color.from("crimson").toHex(), "#dc143c");
});

test("hueRotate(deg, duration, ease) rotates smoothly through full 360° on Color and ColorSignal", () => {
  const hueDist = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);

  const c = new Color("#f43f5e");
  const startHue = c.toHSL()[0];
  const gen = c.hueRotate(360, 1.0);
  gen.next();
  gen.next(0.5);
  approx(hueDist(c.toHSL()[0], startHue), 180, 2);
  runGen(gen, 0.1);
  approx(hueDist(c.toHSL()[0], startHue), 0, 2);

  const sig = createColorSignal("#38bdf8");
  const s0 = sig.hue();
  const sigGen = sig.hueRotate(360, 1.0);
  sigGen.next();
  sigGen.next(0.5);
  approx(hueDist(sig.hue(), s0), 180, 2);
  runGen(sigGen, 0.1);
  approx(hueDist(sig.hue(), s0), 0, 2);
});
