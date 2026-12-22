import {
  all,
  AreaLight,
  chain,
  Circle,
  CopyRotationConstraint,
  createCustomGeometry,
  DirectionalLight,
  DistanceConstraint,
  fadeTransition,
  LimitConstraint,
  LookAtConstraint,
  makeScene,
  Mesh3D,
  type MeshGeometry,
  Null,
  ParentConstraint,
  play,
  PointLight,
  Rect,
  Txt,
  waitFor,
} from "beast-canvas";

/** Builds a subdivided sphere-like geometry with identical vertex count to `makeCubeLike` for clean morphing. */
function makeMorphPair(lat = 10, lon = 14): { sphere: MeshGeometry; crystal: MeshGeometry } {
  const sPos: number[] = [];
  const cPos: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const spow = (v: number, e: number) => Math.sign(v) * Math.pow(Math.abs(v), e);

  for (let i = 0; i <= lat; i++) {
    const v = i / lat;
    const phi = (v - 0.5) * Math.PI;
    for (let j = 0; j <= lon; j++) {
      const u = j / lon;
      const theta = u * Math.PI * 2;
      const sx = Math.cos(phi) * Math.cos(theta) * 78;
      const sy = Math.sin(phi) * 78;
      const sz = Math.cos(phi) * Math.sin(theta) * 78;
      sPos.push(sx, sy, sz);

      // Sharp faceted star-octahedron target
      const cx = spow(Math.cos(phi), 2.1) * spow(Math.cos(theta), 2.1) * 96;
      const cy = spow(Math.sin(phi), 1.8) * 96;
      const cz = spow(Math.cos(phi), 2.1) * spow(Math.sin(theta), 2.1) * 96;
      cPos.push(cx, cy, cz);
      uvs.push(u, v);
    }
  }
  const stride = lon + 1;
  for (let i = 0; i < lat; i++) {
    for (let j = 0; j < lon; j++) {
      const a = i * stride + j;
      indices.push(a, a + stride, a + 1, a + 1, a + stride, a + stride + 1);
    }
  }
  return {
    sphere: createCustomGeometry({ positions: sPos, uvs, indices }),
    crystal: createCustomGeometry({ positions: cPos, uvs, indices }),
  };
}

/** Smooth 2D GPU Metaballs fragment shader (`smin` liquid merging). */
const METABALL_SHADER = /* glsl */ `#version 300 es
precision highp float;

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

void main() {
  vec4 src = texture(sourceTexture, screenUV);
  if (src.a <= 0.001) { outColor = vec4(0.0); return; }

  vec2 p = (screenUV - 0.5) * 2.0;
  p.x *= resolution.x / max(resolution.y, 1.0);
  // Focus on left-bottom card area normalized inside card silhouette
  vec2 c = vec2(0.0, 0.0);
  float t = time * 1.4;
  vec2 b1 = vec2(-0.55 + sin(t) * 0.16, -0.35 + cos(t * 1.3) * 0.12);
  vec2 b2 = vec2(-0.35 + cos(t * 0.9) * 0.18, -0.35 + sin(t * 1.1) * 0.12);
  vec2 b3 = vec2(-0.45 + sin(t * 1.6) * 0.14, -0.22 + cos(t * 0.8) * 0.1);

  float d = smin(length(p - b1) - 0.11, length(p - b2) - 0.10, 0.12);
  d = smin(d, length(p - b3) - 0.09, 0.12);

  float mask = smoothstep(0.012, -0.012, d);
  vec3 col = mix(vec3(0.07, 0.13, 0.25), mix(vec3(0.22, 0.74, 0.97), vec3(0.96, 0.45, 0.72), 0.5 + 0.5 * sin(t + p.x * 4.0)), mask);
  float rim = smoothstep(0.025, 0.0, abs(d)) * 0.45;
  outColor = vec4(col + vec3(rim), src.a);
}
`;

/** GPU SDF Boolean Operations showcase (Union / Subtract / Intersect). */
const BOOLEAN_SHADER = /* glsl */ `#version 300 es
precision highp float;

uniform float uMode; // 0 = union, 1 = subtract, 2 = intersect

void main() {
  vec4 src = texture(sourceTexture, screenUV);
  if (src.a <= 0.001) { outColor = vec4(0.0); return; }

  vec2 p = (screenUV - 0.5) * 2.0;
  p.x *= resolution.x / max(resolution.y, 1.0);
  // Shift to match right-bottom card center
  vec2 local = p - vec2(0.45, -0.35);
  float shift = sin(time * 1.8) * 0.10;
  float dA = length(local - vec2(-0.07 + shift * 0.4, 0.0)) - 0.14;
  float dB = max(abs(local.x - (0.07 - shift * 0.4)) - 0.11, abs(local.y) - 0.11);

  float d = dA;
  vec3 activeCol = vec3(0.22, 0.82, 0.6);
  if (uMode < 0.5) {
    d = min(dA, dB); // Union
    activeCol = vec3(0.22, 0.74, 0.97);
  } else if (uMode < 1.5) {
    d = max(dA, -dB); // Subtract
    activeCol = vec3(0.96, 0.45, 0.72);
  } else {
    d = max(dA, dB); // Intersect
    activeCol = vec3(0.98, 0.8, 0.28);
  }

  float fill = smoothstep(0.008, -0.008, d);
  float edge = smoothstep(0.015, 0.0, abs(d));
  vec3 bg = vec3(0.07, 0.13, 0.25);
  vec3 col = mix(bg, activeCol, fill) + vec3(edge * 0.35);
  outColor = vec4(col, src.a);
}
`;

export default makeScene("morph-metaballs-constraints", function* (scene) {
  scene.background("#0a1222");

  // Balanced lighting for 3D morph mesh
  const sun = new DirectionalLight({
    x: 320,
    y: 480,
    z: 420,
    direction: [-0.4, -0.7, -0.55],
    fill: "#f1f5f9",
    intensity: 0.85,
    castShadow: false,
    showGlow: false,
  });
  const softbox = new AreaLight({
    x: -240,
    y: 360,
    z: 320,
    width: 520,
    height: 340,
    radius: 1300,
    fill: "#bae6fd",
    intensity: 0.7,
  });
  const rim = new PointLight({
    x: 340,
    y: 120,
    z: 220,
    radius: 1100,
    fill: "#f472b6",
    intensity: 0.9,
    showGlow: false,
  });

  const header = new Txt({
    text: "Shape Morph • Metaballs • Boolean Ops • Constraints",
    y: 420,
    fontSize: 28,
    fontWeight: 800,
    fill: "#f1f5f9",
  });

  // --- Quadrant 1 (Top-Left): Live 3D Shape Morphing (`Mesh3D.morphTo()`) ---
  const morphCard = new Rect({
    x: -420,
    y: 170,
    z: -20,
    width: 640,
    height: 320,
    radius: 22,
    fill: "#111c34",
    stroke: "#38bdf8",
    lineWidth: 1.5,
  });
  const morphLabel = new Txt({
    text: "Mesh3D.morphTo()  •  Sphere ↔ Crystal",
    x: -420,
    y: 300,
    z: 2,
    fontSize: 16,
    fontWeight: 700,
    fill: "#7dd3fc",
  });
  const { sphere, crystal } = makeMorphPair();
  const morphMesh = new Mesh3D(sphere, {
    name: "morph-shape",
    x: -420,
    y: 150,
    z: 40,
    size: 0,
    fill: "#38bdf8",
    shininess: 96,
  });

  // --- Quadrant 2 (Top-Right): Live Constraints Rig ---
  const conCard = new Rect({
    x: 420,
    y: 170,
    z: -20,
    width: 640,
    height: 320,
    radius: 22,
    fill: "#111c34",
    stroke: "#f472b6",
    lineWidth: 1.5,
  });
  const conLabel = new Txt({
    text: "Constraints  •  LookAt • Distance • Limit • Parent",
    x: 420,
    y: 300,
    z: 2,
    fontSize: 16,
    fontWeight: 700,
    fill: "#f9a8d4",
  });

  const targetNull = new Null({ name: "constraint-target", x: 420, y: 155, z: 20 });
  const targetDot = new Circle({ radius: 14, fill: "#f472b6", stroke: "#ffffff", lineWidth: 2 });
  targetNull.add(targetDot);

  // Orbiting satellite attached virtually via ParentConstraint
  const childDot = new Circle({ name: "parent-child", radius: 8, fill: "#fde047", z: 20 });
  childDot.addConstraint(
    new ParentConstraint({ target: targetNull, offset: { x: 34, y: 0 }, copyRotation: true }),
  );

  // Pointer bar using LookAtConstraint + CopyRotation target
  const pointer = new Rect({
    name: "lookat-pointer",
    x: 250,
    y: 155,
    z: 20,
    width: 78,
    height: 18,
    radius: 9,
    fill: "#38bdf8",
  });
  pointer.addConstraint(new LookAtConstraint({ target: targetNull, mode: "2d" }));

  // Mirror square copying pointer rotation
  const mirrorSq = new Rect({
    name: "copy-rot-box",
    x: 590,
    y: 155,
    z: 20,
    width: 52,
    height: 52,
    radius: 10,
    fill: "#a78bfa",
  });
  mirrorSq.addConstraint(
    new CopyRotationConstraint({ target: pointer, axes: { x: false, y: false, z: true } }),
  );

  // Collision bumper pushed outside targetNull by DistanceConstraint
  const bumper = new Circle({
    name: "distance-bumper",
    x: 420,
    y: 155,
    z: 20,
    radius: 12,
    fill: "#34d399",
  });
  bumper.addConstraint(
    new DistanceConstraint({ target: targetNull, distance: 72, mode: "outside" }),
  );
  bumper.addConstraint(new LimitConstraint({ min: { x: 200, y: 60 }, max: { x: 640, y: 260 } }));

  // --- Quadrant 3 (Bottom-Left): Live GPU Metaballs ---
  const metaCard = new Rect({
    name: "metaballs-panel",
    x: -420,
    y: -190,
    width: 640,
    height: 310,
    radius: 22,
    fill: "#111c34",
    stroke: "#38bdf8",
    lineWidth: 1.5,
    shaders: { fragment: METABALL_SHADER },
  });
  const metaLabel = new Txt({
    text: "Metaballs  •  Smooth Liquid Merging",
    x: -420,
    y: -62,
    z: 5,
    fontSize: 16,
    fontWeight: 700,
    fill: "#7dd3fc",
  });

  // --- Quadrant 4 (Bottom-Right): Live Boolean Operations (Union / Subtract / Intersect) ---
  let boolMode = 0;
  const boolCard = new Rect({
    name: "boolean-panel",
    x: 420,
    y: -190,
    width: 640,
    height: 310,
    radius: 22,
    fill: "#111c34",
    stroke: "#fde047",
    lineWidth: 1.5,
    shaders: { fragment: BOOLEAN_SHADER, uniforms: { uMode: () => boolMode } },
  });
  const boolLabel = new Txt({
    text: "Boolean: UNION  (Union → Subtract → Intersect)",
    x: 420,
    y: -62,
    z: 5,
    fontSize: 16,
    fontWeight: 700,
    fill: "#fde047",
  });

  scene.add(
    sun,
    softbox,
    rim,
    header,
    morphCard,
    morphLabel,
    morphMesh,
    conCard,
    conLabel,
    targetNull,
    childDot,
    pointer,
    mirrorSq,
    bumper,
    metaCard,
    metaLabel,
    boolCard,
    boolLabel,
  );

  // Initialize target at exact t=0 position so there is zero pop on frame 0
  targetNull.position.set(530, 155, 20);

  // Run fade-in & fade-out IN PARALLEL with play() so motion flows smoothly through transitions!
  yield* all(
    chain(
      fadeTransition(scene, { mode: "in", duration: 0.5 }),
      waitFor(9.0),
      fadeTransition(scene, { mode: "out", duration: 0.5 }),
    ),
    play(10, (t, p) => {
      // 1. Morph smoothly Sphere <-> Crystal
      const m = Math.sin(p * Math.PI * 2) * 0.5 + 0.5;
      morphMesh.setGeometry(sphere);
      morphMesh.morphTo(crystal, m);
      morphMesh.rotation.y(t * 42);
      morphMesh.rotation.x(18 + Math.sin(t) * 14);

      // 2. Move ONLY targetNull — all 4 constraints update automatically!
      const a = p * Math.PI * 2;
      targetNull.position.set(420 + Math.cos(a) * 110, 155 + Math.sin(a * 2) * 58, 20);
      targetNull.rotation.z(t * 90);

      // 3. Cycle Boolean mode every 3.3 seconds
      const phase = Math.floor(p * 3) % 3;
      boolMode = phase;
      boolLabel.text =
        phase === 0
          ? "Boolean: UNION  (Circle ∪ Square)"
          : phase === 1
            ? "Boolean: SUBTRACT  (Circle − Square)"
            : "Boolean: INTERSECT  (Circle ∩ Square)";
    }),
  );
});
