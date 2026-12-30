import assert from "node:assert/strict";
import test from "node:test";
import { Color, preprocessShaderTextureFragment, ShaderTexture, Vector2, Vector3 } from "../dist/beast-canvas.js";

test("ShaderTexture prepends WebGL2 header and standard uniforms when omitted", () => {
  const src = preprocessShaderTextureFragment(`
    void main() {
      fragColor = vec4(vUv, 0.5, 1.0);
    }
  `);
  assert.match(src, /^#version 300 es/);
  assert.match(src, /precision highp float;/);
  assert.match(src, /in vec2 vUv;/);
  assert.match(src, /out vec4 fragColor;/);
  assert.match(src, /uniform vec2 uResolution;/);
  assert.match(src, /uniform float uTime;/);
});

test("ShaderTexture preserves complete GLSL ES 3.00 shaders without duplicating headers", () => {
  const full = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
void main() { fragColor = vec4(vUv, 0.0, 1.0); }`;
  const out = preprocessShaderTextureFragment(full);
  assert.equal((out.match(/#version 300 es/g) ?? []).length, 1);
  assert.equal((out.match(/out vec4 fragColor;/g) ?? []).length, 1);
});

test("ShaderTexture resolves static and reactive custom uniforms and updates fragment", () => {
  let factor = 2;
  const tex = new ShaderTexture("void main() { fragColor = vec4(1.0); }", {
    width: 128,
    height: 128,
    uniforms: {
      uFlag: true,
      uCount: () => factor,
      uColor: new Color(1, 0, 0.5, 1),
      uVec2: new Vector2(3, 4),
      uVec3: new Vector3(1, 2, 3),
    },
  });

  const u1 = tex.getUniforms();
  assert.equal(u1.uFlag, 1);
  assert.equal(u1.uCount, 2);
  assert.deepEqual(u1.uColor, [1, 0, 0.5, 1]);
  assert.deepEqual(u1.uVec2, [3, 4]);
  assert.deepEqual(u1.uVec3, [1, 2, 3]);

  factor = 5;
  tex.setUniform("uExtra", 9);
  const u2 = tex.getUniforms();
  assert.equal(u2.uCount, 5);
  assert.equal(u2.uExtra, 9);

  tex.removeUniform("uExtra");
  assert.equal("uExtra" in tex.getUniforms(), false);

  tex.setFragment("void main() { fragColor = vec4(0.0, 1.0, 0.0, 1.0); }");
  assert.match(tex.fragment, /vec4\(0\.0, 1\.0, 0\.0, 1\.0\)/);
});
