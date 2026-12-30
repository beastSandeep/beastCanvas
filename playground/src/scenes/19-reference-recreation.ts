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
} from "beast-canvas";

/**
 * Builds a filled tapering light-beam polygon originating at `(ox, oy)` radiating out
 * between `a0Deg` and `a1Deg`, with smooth sinusoidal S-curve undulations on both edges.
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
  const { amp0 = 0, amp1 = 0, freq = 2.4, phase = 0, steps = 38 } = opts;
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
    const wave = amp0 * Math.pow(t, 0.85) * Math.sin(t * Math.PI * freq + phase);
    pts.push([ox + Math.cos(a0) * r + n0x * wave, oy + Math.sin(a0) * r + n0y * wave]);
  }

  // Upper edge: outer tip -> origin
  for (let i = steps; i >= 1; i--) {
    const t = i / steps;
    const r = t * length;
    const wave = amp1 * Math.pow(t, 0.85) * Math.sin(t * Math.PI * freq + phase + 1.05);
    pts.push([ox + Math.cos(a1) * r + n1x * wave, oy + Math.sin(a1) * r + n1y * wave]);
  }

  return pts;
}

/**
 * Builds a soft, dreamy out-of-focus cosmos daisy using heavily feathered radial gradients
 * so petals melt organically into the warm frosted backdrop (zero hard pinwheel edges).
 */
function createCosmosFlower(
  name: string,
  x: number,
  y: number,
  scale: number,
  petalColor: string,
  petalColorRgb: string,
  opacity: number,
  stemEnd: [number, number],
  petalCount = 10,
  tiltDeg = 0,
): Group {
  // Soft ambient bloom halo behind the flower head (simulates heavy lens bokeh)
  const halo = new Circle({
    name: `${name}-halo`,
    radius: 135 * scale,
    fill: Color.radial({
      center: [0, 0],
      radius: 0.5,
      stops: [
        { offset: 0, color: `rgba(${petalColorRgb}, 0.28)` },
        { offset: 0.5, color: `rgba(${petalColorRgb}, 0.10)` },
        { offset: 1, color: `rgba(${petalColorRgb}, 0)` },
      ],
    }),
  });

  const petals: Circle[] = [];
  for (let i = 0; i < petalCount; i++) {
    const deg = (i / petalCount) * 360;
    const a = (deg * Math.PI) / 180;
    const lenFactor = 0.9 + (i % 3 === 0 ? 0.18 : 0);
    const dist = 50 * scale * lenFactor;
    petals.push(
      new Circle({
        name: `${name}-petal-${i + 1}`,
        x: Math.cos(a) * dist,
        y: Math.sin(a) * dist,
        radius: 42 * scale * lenFactor,
        scale: [1.55, 0.52],
        rotation: -deg, // clockwise +Z matches angle orientation
        fill: Color.radial({
          center: [0, 0],
          radius: 0.5,
          stops: [
            { offset: 0, color: petalColor },
            { offset: 0.34, color: `rgba(${petalColorRgb}, 0.72)` },
            { offset: 0.68, color: `rgba(${petalColorRgb}, 0.20)` },
            { offset: 1, color: `rgba(${petalColorRgb}, 0)` },
          ],
        }),
        opacity: i % 2 === 0 ? 0.85 : 0.62,
      }),
    );
  }

  const center = new Circle({
    name: `${name}-center`,
    radius: 26 * scale,
    fill: Color.radial({
      center: [0, 0],
      radius: 0.5,
      stops: [
        { offset: 0, color: "rgba(92, 32, 32, 0.92)" },
        { offset: 0.45, color: "rgba(130, 50, 46, 0.55)" },
        { offset: 1, color: "rgba(130, 50, 46, 0)" },
      ],
    }),
  });

  const stem = new Spline({
    name: `${name}-stem`,
    tension: 0.55,
    stroke: "rgba(104, 122, 82, 0.36)",
    strokeWidth: Math.max(4, 10 * scale),
    points: [[0, -10 * scale], [stemEnd[0] * 0.38, stemEnd[1] * 0.52], stemEnd],
  });

  const leaf = new Circle({
    name: `${name}-leaf`,
    x: stemEnd[0] * 0.28 + (stemEnd[0] < 0 ? 22 : -22) * scale,
    y: stemEnd[1] * 0.32,
    radius: 42 * scale,
    scale: [1.65, 0.55],
    rotation: stemEnd[0] < 0 ? 30 : -30,
    fill: Color.radial({
      center: [0, 0],
      radius: 0.5,
      stops: [
        { offset: 0, color: "rgba(116, 134, 92, 0.36)" },
        { offset: 0.55, color: "rgba(116, 134, 92, 0.14)" },
        { offset: 1, color: "rgba(116, 134, 92, 0)" },
      ],
    }),
  });

  const head = new Group({
    name: `${name}-head`,
    rotation: tiltDeg,
    children: [halo, ...petals, center],
  });

  const group = new Group({
    name,
    opacity,
    children: [stem, leaf, head],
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
  // ACT 1 BACKDROP: Dreamy out-of-focus cosmos flowers + soft olive foliage haze
  // ---------------------------------------------------------------------------
  const foliageHazeBottomRight = new Circle({
    name: "foliage-haze-br",
    x: 560,
    y: -380,
    radius: 640,
    fill: Color.radial({
      center: [0, 0],
      radius: 0.5,
      stops: [
        { offset: 0, color: "rgba(130, 144, 108, 0.28)" },
        { offset: 0.55, color: "rgba(148, 158, 126, 0.14)" },
        { offset: 1, color: "rgba(148, 158, 126, 0)" },
      ],
    }),
  });

  const foliageHazeBottomCenter = new Circle({
    name: "foliage-haze-bc",
    x: -140,
    y: -460,
    radius: 520,
    fill: Color.radial({
      center: [0, 0],
      radius: 0.5,
      stops: [
        { offset: 0, color: "rgba(128, 142, 108, 0.24)" },
        { offset: 0.6, color: "rgba(148, 158, 126, 0.10)" },
        { offset: 1, color: "rgba(148, 158, 126, 0)" },
      ],
    }),
  });

  const flowers = [
    // Large soft crimson bloom rising in the upper-right corner
    createCosmosFlower(
      "flower-top-right",
      495,
      365,
      1.38,
      "#c43c3a",
      "196, 60, 58",
      0.78,
      [95, -900],
      10,
      12,
    ),
    // Hero coral-crimson daisy peeking beside the bottom-left edge of the square
    createCosmosFlower(
      "flower-hero-left",
      -268,
      -52,
      1.18,
      "#c93c3a",
      "201, 60, 58",
      0.92,
      [-65, -520],
      11,
      -18,
    ),
    // Secondary softer bloom on the far right
    createCosmosFlower(
      "flower-far-right",
      735,
      -70,
      0.98,
      "#c94d48",
      "201, 77, 72",
      0.66,
      [60, -560],
      9,
      -8,
    ),
    // Distant muted buds framing the left & lower-center
    createCosmosFlower(
      "flower-far-left",
      -695,
      -195,
      0.86,
      "#cc655c",
      "204, 101, 92",
      0.56,
      [-35, -400],
      8,
      16,
    ),
    createCosmosFlower(
      "flower-top-left-bud",
      -425,
      315,
      0.56,
      "#c75952",
      "199, 89, 82",
      0.48,
      [45, -830],
      7,
      -14,
    ),
    createCosmosFlower(
      "flower-lower-right",
      245,
      -270,
      0.78,
      "#cf6860",
      "207, 104, 96",
      0.42,
      [-20, -290],
      8,
      10,
    ),
  ];

  // Warm frosted cream glass veil sitting over the flowers (under the crimson square)
  const frostedGlassVeil = new Rect({
    name: "frosted-glass-veil",
    width: 2400,
    height: 1400,
    fill: Color.linear({
      from: [-0.5, 0.5],
      to: [0.5, -0.5],
      stops: [
        { offset: 0, color: "rgba(255, 252, 246, 0.44)" },
        { offset: 0.5, color: "rgba(244, 239, 231, 0.24)" },
        { offset: 1, color: "rgba(232, 224, 212, 0.34)" },
      ],
    }),
  });

  // Subtle architectural blueprint grid & navy intersection dots matching refrence.mp4
  const gridLineColor = "rgba(36, 56, 118, 0.34)";
  const gridDotColor = "rgba(22, 42, 108, 0.92)";
  const gridVertLeft = new Line({
    name: "grid-v-left",
    from: [-291, -560],
    to: [-291, 560],
    stroke: gridLineColor,
    strokeWidth: 1.8,
  });
  const gridVertRight = new Line({
    name: "grid-v-right",
    from: [288, -560],
    to: [288, 560],
    stroke: gridLineColor,
    strokeWidth: 1.8,
  });
  const gridHorizTop = new Line({
    name: "grid-h-top",
    from: [-980, 405],
    to: [980, 405],
    stroke: gridLineColor,
    strokeWidth: 1.8,
  });
  const gridHorizBottom = new Line({
    name: "grid-h-bottom",
    from: [-980, -402],
    to: [980, -402],
    stroke: gridLineColor,
    strokeWidth: 1.8,
  });
  const gridDotCoords: [number, number][] = [
    [-291, 405],
    [-291, 147],
    [-291, -402],
    [288, 405],
    [288, -99],
    [288, -402],
  ];
  const gridDots = gridDotCoords.map(
    ([gx, gy], idx) =>
      new Circle({
        name: `grid-dot-${idx + 1}`,
        x: gx,
        y: gy,
        radius: 5,
        fill: gridDotColor,
      }),
  );

  // Smooth ruby-black radial veil inside flowerBackdrop (sits over white flowers & grid,
  // strictly beneath the crimson butterfly wings & pointer) for an effortless white->dark shift.
  const transitionVeil = new Rect({
    name: "transition-dark-veil",
    width: 2400,
    height: 1400,
    opacity: 0,
    fill: Color.radial({
      center: [-0.22, -0.26],
      radius: 0.72,
      stops: [
        { offset: 0, color: "#781030" },
        { offset: 0.26, color: "#36071c" },
        { offset: 0.58, color: "#11020f" },
        { offset: 1, color: "#040108" },
      ],
    }),
  });

  const flowerBackdrop = new Group({
    name: "flower-backdrop",
    children: [
      foliageHazeBottomRight,
      foliageHazeBottomCenter,
      ...flowers,
      frostedGlassVeil,
      gridVertLeft,
      gridVertRight,
      gridHorizTop,
      gridHorizBottom,
      ...gridDots,
      transitionVeil,
    ],
  });
  view.add(flowerBackdrop);

  // ---------------------------------------------------------------------------
  // ACT 1 HERO: Bold crimson square (390x390 centered at origin) + split keyhole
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
  // Soft subtle shadow halos sit behind the keyhole circles to match the reference depth.
  const keyholeShadowTL = new Circle({
    name: "keyhole-shadow-tl",
    radius: 26,
    x: -48,
    y: -52,
    scale: 0.3,
    opacity: 0,
    fill: Color.radial({
      center: [0, 0],
      radius: 0.5,
      stops: [
        { offset: 0, color: "rgba(40, 0, 12, 0.42)" },
        { offset: 0.65, color: "rgba(40, 0, 12, 0.16)" },
        { offset: 1, color: "rgba(40, 0, 12, 0)" },
      ],
    }),
  });
  const keyholeCircleTL = new Circle({
    name: "keyhole-circle-tl",
    radius: 17.5,
    x: -50,
    y: -50,
    scale: 0.3,
    opacity: 0,
    fill: "#e9e6e1",
  });
  const keyholeStemTL: Rect = new Rect({
    name: "keyhole-stem-tl",
    width: 14,
    height: 0,
    strokeWidth: 0,
    fill: "#e9e6e1",
    x: -50,
    y: () => -50 - keyholeStemTL.height() * 0.5,
  });
  keyholeShadowTL.boolean(topLeftTri, "intersect");
  keyholeCircleTL.boolean(topLeftTri, "intersect");
  keyholeStemTL.boolean(topLeftTri, "intersect");

  const keyholeShadowBR = new Circle({
    name: "keyhole-shadow-br",
    radius: 26,
    x: -48,
    y: -52,
    scale: 0.3,
    opacity: 0,
    fill: Color.radial({
      center: [0, 0],
      radius: 0.5,
      stops: [
        { offset: 0, color: "rgba(40, 0, 12, 0.42)" },
        { offset: 0.65, color: "rgba(40, 0, 12, 0.16)" },
        { offset: 1, color: "rgba(40, 0, 12, 0)" },
      ],
    }),
  });
  const keyholeCircleBR = new Circle({
    name: "keyhole-circle-br",
    radius: 17.5,
    x: -50,
    y: -50,
    scale: 0.3,
    opacity: 0,
    fill: "#e9e6e1",
  });
  const keyholeStemBR: Rect = new Rect({
    name: "keyhole-stem-br",
    width: 14,
    height: 0,
    strokeWidth: 0,
    fill: "#e9e6e1",
    x: -50,
    y: () => -50 - keyholeStemBR.height() * 0.5,
  });
  keyholeShadowBR.boolean(bottomRightTri, "intersect");
  keyholeCircleBR.boolean(bottomRightTri, "intersect");
  keyholeStemBR.boolean(bottomRightTri, "intersect");

  const box = new Group({
    name: "crimson-square",
    children: [
      new Group({
        name: "top-left-half",
        ref: topLeftHalfRef,
        children: [topLeftTri, keyholeShadowTL, keyholeCircleTL, keyholeStemTL],
      }),
      new Group({
        name: "bottom-right-half",
        ref: bottomRightHalfRef,
        children: [bottomRightTri, keyholeShadowBR, keyholeCircleBR, keyholeStemBR],
      }),
    ],
  });
  // Hero square matches ref_t0.00.png scale: 390x390 centered at (0, 0), hinge at TopRight (195, 195)
  box.position([195, 195]);
  box.scale(3.9);

  view.add(box);

  // Crisp bright-white rounded pointer matched in scale to refrence.mp4
  const pointer = new SvgPath({
    name: "pointer",
    width: 377,
    height: 322,
    strokeWidth: 0,
    scale: 0.34,
    d: "M -148.1 -0.9 C -182.2 -60.5, 0 -239.2, 0 -239.2 C 0 -239.2, 170.5 -61.3, 147.1 -1.8 C 123.7 57.7, 71.1 -30.7, -1.9 -30.7 C -74.9 -30.7, -114 58.7, -148.1 -0.9 Z",
    viewBox: [-195, -252, 377, 322],
    fill: "#faf9f7",
    rotation: 180,
    opacity: 0,
    x: 0,
    y: -195,
  });

  // One single unbroken Catmull-Rom arc from bottom keyhole edge -> wide right loop -> TopRight hinge
  const pointerFullPath = new Spline({
    name: "pointer-full-path",
    opacity: 0,
    tension: 0.5,
    points: [
      [0, -195],
      [30, -335],
      [185, -408],
      [365, -398],
      [590, -240],
      [665, -20],
      [540, 315],
      [box.TopRight()[0] + 10, box.TopRight()[1] + 10],
    ],
  });

  view.add(pointer, pointerFullPath);

  // ---------------------------------------------------------------------------
  // ACT 2 FINALE: Clean starburst, smooth S-curve ribbons, 2 hairline rays & bokeh
  // ---------------------------------------------------------------------------
  const ox = -410;
  const oy = -275;
  const beamLen = 2250;

  const darkBackdrop = new Rect({
    name: "finale-backdrop",
    width: 2400,
    height: 1400,
    fill: Color.radial({
      center: [-0.22, -0.26],
      radius: 0.72,
      stops: [
        { offset: 0, color: "#781030" },
        { offset: 0.26, color: "#36071c" },
        { offset: 0.58, color: "#11020f" },
        { offset: 1, color: "#040108" },
      ],
    }),
  });

  // Soft radial magenta bloom behind the starburst (zero hard cone edges)
  const originBloom = new Circle({
    name: "origin-bloom",
    x: ox + 210,
    y: oy + 175,
    radius: 520,
    fill: Color.radial({
      center: [0, 0],
      radius: 0.5,
      stops: [
        { offset: 0, color: "rgba(255, 46, 112, 0.30)" },
        { offset: 0.52, color: "rgba(196, 21, 55, 0.08)" },
        { offset: 1, color: "rgba(196, 21, 55, 0)" },
      ],
    }),
    blendMode: "add",
  });

  // Narrower upper crimson ribbon (steep, clean dark gap to the white core beam)
  const waveTopRibbon = new Polygon({
    name: "wave-ribbon-top",
    points: buildWaveWedge(ox, oy, 62, 78, beamLen, { amp0: 42, amp1: 12, freq: 2.3, phase: 0 }),
    fill: Color.linear({
      from: [-0.45, -0.45],
      to: [0.45, 0.45],
      stops: [
        { offset: 0, color: "rgba(255, 48, 106, 0.95)" },
        { offset: 0.5, color: "rgba(212, 26, 68, 0.76)" },
        { offset: 1, color: "rgba(176, 18, 56, 0.0)" },
      ],
    }),
  });

  // Sleeker lower crimson S-wave ribbon matching ref_t4.00.png
  const waveBottomRibbon = new Polygon({
    name: "wave-ribbon-bottom",
    points: buildWaveWedge(ox, oy, 6, 14.5, beamLen, { amp0: 18, amp1: 58, freq: 3.0, phase: 1.1 }),
    fill: Color.linear({
      from: [-0.48, -0.15],
      to: [0.46, 0.18],
      stops: [
        { offset: 0, color: "rgba(255, 42, 102, 0.94)" },
        { offset: 0.52, color: "rgba(198, 24, 62, 0.72)" },
        { offset: 1, color: "rgba(162, 14, 50, 0.0)" },
      ],
    }),
  });

  const waveMidRibbon = new Polygon({
    name: "wave-ribbon-mid",
    points: buildWaveWedge(ox, oy, 29, 48, beamLen, { amp0: 24, amp1: 26, freq: 2.0, phase: 0.6 }),
    fill: Color.linear({
      from: [-0.45, -0.4],
      to: [0.46, 0.42],
      stops: [
        { offset: 0, color: "rgba(255, 130, 168, 0.92)" },
        { offset: 0.42, color: "rgba(228, 36, 82, 0.50)" },
        { offset: 1, color: "rgba(196, 21, 55, 0.0)" },
      ],
    }),
    blendMode: "add",
  });

  // Bright crisp white-pink spine
  const innerBlushBeam = new Polygon({
    name: "beam-inner-blush",
    points: buildWaveWedge(ox, oy, 32, 45, beamLen, { amp0: 15, amp1: 16, freq: 2.0, phase: 1.8 }),
    fill: Color.linear({
      from: [-0.48, -0.42],
      to: [0.46, 0.4],
      stops: [
        { offset: 0, color: "rgba(255, 255, 255, 0.98)" },
        { offset: 0.45, color: "rgba(255, 196, 214, 0.76)" },
        { offset: 1, color: "rgba(255, 110, 152, 0.0)" },
      ],
    }),
    blendMode: "add",
  });

  const coreWhiteBeam = new Polygon({
    name: "beam-core-white",
    points: buildWaveWedge(ox, oy, 35.5, 42, beamLen, { amp0: 8, amp1: 9, freq: 1.8, phase: 0.4 }),
    fill: Color.linear({
      from: [-0.48, -0.42],
      to: [0.46, 0.4],
      stops: [
        { offset: 0, color: "rgba(255, 255, 255, 1.0)" },
        { offset: 0.55, color: "rgba(255, 240, 246, 0.80)" },
        { offset: 1, color: "rgba(255, 185, 208, 0.0)" },
      ],
    }),
    blendMode: "add",
  });

  // Translucent optical bokeh discs along the beam axis
  const bokehLarge = new Circle({
    name: "bokeh-large",
    x: ox + 215,
    y: oy + 265,
    radius: 350,
    fill: "rgba(255, 110, 170, 0.07)",
    stroke: "rgba(255, 170, 210, 0.14)",
    strokeWidth: 2,
    blendMode: "add",
  });
  const bokehMid = new Circle({
    name: "bokeh-mid",
    x: ox - 10,
    y: oy + 98,
    radius: 126,
    fill: "rgba(255, 140, 195, 0.14)",
    stroke: "rgba(255, 210, 230, 0.22)",
    strokeWidth: 1.5,
    blendMode: "add",
  });
  const bokehSmall = new Circle({
    name: "bokeh-small",
    x: ox + 218,
    y: oy - 24,
    radius: 48,
    fill: "rgba(255, 125, 185, 0.2)",
    blendMode: "add",
  });

  // Just 2 razor-thin straight white hairline rays flanking the beam (matching ref_t4.00.png)
  const hairlineTop = new Line({
    name: "ray-hairline-top",
    from: [ox, oy],
    to: [
      ox + Math.cos((64 * Math.PI) / 180) * beamLen,
      oy + Math.sin((64 * Math.PI) / 180) * beamLen,
    ],
    stroke: "rgba(255, 255, 255, 0.85)",
    strokeWidth: 2,
    blendMode: "add",
  });
  const hairlineBottom = new Line({
    name: "ray-hairline-bottom",
    from: [ox, oy],
    to: [
      ox + Math.cos((16 * Math.PI) / 180) * beamLen,
      oy + Math.sin((16 * Math.PI) / 180) * beamLen,
    ],
    stroke: "rgba(255, 255, 255, 0.82)",
    strokeWidth: 2,
    blendMode: "add",
  });

  // Tight, crisp anamorphic starburst flare (hidden until exact handoff from pointerFlare at 3.67s)
  const flare = new LensFlare({
    name: "starburst-flare",
    x: ox,
    y: oy,
    radius: 300,
    color: "#ff2a85",
    coreColor: "#ffffff",
    intensity: 1.32,
    opacity: 0,
    horizontalStreak: 1.38,
    verticalStreak: 1.08,
    streakSharpness: 78,
    blendMode: "add",
  });

  // Pre-cut ignition flare anchored directly to the pointer tip so the pointer
  // visibly ignites and converts into the starburst flare as it plunges to (ox, oy).
  const pointerFlare = new LensFlare({
    name: "pointer-ignition-flare",
    x: () => pointer.position.x(),
    y: () => pointer.position.y(),
    radius: 60,
    color: "#ff2a85",
    coreColor: "#ffffff",
    intensity: 0,
    opacity: 0,
    horizontalStreak: 1.38,
    verticalStreak: 1.08,
    streakSharpness: 78,
    blendMode: "add",
  });

  const finaleGroup = new Group({
    name: "finale-starburst",
    opacity: 0,
    children: [
      darkBackdrop,
      originBloom,
      waveTopRibbon,
      waveBottomRibbon,
      waveMidRibbon,
      innerBlushBeam,
      coreWhiteBeam,
      bokehLarge,
      bokehMid,
      bokehSmall,
      hairlineTop,
      hairlineBottom,
      flare,
    ],
  });

  const blackOut = new Rect({
    name: "fade-out-black",
    width: 2400,
    height: 1400,
    fill: "#000000",
    opacity: 0,
  });

  view.add(finaleGroup, pointerFlare, blackOut);

  // ---------------------------------------------------------------------------
  // CHOREOGRAPHY (timestamps aligned directly with refrence.mp4)
  // ---------------------------------------------------------------------------
  // 0.00 -> 2.68s: Keyhole forms cleanly, pointer sweeps down & arcs to TopRight hinge
  yield* all(
    play(2.68, (time) => {
      for (let i = 0; i < flowers.length; i++) {
        flowers[i].rotation.z(Math.sin(time * (0.85 + i * 0.12) + i * 1.1) * (1.2 + (i % 2) * 0.5));
      }
    }),
    // Circle pops in cleanly right after t=0.00s so t=0.00 is pure crimson square
    delay(
      0.06,
      all(
        keyholeShadowTL.opacity(1, 0.22, Easing.easeOutCubic),
        keyholeShadowBR.opacity(1, 0.22, Easing.easeOutCubic),
        keyholeShadowTL.scale(1, 0.34, Easing.easeOutBack),
        keyholeShadowBR.scale(1, 0.34, Easing.easeOutBack),
        keyholeCircleTL.opacity(1, 0.18, Easing.easeOutCubic),
        keyholeCircleBR.opacity(1, 0.18, Easing.easeOutCubic),
        keyholeCircleTL.scale(1, 0.34, Easing.easeOutBack),
        keyholeCircleBR.scale(1, 0.34, Easing.easeOutBack),
      ),
    ),
    // Stem drops smoothly down starting around 0.88s so it matches ref_t1.00/t1.25
    delay(0.88, keyholeStemTL.height(50, 0.48, Easing.easeInOutCubic)),
    delay(0.88, keyholeStemBR.height(50, 0.48, Easing.easeInOutCubic)),
    // Pointer glides in one single continuous unbroken arc from stem to TopRight hinge
    delay(
      1.22,
      all(
        pointer.opacity(1, 0.05),
        pointer.followPath(pointerFullPath, 1.46, {
          ease: Easing.easeInOutSine,
          orient: true,
          angleOffset: 90,
        }),
      ),
    ),
  );

  // 2.68 -> 3.67s: ONE continuous slow-to-fast acceleration (easeInCubic) from the moment
  // the box cracks open all the way until the starburst transition — never slows down!
  // Both triangles rotate through a full sweeping open turn and stretch past the frame edge,
  // while Morph (trackFrom: true) carries that live motion directly into the starburst ribbons.
  yield* all(
    box.position([ox, oy], 0.99, Easing.easeInCubic),
    box.scale([9.6, 6.8], 0.99, Easing.easeInCubic),
    topLeftHalfRef().rotation.z(142, 0.99, Easing.easeInCubic),
    bottomRightHalfRef().rotation.z(-156, 0.99, Easing.easeInCubic),
    pointer.position([ox, oy], 0.99, Easing.easeInCubic),
    pointer.rotation.z(212, 0.99, Easing.easeInCubic),
    delay(0.68, keyholeShadowTL.opacity(0, 0.16, Easing.easeOutCubic)),
    delay(0.68, keyholeShadowBR.opacity(0, 0.16, Easing.easeOutCubic)),
    delay(0.68, keyholeCircleTL.opacity(0, 0.16, Easing.easeOutCubic)),
    delay(0.68, keyholeCircleBR.opacity(0, 0.16, Easing.easeOutCubic)),
    delay(0.68, keyholeStemTL.opacity(0, 0.16, Easing.easeOutCubic)),
    delay(0.68, keyholeStemBR.opacity(0, 0.16, Easing.easeOutCubic)),
    delay(0.71, pointer.scale(0.08, 0.28, Easing.easeInCubic)),
    delay(0.73, transitionVeil.opacity(1, 0.26, Easing.easeInQuad)),
    delay(
      0.77,
      all(
        pointerFlare.opacity(1, 0.3, Easing.easeOutQuad),
        pointerFlare.radius(355, 0.22, Easing.easeOutExpo),
        pointerFlare.intensity(1.9, 0.22, Easing.easeOutExpo),
      ),
    ),
    delay(0.95, finaleGroup.opacity(1, 0.2, Easing.easeOutQuad)),
    delay(0.93, pointer.opacity(0, 0.06, Easing.easeInQuad)),
  );

  // 3.67s: Exact single-flare handoff (pointerFlare -> flare) onto the live starburst ribbons
  topLeftTri.opacity(1);
  bottomRightTri.opacity(1);
  view.background("#040108");
  flowerBackdrop.opacity(0);
  box.opacity(0);
  pointer.opacity(0);
  pointerFlare.opacity(0);
  flare.opacity(1);
  finaleGroup.opacity(1);
  flare.radius(355);
  flare.intensity(1.9);

  // 3.60 -> 5.30s: Clean starburst hold with smooth undulating S-curves
  yield* all(
    flare.radius(300, 0.25, Easing.easeOutExpo),
    play(1.7, (time) => {
      const waveRamp = Math.min(1, 0.85 + time / 0.2);
      const easedWave = 1 - Math.pow(1 - waveRamp, 3);

      waveTopRibbon.setPoints(
        buildWaveWedge(ox, oy, 62, 78, beamLen, {
          amp0: 62 * easedWave,
          amp1: 20 * easedWave,
          freq: 3.1,
          phase: time * 2.0,
        }),
      );
      waveBottomRibbon.setPoints(
        buildWaveWedge(ox, oy, 6, 14.5, beamLen, {
          amp0: 28 * easedWave,
          amp1: 92 * easedWave,
          freq: 3.4,
          phase: 1.1 - time * 1.8,
        }),
      );
      waveMidRibbon.setPoints(
        buildWaveWedge(ox, oy, 29, 48, beamLen, {
          amp0: 24 * easedWave,
          amp1: 26 * easedWave,
          freq: 2.0,
          phase: 0.6 + time * 1.5,
        }),
      );
      innerBlushBeam.setPoints(
        buildWaveWedge(ox, oy, 32, 45, beamLen, {
          amp0: 15 * easedWave,
          amp1: 16 * easedWave,
          freq: 2.0,
          phase: 1.8 - time * 1.3,
        }),
      );
      coreWhiteBeam.setPoints(
        buildWaveWedge(ox, oy, 35.5, 42, beamLen, {
          amp0: 8 * easedWave,
          amp1: 9 * easedWave,
          freq: 1.8,
          phase: 0.4 + time * 1.4,
        }),
      );

      const impactBoost = time < 0.2 ? (1 - time / 0.2) * 0.38 : 0;
      const breath = 1 + Math.sin(time * 4.2) * 0.05;
      flare.intensity((1.32 + impactBoost) * breath);
      bokehLarge.scale(1 + Math.sin(time * 2.0) * 0.025);
      bokehMid.position.y(oy + 98 + Math.sin(time * 2.4) * 6);
    }),
  );

  // 5.30 -> 5.70s: Smooth fade out to black
  yield* blackOut.opacity(1, 0.4, Easing.easeInQuad);
});
