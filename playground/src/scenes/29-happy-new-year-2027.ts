import { all, Circle, createSignal, delay, Easing, GridRepeater, LensFlare, Line, LinearGradient, makeScene, Txt } from "beast-canvas";

export default makeScene("happy-new-year-2027", function* (view) {
  view.background("#010101");
  view.camera.fov(48);
  view.camera.position.set(0, 0, 1220);
  view.camera.lookAt(0, 0, 0);

  // 1) Far background twinkling starfield (Grid)
  const shimmer = createSignal(0);
  const stars = new GridRepeater({
    rows: 11,
    columns: 18,
    gap: 122,
    createItem: () =>
      new Circle({
        radius: 4.5,
        fill: "#e2e8f0",
        opacity: 0.2,
      }),
  });
  stars.addEffect({
    apply: (item) => {
      const seed = item.index * 1.61803 + 0.27;
      const tw = Math.sin(shimmer() * 3.1 + seed * 6.283) * 0.5 + 0.5;
      const s = 0.4 + tw * 1.05;
      item.scale.x = s;
      item.scale.y = s;
      item.opacity = 0.06 + tw * 0.42;
      item.position.z = -460;
      if (item.index % 5 === 0) {
        item.color[0] = 0.99;
        item.color[1] = 0.85;
        item.color[2] = 0.45;
      } else if (item.index % 7 === 0) {
        item.color[0] = 0.45;
        item.color[1] = 0.85;
        item.color[2] = 1.0;
      } else {
        item.color[0] = 0.88;
        item.color[1] = 0.91;
        item.color[2] = 0.98;
      }
      item.color[3] = item.opacity;
    },
  });
  view.add(stars);

  // 2) Midnight golden halo ring orbiting behind 2027 (built with node.polar.*)
  const haloAngle = createSignal(0);
  const haloOpacity = createSignal(0);
  const haloScale = createSignal(0.8);
  const haloDots = Array.from({ length: 36 }, (_, i) => {
    const baseAngle = (360 / 36) * i;
    const isMajor = i % 3 === 0;
    return new Circle({
      radius: isMajor ? 5.5 : 2.8,
      fill: isMajor ? "#fde68a" : "#38bdf8",
      opacity: () => haloOpacity() * (isMajor ? 0.85 : 0.45),
      position: () => {
        const rad = ((baseAngle + haloAngle()) * Math.PI) / 180;
        const r = (isMajor ? 330 : 300) * haloScale();
        return [Math.cos(rad) * r, Math.sin(rad) * r, -210];
      },
    });
  });
  const haloRingOuter = new Circle({
    radius: () => 330 * haloScale(),
    fill: "transparent",
    stroke: "#fbbf24",
    strokeWidth: 1.5,
    opacity: () => haloOpacity() * 0.25,
    z: -220,
  });
  const haloRingInner = new Circle({
    radius: () => 282 * haloScale(),
    fill: "transparent",
    stroke: "#e879f9",
    strokeWidth: 1,
    opacity: () => haloOpacity() * 0.22,
    z: -220,
  });
  view.add(haloRingOuter, haloRingInner, ...haloDots);

  // 3) Expanding golden shockwave ring for the 2026 -> 2027 transition
  const shockRing = new Circle({
    radius: 20,
    fill: "transparent",
    stroke: "#fde047",
    strokeWidth: 6,
    opacity: 0,
    z: -60,
  });
  const centerFlare = new LensFlare({
    x: 0,
    y: 0,
    z: -50,
    color: "#fde68a",
    intensity: 0,
    horizontalStreak: 2.2,
    verticalStreak: 1.6,
  });
  view.add(shockRing, centerFlare);

  // 4) Premium multi-ring firework factory (launch rocket + double polar burst + flash)
  const createFirework = (cx: number, cy: number, primary: string, secondary: string, outerCount = 24, innerCount = 12) => {
    const rocket = new Circle({
      radius: 4.5,
      fill: "#fef08a",
      x: cx,
      y: -580,
      z: -140,
      opacity: 0,
    });
    const flare = new LensFlare({
      x: cx,
      y: cy,
      z: -130,
      color: primary,
      intensity: 0,
      horizontalStreak: 1.6,
      verticalStreak: 1.25,
    });
    const ring = new Circle({
      radius: 10,
      fill: "transparent",
      stroke: secondary,
      strokeWidth: 2.5,
      x: cx,
      y: cy,
      z: -135,
      opacity: 0,
    });
    const outerSparks = Array.from({ length: outerCount }, (_, i) => {
      const a = (360 / outerCount) * i + (i % 2 === 0 ? 3 : -3);
      return new Circle({
        radius: i % 3 === 0 ? 6.5 : 4.2,
        fill: i % 2 === 0 ? primary : secondary,
        opacity: 0,
        polar: { center: [cx, cy, -120], r: 0, tX: a, tY: 0 },
      });
    });
    const innerSparks = Array.from({ length: innerCount }, (_, i) => {
      const a = (360 / innerCount) * i + 15;
      return new Circle({
        radius: 4.8,
        fill: "#ffffff",
        opacity: 0,
        polar: { center: [cx, cy, -115], r: 0, tX: a, tY: 0 },
      });
    });
    view.add(rocket, ring, flare, ...outerSparks, ...innerSparks);

    return function* launch() {
      // Reset state for clean repeat volleys
      rocket.position.set(cx, -580, -140);
      rocket.opacity(0);
      flare.intensity(0);
      ring.radius(10);
      ring.opacity(0);
      for (const sp of outerSparks) {
        sp.polar.r(0);
        sp.opacity(0);
      }
      for (const sp of innerSparks) {
        sp.polar.r(0);
        sp.opacity(0);
      }

      // Climb to target burst point
      yield* all(rocket.opacity(0.95, 0.08, Easing.easeOutQuad), rocket.position.y(cy, 0.58, Easing.easeOutCubic));
      rocket.opacity(0);

      // Double-ring burst + flash + shockwave ring
      yield* all(
        flare.intensity(2.3, 0.12, Easing.easeOutExpo).to(0, 0.72, Easing.easeOutCubic),
        all(ring.opacity(0.75, 0.08, Easing.easeOutQuad), ring.radius(210, 0.75, Easing.easeOutCubic), delay(0.18, ring.opacity(0, 0.58, Easing.easeInQuad))),
        ...outerSparks.map((sp, i) => {
          const dist = 175 + (i % 4) * 48;
          return all(sp.opacity(1, 0.06, Easing.easeOutQuad), sp.polar.r(dist, 1.25, Easing.easeOutCubic), delay(0.55, sp.opacity(0, 0.75, Easing.easeInQuad)));
        }),
        ...innerSparks.map((sp, i) => {
          const dist = 95 + (i % 2) * 32;
          return all(
            sp.opacity(0.95, 0.05, Easing.easeOutQuad),
            sp.polar.r(dist, 0.9, Easing.easeOutCubic),
            delay(0.35, sp.opacity(0, 0.58, Easing.easeInQuad)),
          );
        }),
      );
    };
  };

  const fwLeft = createFirework(-490, 220, "#fbbf24", "#fef08a", 24, 12);
  const fwRight = createFirework(500, 200, "#38bdf8", "#e879f9", 24, 12);
  const fwCrown = createFirework(0, 325, "#f472b6", "#fde047", 28, 14);
  const fwLowL = createFirework(-340, -150, "#818cf8", "#38bdf8", 20, 10);
  const fwLowR = createFirework(360, -165, "#fb923c", "#fde68a", 20, 10);

  // 5) Hero Typography & Golden Accent Dividers
  const goldGrad = new LinearGradient({
    stops: [
      { offset: 0, color: "#fef9c3" },
      { offset: 0.35, color: "#fbbf24" },
      { offset: 0.7, color: "#f97316" },
      { offset: 1, color: "#fde68a" },
    ],
  });

  const oldYear = new Txt({
    text: "2026",
    y: 0,
    fontSize: 185,
    fontWeight: 800,
    fill: "#64748b",
    opacity: 0,
    scale: 0.92,
    padding: 36,
  });

  const topLine = new Txt({
    text: "HAPPY NEW YEAR",
    y: 175,
    fontSize: 52,
    fontWeight: 700,
    fill: "#f1f5f9",
    opacity: 0,
    padding: 20,
  });

  const year2027 = new Txt({
    text: "2027",
    y: -12,
    fontSize: 255,
    fontWeight: 900,
    fill: goldGrad,
    stroke: "#fef08a",
    strokeWidth: 2.5,
    opacity: 0,
    scale: 0.52,
    padding: 48,
  });

  const dividerLeft = new Line({
    from: [-120, -152],
    to: [-340, -152],
    stroke: "#fbbf24",
    strokeWidth: 2.5,
    opacity: 0,
    end: 0,
  });
  const dividerRight = new Line({
    from: [120, -152],
    to: [340, -152],
    stroke: "#fbbf24",
    strokeWidth: 2.5,
    opacity: 0,
    end: 0,
  });
  const dividerDiamond = new Circle({
    radius: 6,
    fill: "#fde047",
    x: 0,
    y: -152,
    opacity: 0,
  });

  const subtitle = new Txt({
    text: "Bold ideas. Bright frames. Endless motion.",
    y: -215,
    fontSize: 32,
    fontWeight: 500,
    fill: "#cbd5e1",
    opacity: 0,
    padding: 20,
  });

  view.add(oldYear, topLine, year2027, dividerLeft, dividerRight, dividerDiamond, subtitle);

  // Full ~13.2s cinematic celebration
  yield* all(
    // Continuous star shimmer + revolving golden clockwork halo
    shimmer(10.5, 13.2, Easing.linear),
    haloAngle(165, 13.2, Easing.linear),

    // ACT 1: Midnight prelude ("2026" appears, holds briefly, then bursts at midnight)
    oldYear.opacity(0.9, 0.65, Easing.easeOutCubic).wait(0.25).to(0, 0.45, Easing.easeInCubic),
    oldYear.scale(1, 0.9, Easing.easeOutCubic).to(1.38, 0.45, Easing.easeInCubic),
    // Midnight shockwave & golden flare
    delay(
      0.9,
      all(
        centerFlare.intensity(3.0, 0.14, Easing.easeOutExpo).to(0, 1.0, Easing.easeOutCubic),
        shockRing.opacity(0.9, 0.08, Easing.easeOutQuad),
        shockRing.radius(640, 1.15, Easing.easeOutCubic),
        shockRing.strokeWidth(1, 1.15, Easing.easeOutCubic),
        delay(0.25, shockRing.opacity(0, 0.85, Easing.easeInQuad)),
      ),
    ),

    // ACT 2: Opening firework volleys right after midnight burst
    delay(0.9, fwLeft()),
    delay(1.25, fwRight()),

    // ACT 3: Golden halo + Hero "HAPPY NEW YEAR 2027" reveal
    delay(1.15, all(haloOpacity(1, 1.2, Easing.easeOutCubic), haloScale(1.06, 1.6, Easing.easeOutCubic).to(1, 1.4, Easing.easeInOutSine))),
    delay(
      1.25,
      all(
        year2027.opacity(1, 0.7, Easing.easeOutCubic),
        year2027.scale(1.08, 0.65, Easing.easeOutBack).to(1, 0.4, Easing.easeInOutSine),
        view.camera.fov(44, 1.5, Easing.easeOutCubic).to(48, 2.5, Easing.easeInOutSine),
      ),
    ),
    delay(1.6, all(topLine.opacity(1, 0.9, Easing.easeOutCubic), topLine.position.y(196, 0.9, Easing.easeOutCubic))),
    delay(
      2.15,
      all(
        dividerDiamond.opacity(1, 0.4, Easing.easeOutQuad),
        dividerLeft.opacity(0.85, 0.25, Easing.easeOutQuad),
        dividerRight.opacity(0.85, 0.25, Easing.easeOutQuad),
        dividerLeft.endTo(1, 0.9, Easing.easeOutCubic),
        dividerRight.endTo(1, 0.9, Easing.easeOutCubic),
      ),
    ),
    delay(2.45, all(subtitle.opacity(1, 0.95, Easing.easeOutCubic), subtitle.position.y(-198, 0.95, Easing.easeOutCubic))),

    // ACT 4: Choreographed mid-show fireworks & subtle 3D camera drift
    delay(2.9, fwCrown()),
    delay(4.1, fwLowL()),
    delay(4.55, fwLowR()),
    delay(
      3.5,
      all(
        view.camera.position.x(75, 2.4, Easing.easeInOutSine).to(-75, 2.6, Easing.easeInOutSine).to(0, 2.2, Easing.easeInOutSine),
        view.camera.position.y(35, 3.0, Easing.easeInOutSine).to(-20, 2.5, Easing.easeInOutSine).to(0, 1.7, Easing.easeInOutSine),
      ),
    ),

    // ACT 5: Grand Finale Cascade
    delay(6.4, all(fwLeft(), fwRight())),
    delay(7.2, fwCrown()),
    delay(8.0, all(fwLowL(), fwLowR())),
    delay(7.4, year2027.scale(1.055, 1.1, Easing.easeInOutSine).to(1, 1.1, Easing.easeInOutSine)),

    // ACT 6: Graceful Outro Fade for a 100% seamless loop
    delay(
      11.1,
      all(
        haloOpacity(0, 1.5, Easing.easeInOutCubic),
        haloScale(0.82, 1.5, Easing.easeInOutCubic),
        topLine.opacity(0, 1.3, Easing.easeInOutCubic),
        year2027.opacity(0, 1.4, Easing.easeInOutCubic),
        year2027.scale(0.9, 1.4, Easing.easeInOutCubic),
        dividerLeft.opacity(0, 1.1, Easing.easeInOutCubic),
        dividerRight.opacity(0, 1.1, Easing.easeInOutCubic),
        dividerDiamond.opacity(0, 1.1, Easing.easeInOutCubic),
        subtitle.opacity(0, 1.2, Easing.easeInOutCubic),
      ),
    ),
  );
});
