import {
  all,
  Circle,
  Color,
  createRef,
  delay,
  Easing,
  Group,
  LensFlare,
  Line,
  makeScene,
  play,
  Polygon,
  Rect,
  Spline,
  SvgPath,
  waitFor,
} from "beast-canvas";

/**
 * Builds a filled tapering light-beam polygon originating at `(ox, oy)` radiating out
 * between `a0Deg` and `a1Deg`, with smooth sinusoidal wave undulations on both edges
 * that grow proportionally with distance from the starburst tip.
 */
function buildWaveWedge(
  ox: number,
  oy: number,
  a0Deg: number,
  a1Deg: number,
  length: number,
  opts: {
    amp0?: number;
    amp1?: number;
    freq?: number;
    phase?: number;
    steps?: number;
  } = {},
): [number, number][] {
  const { amp0 = 0, amp1 = 0, freq = 3.8, phase = 0, steps = 44 } = opts;
  const a0 = (a0Deg * Math.PI) / 180;
  const a1 = (a1Deg * Math.PI) / 180;
  const n0x = -Math.sin(a0);
  const n0y = Math.cos(a0);
  const n1x = -Math.sin(a1);
  const n1y = Math.cos(a1);

  const pts: [number, number][] = [[ox, oy]];

  // Lower edge: origin -> outer tip
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const r = t * length;
    const env = Math.pow(t, 0.75);
    const wave =
      amp0 *
      env *
      (Math.sin(t * Math.PI * freq + phase) +
        0.32 * Math.sin(t * Math.PI * freq * 1.9 - phase * 0.7));
    pts.push([ox + Math.cos(a0) * r + n0x * wave, oy + Math.sin(a0) * r + n0y * wave]);
  }

  // Upper edge: outer tip -> origin
  for (let i = steps; i >= 1; i--) {
    const t = i / steps;
    const r = t * length;
    const env = Math.pow(t, 0.75);
    const wave =
      amp1 *
      env *
      (Math.sin(t * Math.PI * freq + phase + 1.35) +
        0.32 * Math.sin(t * Math.PI * freq * 1.9 + phase * 0.6));
    pts.push([ox + Math.cos(a1) * r + n1x * wave, oy + Math.sin(a1) * r + n1y * wave]);
  }

  return pts;
}

/**
 * Builds a soft, dreamy out-of-focus botanical flower using layered radial-gradient petals
 * and a curved sage stem (zero post-process blur passes, stays fast at 60 FPS).
 */
function createSoftFlower(
  name: string,
  x: number,
  y: number,
  scale: number,
  petalColor: string,
  opacity: number,
  stemEnd: [number, number],
  petalCount = 8,
): Group {
  const petals: Circle[] = [];
  for (let i = 0; i < petalCount; i++) {
    const a = (i / petalCount) * Math.PI * 2;
    const dist = 54 * scale;
    const stretch = 1.0 + (i % 2 === 0 ? 0.14 : -0.06);
    petals.push(
      new Circle({
        name: `${name}-petal-${i + 1}`,
        x: Math.cos(a) * dist * stretch,
        y: Math.sin(a) * dist * stretch,
        radius: 56 * scale,
        fill: Color.radial({
          center: [0, 0],
          radius: 0.5,
          stops: [
            { offset: 0, color: petalColor },
            { offset: 0.42, color: petalColor },
            { offset: 1, color: "rgba(217, 95, 91, 0)" },
          ],
        }),
        opacity: i % 2 === 0 ? 0.62 : 0.46,
      }),
    );
  }

  const center = new Circle({
    name: `${name}-center`,
    radius: 34 * scale,
    fill: Color.radial({
      center: [0, 0],
      radius: 0.5,
      stops: [
        { offset: 0, color: "rgba(92, 34, 38, 0.9)" },
        { offset: 0.55, color: "rgba(145, 58, 56, 0.52)" },
        { offset: 1, color: "rgba(145, 58, 56, 0)" },
      ],
    }),
  });

  const stem = new Spline({
    name: `${name}-stem`,
    tension: 0.5,
    stroke: "rgba(116, 134, 96, 0.48)",
    lineWidth: Math.max(4, 11 * scale),
    points: [
      [0, -10 * scale],
      [stemEnd[0] * 0.45, stemEnd[1] * 0.5],
      stemEnd,
    ],
  });

  // Subtle translucent leaf brushing off the stem
  const leaf = new Circle({
    name: `${name}-leaf`,
    x: stemEnd[0] * 0.35 + 22 * scale,
    y: stemEnd[1] * 0.35,
    radius: 42 * scale,
    scale: [1.5, 0.55],
    rotation: stemEnd[0] < 0 ? 28 : -28,
    fill: Color.radial({
      center: [0, 0],
      radius: 0.5,
      stops: [
        { offset: 0, color: "rgba(128, 148, 108, 0.42)" },
        { offset: 1, color: "rgba(128, 148, 108, 0)" },
      ],
    }),
  });

  const group = new Group({
    name,
    opacity,
    children: [stem, leaf, ...petals, center],
  });
  group.position([x, y]);
  return group;
}

export default makeScene("reference-recreation", function* (view) {
  view.background("#f4efe7");
  view.camera.position.z(1304);
  view.camera.lookAt(0, 0, 0);

  const crimson = "#c41537";
  const topLeftHalfRef = createRef<Group>();
  const bottomRightHalfRef = createRef<Group>();

  // ---------------------------------------------------------------------------
  // ACT 1 BACKDROP: Botanical flowers seen through warm frosted cream glass
  // ---------------------------------------------------------------------------
  const flowers = [
    createSoftFlower("flower-hero-left", -255, -85, 1.05, "#d85855", 0.82, [-75, -490], 9),
    createSoftFlower("flower-top-right", 490, 290, 1.35, "#de786e", 0.5, [120, -830], 8),
    createSoftFlower("flower-far-right", 720, 110, 0.95, "#cf645c", 0.38, [85, -640], 7),
    createSoftFlower("flower-far-left", -640, -190, 0.85, "#df887c", 0.35, [-40, -390], 7),
    createSoftFlower("flower-top-left-bud", -420, 260, 0.65, "#cf746a", 0.28, [60, -800], 6),
    createSoftFlower("flower-lower-right", 290, -290, 0.72, "#dc6e68", 0.32, [-20, -290], 7),
  ];

  // Frosted cream glass sheet sitting over the flowers with a soft specular sheen
  const frostedGlassVeil = new Rect({
    name: "frosted-glass-veil",
    width: 2400,
    height: 1400,
    fill: Color.linear({
      from: [-0.5, 0.5],
      to: [0.5, -0.5],
      stops: [
        { offset: 0, color: "rgba(255, 252, 246, 0.56)" },
        { offset: 0.45, color: "rgba(244, 239, 231, 0.4)" },
        { offset: 1, color: "rgba(232, 224, 212, 0.52)" },
      ],
    }),
  });

  const glassSheen = new Rect({
    name: "frosted-glass-sheen",
    width: 2400,
    height: 1400,
    fill: Color.radial({
      center: [-0.28, 0.26],
      radius: 0.62,
      stops: [
        { offset: 0, color: "rgba(255, 255, 255, 0.32)" },
        { offset: 0.55, color: "rgba(255, 255, 255, 0.08)" },
        { offset: 1, color: "rgba(255, 255, 255, 0)" },
      ],
    }),
    blendMode: "add",
  });

  const flowerBackdrop = new Group({
    name: "flower-backdrop",
    children: [...flowers, frostedGlassVeil, glassSheen],
  });
  view.add(flowerBackdrop);

  // ---------------------------------------------------------------------------
  // ACT 1: Crimson keyhole square, pointer arc & diagonal butterfly split
  // ---------------------------------------------------------------------------
  const topLeftTri = new Polygon({
    name: "top-left-triangle",
    points: [
      [-100, 0],
      [-100, -100],
      [0, 0],
    ],
    fill: crimson,
  });

  const bottomRightTri = new Polygon({
    name: "bottom-right-triangle",
    points: [
      [0, -100],
      [0, 0],
      [-100, -100],
    ],
    fill: crimson,
  });

  // Keyhole parts are duplicated into each half and clipped to that half's triangle
  // so the cutout splits cleanly and rotates with the triangles when the square opens.
  const keyholeCircleTL = new Circle({
    name: "keyhole-circle-tl",
    radius: 20,
    x: -50,
    y: -100,
    fill: "#e9e6e1",
  });
  const keyholeStemTL: Rect = new Rect({
    name: "keyhole-stem-tl",
    width: 15,
    height: 0,
    lineWidth: 0,
    fill: "#e9e6e1",
    x: -50,
    y: () => -50 - keyholeStemTL.height() * 0.5,
  });
  keyholeCircleTL.boolean(topLeftTri, "intersect");
  keyholeStemTL.boolean(topLeftTri, "intersect");

  const keyholeCircleBR = new Circle({
    name: "keyhole-circle-br",
    radius: 20,
    x: -50,
    y: -100,
    fill: "#e9e6e1",
  });
  const keyholeStemBR: Rect = new Rect({
    name: "keyhole-stem-br",
    width: 15,
    height: 0,
    lineWidth: 0,
    fill: "#e9e6e1",
    x: -50,
    y: () => -50 - keyholeStemBR.height() * 0.5,
  });
  keyholeCircleBR.boolean(bottomRightTri, "intersect");
  keyholeStemBR.boolean(bottomRightTri, "intersect");

  const box = new Group({
    name: "crimson-square",
    children: [
      new Group({
        name: "top-left-half",
        ref: topLeftHalfRef,
        children: [topLeftTri, keyholeCircleTL, keyholeStemTL],
      }),
      new Group({
        name: "bottom-right-half",
        ref: bottomRightHalfRef,
        children: [bottomRightTri, keyholeCircleBR, keyholeStemBR],
      }),
    ],
  });
  box.position([100, 100]);
  box.scale(2);

  view.add(box);

  const rectStart = 0.16;
  const rectDur = 0.52;
  const launchAt = rectStart + rectDur * 0.82;
  const pathDur = 1.25;

  // Soft grayish pointer so it reads crisply against both cream and crimson
  const pointer = new SvgPath({
    name: "pointer",
    width: 377,
    height: 322,
    lineWidth: 0,
    scale: 0.1,
    d: "M -148.1 -0.9 C -182.2 -60.5, 0 -239.2, 0 -239.2 C 0 -239.2, 170.5 -61.3, 147.1 -1.8 C 123.7 57.7, 71.1 -30.7, -1.9 -30.7 C -74.9 -30.7, -114 58.7, -148.1 -0.9 Z",
    viewBox: [-195, -252, 377, 322],
    fill: "#a8a5a0",
    rotation: 180,
    opacity: 0,
    x: 0,
    y: -100,
  });

  pointer.boolean(box, "subtract");

  // Single continuous Catmull-Rom path from the keyhole bottom edge around to the top-right corner
  const pointerPath = new Spline({
    name: "pointer-path",
    opacity: 0,
    tension: 0.5,
    points: [
      [0, -100],
      [8, -220],
      [115, -390],
      [277, -364],
      [540, -150],
      [480, 175],
      [box.TopRight()[0] + 12, box.TopRight()[1] + 8],
    ],
  });

  view.add(pointer, pointerPath);

  // ---------------------------------------------------------------------------
  // ACT 2: Finale starburst, fanning undulating wave ribbons & gradient beams
  // ---------------------------------------------------------------------------
  const ox = -410;
  const oy = -275;
  const beamLen = 2250;

  // Rich warm burgundy glow rising from the bottom-left flare origin into deep indigo-black
  const darkBackdrop = new Rect({
    name: "finale-backdrop",
    width: 2400,
    height: 1400,
    fill: Color.radial({
      center: [-0.22, -0.26],
      radius: 0.78,
      stops: [
        { offset: 0, color: "#7d1233" },
        { offset: 0.28, color: "#3d0820" },
        { offset: 0.62, color: "#140312" },
        { offset: 1, color: "#05010a" },
      ],
    }),
  });

  // Soft wide ambient light wash fanning behind the sharp ribbons
  const beamAmbientGlow = new Polygon({
    name: "beam-ambient-glow",
    points: buildWaveWedge(ox, oy, -4, 84, beamLen, { steps: 1 }),
    fill: Color.linear({
      from: [-0.5, -0.5],
      to: [0.5, 0.5],
      stops: [
        { offset: 0, color: "rgba(255, 48, 115, 0.35)" },
        { offset: 0.45, color: "rgba(196, 21, 55, 0.14)" },
        { offset: 1, color: "rgba(196, 21, 55, 0.0)" },
      ],
    }),
    blendMode: "add",
  });

  // Translucent optical bokeh discs along the beam path
  const bokehLarge = new Circle({
    name: "bokeh-large",
    x: ox + 215,
    y: oy + 265,
    radius: 360,
    fill: "rgba(255, 110, 170, 0.07)",
    stroke: "rgba(255, 170, 210, 0.14)",
    lineWidth: 2,
    blendMode: "add",
  });
  const bokehMid = new Circle({
    name: "bokeh-mid",
    x: ox - 10,
    y: oy + 100,
    radius: 132,
    fill: "rgba(255, 140, 195, 0.14)",
    stroke: "rgba(255, 210, 230, 0.22)",
    lineWidth: 1.5,
    blendMode: "add",
  });
  const bokehSmall = new Circle({
    name: "bokeh-small",
    x: ox + 215,
    y: oy - 28,
    radius: 52,
    fill: "rgba(255, 125, 185, 0.22)",
    blendMode: "add",
  });

  // Solid undulating crimson/rose wave ribbons with smooth alpha falloff to 0
  const waveTopRibbon = new Polygon({
    name: "wave-ribbon-top",
    points: buildWaveWedge(ox, oy, 56, 78, beamLen, { amp0: 135, amp1: 75, freq: 4.2, phase: 0 }),
    fill: Color.linear({
      from: [-0.45, -0.45],
      to: [0.42, 0.42],
      stops: [
        { offset: 0, color: "rgba(255, 51, 108, 0.96)" },
        { offset: 0.48, color: "rgba(214, 28, 70, 0.68)" },
        { offset: 1, color: "rgba(180, 20, 58, 0.0)" },
      ],
    }),
  });

  const waveBottomRibbon = new Polygon({
    name: "wave-ribbon-bottom",
    points: buildWaveWedge(ox, oy, 0, 17, beamLen, { amp0: 85, amp1: 155, freq: 4.0, phase: 1.4 }),
    fill: Color.linear({
      from: [-0.48, -0.15],
      to: [0.45, 0.16],
      stops: [
        { offset: 0, color: "rgba(255, 45, 106, 0.95)" },
        { offset: 0.5, color: "rgba(200, 25, 64, 0.68)" },
        { offset: 1, color: "rgba(165, 16, 52, 0.0)" },
      ],
    }),
  });

  const waveMidRibbon = new Polygon({
    name: "wave-ribbon-mid",
    points: buildWaveWedge(ox, oy, 21, 55, beamLen, { amp0: 110, amp1: 120, freq: 3.4, phase: 0.7 }),
    fill: Color.linear({
      from: [-0.45, -0.4],
      to: [0.45, 0.42],
      stops: [
        { offset: 0, color: "rgba(255, 130, 168, 0.9)" },
        { offset: 0.4, color: "rgba(228, 36, 82, 0.55)" },
        { offset: 1, color: "rgba(196, 21, 55, 0.0)" },
      ],
    }),
    blendMode: "add",
  });

  // Bright tapering inner blush & white beams (hot near origin, soft fade to 0)
  const innerBlushBeam = new Polygon({
    name: "beam-inner-blush",
    points: buildWaveWedge(ox, oy, 29, 48, beamLen, { amp0: 68, amp1: 72, freq: 3.0, phase: 2.1 }),
    fill: Color.linear({
      from: [-0.48, -0.42],
      to: [0.46, 0.4],
      stops: [
        { offset: 0, color: "rgba(255, 255, 255, 0.96)" },
        { offset: 0.4, color: "rgba(255, 196, 214, 0.7)" },
        { offset: 1, color: "rgba(255, 110, 152, 0.0)" },
      ],
    }),
    blendMode: "add",
  });

  const coreWhiteBeam = new Polygon({
    name: "beam-core-white",
    points: buildWaveWedge(ox, oy, 33, 43, beamLen, { amp0: 36, amp1: 42, freq: 2.8, phase: 0.4 }),
    fill: Color.linear({
      from: [-0.48, -0.42],
      to: [0.46, 0.4],
      stops: [
        { offset: 0, color: "rgba(255, 255, 255, 0.98)" },
        { offset: 0.5, color: "rgba(255, 240, 246, 0.74)" },
        { offset: 1, color: "rgba(255, 185, 208, 0.0)" },
      ],
    }),
    blendMode: "add",
  });

  // Razor-thin hairline white rays slicing out from the starburst
  const hairlineTop = new Line({
    name: "ray-hairline-top",
    from: [ox, oy],
    to: [ox + Math.cos((64 * Math.PI) / 180) * beamLen, oy + Math.sin((64 * Math.PI) / 180) * beamLen],
    stroke: "rgba(255, 255, 255, 0.82)",
    lineWidth: 2,
    blendMode: "add",
  });
  const hairlineBottom = new Line({
    name: "ray-hairline-bottom",
    from: [ox, oy],
    to: [ox + Math.cos((19 * Math.PI) / 180) * beamLen, oy + Math.sin((19 * Math.PI) / 180) * beamLen],
    stroke: "rgba(255, 255, 255, 0.78)",
    lineWidth: 2,
    blendMode: "add",
  });

  // Anime radial speedlines bursting out from the starburst origin
  const speedlineAngles = [7, 13, 22, 27, 36, 46, 54, 61, 70, 82];
  const speedlines = speedlineAngles.map(
    (deg, idx) =>
      new Line({
        name: `anime-speedline-${idx + 1}`,
        from: [ox, oy],
        to: [
          ox + Math.cos((deg * Math.PI) / 180) * beamLen,
          oy + Math.sin((deg * Math.PI) / 180) * beamLen,
        ],
        stroke: idx % 2 === 0 ? "rgba(255, 255, 255, 0.88)" : "rgba(255, 160, 200, 0.55)",
        lineWidth: idx % 3 === 0 ? 3 : 1.5,
        opacity: 0.75,
        blendMode: "add",
      }),
  );

  // Hero anamorphic starburst flare (tight, crisp, needle-sharp streaks)
  const flare = new LensFlare({
    name: "starburst-flare",
    x: ox,
    y: oy,
    radius: 320,
    color: "#ff2a85",
    coreColor: "#ffffff",
    intensity: 1.25,
    horizontalStreak: 1.35,
    verticalStreak: 1.05,
    streakSharpness: 76,
    blendMode: "add",
  });

  const finaleGroup = new Group({
    name: "finale-starburst",
    opacity: 0,
    children: [
      darkBackdrop,
      beamAmbientGlow,
      waveTopRibbon,
      waveBottomRibbon,
      waveMidRibbon,
      innerBlushBeam,
      coreWhiteBeam,
      bokehLarge,
      bokehMid,
      bokehSmall,
      ...speedlines,
      hairlineTop,
      hairlineBottom,
      flare,
    ],
  });

  // Brief bright flash veil for the ignition impact + fade-out curtain for the end
  const flashVeil = new Rect({
    name: "ignition-flash",
    width: 2400,
    height: 1400,
    fill: "#ffe4ee",
    opacity: 0,
    blendMode: "add",
  });

  const blackOut = new Rect({
    name: "fade-out-black",
    width: 2400,
    height: 1400,
    fill: "#000000",
    opacity: 0,
  });

  view.add(finaleGroup, flashVeil, blackOut);

  // Beat 1 & 2: Keyhole circle rises into center, stem drops down, pointer launches out
  // along one continuous arc to the top-right corner of the square while flowers sway gently.
  yield* all(
    play(pathDur + launchAt, (time) => {
      for (let i = 0; i < flowers.length; i++) {
        flowers[i].rotation.z(Math.sin(time * (0.9 + i * 0.14) + i * 1.1) * (1.8 + (i % 2) * 0.8));
      }
    }),
    keyholeCircleTL.position.y(-50, 0.5, Easing.easeOutBack),
    keyholeCircleBR.position.y(-50, 0.5, Easing.easeOutBack),
    delay(rectStart, keyholeStemTL.height(50, rectDur, Easing.easeInCubic)),
    delay(rectStart, keyholeStemBR.height(50, rectDur, Easing.easeInCubic)),
    delay(
      launchAt,
      all(
        pointer.opacity(1, 0.05),
        pointer.followPath(pointerPath, pathDur, {
          ease: Easing.easeInOutSine,
          orient: true,
          angleOffset: 90,
        }),
      ),
    ),
  );

  // Beat 3: Soft impact glow + fluid hinge split around top-right corner
  flashVeil.opacity(0.28);
  yield* all(
    flashVeil.opacity(0, 0.22, Easing.easeOutCubic),
    topLeftHalfRef().rotation.z(66, 0.42, Easing.easeOutCubic),
    bottomRightHalfRef().rotation.z(-66, 0.42, Easing.easeOutCubic),
  );

  // Quick breathing beat before the continuous spotlight sweep
  yield* waitFor(0.08);

  // Beat 3.5: Butterfly sweeps its hinge directly onto the starburst origin while the
  // keyhole cutout fades out and the two half-triangles seamlessly become the wave ribbons!
  finaleGroup.opacity(0);
  finaleGroup.scale(1);
  yield* all(
    box.position([ox, oy], 0.32, Easing.easeInOutCubic),
    box.scale(5.0, 0.32, Easing.easeInOutCubic),
    topLeftHalfRef().rotation.z(104, 0.32, Easing.easeInOutCubic),
    bottomRightHalfRef().rotation.z(-122, 0.32, Easing.easeInOutCubic),
    pointer.position([ox, oy], 0.32, Easing.easeInOutCubic),
    pointer.scale(0.14, 0.32, Easing.easeInOutCubic),
    keyholeCircleTL.opacity(0, 0.16, Easing.easeOutCubic),
    keyholeCircleBR.opacity(0, 0.16, Easing.easeOutCubic),
    keyholeStemTL.opacity(0, 0.16, Easing.easeOutCubic),
    keyholeStemBR.opacity(0, 0.16, Easing.easeOutCubic),
    delay(0.12, pointer.opacity(0, 0.18, Easing.easeOutCubic)),
    delay(0.08, flowerBackdrop.opacity(0, 0.22, Easing.easeOutCubic)),
    delay(0.12, finaleGroup.opacity(1, 0.2, Easing.easeOutCubic)),
    delay(0.2, box.opacity(0, 0.14, Easing.easeOutCubic)),
  );

  // Beat 4: Starburst bloom, soft damped micro-shake & triangles morphing smoothly into waves
  view.background("#04010c");
  flashVeil.opacity(0.45);
  flare.radius(370);
  flare.intensity(1.85);

  yield* all(
    flashVeil.opacity(0, 0.3, Easing.easeOutCubic),
    flare.radius(300, 0.36, Easing.easeOutExpo),
    play(1.65, (time) => {
      // Smooth wave amplitude ramp (0 -> 1) so the straight triangle edges melt into fluid waves
      const waveRamp = Math.min(1, time / 0.45);
      const easedWave = 1 - Math.pow(1 - waveRamp, 3);

      // Punchy damped camera micro-shake on impact (settles cleanly to 0,0)
      if (time < 0.24) {
        const decay = 1 - time / 0.24;
        const mag = 12 * decay * decay;
        view.camera.position.x(Math.sin(time * 95) * mag);
        view.camera.position.y(Math.cos(time * 112) * mag * 0.75);
      } else {
        view.camera.position.x(0);
        view.camera.position.y(0);
      }

      // Smoothly undulate the filled tapering crimson wave ribbons (starting straight like the triangles)
      waveTopRibbon.setPoints(
        buildWaveWedge(ox, oy, 56, 78, beamLen, {
          amp0: 135 * easedWave,
          amp1: 75 * easedWave,
          freq: 4.2,
          phase: time * 2.8,
        }),
      );
      waveBottomRibbon.setPoints(
        buildWaveWedge(ox, oy, 0, 17, beamLen, {
          amp0: 85 * easedWave,
          amp1: 155 * easedWave,
          freq: 4.0,
          phase: 1.4 - time * 2.5,
        }),
      );
      waveMidRibbon.setPoints(
        buildWaveWedge(ox, oy, 21, 55, beamLen, {
          amp0: 110 * easedWave,
          amp1: 120 * easedWave,
          freq: 3.4,
          phase: 0.7 + time * 2.2,
        }),
      );
      innerBlushBeam.setPoints(
        buildWaveWedge(ox, oy, 29, 48, beamLen, {
          amp0: 68 * easedWave,
          amp1: 72 * easedWave,
          freq: 3.0,
          phase: 2.1 - time * 1.9,
        }),
      );
      coreWhiteBeam.setPoints(
        buildWaveWedge(ox, oy, 33, 43, beamLen, {
          amp0: 36 * easedWave,
          amp1: 42 * easedWave,
          freq: 2.8,
          phase: 0.4 + time * 2.1,
        }),
      );

      // Flickering anime speedline shimmer
      for (let i = 0; i < speedlines.length; i++) {
        const pulse = 0.45 + 0.55 * Math.abs(Math.sin(time * (7.5 + i * 1.3) + i * 1.7));
        speedlines[i].opacity(pulse * (i % 2 === 0 ? 0.85 : 0.5));
      }

      const impactBoost = time < 0.25 ? (1 - time / 0.25) * 0.9 : 0;
      const breath = 1 + Math.sin(time * 5.2) * 0.08;
      flare.intensity((1.28 + impactBoost) * breath);
      bokehLarge.scale(1 + Math.sin(time * 2.2) * 0.03);
      bokehMid.position.y(oy + 100 + Math.sin(time * 2.6) * 8);
    }),
  );

  // Beat 5: Clean fade out to black matching the end of refrence.mp4
  yield* blackOut.opacity(1, 0.4, Easing.easeInQuad);
});
