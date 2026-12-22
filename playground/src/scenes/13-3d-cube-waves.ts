import {
  AreaLight,
  CircleField,
  createCustomGeometry,
  DirectionalLight,
  FieldStack,
  Grid,
  InstancedMesh,
  makeScene,
  type MeshGeometry,
  NoiseField,
  Null,
  play,
  PointLight,
  Rect,
  Sphere,
  Txt,
  WaveField,
} from "beast-canvas";

/** Generates a smooth rounded unit cube (superellipsoid) for soft specular highlights. */
function buildRoundedUnitCube(latSegs = 6, lonSegs = 10, p = 0.34): MeshGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const spow = (v: number, e: number) => Math.sign(v) * Math.pow(Math.abs(v), e);

  for (let i = 0; i <= latSegs; i++) {
    const v = i / latSegs;
    const phi = (v - 0.5) * Math.PI;
    for (let j = 0; j <= lonSegs; j++) {
      const u = j / lonSegs;
      const theta = u * Math.PI * 2;
      positions.push(
        spow(Math.cos(phi), p) * spow(Math.cos(theta), p) * 0.5,
        spow(Math.sin(phi), p) * 0.5,
        spow(Math.cos(phi), p) * spow(Math.sin(theta), p) * 0.5,
      );
      uvs.push(u, v);
    }
  }
  const stride = lonSegs + 1;
  for (let i = 0; i < latSegs; i++) {
    for (let j = 0; j < lonSegs; j++) {
      const a = i * stride + j;
      indices.push(a, a + stride, a + 1, a + 1, a + stride, a + stride + 1);
    }
  }
  return createCustomGeometry({ positions, uvs, indices });
}

export default makeScene("3d-cube-waves", function* (scene) {
  scene.background("#0c1526");
  scene.effects.vignette(0.24).bloom(0.18).brightness(0.96).contrast(1.08);
  scene.camera.position.set(0, 410, 920);
  scene.camera.rotation.set(-24, 0, 0);

  const title = new Txt({
    name: "title",
    text: "3D Cube Waves  •  Declarative FieldStack + Sphere Attractor",
    y: 410,
    z: 180,
    fontSize: 28,
    fontWeight: 800,
    fill: "#f1f5f9",
  });

  // Balanced 4-point lighting
  const sunKey = new DirectionalLight({ name: "sun-key", x: 420, y: 680, z: 520, direction: [-0.45, -0.78, -0.55], fill: "#e2e8f0", intensity: 0.72, castShadow: false, showGlow: false });
  const softbox = new AreaLight({ name: "overhead-softbox", x: -260, y: 520, z: 420, width: 720, height: 460, radius: 1400, fill: "#bae6fd", intensity: 0.65 });
  const rimFill = new PointLight({ name: "cool-rim", x: -540, y: 260, z: -420, radius: 1400, fill: "#38bdf8", intensity: 0.75, showGlow: false });

  // Glowing rose-pink Sphere mounted on a Null controller
  const attractor = new Null({ name: "sphere-attractor" });
  const sphere = new Sphere({ name: "attractor-sphere", radius: 40, fill: "#f472b6", shininess: 96 });
  const attractorLight = new PointLight({ name: "attractor-light", fill: "#f472b6", intensity: 1.55, radius: 560, showGlow: false });
  attractor.add(sphere, attractorLight);

  // 36 × 36 = 1,296 rounded cubes rendered in ONE GPU draw call
  const rows = 36, cols = 36, count = rows * cols;
  const cubesMesh = new InstancedMesh({ name: "cube-wave-field", count, geometry: buildRoundedUnitCube(), shininess: 72 });
  const grid = new Grid({
    rows,
    columns: cols,
    gap: 34,
    plane: "xz",
    createItem: () => new Rect({ width: 1, height: 1, scale: 16, fill: "#14539a" }),
  });

  // Declarative 3D Fields + FieldStack
  const waveStack = new FieldStack()
    .add(new WaveField({ mode: "linear", plane: "xz", wavelength: 440, speed: 0.42, angle: 35 }), 0.55)
    .add(new WaveField({ mode: "radial", plane: "xz", wavelength: 360, speed: 0.5 }), 0.3)
    .add(new NoiseField({ plane: "xz", scale: 0.0045, speed: 0.4, loopPeriod: 10, octaves: 2, seed: 108 }), 0.15);
  const sphereField = new CircleField({ target: attractor, radius: 280, is3D: true, falloff: "easeInOut" });

  // Effect 1: Calm wave motion & cobalt → cyan color crest
  grid.addEffect({
    field: waveStack,
    color: "#3db4eb",
    apply: (item, w, ctx) => {
      item.position.y = (w - 0.5) * 42;
      const s = 16 + w * 4;
      item.scale.x = s;
      item.scale.y = s * 0.94;
      item.scale.z = s;
      item.rotation.x = (w - 0.5) * 14;
      item.rotation.z = (w - 0.5) * 14;
      item.rotation.y = ctx.time * 4;
    },
  });

  // Effect 2: Sphere attraction + safe collision shell (no overlap or sphere clipping)
  grid.addEffect({
    field: sphereField,
    color: "#eb61a8",
    apply: (item, pull) => {
      const sx = attractor.position.x(), sy = attractor.position.y(), sz = attractor.position.z();
      let px = item.basePosition.x + (sx - item.basePosition.x) * pull * 0.1;
      let pz = item.basePosition.z + (sz - item.basePosition.z) * pull * 0.1;
      let py = item.position.y + (sy - item.position.y) * pull * 0.42;

      const s = item.scale.x + pull * 5;
      const syScale = s * (1 + pull * 0.25);
      const cDist = Math.hypot(px - sx, py - sy, pz - sz);
      const minClear = 44 + syScale * 0.55 + 10;
      if (cDist < minClear) {
        const d = Math.max(cDist, 0.001);
        const push = minClear - cDist;
        px += ((px - sx) / d) * push;
        py += ((py - sy) / d) * push;
        pz += ((pz - sz) / d) * push;
      }

      item.position.x = px; item.position.y = py; item.position.z = pz;
      item.scale.x = s; item.scale.y = syScale; item.scale.z = s;
      item.rotation.x += pull * 24;
    },
  });

  // Bind the InstancedMesh once — the grid now auto-evaluates every frame!
  grid.bindInstancedMesh(cubesMesh);
  scene.add(sunKey, softbox, rimFill, title, grid, cubesMesh, attractor);

  // Animate ONLY the attractor! All 1,296 cubes react automatically!
  yield* play(10, (t, p) => {
    const ang = p * Math.PI * 2;
    attractor.position.set(Math.sin(ang) * 520, 108 + Math.cos(ang * 3) * 38, Math.sin(ang * 2) * 340);
    sphere.rotation.y(t * 90);
  });
});
