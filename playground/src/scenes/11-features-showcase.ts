import {
  all,
  AreaLight,
  bendMesh,
  bulgeMesh,
  Circle,
  Color,
  createCustomGeometry,
  Easing,
  elasticPop,
  fadeTransition,
  flashTransition,
  flipIn,
  floatLoop,
  glitchIn,
  glitchTransition,
  makeScene,
  Mesh3D,
  type MeshGeometry,
  parseSvgToGroup,
  PointLight,
  Rect,
  revealUp,
  shearMesh,
  SpotLight,
  Svg,
  type SvgPath,
  taperMesh,
  Textures,
  twistMesh,
  Txt,
  waitFor,
  waveMesh,
  zoomIn,
} from "beast-canvas";

/** Builds a high-segment ribbed 3D column so twist/shear/bend/taper/wave/bulge deform cleanly. */
function makeSculptedColumn(
  radius = 52,
  height = 270,
  radialSegs = 24,
  heightSegs = 28,
): MeshGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let yIdx = 0; yIdx <= heightSegs; yIdx++) {
    const v = yIdx / heightSegs;
    const y = (v - 0.5) * height;
    // Subtle organic fluting profile along height
    const waist = 0.82 + 0.24 * Math.sin(v * Math.PI);
    for (let rIdx = 0; rIdx <= radialSegs; rIdx++) {
      const u = rIdx / radialSegs;
      const theta = u * Math.PI * 2;
      const flute = 1 + 0.14 * Math.cos(theta * 6);
      const r = radius * waist * flute;
      positions.push(Math.cos(theta) * r, y, Math.sin(theta) * r);
      uvs.push(u * 2, v * 3);
    }
  }

  const stride = radialSegs + 1;
  for (let yIdx = 0; yIdx < heightSegs; yIdx++) {
    for (let rIdx = 0; rIdx < radialSegs; rIdx++) {
      const a = yIdx * stride + rIdx;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      // Outward CCW winding
      indices.push(a, b, c, b, d, c);
    }
  }

  return createCustomGeometry({ positions, uvs, indices });
}

/** Builds a custom parametric 3D trefoil-inspired ribbon ring surrounding the central sculpture. */
function makeOrbitalRibbon(majorR = 132, tubeR = 12, uSegs = 64, vSegs = 12): MeshGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= uSegs; i++) {
    const u = i / uSegs;
    const t = u * Math.PI * 2;
    const wobble = Math.sin(t * 3) * 26;
    const cx = Math.cos(t) * (majorR + wobble * 0.45);
    const cy = Math.sin(t * 3) * 34;
    const cz = Math.sin(t) * (majorR + wobble * 0.45);

    const nx = Math.cos(t);
    const nz = Math.sin(t);
    for (let j = 0; j <= vSegs; j++) {
      const v = j / vSegs;
      const phi = v * Math.PI * 2;
      const cosP = Math.cos(phi);
      const sinP = Math.sin(phi);
      positions.push(cx + nx * cosP * tubeR, cy + sinP * tubeR, cz + nz * cosP * tubeR);
      uvs.push(u * 4, v);
    }
  }

  const stride = vSegs + 1;
  for (let i = 0; i < uSegs; i++) {
    for (let j = 0; j < vSegs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  return createCustomGeometry({ positions, uvs, indices });
}

const COMPLEX_EMBLEM_SVG = `
<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
  <g stroke="#38bdf8" stroke-width="2.5" fill="none">
    <circle cx="100" cy="100" r="82" stroke="#38bdf8" stroke-opacity="0.9"/>
    <circle cx="100" cy="100" r="62" stroke="#a78bfa" stroke-opacity="0.85"/>
    <polygon points="100,18 172,100 100,182 28,100" stroke="#f472b6" stroke-width="2.2"/>
    <polygon points="100,36 155,68 155,132 100,164 45,132 45,68" stroke="#38bdf8" stroke-width="2"/>
  </g>
  <g stroke="#fde68a" stroke-width="2.2" fill="rgba(253,230,138,0.12)">
    <path d="M100 44 L118 82 L158 88 L128 116 L136 156 L100 136 L64 156 L72 116 L42 88 L82 82 Z"/>
  </g>
  <g stroke="#4ade80" stroke-width="2" fill="none">
    <path d="M22 100 Q100 30 178 100"/>
    <path d="M22 100 Q100 170 178 100"/>
    <circle cx="100" cy="100" r="14" stroke="#f8fafc" fill="#38bdf8" fill-opacity="0.3"/>
  </g>
</svg>
`;

export default makeScene("features-showcase", function* (scene) {
  scene.background("#0f1930");

  // --- Bright Three-Point Studio Lighting ---
  const keyLight = new AreaLight({
    x: 420,
    y: 420,
    z: 620,
    width: 520,
    height: 360,
    fill: "#fff7e6",
    intensity: 2.8,
  });
  const rimLight = new PointLight({
    x: -280,
    y: -40,
    z: 460,
    fill: "#f472b6",
    intensity: 2.2,
    showGlow: false,
  });
  const topSpot = new SpotLight({
    x: 0,
    y: 520,
    z: 420,
    fill: "#7dd3fc",
    intensity: 2.0,
    coneAngle: 62,
    showGlow: false,
  });

  // --- Animated 60fps GPU FBM Noise Backdrop ---
  const noiseBg = new Rect({
    name: "noise-bg",
    width: 2400,
    height: 1400,
    z: -480,
    renderOrder: -100,
    opacity: 1,
    shaders: {
      fragment: Textures.noiseShader,
      uniforms: {
        uSpeed: 0.45,
        uScale: 3.6,
        uColorA: Color.toRGBA("#12203f"),
        uColorB: Color.toRGBA("#2368a8"),
      },
    },
  });

  // --- Header Typography (fillTexture + fluent write/typewriter) ---
  const title = new Txt({
    name: "title",
    text: "BEAST CANVAS v0.3",
    x: -430,
    y: 382,
    fontSize: 56,
    fontWeight: 900,
    fill: "#f8fafc",
    stroke: "#38bdf8",
    fillTexture: Textures.brushedMetal({ colorA: "#7dd3fc", colorB: "#f8fafc" }),
  });

  const subtitle = new Txt({
    name: "subtitle",
    text: "PBR Maps • Composite Ops • 3D Deformers • SVG AST • Post-FX",
    x: -430,
    y: 328,
    fontSize: 18,
    fontWeight: 600,
    fill: "#94a3b8",
    opacity: 0,
  });

  // Top-right telemetry badges
  const phaseBadge = new Rect({
    name: "phase-badge",
    x: 560,
    y: 378,
    z: -20,
    width: 310,
    height: 52,
    radius: 12,
    fill: "#162646",
    stroke: "#38bdf8",
    lineWidth: 1.8,
    opacity: 0,
  });
  const phaseTxt = new Txt({
    name: "phase-text",
    text: "ACT I • IGNITION",
    x: 520,
    y: 378,
    z: 2,
    fontSize: 15,
    fontWeight: 700,
    fill: "#7dd3fc",
    opacity: 0,
  });
  const counter = new Txt({
    name: "counter",
    text: "0%",
    x: 668,
    y: 378,
    z: 2,
    fontSize: 20,
    fontWeight: 900,
    fill: "#4ade80",
    opacity: 0,
  });

  // --- Left Panel: Procedural PBR Texture Matrix ---
  const texFrame = new Rect({
    name: "tex-frame",
    x: -565,
    y: 95,
    z: -20,
    width: 390,
    height: 290,
    radius: 18,
    fill: "#13223d",
    stroke: "#38bdf8",
    lineWidth: 1.6,
    opacity: 0,
  });
  const texHeader = new Txt({
    text: "PROCEDURAL TEXTURES",
    x: -565,
    y: 210,
    z: 2,
    fontSize: 14,
    fontWeight: 800,
    fill: "#7dd3fc",
    opacity: 0,
  });
  const marbleCard = new Rect({
    name: "marble-card",
    x: -655,
    y: 112,
    z: 2,
    width: 165,
    height: 126,
    radius: 14,
    fillTexture: Textures.marble({ colorA: "#334155", colorB: "#e2e8f0", scale: 4 }),
    stroke: "#7dd3fc",
    lineWidth: 2,
    opacity: 0,
  });
  const woodTile = new Rect({
    name: "wood-tile",
    x: -475,
    y: 112,
    z: 2,
    width: 165,
    height: 126,
    radius: 14,
    fillTexture: Textures.wood({ colorA: "#92400e", colorB: "#fde68a" }),
    stroke: "#fbbf24",
    lineWidth: 2,
    opacity: 0,
  });
  const plasmaOrb = new Circle({
    name: "plasma-orb",
    x: -565,
    y: -1,
    z: 2,
    radius: 44,
    fillTexture: Textures.plasma({ colorA: "#38bdf8", colorB: "#f472b6", scale: 5 }),
    stroke: "#f8fafc",
    lineWidth: 2.5,
    opacity: 0,
  });

  // --- Left Bottom Panel: Composite Blend Triad ---
  const compFrame = new Rect({
    name: "comp-frame",
    x: -565,
    y: -225,
    z: -20,
    width: 390,
    height: 270,
    radius: 18,
    fill: "#162244",
    stroke: "#a78bfa",
    lineWidth: 1.6,
    opacity: 0,
  });
  const compHeader = new Txt({
    text: "COMPOSITE BLEND MODES",
    x: -565,
    y: -120,
    z: 2,
    fontSize: 14,
    fontWeight: 800,
    fill: "#c4b5fd",
    opacity: 0,
  });
  const compCyan = new Circle({
    name: "comp-cyan",
    x: -608,
    y: -222,
    z: 2,
    radius: 56,
    fill: "#0ea5e9",
    composite: "screen",
    opacity: 0,
  });
  const compPink = new Circle({
    name: "comp-pink",
    x: -522,
    y: -222,
    z: 3,
    radius: 56,
    fill: "#f43f5e",
    composite: "add",
    opacity: 0,
  });
  const compGold = new Circle({
    name: "comp-gold",
    x: -565,
    y: -286,
    z: 4,
    radius: 52,
    fill: "#f59e0b",
    composite: "lighten",
    opacity: 0,
  });

  // --- Center Hero: Custom Deforming 3D Sculpture + Orbital Ribbon ---
  const baseColumn = makeSculptedColumn(52, 265, 24, 28);
  const sculptedMat = Textures.fromMaps({
    colorMap: Textures.wood({ colorA: "#b45309", colorB: "#fde68a" }),
    bumpMap: Textures.noise({ scale: 10 }),
    bumpScale: 2.2,
    material: { roughness: 0.32, metalness: 0.35 },
  });
  const columnMesh = new Mesh3D(baseColumn, {
    name: "sculpted-column",
    x: 0,
    y: -45,
    size: 0,
    rotationX: 14,
    rotationY: -20,
    fill: "#fde68a",
    material: sculptedMat,
  });

  const ribbonGeom = makeOrbitalRibbon(148, 11, 64, 12);
  const ribbonMat = Textures.fromMaps({
    colorMap: Textures.brushedMetal({ colorA: "#38bdf8", colorB: "#f8fafc" }),
    material: { roughness: 0.16, metalness: 0.72 },
  });
  const ribbonMesh = new Mesh3D(ribbonGeom, {
    name: "orbital-ribbon",
    x: 0,
    y: -45,
    size: 0,
    rotationX: 28,
    rotationY: 0,
    fill: "#38bdf8",
    material: ribbonMat,
    opacity: 0,
  });
  const meshLabel = new Txt({
    name: "mesh-label",
    text: "CUSTOM MESH3D • LIVE DEFORMERS",
    x: 0,
    y: -315,
    fontSize: 15,
    fontWeight: 800,
    fill: "#fbbf24",
    opacity: 0,
  });

  // --- Right Panel: Multi-Layer SVG AST Group + Svg Methods ---
  const svgFrame = new Rect({
    name: "svg-frame",
    x: 565,
    y: -55,
    z: -20,
    width: 390,
    height: 590,
    radius: 18,
    fill: "#13263d",
    stroke: "#34d399",
    lineWidth: 1.6,
    opacity: 0,
  });
  const svgHeader = new Txt({
    text: "SVG-PARSER AST & VECTOR FX",
    x: 565,
    y: 210,
    z: 2,
    fontSize: 14,
    fontWeight: 800,
    fill: "#6ee7b7",
    opacity: 0,
  });
  const emblemGroup = parseSvgToGroup(COMPLEX_EMBLEM_SVG, {
    name: "svg-emblem",
    width: 240,
    lineWidth: 2.5,
  });
  emblemGroup.position.x(565);
  emblemGroup.position.y(50);
  emblemGroup.position.z(2);
  emblemGroup.opacity = 1;

  // Prepare each parsed path for staggered stroke-draw animation
  const emblemPaths = emblemGroup.children.filter(
    (c): c is SvgPath => typeof (c as SvgPath).drawStroke === "function",
  );
  for (const p of emblemPaths) {
    p.strokeProgress = 0;
    p.fillOpacity = 0;
  }

  const starSvg = new Svg({
    name: "star-svg",
    svg: `<svg viewBox="0 0 100 100">
      <polygon fill="currentColor" points="50,5 63,35 96,38 71,60 78,93 50,76 22,93 29,60 4,38 37,35"/>
    </svg>`,
    x: 565,
    y: -190,
    z: 2,
    width: 128,
    height: 128,
    tint: "#fde68a",
    opacity: 0,
  });
  const svgFoot = new Txt({
    text: "SvgPath.write()  •  Svg.drawReveal()",
    x: 565,
    y: -292,
    z: 2,
    fontSize: 14,
    fontWeight: 700,
    fill: "#94a3b8",
    opacity: 0,
  });

  scene.add(
    keyLight,
    rimLight,
    topSpot,
    noiseBg,
    title,
    subtitle,
    phaseBadge,
    phaseTxt,
    counter,
    texFrame,
    texHeader,
    marbleCard,
    woodTile,
    plasmaOrb,
    compFrame,
    compHeader,
    compCyan,
    compPink,
    compGold,
    columnMesh,
    ribbonMesh,
    meshLabel,
    svgFrame,
    svgHeader,
    emblemGroup,
    starSvg,
    svgFoot,
  );

  // =========================================================
  // ACT I — Ignition & Header Reveal
  // =========================================================
  yield* fadeTransition(scene, { mode: "in", duration: 0.55, color: "#0b1428" });
  yield* all(
    title.write(undefined, 1.0),
    phaseBadge.opacityTo(1, 0.5),
    phaseTxt.opacityTo(1, 0.5),
    glitchIn(counter, 0.55),
  );
  yield subtitle.typewriter(undefined, 0.8);
  yield* all(
    counter.countTo(0, 25, 0.8, (v) => `${Math.round(v)}%`),
    texFrame.opacityTo(1, 0.5),
    compFrame.opacityTo(1, 0.5),
    svgFrame.opacityTo(1, 0.5),
    texHeader.opacityTo(1, 0.5),
    compHeader.opacityTo(1, 0.5),
    svgHeader.opacityTo(1, 0.5),
    meshLabel.opacityTo(1, 0.5),
    svgFoot.opacityTo(1, 0.5),
  );

  // =========================================================
  // ACT II — Procedural Textures & Composite Blend Triad
  // =========================================================
  phaseTxt.text = "ACT II • PBR & COMPOSITE";
  yield* flashTransition(scene, { duration: 0.28, color: "#38bdf8" });
  yield* all(
    counter.countTo(25, 50, 1.1, (v) => `${Math.round(v)}%`),
    flipIn(marbleCard, 0.65, "y"),
    flipIn(woodTile, 0.75, "x"),
    elasticPop(plasmaOrb, 0.8),
    zoomIn(compCyan, 0.65),
    zoomIn(compPink, 0.7),
    zoomIn(compGold, 0.75),
    ribbonMesh.opacityTo(1, 0.8),
  );

  // =========================================================
  // ACT III — Live Multi-Deformer 3D Choreography
  // =========================================================
  phaseTxt.text = "ACT III • 3D DEFORMERS";
  const deformFrames = 150;
  for (let i = 0; i <= deformFrames; i++) {
    const p = i / deformFrames;
    const pct = Math.round(50 + p * 25);
    counter.text = `${pct}%`;

    // Orbit the pink rim light and rotate the orbital ribbon
    const ang = p * Math.PI * 2;
    rimLight.position.x(Math.cos(ang) * 320);
    rimLight.position.z(260 + Math.sin(ang) * 180);
    ribbonMesh.rotation.y(p * 360);
    ribbonMesh.rotation.z(Math.sin(ang * 2) * 18);
    columnMesh.rotation.y(-20 + p * 240);

    // Orbit the composite blend triad softly
    const cx = -565;
    const cy = -242;
    compCyan.position.x(cx + Math.cos(ang) * 46);
    compCyan.position.y(cy + Math.sin(ang) * 34);
    compPink.position.x(cx + Math.cos(ang + (Math.PI * 2) / 3) * 46);
    compPink.position.y(cy + Math.sin(ang + (Math.PI * 2) / 3) * 34);
    compGold.position.x(cx + Math.cos(ang + (Math.PI * 4) / 3) * 46);
    compGold.position.y(cy + Math.sin(ang + (Math.PI * 4) / 3) * 34);

    // Cycle smoothly through all 6 mesh deformers!
    if (p < 0.18) {
      const k = p / 0.18;
      columnMesh.setGeometry(twistMesh(baseColumn, Math.sin(k * Math.PI) * 160, "y"));
    } else if (p < 0.34) {
      const k = (p - 0.18) / 0.16;
      columnMesh.setGeometry(shearMesh(baseColumn, Math.sin(k * Math.PI) * 0.65));
    } else if (p < 0.52) {
      const k = (p - 0.34) / 0.18;
      columnMesh.setGeometry(bendMesh(baseColumn, Math.sin(k * Math.PI) * 95, "x"));
    } else if (p < 0.68) {
      const k = (p - 0.52) / 0.16;
      columnMesh.setGeometry(taperMesh(baseColumn, 0.35 + 0.65 * Math.sin(k * Math.PI), "y"));
    } else if (p < 0.84) {
      const k = (p - 0.68) / 0.16;
      columnMesh.setGeometry(waveMesh(baseColumn, 16, 2.5, k * Math.PI * 2));
    } else {
      const k = (p - 0.84) / 0.16;
      columnMesh.setGeometry(bulgeMesh(baseColumn, Math.sin(k * Math.PI) * 0.65, 110));
    }
    yield;
  }

  // Restore clean neutral column
  columnMesh.setGeometry(baseColumn);

  // =========================================================
  // ACT IV — SVG AST Staggered Write & Finale
  // =========================================================
  phaseTxt.text = "ACT IV • SVG AST & FINALE";
  yield* glitchTransition(scene, { duration: 0.45 });
  yield* all(
    counter.countTo(75, 100, 1.4, (v) => `${Math.round(v)}%`),
    starSvg.drawReveal(0.9),
    floatLoop(marbleCard, 8, 2.2, 2),
    floatLoop(woodTile, -8, 2.2, 2),
    ...emblemPaths.map((p, idx) => p.write(0.55 + idx * 0.08)),
  );

  yield* all(
    starSvg.tintTo("#38bdf8", 0.75),
    starSvg.pulse(1.18, 0.65),
    starSvg.spin(360, 1.4),
    revealUp(emblemGroup, 14, 0.7),
    columnMesh.rotateTo([14, 360, 0], 1.4, Easing.easeInOutCubic),
    ribbonMesh.rotateTo([25, 120, 0], 1.4, Easing.easeInOutCubic),
  );

  yield waitFor(0.8);
  yield* all(title.unwrite(0.75), subtitle.unwrite(0.5));
  yield* fadeTransition(scene, { mode: "out", duration: 0.6, color: "#050811" });
});
