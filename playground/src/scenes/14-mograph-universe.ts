import {
  all,
  AreaLight,
  chain,
  Circle,
  CircleField,
  ColorEffector,
  createCustomGeometry,
  DirectionalLight,
  fadeTransition,
  FieldStack,
  Grid,
  LookAtConstraint,
  makeScene,
  Mesh3D,
  NoiseField,
  Null,
  play,
  PointLight,
  Rect,
  Repulsor,
  Sphere,
  SpiralArray,
  StepEffector,
  Txt,
  waitFor,
  WaveField,
} from "beast-canvas";

/** Builds a clean diamond crystal octahedron geometry ready for live Mesh3D.subdivide / twist. */
function makeCrystal(): Mesh3D {
  const geom = createCustomGeometry({
    positions: [0, 62, 0, 36, 0, 0, 0, 0, 36, -36, 0, 0, 0, 0, -36, 0, -62, 0],
    indices: [0, 2, 1, 0, 3, 2, 0, 4, 3, 0, 1, 4, 5, 1, 2, 5, 2, 3, 5, 3, 4, 5, 4, 1],
  });
  return new Mesh3D(geom, {
    name: "hero-crystal",
    size: 0,
    fill: "#7dd3fc",
    shininess: 110,
    y: 80,
  });
}

export default makeScene("mograph-universe", function* (scene) {
  scene.background("#0a1222");
  scene.camera.position.set(0, 390, 920);
  scene.camera.rotation.set(-22, 0, 0);

  // Balanced 4-point lighting
  const sun = new DirectionalLight({
    x: 380,
    y: 620,
    z: 480,
    direction: [-0.4, -0.78, -0.5],
    fill: "#e2e8f0",
    intensity: 0.78,
    castShadow: false,
    showGlow: false,
  });
  const softbox = new AreaLight({
    x: -240,
    y: 500,
    z: 400,
    width: 680,
    height: 420,
    radius: 1450,
    fill: "#bae6fd",
    intensity: 0.68,
  });
  const rim = new PointLight({
    x: -500,
    y: 240,
    z: -380,
    radius: 1400,
    fill: "#38bdf8",
    intensity: 0.85,
    showGlow: false,
  });

  const title = new Txt({
    name: "title",
    text: "MoGraph Universe  •  Hex Grid • Effectors • Constraints • Spiral",
    y: 410,
    z: 180,
    fontSize: 24,
    fontWeight: 800,
    fill: "#f1f5f9",
  });

  // 1. Orbiting Null controller carrying a rose Sphere + pink PointLight
  const controller = new Null({ name: "attractor-null" });
  const orb = new Sphere({ name: "orb", radius: 30, fill: "#f472b6", shininess: 96 });
  const orbLight = new PointLight({
    fill: "#f472b6",
    intensity: 1.65,
    radius: 520,
    showGlow: false,
  });
  controller.add(orb, orbLight);

  // 2. Hero Mesh3D crystal using fluent LookAtConstraint + live twist
  const crystal = makeCrystal();
  crystal.subdivide(1);
  crystal.addConstraint(new LookAtConstraint({ target: controller, mode: "3d", weight: 0.65 }));

  // 3. Immersive Hex-Staggered 3D Grid carved into a circular island + auto InstancedMesh!
  const hexGrid = new Grid({
    name: "hex-island",
    rows: 22,
    columns: 22,
    gap: 44,
    plane: "xz",
    stagger: "hex",
    filter: (m) => m.distFromCenter <= 0.92,
    createItem: () => new Rect({ width: 1, height: 1, scale: 22, fill: "#1e3a5f" }),
  });
  const hexMesh = hexGrid.toInstancedMesh({ geometry: "cube", shininess: 76 });

  const waveStack = new FieldStack()
    .add(new WaveField({ mode: "radial", plane: "xz", wavelength: 360, speed: 0.55 }), 0.6)
    .add(new NoiseField({ plane: "xz", scale: 0.0045, speed: 0.35, loopPeriod: 10, seed: 7 }), 0.4);
  const orbField = new CircleField({
    target: controller,
    radius: 240,
    is3D: true,
    falloff: "easeInOut",
  });

  hexGrid
    .addEffector({
      field: waveStack,
      apply: (item, w) => {
        item.position.y = (w - 0.5) * 48;
        const s = 20 + w * 8;
        item.scale.x = s;
        item.scale.y = s * (0.7 + w * 0.65);
        item.scale.z = s;
      },
    })
    .addEffector(new ColorEffector({ field: waveStack, stops: ["#0c4a6e", "#38bdf8", "#a78bfa"] }))
    .addEffector(
      new Repulsor({ target: controller, field: orbField, amount: 26, clearance: 62, is3D: true }),
    )
    .addEffector(new ColorEffector({ field: orbField, stops: ["#38bdf8", "#f472b6"] }));

  // 4. Blender-style SpiralArray orbiting satellites (one-line modifier!)
  const satellites = new Grid({
    name: "spiral-satellites",
    rows: 1,
    columns: 28,
    createItem: () => new Circle({ radius: 10, fill: "#fde047", opacity: 0.9 }),
  })
    .addModifier(
      new SpiralArray({ startRadius: 210, endRadius: 430, turns: 2.2, height: 180, plane: "xz" }),
    )
    .addEffector(new StepEffector({ scale: 1.5, falloff: "easeOut" }));

  scene.add(sun, softbox, rim, title, hexGrid, hexMesh, crystal, satellites, controller);

  // Initialize controller at exact t=0 position so there is zero pop on frame 0
  controller.position.set(0, 108, 260);
  crystal.position.y(96);

  // Run fade-in & fade-out IN PARALLEL with play() so motion never pauses or jumps!
  yield* all(
    chain(
      fadeTransition(scene, { mode: "in", duration: 0.6 }),
      waitFor(8.8),
      fadeTransition(scene, { mode: "out", duration: 0.6 }),
    ),
    play(10, (t, p) => {
      const a = p * Math.PI * 2;
      controller.position.set(Math.sin(a) * 320, 72 + Math.cos(a * 2) * 36, Math.cos(a) * 260);
      satellites.rotation.y(t * 28);
      crystal.position.y(96 + Math.sin(t * 2.2) * 18);
      crystal.rotation.y(t * 40);
    }),
  );
});
