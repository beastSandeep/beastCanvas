import {
  AreaLight,
  bendMesh,
  createCustomGeometry,
  createSignal,
  Easing,
  makeScene,
  Mesh3D,
  type MeshGeometry,
  PointLight,
  Textures,
  Txt,
  waitFor,
} from "beast-canvas";

/** Builds a subdivided open/capped cylinder aligned along the X axis so bendMesh bends it cleanly into a U-tube! */
function makeSubdividedTubeX(length = 260, radius = 28, lenSegs = 48, radSegs = 24): MeshGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= lenSegs; i++) {
    const u = i / lenSegs;
    const x = (u - 0.5) * length;
    for (let j = 0; j <= radSegs; j++) {
      const v = j / radSegs;
      const theta = v * Math.PI * 2;
      positions.push(x, Math.cos(theta) * radius, Math.sin(theta) * radius);
      uvs.push(u * 3, v);
    }
  }

  const stride = radSegs + 1;
  for (let i = 0; i < lenSegs; i++) {
    for (let j = 0; j < radSegs; j++) {
      const a = i * stride + j;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, d, b, b, d, c);
    }
  }

  return createCustomGeometry({ positions, uvs, indices });
}

export default makeScene("cylinder-to-utube", function* (scene) {
  scene.background("#000000");

  const key = new AreaLight({
    x: 320,
    y: 420,
    z: 520,
    width: 420,
    height: 260,
    direction: [-0.35, -0.5, -0.8],
    intensity: 1.9,
  });

  const rim = new PointLight({
    x: -360,
    y: -80,
    z: 420,
    intensity: 1.6,
    fill: "#38bdf8",
    showGlow: false,
  });

  const baseTube = makeSubdividedTubeX(480, 52, 48, 28);
  const metalMat = Textures.fromMaps({
    colorMap: Textures.brushedMetal({ colorA: "#334155", colorB: "#7dd3fc" }),
    bumpMap: Textures.noise({ scale: 12 }),
    bumpScale: 1.6,
    material: { roughness: 0.25, metalness: 0.85 },
  });

  const tube = new Mesh3D(baseTube, {
    name: "utube-mesh",
    y: -90,
    size: 0, // keep exact world units so bending doesn't rescale per frame
    rotationX: 18,
    rotationY: -18,
    fill: "#38bdf8",
    material: metalMat,
  });

  const title = new Txt({
    name: "title",
    text: "Cylinder → U-Tube",
    y: 340,
    fontSize: 52,
    fontWeight: 800,
    fill: "#f8fafc",
    stroke: "#38bdf8",
    fillTexture: Textures.plasma({ colorA: "#38bdf8", colorB: "#f472b6" }),
  });

  const bendAngle = createSignal(0);
  const angleLbl = new Txt({
    name: "bend-lbl",
    text: () => `Bend: ${Math.round(bendAngle())}°`,
    y: -300,
    fontSize: 28,
    fontWeight: 700,
    fill: "#7dd3fc",
  });

  scene.add(key, rim, tube, title, angleLbl);

  yield title.write(undefined, 1.0);
  yield* waitFor(0.4);

  // Smoothly bend straight cylinder (0°) into a full U-tube (180°)
  const totalDur = 2.4;
  let elapsed = 0;
  while (elapsed < totalDur) {
    const p = Easing.easeInOutCubic(Math.min(1, elapsed / totalDur));
    const deg = p * 180;
    bendAngle(deg);
    tube.setGeometry(bendMesh(baseTube, deg, "x"));
    elapsed += yield;
  }
  bendAngle(180);
  tube.setGeometry(bendMesh(baseTube, 180, "x"));

  yield* tube.rotateTo([18, 342, 0], 2.2, Easing.easeInOutCubic);
  yield* waitFor(0.6);

  // Unbend smoothly back to a straight cylinder
  elapsed = 0;
  while (elapsed < 1.8) {
    const p = Easing.easeInOutCubic(Math.min(1, elapsed / 1.8));
    const deg = (1 - p) * 180;
    bendAngle(deg);
    tube.setGeometry(bendMesh(baseTube, deg, "x"));
    elapsed += yield;
  }
  tube.setGeometry(baseTube);
});
