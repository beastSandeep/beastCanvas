import {
  all,
  chain,
  fadeTransition,
  makeScene,
  Null,
  ParticleForceField,
  ParticleSystem,
  play,
  PointLight,
  Sphere,
  Txt,
  waitFor,
} from "beast-canvas";

/**
 * Scene 16 — WebGPU Compute Particles & Dynamic Force Fields
 *
 * Uses `PARTICLE_COMPUTE_WGSL` + `PARTICLE_RENDER_WGSL` on WebGPU-capable devices
 * and automatically falls back to a single-draw-call WebGL2 instanced additive
 * billboard pipeline with identical deterministic force-field physics.
 */
export default makeScene("webgpu-particles", function* (scene) {
  const duration = 16;

  // Null controllers drive force fields so Studio Null gizmos visualize them live
  const attractorNull = new Null({ name: "AttractorForce", x: -240, y: 40, z: 0 });
  const repulsorNull = new Null({ name: "RepulsorForce", x: 240, y: -40, z: 0 });
  const vortexNull = new Null({ name: "VortexForce", x: 0, y: 0, z: 0 });
  scene.add(attractorNull, repulsorNull, vortexNull);

  // Subtle glowing marker spheres attached to each Null controller
  const attractorOrb = new Sphere({
    name: "AttractorOrb",
    radius: 18,
    fill: "#38bdf8",
    x: () => attractorNull.position.x(),
    y: () => attractorNull.position.y(),
    z: () => attractorNull.position.z(),
  });
  const repulsorOrb = new Sphere({
    name: "RepulsorOrb",
    radius: 16,
    fill: "#f472b6",
    x: () => repulsorNull.position.x(),
    y: () => repulsorNull.position.y(),
    z: () => repulsorNull.position.z(),
  });
  const light = new PointLight({
    x: 0,
    y: 260,
    z: 360,
    radius: 1600,
    intensity: 1.2,
    color: "#bae6fd",
    showGlow: false,
  });
  scene.add(attractorOrb, repulsorOrb, light);

  // Compose dynamic force fields (all tweakable live via .strength / .radius / .enabled)
  const attractor = new ParticleForceField({
    name: "Cyan Attractor",
    kind: "attractor",
    target: attractorNull,
    strength: 520,
    radius: 780,
    falloff: 1.35,
  });
  const repulsor = new ParticleForceField({
    name: "Magenta Repulsor",
    kind: "repulsor",
    target: repulsorNull,
    strength: 620,
    radius: 340,
    falloff: 1.8,
  });
  const vortex = new ParticleForceField({
    name: "Orbital Vortex",
    kind: "vortex",
    target: vortexNull,
    direction: [0.15, 1, 0.2],
    strength: 290,
    radius: 900,
    falloff: 1.1,
  });
  const turbulence = new ParticleForceField({
    name: "Curl Turbulence",
    kind: "turbulence",
    strength: 120,
    radius: 0,
  });
  const drag = new ParticleForceField({
    name: "Air Drag",
    kind: "drag",
    strength: 0.9,
    radius: 0,
  });
  const bounds = new ParticleForceField({
    name: "Stage Bounds",
    kind: "boxBounds",
    boxSize: [680, 380, 420],
  });

  const particles = new ParticleSystem({
    name: "GPU_Particles",
    count: 2800,
    emitter: "ring",
    emitterRadius: 280,
    initialSpeed: 65,
    lifeRange: [3.2, 6.8],
    sizeRange: [3.4, 8.2],
    colorStart: "#0ea5e9",
    colorMid: "#818cf8",
    colorEnd: "#f472b6",
    maxSpeed: 540,
    seed: 2026,
    backend: "auto",
    forces: [attractor, repulsor, vortex, turbulence, drag, bounds],
  });
  scene.add(particles);

  const backendLabel =
    particles.getActiveBackend() === "webgpu"
      ? "WebGPU Compute Shader"
      : "WebGL2 Instanced Additive";

  const title = new Txt({
    name: "Title",
    text: "WebGPU Force-Field Particles",
    fontSize: 42,
    fontWeight: 800,
    fill: "#f8fafc",
    y: 455,
    opacity: 0.92,
  });
  const subtitle = new Txt({
    name: "Subtitle",
    text: `2,800 particles · 6 force fields · ${backendLabel}`,
    fontSize: 20,
    fontWeight: 600,
    fill: "#38bdf8",
    y: 410,
    opacity: 0.82,
  });
  scene.add(title, subtitle);

  scene.camera.position.set(0, 120, 980);
  scene.camera.lookAt(0, 0, 0);

  // Set t=0 positions before transition starts
  attractorNull.position.set(-240, 40, 0);
  repulsorNull.position.set(240, -40, 0);

  yield* all(
    chain(
      fadeTransition(scene, { mode: "in", duration: 0.6 }),
      waitFor(duration - 1.2),
      fadeTransition(scene, { mode: "out", duration: 0.6 }),
    ),
    play(duration, (time, _progress, dt) => {
      const a = time * 0.72;
      attractorNull.position.set(
        Math.cos(a) * 300,
        Math.sin(a * 1.6) * 140,
        Math.sin(a) * 180,
      );
      repulsorNull.position.set(
        -Math.cos(a * 0.85) * 260,
        Math.cos(a * 1.3) * 130,
        -Math.sin(a * 0.85) * 160,
      );

      // Gently pulse vortex swirl strength over time
      vortex.setStrength(240 + Math.sin(time * 0.9) * 120);

      particles.step(dt, time);
    }),
  );
});
