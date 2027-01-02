import { all, Circle, CircleField, CustomField, Easing, Effect, GridRepeater, LineField, makeScene, Rect, Repeater, WaveField } from "beast-canvas";

export default makeScene("grid-showcase", function* (view) {
  view.camera.fov(48);
  view.camera.position.set(0, 0, 1200);
  view.camera.lookAt(0, 0, 0);

  // Invisible polar-driven probe driving the CircleField orbit
  const probe = new Circle({
    radius: 16,
    fill: "#38bdf8",
    opacity: 0,
    polar: { r: 0, tX: 0, tY: 0 },
  });

  // Invisible target sweeping the diagonal LineField across the lattice
  const sweepTarget = new Circle({
    radius: 10,
    x: -1150,
    y: -700,
    opacity: 0,
  });

  const grid = new GridRepeater({
    rows: 11,
    columns: 19,
    gap: 88,
    filter: (cell) => Math.hypot(cell.position.x * 0.8, cell.position.y * 1.12) < 690,
    createItem: () =>
      new Rect({
        width: 58,
        height: 58,
        radius: 14,
        fill: "#15213d",
        stroke: "#38bdf8",
        strokeWidth: 1.5,
      }),
  });

  // Fields (all numeric properties are now callable NumberSignals!)
  const ringField = new CircleField({ radius: 0, ringWidth: 280, falloff: "smooth" });
  const orbitField = new CircleField({ target: probe, radius: 340, falloff: "smooth" });
  const sweepField = new LineField({
    target: sweepTarget,
    from: { x: -750, y: 750, z: 0 },
    to: { x: 750, y: -750, z: 0 },
    radius: 260,
    falloff: "smooth",
  });
  const waveField = new WaveField({ wavelength: 360, speed: 1, falloff: "linear" });

  // Declarative Effects — ZERO manual createSignal() calls!
  const shockwave = new Effect({
    name: "shockwave",
    field: ringField,
    strength: 0,
    blend: "add",
    position: { z: 150 },
    scale: 1.2,
    rotation: 50,
    color: "#38bdf8",
    colorSpace: "oklch",
  });

  const orbit = new Effect({
    name: "orbit",
    field: orbitField,
    strength: 0,
    blend: "add",
    position: { z: 170 },
    scale: 1.4,
    rotation: 65,
    color: "#d946ef",
    colorSpace: "oklch",
  });

  const sweep = new Effect({
    name: "sweep",
    field: sweepField,
    strength: 0,
    blend: "add",
    position: { z: 150 },
    scale: 1.32,
    rotation: 75,
    color: "#38bdf8",
    colorSpace: "oklch",
  });

  const spiral = new Effect({
    name: "spiral",
    field: waveField,
    strength: 0,
    blend: "add",
    position: { z: 80 },
    scale: 1,
    rotation: 180,
    color: "#fbbf24",
    colorSpace: "oklch",
  });

  grid.addEffect(shockwave).addEffect(orbit).addEffect(sweep).addEffect(spiral);

  view.add(grid, probe, sweepTarget);

  // Beat 1: Built-in radial fill intro
  yield* grid.fillIn(2.6);

  // Beat 2: True hollow expanding shockwave ring
  yield* all(shockwave.strength(1, 0.35, Easing.easeOutCubic), ringField.radius(1100, 2.5, Easing.easeInOutCubic));

  // Beat 3: Polar-orbiting CircleField sweep
  yield* all(
    shockwave.strength(0, 0.5, Easing.easeOutCubic),
    orbit.strength(1, 0.5, Easing.easeOutCubic),
    probe.polar.r(440, 0.9, Easing.easeOutCubic).to(220, 1.3, Easing.easeInOutSine).to(460, 1.4, Easing.easeInOutSine),
    probe.polar.tX(420, 3.6, Easing.easeInOutSine),
  );

  // Beat 4: Diagonal LineField scan curtain
  yield* all(
    orbit.strength(0, 0.5, Easing.easeOutCubic),
    sweep.strength(1, 0.35, Easing.easeOutCubic),
    sweepTarget.position([1150, 700, 0], 2.8, Easing.easeInOutCubic),
  );

  // Beat 5: Smooth radial WaveField ripple (constant wavelength avoids phase snapping)
  yield* all(sweep.strength(0, 0.5, Easing.easeOutCubic), spiral.strength(1, 0.6, Easing.easeInOutCubic).wait(2.4));

  // Beat 6: Built-in golden outro drain
  yield* all(spiral.strength(0, 0.9, Easing.easeInOutCubic), grid.drainOut(2.6));

  // Beat 7: Custom Repeater -> Custom Field -> Custom Effect finale
  // 1) Custom Repeater (double-shell heart lattice)
  const heart = new Repeater({
    pattern: "custom",
    count: 72,
    positionAt: (i) => {
      const outer = i < 48;
      const idx = outer ? i : i - 48;
      const seg = outer ? 48 : 24;
      const t = (idx / seg) * Math.PI * 2;
      const scale = outer ? 22 : 14.5;
      return {
        x: 16 * Math.pow(Math.sin(t), 3) * scale,
        y: (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * scale + 25,
        z: outer ? 0 : 42,
      };
    },
    createItem: (i) =>
      new Circle({
        radius: i < 48 ? (i % 2 === 0 ? 11 : 7.5) : 6.5,
        fill: i < 48 ? (i % 3 === 0 ? "#fde68a" : "#f472b6") : "#fb7185",
        opacity: 0.92,
      }),
  });

  // 2) Custom Field (heartbeat pulse traveling smoothly around the heart)
  const pulseField = new CustomField({
    falloff: "smooth",
    sample: (pos, ctx) => {
      const angle = Math.atan2(pos.y - 25, pos.x);
      const traveling = Math.sin(angle * 2 - ctx.time * 4.2) * 0.5 + 0.5;
      const beat = Math.pow(Math.max(0, Math.sin(ctx.time * 3.1)), 4);
      const dist = Math.hypot(pos.x, pos.y - 25);
      const radial = Math.max(0, 1 - dist / 460);
      return Math.min(1, traveling * 0.55 + beat * 0.75 * radial + 0.15);
    },
  });

  // 3) Custom Effect (lifts in 3D, swells on beat, shifts rose -> warm gold)
  const heartPulse = new Effect({
    name: "heartPulse",
    field: pulseField,
    strength: 0,
    skipZero: false,
    apply: (item, w) => {
      item.position.z += w * 130;
      const s = 0.85 + w * 0.7;
      item.scale.x = s;
      item.scale.y = s;
      item.opacity = 0.4 + w * 0.6;
      item.color[0] += (0.99 - item.color[0]) * w * 0.65;
      item.color[1] += (0.86 - item.color[1]) * w * 0.65;
      item.color[2] += (0.42 - item.color[2]) * w * 0.65;
    },
  });

  heart.addEffect(heartPulse);
  view.add(heart);

  yield* heart.fillIn(1.3, Easing.easeOutCubic);
  yield* all(
    heartPulse.strength(1, 0.7, Easing.easeInOutCubic).wait(0.4).to(0, 0.8, Easing.easeInOutCubic),
    heart.rotation.y(-20, 1.4, Easing.easeInOutSine).to(20, 1.8, Easing.easeInOutSine).to(0, 1.1, Easing.easeInOutSine),
  );
  yield* heart.drainOut(1.2, Easing.easeInOutCubic);
});
