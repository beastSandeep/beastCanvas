import {
  all,
  BBox,
  Cone,
  createSignal,
  Cube,
  Cylinder,
  Easing,
  GridFloor,
  Group,
  Light,
  makeScene,
  popIn,
  sequence,
  Sphere,
  Torus,
  Txt,
  waitFor,
  waitUntil,
  write,
} from "beast-canvas";

export default makeScene("3d-lighting-studio", function* (scene) {
  scene.background("#070b14");
  scene.effects.vignette(0.35);

  const angle = createSignal(0);

  // --- Title (contour-stroke write) ---
  const title = new Txt({
    name: "studio-title",
    text: "3D Lighting & Mesh Lab",
    y: 410,
    fontSize: 52,
    fontWeight: 800,
    fill: "#f8fafc",
    stroke: "#38bdf8",
    fillOpacity: 0,
    strokeProgress: 0,
  });

  const hint = new Txt({
    name: "studio-hint",
    text: "Switch top bar: Solid  •  Wireframe  •  Vertex  •  Normals",
    y: -365,
    fontSize: 22,
    fontWeight: 600,
    fill: "#94a3b8",
    opacity: 0,
  });

  // --- Real Blinn-Phong Multi-Light Rig ---
  const lightCyan = new Light({
    name: "key-cyan",
    kind: "point",
    x: () => Math.cos(angle()) * 420,
    y: 160,
    z: () => Math.sin(angle()) * 320 + 180,
    radius: 900,
    intensity: 1.55,
    color: "#38bdf8",
    falloff: 1.5,
    showBulb: false,
    showGlow: false,
  });

  const lightCoral = new Light({
    name: "key-coral",
    kind: "point",
    x: () => Math.cos(angle() + Math.PI) * 420,
    y: 110,
    z: () => Math.sin(angle() + Math.PI) * 320 + 180,
    radius: 900,
    intensity: 1.45,
    color: "#f43f5e",
    falloff: 1.5,
    showBulb: false,
    showGlow: false,
  });

  const lightTop = new Light({
    name: "fill-warm",
    kind: "point",
    x: 0,
    y: 420,
    z: 260,
    radius: 1100,
    intensity: 0.85,
    color: "#fde68a",
    falloff: 1.6,
    showBulb: false,
    showGlow: false,
  });

  // --- 3D Floor ---
  const floor = new GridFloor({
    name: "grid-floor",
    y: -180,
    size: 5000,
    cellSize: 80,
    majorEvery: 4,
    opacity: 0.65,
  });

  // --- All 5 3D Primitives (real diffuse + specular + attenuation shading) ---
  const rig = new Group({ name: "3d-primitives-rig", y: 0 });

  const sphere = new Sphere({
    name: "hero-sphere",
    x: -280,
    y: 10,
    z: 20,
    radius: 82,
    segments: 36,
    rings: 24,
    shininess: 72,
    fill: "#e2e8f0",
    scale: 0,
  });

  const cube = new Cube({
    name: "hero-cube",
    x: 0,
    y: 10,
    z: 0,
    size: 138,
    rotationX: 22,
    rotationY: 36,
    shininess: 56,
    fill: "#cbd5e1",
    stroke: "#94a3b8",
    lineWidth: 1.2,
    scale: 0,
  });

  const torus = new Torus({
    name: "hero-torus",
    x: 280,
    y: 10,
    z: 20,
    radius: 70,
    tube: 26,
    radialSegments: 22,
    tubularSegments: 42,
    shininess: 64,
    fill: "#e2e8f0",
    scale: 0,
  });

  const cylinder = new Cylinder({
    name: "side-cylinder",
    x: -540,
    y: 10,
    z: -40,
    radius: 56,
    height: 155,
    segments: 28,
    shininess: 48,
    fill: "#cbd5e1",
    viewMode: "wireframe",
    scale: 0,
  });

  const cone = new Cone({
    name: "side-cone",
    x: 540,
    y: 10,
    z: -40,
    radius: 68,
    height: 165,
    segments: 28,
    shininess: 52,
    fill: "#cbd5e1",
    viewMode: "normals",
    scale: 0,
  });

  rig.add(cylinder, sphere, cube, torus, cone);

  // --- Live BBox Demonstration around the active Sphere + Cube + Torus group ---
  // const computeUnionBox = (): BBox =>
  // BBox.fromShape(sphere).union(BBox.fromShape(cube)).union(BBox.fromShape(torus)).expand(22);

  // const bboxFrame = new Rect({
  //   name: "union-bbox-demo",
  //   x: () => computeUnionBox().centerX,
  //   y: () => computeUnionBox().centerY,
  //   width: computeUnionBox().width,
  //   height: computeUnionBox().height,
  //   radius: 12,
  //   fill: "rgba(56, 189, 248, 0.03)",
  //   stroke: "rgba(56, 189, 248, 0.45)",
  //   lineWidth: 2,
  //   opacity: 0,
  // });

  const bboxLabel = new Txt({
    name: "bbox-readout",
    text: () => {
      const b = BBox.fromShape(cube);
      return `Cube BBox: ${Math.round(b.width)} × ${Math.round(b.height)}  •  Light angle: ${Math.round((angle() * 180) / Math.PI)}°`;
    },
    y: -320,
    fontSize: 20,
    fontWeight: 600,
    fill: "#7dd3fc",
    opacity: 0,
  });

  scene.add(floor, lightCyan, lightCoral, lightTop, rig, title, bboxLabel, hint);

  // Act 1: Title contour-stroke draw + pop all 5 3D shapes in full 3D!
  yield write(title, undefined, 1.5, Easing.easeInOutCubic);
  yield* sequence(
    0.1,
    popIn(cylinder, 0.5),
    popIn(sphere, 0.55),
    popIn(cube, 0.55),
    popIn(torus, 0.55),
    popIn(cone, 0.5),
  );
  yield* all(bboxLabel.opacityTo(1, 0.45), hint.opacityTo(1, 0.5));

  // Act 2: Orbit lights 360° while spinning every mesh so real Blinn-Phong specular sweeps across all 5!
  yield* all(
    angle(Math.PI * 2, 5.2, Easing.easeInOutCubic),
    cube.rotation.y(396, 5.2, Easing.easeInOutCubic),
    cube.rotation.x(202, 5.2, Easing.easeInOutCubic),
    torus.rotation.x(360, 5.2, Easing.easeInOutCubic),
    torus.rotation.y(360, 5.2, Easing.easeInOutCubic),
    cylinder.rotation.x(180, 5.2, Easing.easeInOutCubic),
    cone.rotation.z(360, 5.2, Easing.easeInOutCubic),
    sphere.rotation.y(360, 5.2),
  );

  // Act 3: Dramatic bloom pulse highlight
  yield* waitUntil("lights-sweep");
  yield* all(
    scene.effects.bloom(0.5, 0.5).to(0.15, 0.65),
    angle(Math.PI * 3, 2.4, Easing.easeOutCubic),
    cube.rotation.y(576, 2.4, Easing.easeOutCubic),
    torus.rotation.x(540, 2.4, Easing.easeOutCubic),
  );

  yield* waitFor(0.6);
});
