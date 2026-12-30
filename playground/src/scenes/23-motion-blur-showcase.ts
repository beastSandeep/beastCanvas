import { all, Circle, createRefArray, Easing, Group, makeScene, play, Rect, Txt, waitFor } from "beast-canvas";

// import { cubicBezier } from "beast-canvas";

// const customEase = cubicBezier(0.0, 1.01, 1.0, -1.46);

export default makeScene("motion-blur-showcase", function* (view) {
  view.background("#0b1120");

  // Default in library is OFF (0) and forAll: false.
  // Enable velocity-based motion blur across all moving shapes for Beats 1–3.
  view.effects.setMotionBlur(0.85, { samples: 20, forAll: true });

  // Static subtle dot grid (stays razor sharp whenever objects move)
  const dotRefs = createRefArray<Circle>();
  const bgGrid = new Group({ name: "static-dot-grid", opacity: 0.22 });
  for (let gx = -800; gx <= 800; gx += 160) {
    for (let gy = -420; gy <= 420; gy += 140) {
      bgGrid.add(new Circle({ ref: dotRefs, name: `mb-dot-${gx}-${gy}`, x: gx, y: gy, radius: 3, fill: "#94a3b8" }));
    }
  }
  view.add(bgGrid);

  // Decorative lane rails (stationary — stay sharp)
  const railYs = [225, 115, -115, -225];
  const rails = railYs.map((y, i) => new Rect({ name: `rail-${i}`, y, width: 1460, height: 2, fill: "#1e293b" }));

  // Header & bottom pill HUD
  const title = new Txt({
    name: "mb-title",
    text: "MOTION BLUR SHOWCASE",
    y: 410,
    fontSize: 52,
    fontWeight: 900,
    fill: "#f8fafc",
    opacity: 0,
  });

  const subtitle = new Txt({
    name: "mb-subtitle",
    text: "Velocity-tracked per object  ·  Static layers stay razor sharp",
    y: 352,
    fontSize: 22,
    fontWeight: 600,
    fill: "#38bdf8",
    opacity: 0,
  });
  const badgeBg = new Rect({
    name: "mb-badge-bg",
    y: -385,
    width: 560,
    height: 46,
    radius: 23,
    fill: "rgba(15, 23, 42, 0.92)",
    stroke: "#334155",
    strokeWidth: 2,
    opacity: 0,
  });
  const badge = new Txt({
    name: "mb-badge",
    text: "READY · SMART VELOCITY TRACKING",
    y: -385,
    fontSize: 17,
    fontWeight: 700,
    fill: "#e2e8f0",
    opacity: 0,
  });

  // Static center reference card with live reactive telemetry
  const staticCard = new Rect({
    name: "static-reference-card",
    width: 390,
    height: 112,
    radius: 18,
    fill: "rgba(15, 23, 42, 0.95)",
    stroke: "#475569",
    strokeWidth: 2,
    scale: 0.9,
    opacity: 0,
  });
  const staticLabel = new Txt({
    name: "static-reference-label",
    text: "STATIC = SHARP",
    y: 12,
    fontSize: 24,
    fontWeight: 800,
    fill: "#f8fafc",
    opacity: 0,
  });
  const staticMeta = new Txt({
    name: "static-reference-meta",
    text: () =>
      `strength ${view.effects.motionBlur().toFixed(2)}  ·  samples ${Math.round(view.effects.motionBlurSamples())}  ·  forAll ${view.effects.motionBlurForAll() > 0.5 ? "true" : "false"}`,
    y: -20,
    fontSize: 14,
    fontWeight: 600,
    fill: "#94a3b8",
    opacity: 0,
  });

  // Beat 2: Easing comparison lane shapes (Expo, Cubic, Linear)
  const laneExpo = new Rect({
    name: "lane-expo",
    x: -640,
    y: 225,
    width: 130,
    height: 42,
    radius: 21,
    fill: "#38bdf8",
    stroke: "#e0f2fe",
    strokeWidth: 2.5,
    opacity: 0,
  });
  const laneCubic = new Rect({
    name: "lane-cubic",
    x: -640,
    y: 115,
    width: 130,
    height: 42,
    radius: 21,
    fill: "#34d399",
    stroke: "#d1fae5",
    strokeWidth: 2.5,
    opacity: 0,
  });
  const laneLinear = new Rect({
    name: "lane-linear",
    x: -640,
    y: -115,
    width: 130,
    height: 42,
    radius: 21,
    fill: "#f59e0b",
    stroke: "#fef3c7",
    strokeWidth: 2.5,
    opacity: 0,
  });
  const snapCube = new Rect({
    name: "snap-cube",
    x: 640,
    y: -225,
    width: 68,
    height: 68,
    radius: 14,
    fill: "#f472b6",
    stroke: "#fce7f3",
    strokeWidth: 3,
    opacity: 0,
  });

  const lblExpo = new Txt({ name: "lbl-expo", text: "EXPO", x: -780, y: 225, fontSize: 14, fontWeight: 800, fill: "#38bdf8", opacity: 0 });
  const lblCubic = new Txt({ name: "lbl-cubic", text: "CUBIC", x: -780, y: 115, fontSize: 14, fontWeight: 800, fill: "#34d399", opacity: 0 });
  const lblLinear = new Txt({ name: "lbl-linear", text: "LINEAR", x: -780, y: -115, fontSize: 14, fontWeight: 800, fill: "#f59e0b", opacity: 0 });
  const lblSnap = new Txt({ name: "lbl-snap", text: "SNAP", x: -780, y: -225, fontSize: 14, fontWeight: 800, fill: "#f472b6", opacity: 0 });

  // Beat 3: 4 staggered Lissajous orbiters
  const orbColors = ["#f59e0b", "#34d399", "#a78bfa", "#38bdf8"];
  const orbRefs = createRefArray<Circle>();
  const orbiters = orbColors.map(
    (col, i) =>
      new Circle({
        ref: orbRefs,
        name: `orbiter-${i}`,
        x: Math.cos((i * Math.PI) / 2) * 440,
        y: Math.sin((i * Math.PI) / 2) * 195,
        radius: 26,
        fill: col,
        stroke: "#ffffff",
        strokeWidth: 3,
        opacity: 0,
      }),
  );

  // Beat 4: Twin comparison for per-shape FX (forAll: false)
  const fxOnlyHero = new Rect({
    name: "fx-only-hero",
    x: -640,
    y: 155,
    width: 140,
    height: 54,
    radius: 14,
    fill: "#f472b6",
    stroke: "#fce7f3",
    strokeWidth: 3,
    opacity: 0,
  });
  const fxNoneTwin = new Rect({
    name: "fx-none-twin",
    x: -640,
    y: -155,
    width: 140,
    height: 54,
    radius: 14,
    fill: "#64748b",
    stroke: "#e2e8f0",
    strokeWidth: 3,
    opacity: 0,
  });
  const lblFxOn = new Txt({ name: "lbl-fx-on", text: "shape.fx.motionBlur(0.95)", y: 210, fontSize: 16, fontWeight: 700, fill: "#f472b6", opacity: 0 });
  const lblFxOff = new Txt({ name: "lbl-fx-off", text: "NO FX (RAZOR SHARP)", y: -210, fontSize: 16, fontWeight: 700, fill: "#94a3b8", opacity: 0 });

  // Beat 6: Radial burst rings
  const burstGroup = new Group({ name: "radial-burst-group", opacity: 0 });
  const burstRings = [130, 225, 320, 415].map(
    (r, i) =>
      new Circle({
        name: `burst-ring-${i}`,
        radius: r,
        fill: "transparent",
        stroke: i % 2 === 0 ? "#38bdf8" : "#f472b6",
        strokeWidth: 5 - i * 0.65,
        opacity: 0.9 - i * 0.14,
      }),
  );
  burstGroup.add(...burstRings);

  view.add(
    ...rails,
    burstGroup,
    staticCard,
    staticLabel,
    staticMeta,
    title,
    subtitle,
    badgeBg,
    badge,
    lblExpo,
    lblCubic,
    lblLinear,
    lblSnap,
    laneExpo,
    laneCubic,
    laneLinear,
    snapCube,
    ...orbiters,
    lblFxOn,
    lblFxOff,
    fxOnlyHero,
    fxNoneTwin,
  );

  // --- BEAT 1: Clean Intro ---
  yield* all(
    title.opacity(1, 0.55, Easing.easeOutCubic),
    subtitle.opacity(1, 0.65, Easing.easeOutCubic),
    badgeBg.opacity(1, 0.5, Easing.easeOutCubic),
    badge.opacity(1, 0.5, Easing.easeOutCubic),
    staticCard.opacity(1, 0.55, Easing.easeOutCubic),
    staticCard.scale(1, 0.55, Easing.easeOutBack),
    staticLabel.opacity(1, 0.55, Easing.easeOutCubic),
    staticMeta.opacity(1, 0.55, Easing.easeOutCubic),
  );
  yield* waitFor(0.4);

  // --- BEAT 2: Easing Comparison Whips ---
  badge.text("BEAT 1: EASING CONTROLS STREAK INTENSITY");
  subtitle.text("Expo peaks sharply · Cubic swells smoothly · Linear stays constant");
  yield* all(
    lblExpo.opacity(1, 0.25),
    lblCubic.opacity(1, 0.25),
    lblLinear.opacity(1, 0.25),
    lblSnap.opacity(1, 0.25),
    laneExpo.opacity(1, 0.25),
    laneCubic.opacity(1, 0.25),
    laneLinear.opacity(1, 0.25),
    snapCube.opacity(1, 0.25),
  );
  yield* all(
    laneExpo.position.x(640, 0.72, Easing.easeInOutExpo).wait(0.18).to(-640, 0.72, Easing.easeInOutExpo),
    laneCubic.position.x(640, 0.72, Easing.easeInOutCubic).wait(0.18).to(-640, 0.72, Easing.easeInOutCubic),
    laneLinear.position.x(640, 0.72, Easing.linear).wait(0.18).to(-640, 0.72, Easing.linear),
    snapCube.position.x(-640, 0.42, Easing.easeInOutExpo).wait(0.14).to(640, 0.42, Easing.easeInOutExpo).wait(0.14).to(-640, 0.42, Easing.easeInOutExpo),
  );
  yield* all(
    lblExpo.opacity(0, 0.25),
    lblCubic.opacity(0, 0.25),
    lblLinear.opacity(0, 0.25),
    lblSnap.opacity(0, 0.25),
    laneExpo.opacity(0, 0.25),
    laneCubic.opacity(0, 0.25),
    laneLinear.opacity(0, 0.25),
    snapCube.opacity(0, 0.25),
  );

  // --- BEAT 3: Orbital & Figure-8 Directional Trails ---
  badge.text("BEAT 2: AUTO-ALIGNED DIRECTIONAL VELOCITY");
  subtitle.text("Blur angle rotates automatically with each object's trajectory");
  yield* all(...orbiters.map((o) => o.opacity(1, 0.3)));
  yield* play(3.6, (t) => {
    for (let i = 0; i < orbRefs.length; i++) {
      const phase = t * 2.9 + (i * Math.PI) / 2;
      const rx = i % 2 === 0 ? 520 : 410;
      const ry = i % 2 === 0 ? 200 : 235;
      orbRefs[i].position.set(Math.cos(phase) * rx, Math.sin(phase * (i % 2 === 0 ? 1 : 2)) * ry, 0);
    }
  });
  yield* all(...orbiters.map((o) => o.opacity(0, 0.3)));

  // --- BEAT 4: Per-Shape Opt-In (forAll: false default) ---
  badge.text("BEAT 3: SELECTIVE PER-SHAPE BLUR (forAll: false)");
  subtitle.text("Same speed — only the shape with shape.fx.motionBlur() streaks");
  view.effects.setMotionBlur(0, { forAll: false });
  fxOnlyHero.fx.setMotionBlur(0.95, { samples: 20 });
  yield* all(fxOnlyHero.opacity(1, 0.25), fxNoneTwin.opacity(1, 0.25), lblFxOn.opacity(1, 0.25), lblFxOff.opacity(1, 0.25));
  yield* all(
    fxOnlyHero.position.x(640, 0.65, Easing.easeInOutExpo).wait(0.2).to(-640, 0.65, Easing.easeInOutExpo),
    fxNoneTwin.position.x(640, 0.65, Easing.easeInOutExpo).wait(0.2).to(-640, 0.65, Easing.easeInOutExpo),
  );
  fxOnlyHero.fx.reset();
  yield* all(fxOnlyHero.opacity(0, 0.25), fxNoneTwin.opacity(0, 0.25), lblFxOn.opacity(0, 0.25), lblFxOff.opacity(0, 0.25));

  // --- BEAT 5: Live Signal Tween (0 -> 1 -> 0) ---
  badge.text("BEAT 4: TWEENABLE SIGNALS (0.0 → 1.0 → 0.0)");
  subtitle.text("Animate view.effects.motionBlur(target, dur, ease) directly");
  view.effects.setMotionBlur(0, { samples: 20, forAll: true });
  yield* all(...orbiters.map((o) => o.opacity(1, 0.25)));
  yield* all(
    play(3.4, (t) => {
      for (let i = 0; i < orbRefs.length; i++) {
        const phase = t * 3.5 + (i * Math.PI) / 2;
        orbRefs[i].position.set(Math.cos(phase) * 490, Math.sin(phase) * 205, 0);
      }
    }),
    (function* () {
      yield* view.effects.motionBlur(1.0, 0.8, Easing.easeInOutCubic);
      yield* waitFor(0.8);
      yield* view.effects.motionBlur(0, 0.8, Easing.easeInOutCubic);
    })(),
  );
  yield* all(...orbiters.map((o) => o.opacity(0, 0.25)));

  // --- BEAT 6: Clean Stop + Manual Radial Zoom Finale ---
  badge.text("STOPPED: ZERO BLUR · ON PAUSE READY");
  subtitle.text("Scrub any frame to inspect velocity blur · toggle On Pause anytime");
  yield* waitFor(0.75);

  badge.text("FINALE: MANUAL RADIAL ZOOM BLUR");
  subtitle.text("smart: false  ·  radial: 1.0  ·  full-frame zoom streak");
  staticLabel.text("RADIAL ZOOM");
  view.effects.setMotionBlur(0, { samples: 22, radial: 1, smart: false });

  yield* burstGroup.opacity(1, 0.4, Easing.easeOutCubic);
  yield* all(
    burstGroup.scale(1.24, 0.75, Easing.easeInOutCubic).to(0.95, 0.75, Easing.easeInOutCubic),
    view.effects.motionBlur(0.85, 0.75, Easing.easeInOutCubic).to(0, 0.75, Easing.easeInOutCubic),
  );

  // Clean outro reset
  view.effects.reset();
  staticLabel.text("STATIC = SHARP");
  badge.text("DONE · ALL EFFECTS RESET");
  subtitle.text("Tweak Viewport / Render / On Pause in Post-FX & Effects");
  yield* waitFor(1.0);
});
